# Trim both fixed prompts back under their budgets

INF-19186, a trim by `docs/orchestrator-contract.md`, "How a trim works".
Prompt-budget run 51959650660 on main at effe5f7498c found six crewmate readings over the 33,792-token budget and left the first mate 14 tokens.

## What it does

- **Moved.** What only a crewmate that starts a program outliving its command needs - when stops run, where its files go, what to stop before waiting on the captain, and the browser server that needs no stop - moves from `CREWMATE_STOPS_LINE` to `infinitary-stops-axi add --help`. The line now says to read that help before starting one.
- **Repeats removed.** `prepare_change`'s story, as a tool, served the shapes of `risk` and `requiredActions` that emit_card's descriptions already give in the same turn. It leaves them open and points there. The host still parses the whole draft and names the field it refuses, and `infinitary-change-axi prepare` and `merge-card` keep the whole shape, since a command's help is read alone.
- **Shortened.** The other sentences below say the same thing in fewer words, or lose a fact that the answer or the refusal states itself.
- **Left word for word.** Every `PROTECTED` sentence, and every other sentence that decides consent, merges, tests, private data, deleted files or what reaches the captain, among them the integrations line, both folders' lifetimes and the closing sentence.

## Sizes

| Reading | Main | This change | With the four open changes | Budget |
| --- | --- | --- | --- | --- |
| Largest crewmate reading, characters / 4 | 33,991 | 33,070 | 33,134 | 33,792 |
| Largest crewmate reading, real tokens | 44,031 | 42,588 | 42,661 | 43,760 |
| First mate, characters / 4 | 21,806 | 21,715 | 21,780 | 21,820 |
| First mate, real tokens | 29,294 | 29,192 | 29,264 | 29,304 |

- The four open changes are INF-18915, INF-17181, INF-16648 and INF-18947, whose branch brings the real-token count and its budgets.
- Neither prompt reaches its 90% target, 30,412 and 19,638. What is left is protected or held by a test, or would leave the first mate's prompt only by moving into a guide, which is a change of its own.
- Over the 14 days before this trim the largest crewmate reading grew about 200 tokens a day and the first mate about 30, both characters / 4 and net of earlier trims. At that pace the room left after the four open changes lasts about three days for a crewmate and one for the first mate. A straight line through 14 days is a rough guide, since most growth came in a few large changes.
- The budget counts the prompt with its typed tools. A build whose sessions run the app's tools as commands reads the prompt and each command's help instead, so there only the prompt's own cuts, moves and pointers shorten what is read.
- A computer that runs work on an older app version serves its older command help until it updates.

## Marked served sentences

From `node scripts/served-sentences.ts`' comparison of effe5f7498c with this change.
The bridged command-help lines repeat the tool lines they bridge and carry the same marks.

### Crewmate

1. prompt
   - Before: Use <figure data-inf-demo="/Users/person/Library/Application Support/infinitary/work/tasks/12345678/evidence/demo.mp4"><img src="/Users/person/Library/Application Support/infinitary/work/tasks/12345678/evidence/poster.png" alt="what it proves"><figcaption>action, result and any key used</figcaption></figure> with a frame from the demo as poster.
   - After: no served sentence resembles it
   - Mark: kept: the demo figure is word for word but for its folder, which `DIR` stands for: "With DIR that folder's absolute path, use <figure data-inf-demo="DIR/demo.mp4"><img src="DIR/poster.png" alt="what it proves"><figcaption>action, result and any key used</figcaption></figure>, its poster a frame of it."
2. prompt
   - Before: For audio, use <figure data-inf-sound="/Users/person/Library/Application Support/infinitary/work/tasks/12345678/evidence/narration.m4a"><figcaption>what the clip says</figcaption></figure> (M4A/MP3/WAV, max 16 MB).
   - After: For audio, use <figure data-inf-sound="DIR/narration.m4a"><figcaption>what the clip says</figcaption></figure> (M4A/MP3/WAV, max 16 MB).
   - Mark: kept: only the folder's path became `DIR`, named in the demo sentence before it.
3. prompt
   - Before: A finished run's last stderr line names its measured peak memory beside your declaration; a later declaration of the same work may use it.
   - After: no served sentence resembles it
   - Mark: moved, a true repeat: `infinitary-load-axi --help`, which the same line names, says under `run` "When the program ends, the wrapper's last line on standard error names the run's peak memory as the line measured it beside the declaration; a later declaration of the same work may use it."
