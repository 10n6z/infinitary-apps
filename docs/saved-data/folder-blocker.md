# What held a folder back

A folder repair's `in_place` facts may carry an optional `blocker` (`docs/task-record.md`, "A folder a merge left behind").
It is a digest of the branch and uncommitted edits that held the folder back.
It lives in JSON the record already holds, so no migration adds it.
A repair dropped before it has none, so the next refusal files one more repair, which carries it.
An older build's shape schema strips `blocker` on read and files repairs as before.
The format revision stays at 1.
