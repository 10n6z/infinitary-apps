/**
 * What happened on each open item, as `whoseTurn` takes it (./whose-turn.mjs), read from GitHub.
 * One GraphQL query reads a page of items with their comments, acts and required checks, so a pass
 * over every open item spends a small part of the 1,000 points an hour GitHub gives a workflow's
 * token; the same facts over REST need several requests an item. It reads the triage, update and
 * failed-check marks in comments as data and keeps no other words.
 */

import { isRegistryItem, readUpdates, REGISTRY_BRANCH, REQUIRED } from "../intake-labels.mjs";
import { readNote } from "../failed-checks.mjs";
import { readMark } from "../triage-mark.mjs";
import { readMethodTemplates } from "./draft-check.mjs";
import { isAutomation, isBotCrewReply, WORKFLOW_BOT, WRITES } from "./outside.mjs";

const FEEDBACK_LABEL = "from-app";
/** The associations a workflow's token may see on an account that can write (owed-items.mjs). */
const MAY_WRITE = new Set(["OWNER", "MEMBER", "COLLABORATOR", "CONTRIBUTOR"]);
/** Items to a query: GitHub gives up on one after 10 seconds, and a pull request reads more than an issue. */
export const PAGE = Object.freeze({ issues: 50, pullRequests: 25 });
const FAILS = new Set(["FAILURE", "ERROR"]);

const COMMENTS = "pageInfo { hasPreviousPage startCursor } nodes { createdAt lastEditedAt body author { __typename login } }";
const commentsBefore = (cursor) => `comments(last: 100${cursor ? `, before: ${JSON.stringify(cursor)}` : ""}) { ${COMMENTS} }`;
const EVENT = "createdAt actor { __typename login }";
/** `types` are GitHub's names for the author's acts other than comments, pushes and description edits. */
const item = (types, events) => `
  __typename number createdAt authorAssociation lastEditedAt
  author { __typename login } editor { __typename login }
  labels(first: 100) { nodes { name } }
  ${commentsBefore(null)}
  timelineItems(last: 100, itemTypes: [${types}]) { nodes { __typename ${events} } }`;
const ISSUE = item(
  "REOPENED_EVENT, RENAMED_TITLE_EVENT",
  `... on ReopenedEvent { ${EVENT} } ... on RenamedTitleEvent { ${EVENT} }`,
);
// `checkSuites` dates the version: GitHub makes one as the version arrives, while a commit's own
// date is whatever its author's computer said.
const PULL = `${item(
  "REOPENED_EVENT, RENAMED_TITLE_EVENT, HEAD_REF_FORCE_PUSHED_EVENT",
  `... on ReopenedEvent { ${EVENT} } ... on RenamedTitleEvent { ${EVENT} } ... on HeadRefForcePushedEvent { ${EVENT} }`,
)}
  isCrossRepository baseRefName headRefOid
  commits(last: 1) { nodes { commit { oid committedDate
    status { contexts { context state } }
    checkSuites(first: 100) { nodes { createdAt } } } } }`;

const repository = ({ owner, repo }, body) =>
  `query { rateLimit { cost remaining } repository(owner: ${JSON.stringify(owner)}, name: ${JSON.stringify(repo)}) { ${body} } }`;

const time = (iso) => Date.parse(iso);
/** GraphQL names a bot without the suffix every other reader of a login knows it by. */
const account = (actor) => {
  const type = actor?.__typename === "Bot" ? "Bot" : "User";
  const login = actor?.login ?? "";
  return { user: { type, login: type === "Bot" && !login.endsWith("[bot]") ? `${login}[bot]` : login } };
};
const loginIn = (actor) => account(actor).user.login;

/**
 * GitHub's collaborator permission for each login, asked once a run: whether an account can write
 * is never read from its association (scripts/triage-mark.mjs).
 */
export function writers({ github, owner, repo }) {
  const known = new Map();
  return async (login) => {
    if (!known.has(login)) {
      const { data } = await github.rest.repos.getCollaboratorPermissionLevel({ owner, repo, username: login });
      known.set(login, WRITES.has(data.permission));
    }
    return known.get(login);
  };
}

/** Every comment of an item, reading back past its newest hundred. */
async function allComments({ github, owner, repo }, node) {
  const found = [...node.comments.nodes];
  let page = node.comments.pageInfo;
  while (page.hasPreviousPage) {
    const answer = await github.graphql(
      repository(
        { owner, repo },
        `issueOrPullRequest(number: ${node.number}) { ... on Issue { ${commentsBefore(page.startCursor)} } ... on PullRequest { ${commentsBefore(page.startCursor)} } }`,
      ),
    );
    const { comments } = answer.repository.issueOrPullRequest;
    found.unshift(...comments.nodes);
    page = comments.pageInfo;
  }
  return found;
}