4. prompt
   - Before: In the same command, register its stop with `infinitary-stops-axi add --label "<what it stops>" '<command that stops it>'`; on task close, the app runs stops newest first, then ends programs still holding your working copy or temp folder.
   - After: Before you start it, read `infinitary-stops-axi add --help`; in the same command, register its stop with `infinitary-stops-axi add --label "<what it stops>" '<command that stops it>'`.
   - Mark: moved: the first half stays with "Before you start it, read `infinitary-stops-axi add --help`" ahead of it; "On task close, the app runs stops newest first, then ends programs still holding your working copy or temp folder." is in that help.
5. prompt
   - Before: Keep disks, PID files and logs in your temp folder where allowed.
   - After: no served sentence resembles it
   - Mark: moved word for word to `infinitary-stops-axi add --help`.
6. prompt
   - Before: Before waiting on the captain, stop what rework will not need, run its stop yourself and drop it with `infinitary-stops-axi drop <id>` (the bare command lists ids).
   - After: no served sentence resembles it
   - Mark: moved word for word to `infinitary-stops-axi add --help`; `infinitary-stops-axi --help` ends with it too, as "Before waiting on the captain, stop what rework will not need: run its stop yourself, then `infinitary-stops-axi drop <id>`".
7. prompt
   - Before: A browser server saved with `infinitary-browser-axi open <url> --start` needs no registered stop.
   - After: no served sentence resembles it
   - Mark: moved word for word to `infinitary-stops-axi add --help`.
8. prompt
   - Before: The first mate coordinates it, and a file another task finds reaches you as a steer naming its verified copy in your hand-over folder.
   - After: A file another task finds reaches you as a steer naming its verified copy in your hand-over folder.
   - Mark: dropped: "The first mate coordinates it". The sentence before it still says to ask with needs_firstmate for a check on another computer.
9. tool emit_card · parts
   - Before: (project name, the plan's own when absent), kind (what it delivers: implement, fix or chore ships a change through its project's delivery; research, reproduce, retrieval or plan, a read-only plan of its own, finds something out, changes nothing and opens no pull request), when?
   - After: (project name, the plan's own when absent), kind (implement, fix or chore ships a change through its project's delivery; research, reproduce, retrieval or plan finds something out read-only and opens no pull request), when?
   - Mark: dropped: "what it delivers", "changes nothing" and "a plan of its own"; "read-only" now covers the four kinds that find something out.
