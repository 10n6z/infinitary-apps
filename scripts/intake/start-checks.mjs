/**
 * Starts and reruns an outside pull request's checks with no model and no click
 * (docs/outside-intake.md, "Check starts"; docs/public-ci.md, "How an outside pull request moves").
 *
 * GitHub holds every run of an outside pull request until someone allows it. This allows the runs of
 * one exact version once a review passed that version: the review leaves `passMark` as the last line
 * of its comment, and only a comment from a person's account that can write to the project counts.
 * `startVerdict` is the whole rule for a start and `rerunVerdict` for a rerun; both judge facts read
 * from GitHub just before the one write they allow, never the facts that made a pull request a candidate.
 *
 * The workflow that runs this (outside-start.yml) checks out only the project's own scripts, never a
 * pull request's code, reads everything a contributor wrote as data, and can write nothing but Actions
 * runs: it merges, comments and labels nothing.
 *
 * Started by hand with a pull request's number it is a dry run: it says what it would do and why.
 */

import { isBatchPullRun } from "../batch-pull.mjs";
import { failed, jobsOf, leaveOutMain, mainJobs, WORKFLOWS } from "../failed-checks.mjs";
import { ACCEPTED, REQUIRED, requiredStates, WRITERS } from "../intake-labels.mjs";
import { readMark } from "../triage-mark.mjs";
import { GITHUB_STARTS, readStarts, SETTING_FILE } from "./sending.mjs";

/** Outside versions whose checks may run at the same time. */
export const AT_ONCE = 2;
/** Outside versions whose checks may start in any 24 hours. */
export const A_DAY = 20;
/** Reruns each of a version's runs may get. */
export const RERUNS = 3;

const DAY = 24 * 60 * 60_000;
/** GitHub deletes a run nobody allowed after 30 days, and refuses to rerun one that old. */
const KEPT = 30 * DAY;
/** The workflow that runs the whole check, so one run of it stands for one started version. */
const FULL_CHECK = "contributors";
const RELEASE_RUN = ".github/workflows/release.yml";
/**
 * GitHub's names for a run that has not ended, in the order a run moves through them: read in this
 * order, a run that moves on between two reads is seen by the later one.
 */
const UNFINISHED = ["requested", "waiting", "pending", "queued", "in_progress"];
const RERUNNABLE = ["failure", "cancelled", "timed_out"];
const LOOKS = 12;
const LOOK_PAUSE_MS = 5_000;

/** The hidden last line of a review's comment that passes one exact version. */
export const passMark = (sha) => `<!-- infinitary-review-pass v1 sha=${sha} -->`;

/** The version a comment passes, or null. The mark counts only alone on the last line, so a comment quoting one passes nothing. */
export function readPass(body) {
  const last = String(body ?? "").trimEnd().split("\n").at(-1);
  return /^<!-- infinitary-review-pass v1 sha=([0-9a-f]{40}) -->$/.exec(last)?.[1] ?? null;
}

/** Whether a changed path is in .github/. A Mac or a Windows PC reads the folder's name in any case. */
const inGitHub = (path) => /^\.github(\/|$)/i.test(path ?? "");

/** Why a pull request itself lets nothing run on it now, or null. */
function pullRefusal(facts) {
  if (!facts.on) return "the setting is off";
  if (!facts.open) return "it is closed";
  if (!facts.outside) return "it is not from another copy of the project";
  if (!facts.toMain) return "it does not target main";
  if (!facts.accepted) return "it is not accepted";
  if (facts.draft) return "it is a draft";
  return null;
}

/** Why GitHub's machines take no other outside version now, or null. `started` tells whether this version already runs. */
function roomRefusal(facts) {
  if (facts.busy) return "a batch or release of the project's own is queued or running";
  if (facts.othersRunning >= AT_ONCE) return `${AT_ONCE} other outside versions are running`;
  if (facts.authorRunning) return "another version of the same author is running";
  return null;
}

/** Why a version's waiting runs may not start, or null when they may. */
export function startVerdict(facts) {
  const pull = pullRefusal(facts);
  if (pull) return pull;
  if (facts.pass === "none") return "no review passed its newest version";
  if (facts.pass === "withdrawn") return "a later reply took the review's pass back";
  if (!facts.required) return "a required check has not passed on its newest version";
  if (!facts.filesComplete) return "GitHub does not list all its files";
  if (facts.changesGitHub) return "it changes .github/, which waits for a maintainer's click";
  if (facts.sharedHead) return "another open pull request has the same branch";
  if (facts.waiting === 0) return "no run waits on its newest version";
  const room = roomRefusal(facts);
  if (room) return room;
  if (facts.startedToday >= A_DAY) return `${A_DAY} outside versions started in the last 24 hours`;
  return null;
}

