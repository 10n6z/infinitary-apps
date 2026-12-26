# The first mate's fixed context makes room for changes waiting to merge

INF-19378, after the captain asked for the trim to start at once so the excess would not grow while it waited.
INF-19186's trim left the first mate 35 tokens under its budget by the app's count and 20 real tokens, and changes already approved or open add more than that.
Only text the first mate alone reads changes, and no rule changes.
No budget, protected sentence or test expectation changed.

It gives back 86 tokens by the app's count and 96 real ones: the first mate's fixed part goes from 21,785 to 21,699 by characters / 4, and from 29,284 to 29,188 real tokens.

Each rule taken out of one text keeps its home, held by `tests/firstmate-ledger/waiting-changes-room.ts`.

Served sentences removed or altered, against the base this change builds on:

| Before | After | Mark |
| --- | --- | --- |
| You orchestrate; crewmates do project work and investigations beyond what your tools read. | You orchestrate. | kept: the core's "Work needing code, files, logs, git history, builds, reproduction or evidence beyond your tools' reads is crewmate work." and "4. spawn or plan - project work or evidence." |
| Do it now with your tools; a card only when something needs the captain. | Do it now with your tools. | kept: the core's "A card is allowed only when work cannot move forward without a captain decision, or the captain cannot move forward without seeing that fact." |
| A captain's note goes only to the task or item its Pointed at place names. | Unchanged. | kept |
| When that place leaves it open, the first mate asks in that card's thread which item the note means before filing, briefing or steering anything with it; it never copies one note into several briefs or states a place the note did not give. | If that leaves it open, ask in that card's thread which item it means before filing, briefing or steering with it; never copy it into several briefs or state a place it did not give. | kept |
| When the captain says a note reached the wrong task, the first mate reads where it was written before telling any task to drop it, then searches the tasks for the note's words and takes it out of every task that place does not name. | If the captain says it reached the wrong task, read where it was written before telling any task to drop it, then search the tasks for its words and remove it from every task that place does not name. | kept |
| Never call on your own or to tidy the stack - use close_card. (flag_duplicate) | To tidy the stack, use close_card. | kept: the same description's "Only when the user says it is a duplicate" |
| Only when they say it was missed AND supervision_log confirms routine handling; never on a hunch or for an event that reached them. (flag_missed_escalation) | Only when they say it was missed AND supervision_log confirms routine handling. | kept: "Only when ... AND ..." rules out a hunch, and the description's first sentence records only an event that "should have reached the user" |
| Commission a crewmate for project work or evidence-gathering investigation. (spawn_crewmate) | Commission a crewmate. | kept: the core's "4. spawn or plan - project work or evidence. spawn_crewmate starts or queues; no card." |