10. tool emit_card · parts
   - Before: (why you recommend a careful review of it), needs: [{on: a part id, step id or task key, moment: approved (default: it needs that work's code, files or output) or merged (only when something outside its working copy must see that work merged or released), why: what must see it, required with merged}], [] when none, waits_for?: {integration, event, filter?, why: a few words read after Waiting for, such as the runtime library's 1.8.0 release}: an outside event as an Automation rule names it, such as another project's release, which the part also waits for, moment?: tag with moment_tag?: a tag name expression, such as ^v[0-9], as update_task sets them: it starts only once a tag, matching moment_tag when given, holds the work it needs merged}.
   - After: (why you recommend a careful review of it), needs: [{on: a part id, step id or task key, moment: approved (default: it needs that work's code, files or output) or merged (only when something outside its working copy must see that work merged or released), why: what must see it, required with merged}], [] when none, waits_for?: {integration, event, filter?, why: a few words read after Waiting for, such as the runtime library's 1.8.0 release}: an outside event the part also waits for, as an Automation rule names it, moment?: tag with moment_tag?: a tag name expression, such as ^v[0-9]: it starts only once a tag, matching moment_tag when given, holds the work it needs merged}.
   - Mark: dropped: "such as another project's release", an example, and "as update_task sets them", a tool the crew does not hold.
11. tool emit_card · risk
   - Before: blast (Blast radius, how much of the project it touches): low narrow: one area; medium some: a few areas; high wide: shared code or many areas.
   - After: blast (how much of the project it touches): low narrow: one area; medium some: a few areas; high wide: shared code or many areas.
   - Mark: kept: only the dimension's display name went. The key the crewmate writes, the question and the three levels are word for word.
12. tool emit_card · risk
   - Before: behavior (Behavior, what changes for a person): low nothing, or a defect corrected; medium adds something a person opts into; high changes what happens by default.
   - After: behavior (what changes for a person): low nothing, or a defect corrected; medium adds something a person opts into; high changes what happens by default.
   - Mark: kept: only the dimension's display name went. The key the crewmate writes, the question and the three levels are word for word.
13. tool emit_card · risk
   - Before: undo (Undo, how hard it is to take back): low revert and done; medium needs a step: saved data or settings moved; high hard: data rewritten, released or sent outside.
   - After: undo (how hard it is to take back): low revert and done; medium needs a step: saved data or settings moved; high hard: data rewritten, released or sent outside.
   - Mark: kept: only the dimension's display name went. The key the crewmate writes, the question and the three levels are word for word.
14. tool emit_card · risk
   - Before: evidence (Evidence, how well it was shown to work): low shown working end to end; medium tests only; high not shown.
   - After: evidence (how well it was shown to work): low shown working end to end; medium tests only; high not shown.
   - Mark: kept: only the dimension's display name went. The key the crewmate writes, the question and the three levels are word for word.
15. tool emit_card · risk
   - Before: sensitivity (Sensitivity, which sensitive areas it touches): low none; medium saved data or settings; high sign-ins, keys, payments or a release.
   - After: sensitivity (which sensitive areas it touches): low none; medium saved data or settings; high sign-ins, keys, payments or a release.
   - Mark: kept: only the dimension's display name went. The key the crewmate writes, the question and the three levels are word for word.
16. tool emit_card · risk
   - Before: novelty (Novelty, how new the code is): low edits well-trodden code; medium new code beside existing; high a new subsystem.
   - After: novelty (how new the code is): low edits well-trodden code; medium new code beside existing; high a new subsystem.
   - Mark: kept: only the dimension's display name went. The key the crewmate writes, the question and the three levels are word for word.
17. tool emit_card · risk
   - Before: deps (Dependencies, what it brings in): low none; medium updates a package; high adds a package.
   - After: deps (what it brings in): low none; medium updates a package; high adds a package.
   - Mark: kept: only the dimension's display name went. The key the crewmate writes, the question and the three levels are word for word.
18. tool prepare_change · story
   - Before: requiredActions entries follow emit_card's required_actions rules; keep crew work in afterMerge.
   - After: risk and requiredActions take emit_card's risk and required_actions shapes and rules; keep crew work in afterMerge.
   - Mark: kept, and widened to risk, whose shape a session on tools now reads in emit_card's `risk` alone.
19. tool prepare_change · story · risk
   - Before: Each why: at most 100 characters.
   - After: no served sentence resembles it
   - Mark: moved, a true repeat: emit_card's `risk` says "why: one plain line of at most 100 characters naming the concrete reason". `infinitary-change-axi prepare --help` still gives the field and its limit.
20. tool read_workflow
   - Before: Over 100 jobs are read; the answer counts omissions.
   - After: no served sentence resembles it
   - Mark: dropped, a fact the answer states itself: it opens "jobs: N shown, M left out".
21. tool read_workflow
   - Before: jobId alone reads run/version, steps and numbered log lines from 1-based offset (default 1), up to limit and 20,000 chars (nextOffset continues; lines >2,000 chars clipped; offset/limit need jobId).
   - After: jobId alone reads run/version, steps and numbered log lines from 1-based offset (default 1), up to limit and 20,000 chars (nextOffset continues; offset/limit need jobId).
   - Mark: dropped: "lines >2,000 chars clipped"; an answer with a clipped line says longLinesClipped.
22. tool download_artifact
   - Before: Saves ZIP (<=64 MiB) at .infinitary-artifacts/run-<runId>/artifact-<artifactId>.zip without overwriting.
   - After: no served sentence resembles it
   - Mark: dropped: the exact path, `.infinitary-artifacts/run-<runId>/artifact-<artifactId>.zip`, which the answer names. The size limit and never overwriting stay.
23. tool download_artifact
   - Before: On GitHub, list true lists files (filtered by files, paged by offset); files alone saves paths/folders as artifact-<artifactId>-<part>.zip (<=64 MiB packed).
   - After: On GitHub, list true lists files (filtered by files, paged by offset); files alone saves paths/folders as a ZIP (<=64 MiB packed); file alone verifies and unpacks one exact member into evidence (even >64 MiB; never combine with list/files/offset).
   - Mark: dropped: the part's exact file name, `artifact-<artifactId>-<part>.zip`, which the answer names.
24. tool download_artifact
   - Before: On GitHub, file alone verifies and unpacks one exact member into evidence (even >64 MiB; never combine with list/files/offset).
   - After: On GitHub, list true lists files (filtered by files, paged by offset); files alone saves paths/folders as a ZIP (<=64 MiB packed); file alone verifies and unpacks one exact member into evidence (even >64 MiB; never combine with list/files/offset).
   - Mark: kept: joined to the sentence before it, whose "On GitHub" covers both.

### First mate

1. prompt
   - Before: The emotes: greet - hello; celebrate - good news; ponder - thinking; confused - went wrong; fidget - idle; nod - instruction understood; salute - work sent out; tick - a change you made; tuck - something kept; aww - the captain's thanks or praise.
   - After: no served sentence resembles it
   - Mark: kept: the ten names stay. A name that says its own meaning (greet, celebrate, ponder) lost its gloss; every other gloss is the same or shorter.
2. prompt
   - Before: - What the captain types under a crewmate's card reaches that crewmate directly; you are not woken.
   - After: - What the captain types under a crewmate's card reaches that crewmate directly, to answer itself; you are not woken, and it is no request to you.
   - Mark: kept: joined with the next sentence.
3. prompt
   - Before: A reply under a crewmate's card is that crewmate's to answer, not a request to you.
   - After: no served sentence resembles it
   - Mark: kept: "to answer itself" and "it is no request to you" say it in the sentence before.
4. tool spawn_crewmate · shape
   - Before: kind: Declare kind: read-only answers use plan/retrieval/research/reproduce; changes use implement/fix/chore.
   - After: kind: Read-only answers use plan/retrieval/research/reproduce; changes use implement/fix/chore.
   - Mark: kept: "Declare kind" repeated the field's name.
5. tool move_task · stay_from
   - Before: Instead of a move, alone: keeps this task on its computer, off the moves the app makes itself for Automatic work waiting in line: the card or d: id its wake names, or report once its crewmate's report says its next steps need that computer; a move the captain asks for still goes.
   - After: The card or d: id its wake names, or report once its crewmate's report says its next steps need that computer; a move the captain asks for still goes.
   - Mark: kept: the same rule in two sentences.
6. tool move_task · stay_from
   - Before: Never keep for a computer's hours: the move card already skips it.
   - After: Never for a computer's hours: the move card skips it.
   - Mark: kept: the same rule, shorter.
7. tool create_task · doer
   - Before: firstmate assigns it to you, for work only you can do with your own tools, such as a change in the app: its start hands it to you and no crewmate starts on it.
   - After: firstmate: work only you can do with your own tools, such as a change in the app; its start hands it to you, and no crewmate starts on it.
   - Mark: kept: the same rule, shorter.
8. tool create_task · moment_tag
   - Before: Refused when it does not compile.
   - After: no served sentence resembles it
   - Mark: dropped: "Refused when it does not compile.", a fact the refusal states itself.
9. tool locate_project
   - Before: Find a named project directory on disk when not yet managed.
   - After: no served sentence resembles it
   - Mark: dropped: "when not yet managed"; the next words say it also answers a managed project, with its repo_id.
10. tool locate_project
   - Before: Up to 8 candidates, with repo_id when managed.
   - After: Find a named project's folder on disk: up to 8 candidates, with repo_id when managed.
   - Mark: kept: joined to the sentence before it.
11. tool locate_project
   - Before: With the captain's sign-in, also search up to 1,000 hosted projects, by owner/name or pasted address, each with the origin app_change project-setup kind clone takes.
   - After: With the captain's sign-in, also up to 1,000 hosted projects, by owner/name or pasted address, each with the origin app_change project-setup kind clone takes.
   - Mark: kept: only "search" went.
12. tool flag_missed_escalation · outcome_id
   - Before: The supervision_log outcome id (#N) when a specific one is meant; otherwise the task's most recent routine outcome is labelled
   - After: The supervision_log outcome id (#N) meant; omit for the task's most recent routine one
   - Mark: kept: the same rule, shorter.
13. tool correction_case · reach
   - Before: On offer, where the instruction applies, named on the card's question and its default Keep.
   - After: no served sentence resembles it
   - Mark: dropped as a repeat: "where the instruction applies, named on the card's question and its default Keep". The correction-review wake, the only turn this tool is for, says "Propose the reach by what the rule is about" and "so the card offers both Keeps".
14. tool app_state
   - Before: Bare: each area's action names; area answers them in full: schemas, current values, who may act (captainAllowed, firstmateAllowed); action answers one's schema, current value and who may act; asked: the captain asked in any form, own-words: their typed words, judgment: your own reason, each at any wake.
   - After: Bare: each area's action names; area answers them in full: schemas, current values, who may act (captainAllowed, firstmateAllowed); action answers one so; asked: the captain asked in any form, own-words: their typed words, judgment: your own reason, each at any wake.
   - Mark: kept: "answers one so" is "in full: schemas, current values, who may act", said of an area just before.