/** Whether intake answers this item: from an outside person, or filed with /feedback, and not the registry's. */
async function isIntakes(node, canWrite) {
  const labels = node.labels.nodes.map((label) => label.name);
  if (isRegistryItem(labels) || node.baseRefName === REGISTRY_BRANCH) return false;
  if (node.__typename === "PullRequest" && !node.isCrossRepository) return false;
  if (isAutomation(account(node.author))) return false;
  if (labels.includes(FEEDBACK_LABEL) || !MAY_WRITE.has(node.authorAssociation)) return true;
  return !(await canWrite(loginIn(node.author)));
}

/** One item's facts and labels from its GraphQL node, or null when intake does not answer it. */
export async function factsOf(node, { canWrite, crewmateLine, comments = node.comments.nodes }) {
  if (!(await isIntakes(node, canWrite))) return null;
  const author = loginIn(node.author);
  const own = (actor) => author !== "" && loginIn(actor) === author;
  const marks = [];
  const updates = [];
  const authorActs = [];
  for (const comment of comments) {
    const disposition = readMark(comment.body);
    const marked = readUpdates(comment.body);
    const from = { ...account(comment.author), body: comment.body };
    const crew =
      (disposition !== null || marked.length > 0) &&
      (from.user.type === "Bot" ? isBotCrewReply(from, crewmateLine) : await canWrite(from.user.login));
    if (!crew) {
      if (own(comment.author)) authorActs.push(time(comment.createdAt));
      continue;
    }
    // A maintainer answers an item they filed with /feedback from the account that filed it, so a
    // marked reply is the crew's and never its author's.
    if (disposition) marks.push({ disposition, at: time(comment.createdAt) });
    updates.push(...marked.map(({ to }) => ({ to, at: time(comment.createdAt) })));
  }
  if (node.lastEditedAt && own(node.editor)) authorActs.push(time(node.lastEditedAt));
  for (const event of node.timelineItems.nodes) if (own(event?.actor)) authorActs.push(time(event.createdAt));
  const facts = { kind: "issue", createdAt: time(node.createdAt), marks, authorActs };
  const labels = node.labels.nodes.map((label) => label.name);
  if (node.__typename !== "PullRequest") return { number: node.number, labels, head: null, facts };

  const head = node.headRefOid;
  const commit = node.commits.nodes[0]?.commit;
  const arrived = (commit?.checkSuites?.nodes ?? []).map((suite) => time(suite.createdAt));
  const versionAt = Math.max(arrived.length ? Math.min(...arrived) : time(commit?.committedDate), facts.createdAt);
  const update = updates.findLast((each) => each.to === head);
  if (!update) authorActs.push(versionAt);
  const states = (commit?.status?.contexts ?? []).filter((each) => REQUIRED.includes(each.context));
  const noted = comments.findLast((each) => loginIn(each.author) === WORKFLOW_BOT && readNote(each.body, head));
  return {
    number: node.number,
    labels,
    head,
    facts: {
      ...facts,
      kind: "pull",
      requiredFails: states.some((each) => FAILS.has(each.state)),
      versionAt,
      crewUpdateAt: update ? update.at : null,
      note: noted
        ? {
            ...readNote(noted.body, head),
            at: time(noted.createdAt),
            editedAt: time(noted.lastEditedAt ?? noted.createdAt),
          }
        : null,
    },
  };
}

/** Reads items for one run, through actions/github-script's `github` client. */
export function turnReader({ github, owner, repo, crewmateLine = readMethodTemplates().crewmateLine }) {
  const canWrite = writers({ github, owner, repo });
  const read = async (node) =>
    factsOf(node, { canWrite, crewmateLine, comments: await allComments({ github, owner, repo }, node) });
  return {
    /** Every open item intake answers, oldest first, with the query points it took and those left this hour. */
    async open() {
      const items = [];
      const points = { spent: 0, left: null };
      for (const [list, fields] of [["issues", ISSUE], ["pullRequests", PULL]]) {
        let after = null;
        do {
          const { rateLimit, repository: found } = await github.graphql(
            repository(
              { owner, repo },
              `${list}(states: OPEN, first: ${PAGE[list]}, orderBy: { field: CREATED_AT, direction: ASC }${after ? `, after: ${JSON.stringify(after)}` : ""}) { pageInfo { hasNextPage endCursor } nodes { ${fields} } }`,
            ),
          );
          points.spent += rateLimit.cost;
          points.left = rateLimit.remaining;
          for (const node of found[list].nodes) {
            const one = await read(node);
            if (one) items.push(one);
          }
          after = found[list].pageInfo.hasNextPage ? found[list].pageInfo.endCursor : null;
        } while (after);
      }
      return { items: items.sort((a, b) => a.number - b.number), points };
    },
    /** One item as it stands now, or null when it closed or intake does not answer it. */
    async one(number) {
      const answer = await github.graphql(
        repository(
          { owner, repo },
          `issueOrPullRequest(number: ${Number(number)}) { ... on Issue { closed ${ISSUE} } ... on PullRequest { closed ${PULL} } }`,
        ),
      );
      const node = answer.repository.issueOrPullRequest;
      return node && !node.closed ? read(node) : null;
    },
  };
}