/** Why one ended run may not run its failed and cancelled jobs again, or null when it may. */
export function rerunVerdict(facts) {
  const pull = pullRefusal(facts);
  if (pull) return pull;
  if (facts.askedForChanges) return "its author was asked for changes";
  if (facts.unfinished) return "its checks are still running";
  if (!RERUNNABLE.includes(facts.conclusion)) return "the run did not fail";
  // A run nobody allowed is at attempt 1 and never ran; allowing it makes attempt 2.
  if (facts.attempt < 2) return "nobody allowed the run yet";
  if (facts.attempt - 2 >= RERUNS) return `it was rerun ${RERUNS} times`;
  if (facts.onlyMainFails) return "every check it fails also fails on main";
  return roomRefusal(facts);
}

const keyOf = (run) => `${run.head_repository?.full_name}@${run.head_sha}`;

/** The reads of one run of this script, each through GitHub's API. */
function reader({ github, owner, repo, now }) {
  const at = { owner, repo };
  const project = `${owner}/${repo}`;
  const { actions, issues, pulls, repos } = github.rest;
  const writes = new Map();
  const isOutside = (name) => Boolean(name) && name !== project;
  const reads = {
    async on() {
      if (!GITHUB_STARTS) return false;
      const { data } = await repos.getContent({ ...at, path: SETTING_FILE, ref: "main" });
      return readStarts(Buffer.from(data.content, "base64").toString("utf8"));
    },
    async canWrite(user) {
      if (!user?.login || user.type !== "User") return false;
      if (!writes.has(user.login)) {
        const { data } = await repos.getCollaboratorPermissionLevel({ ...at, username: user.login });
        writes.set(user.login, WRITERS.has(data.permission));
      }
      return writes.get(user.login);
    },
    /** The project's own batch or release, and each outside version, whose runs have not ended. */
    async running() {
      const runs = new Map();
      for (const status of UNFINISHED)
        for (const run of await github.paginate(actions.listWorkflowRunsForRepo, { ...at, status, per_page: 100 }))
          runs.set(run.id, run);
      const all = [...runs.values()];
      return {
        busy: all.some((run) => isBatchPullRun(run, project) || run.path === RELEASE_RUN),
        outside: all.filter((run) => run.event === "pull_request" && isOutside(run.head_repository?.full_name)),
      };
    },
    open: () => github.paginate(pulls.list, { ...at, state: "open", per_page: 100 }),
    pull: async (number) => (await pulls.get({ ...at, pull_number: number })).data,
    /** The newest run of each workflow on a pull request's newest version. */
    async runsOf(pull) {
      const runs = await github.paginate(actions.listWorkflowRunsForRepo, {
        ...at,
        head_sha: pull.head.sha,
        event: "pull_request",
        per_page: 100,
      });
      const newest = new Map();
      for (const run of runs) {
        // GitHub names no pull request on an outside run, so its branch and copy of the project tie it to one.
        if (run.head_repository?.full_name !== pull.head.repo?.full_name || run.head_branch !== pull.head.ref) continue;
        if (!(newest.get(run.workflow_id)?.id > run.id)) newest.set(run.workflow_id, run);
      }
      return [...newest.values()];
    },
    /** What the comments of accounts that can write last decided: `passed` and `turned` are positions in time. */
    async decided(pull) {
      const comments = await github.paginate(issues.listComments, { ...at, issue_number: pull.number, per_page: 100 });
      let passed = null;
      let turned = null;
      for (const comment of comments) {
        const mark = readMark(comment.body);
        const turnsBack = mark !== null && mark !== "accepted";
        const passes = readPass(comment.body) === pull.head.sha;
        if (!(turnsBack || passes) || !(await reads.canWrite(comment.user))) continue;
        if (turnsBack) [passed, turned] = [null, Date.parse(comment.created_at)];
        else [passed, turned] = [Date.parse(comment.created_at), null];
      }
      return { passed, turned };
    },
    /** One workflow's ended outside runs of the last 30 days, by how they ended. */
    async ended(name, conclusions) {
      const created = `>=${new Date(now() - KEPT).toISOString().slice(0, 19)}Z`;
      const lists = [];
      for (const status of conclusions)
        lists.push(
          ...(await github.paginate(actions.listWorkflowRuns, {
            ...at,
            workflow_id: `${name}.yml`,
            event: "pull_request",
            status,
            created,
            per_page: 100,
          })),
        );
      return lists.filter((run) => isOutside(run.head_repository?.full_name));
    },
    /** The outside versions whose checks started in the last 24 hours, whoever allowed them. */
    async startedToday() {
      const since = now() - DAY;
      const runs = [
        ...(await reads.ended(FULL_CHECK, ["success", ...RERUNNABLE])),
        ...(await reads.running()).outside.filter((run) => run.name === FULL_CHECK),
      ];
      const versions = new Set();
      for (const run of runs) {
        if (run.run_attempt < 2 || Date.parse(run.run_started_at) < since) continue;
        // A rerun moves the run's start, so the attempt that was allowed says when the version started.
        const first =
          run.run_attempt === 2
            ? run
            : (await actions.getWorkflowRunAttempt({ ...at, run_id: run.id, attempt_number: 2 })).data;
        if (Date.parse(first.run_started_at) >= since) versions.add(keyOf(run));
      }
      return versions;
    },
    async files(pull) {
      const files = await github.paginate(pulls.listFiles, { ...at, pull_number: pull.number, per_page: 100 });
      return {
        filesComplete: files.length >= pull.changed_files,
        changesGitHub: files.some((file) => inGitHub(file.filename) || inGitHub(file.previous_filename)),
      };
    },
    /** What both rules ask of the pull request and of GitHub's machines. */
    async shared(pull, open) {
      const { busy, outside } = await reads.running();
      const own = `${pull.head.repo?.full_name}@${pull.head.sha}`;
      const others = outside.filter((run) => keyOf(run) !== own);
      const authorOf = (run) =>
        open.find((each) => each.head.repo?.full_name === run.head_repository.full_name && each.head.ref === run.head_branch)
          ?.user?.login;
      return {
        on: await reads.on(),
        open: pull.state === "open",
        outside: isOutside(pull.head.repo?.full_name),
        toMain: pull.base.ref === "main",
        accepted: pull.labels.some((label) => label.name === ACCEPTED),
        draft: Boolean(pull.draft),
        busy,
        othersRunning: new Set(others.map(keyOf)).size,
        authorRunning: others.some(
          (run) => authorOf(run) === pull.user?.login || run.head_repository.full_name === pull.head.repo?.full_name,
        ),
      };
    },
    async start(number) {
      const [pull, open] = [await reads.pull(number), await reads.open()];
      const runs = (await reads.runsOf(pull)).filter((run) => run.conclusion === "action_required");
      const { passed, turned } = await reads.decided(pull);
      const states = await requiredStates({ github, owner, repo, sha: pull.head.sha });
      const startedToday = await reads.startedToday();
      startedToday.delete(`${pull.head.repo?.full_name}@${pull.head.sha}`);
      const facts = {
        ...(await reads.files(pull)),
        pass: passed !== null ? "passed" : turned !== null ? "withdrawn" : "none",
        required: states.length === REQUIRED.length && states.every((state) => state === "success"),
        sharedHead: open.some(
          (each) =>
            each.number !== pull.number &&
            each.head.repo?.full_name === pull.head.repo?.full_name &&
            each.head.ref === pull.head.ref,
        ),
        waiting: runs.length,
        startedToday: startedToday.size,
        // Read last, so nothing slower stands between them and the write.
        ...(await reads.shared(pull, open)),
      };
      // The whole check goes first: a start GitHub cuts short still counts toward the day's limit.
      runs.sort((a, b) => Number(b.name === FULL_CHECK) - Number(a.name === FULL_CHECK));
      return { pull, runs, why: startVerdict(facts) };
    },
    async rerun(number, main) {
      const [pull, open] = [await reads.pull(number), await reads.open()];
      const all = (await reads.runsOf(pull)).filter((run) => WORKFLOWS.includes(run.name));
      const { turned } = await reads.decided(pull);
      const shared = await reads.shared(pull, open);
      const judged = [];
      for (const run of all) {
        const jobs = RERUNNABLE.includes(run.conclusion) && run.run_attempt >= 2 ? await jobsOf(github, owner, repo, [run]) : [];
        const broken = jobs.filter(failed);
        const why = rerunVerdict({
          ...shared,
          askedForChanges: turned !== null && turned > Date.parse(run.created_at),
          unfinished: all.some((each) => each.status !== "completed"),
          conclusion: run.conclusion,
          attempt: run.run_attempt,
          onlyMainFails: broken.length > 0 && leaveOutMain(broken, main).named.length === 0,
        });
        judged.push({ run, why });
      }
      return { pull, judged };
    },
    /** Accepted open pull requests with a pass for their newest version among their last 100 comments, in the order they opened. */
    async passedCandidates() {
      const found = [];
      for (let after = null; ; ) {
        const { repository } = await github.graphql(
          `query($owner: String!, $repo: String!, $label: String!, $after: String) {
            repository(owner: $owner, name: $repo) {
              pullRequests(states: OPEN, labels: [$label], first: 50, after: $after) {
                nodes { number headRefOid comments(last: 100) { nodes { body } } }
                pageInfo { hasNextPage endCursor }
              }
            }
          }`,
          { ...at, label: ACCEPTED, after },
        );
        const { nodes, pageInfo } = repository.pullRequests;
        for (const pull of nodes)
          if (pull.comments.nodes.some((comment) => readPass(comment.body) === pull.headRefOid)) found.push(pull.number);
        if (!pageInfo.hasNextPage) return found;
        after = pageInfo.endCursor;
      }
    },
    /** Accepted open pull requests whose newest version holds an ended run that may run again, the longest ended first. */
    async rerunCandidates() {
      const runs = [];
      for (const name of WORKFLOWS) runs.push(...(await reads.ended(name, RERUNNABLE)));
      const open = (await reads.open()).filter((pull) => pull.labels.some((label) => label.name === ACCEPTED));
      const numbers = runs
        .filter((run) => run.run_attempt >= 2 && run.run_attempt - 2 < RERUNS)
        .toSorted((a, b) => Date.parse(a.run_started_at) - Date.parse(b.run_started_at))
        .map((run) => open.find((pull) => keyOf(run) === `${pull.head.repo?.full_name}@${pull.head.sha}`)?.number);
      return [...new Set(numbers.filter((number) => number !== undefined))];
    },
  };
  return reads;
}

