# What held a folder back

A folder repair's `in_place` facts may carry an optional `blocker` (`docs/task-record.md`, "A folder a merge left behind").
It is a digest of the branches and uncommitted edits that held the folder back, never their contents.
It lives in JSON the record already holds, so no migration adds it.
A repair dropped before it has none, so nothing compares equal to it: the next merge the folder refuses files one more repair, which carries it where the folder's state can be read.
An app start still leaves such a repair closed while origin's default branch stands where it stood.
An older build's shape schema strips `blocker` on read and files repairs as before.
The format revision stays at 1.