/**
 * Runs once, through actions/github-script's `github` client and `context`, and returns a line for
 * each pull request it looked at.
 */
export async function startChecks({
  github,
  context,
  core,
  pullNumber,
  now = Date.now,
  pause = (ms) => new Promise((resolve) => setTimeout(resolve, ms)),
}) {
  const { owner, repo } = context.repo;
  const { actions } = github.rest;
  const reads = reader({ github, owner, repo, now });
  const lines = [];
  const refused = [];
  const say = (number, words) => lines.push(`#${number}: ${words}`);
  const finish = async () => {
    for (const line of lines) core.info(line);
    core.summary.addRaw(`${lines.length ? lines.map((line) => `- ${line}`).join("\n") : "Nothing to start or rerun."}\n`);
    await core.summary.write();
    if (refused.length > 0)
      core.setFailed(`GitHub refused to start or rerun checks on ${refused.map((number) => `#${number}`).join(", ")}.`);
    return lines;
  };

  if (context.eventName === "workflow_dispatch") {
    const number = Number(pullNumber);
    if (!Number.isInteger(number) || number <= 0) {
      core.setFailed(`No pull request number: ${JSON.stringify(pullNumber ?? null)}`);
      return lines;
    }
    const { runs, why } = await reads.start(number);
    say(number, why ? `would not start: ${why}` : `would start runs ${runs.map((run) => run.id).join(", ")}`);
    for (const { run, why: whyNot } of (await reads.rerun(number, await mainJobs(github, owner, repo))).judged)
      say(number, `run ${run.id} ${whyNot ? `would not rerun: ${whyNot}` : "would rerun"}`);
    return finish();
  }

  /** Asks GitHub for one write on each run, then waits until GitHub shows the run going, so the next look counts it. */
  const send = async (number, runs, write, done) => {
    const sent = [];
    try {
      for (const run of runs) {
        await write({ owner, repo, run_id: run.id });
        sent.push(run);
      }
      say(number, `${done} ${sent.map((run) => run.id).join(", ")}`);
    } catch (error) {
      refused.push(number);
      say(number, `GitHub refused run ${runs[sent.length].id} (${error?.status ?? "no answer"})${sent.length ? ` after it ${done} ${sent.map((run) => run.id).join(", ")}` : ""}`);
    }
    for (const run of sent)
      for (let look = 0; look < LOOKS; look += 1) {
        const { data } = await actions.getWorkflowRun({ owner, repo, run_id: run.id });
        if (data.run_attempt > run.run_attempt || data.status !== "completed") break;
        await pause(LOOK_PAUSE_MS);
      }
  };
  /** Whether nothing at all may go now, so no candidate is worth reading. */
  const full = async () => {
    const { busy, outside } = await reads.running();
    return busy || new Set(outside.map(keyOf)).size >= AT_ONCE;
  };

  if (!(await reads.on())) {
    core.info("The setting is off: nothing was started.");
    return lines;
  }
  for (const number of await reads.passedCandidates()) {
    if (await full()) {
      say(number, "waits: no outside version may start until the running checks end");
      return finish();
    }
    const { runs, why } = await reads.start(number);
    if (why) say(number, `not started: ${why}`);
    else await send(number, runs, actions.approveWorkflowRun, "started");
  }
  if (await full()) return finish();
  const main = await mainJobs(github, owner, repo);
  for (const number of await reads.rerunCandidates()) {
    if (await full()) break;
    const { judged } = await reads.rerun(number, main);
    const runs = judged.filter(({ why }) => !why).map(({ run }) => run);
    if (runs.length > 0) await send(number, runs, actions.reRunWorkflowFailedJobs, "reran");
    else for (const { run, why } of judged.filter(({ run: each }) => RERUNNABLE.includes(each.conclusion))) say(number, `run ${run.id} not rerun: ${why}`);
  }
  return finish();
}
