# Rarely used field shapes move to the guides read before their work

The prompt-budget check on main failed with the first mate's text 207 real tokens over its budget (29,511 against 29,304) and 104 over its window budget (21,924 against 21,820, characters / 4).
This trim leaves it at 29,048 and 21,658.
The crewmates' text was within its budget and is not touched.

What changed for the first mate:

- `create_task`'s `placement_requirements` is served as an open object that names the task-settings guide, which now spells its fields: systems, chips, exact programs and a profile. `spawn_crewmate` and `update_task` already pointed at `create_task`'s.
- `update_task`'s `revise_required_action` is served as an open object that names the required-actions guide, which now spells what a correction takes and says where a card read lists it.
- `move_task`'s `from_card` and `keep` are served bare. The task-settings guide, read before any move, says what each takes.
- `create_task`'s `constraints` serves `kind` as text, since it already said "As spawn_crewmate's constraints.", where each kind is listed.

The host checks each opened field itself and refuses a wrong shape by name with nothing written: `placementAsk` for both tools that file new work, `revisionAskSchema` for a correction, and `parseSpawnIntent` for a constraint kind.
`spawn_crewmate` already served `placement_requirements` open with no check behind it, so a misspelled need was saved as asked and ignored; it is now refused as `create_task`'s is.
A correction's patch naming a field no correction changes, such as its target, is now refused by name rather than ignored.

Homes: the task-settings and required-actions guides; `spawn_crewmate`'s `constraints` for the kinds.
`tests/firstmate-ledger/shapes-to-guides.ts` holds each one.

## Marked list (`node scripts/served-sentences.ts`)

1. `move_task` · `from_card`, "Card id whose captain choice asked this move": moved to the task-settings guide, "from_card: card id whose captain choice asked this move."
2. `move_task` · `keep`, "Ignored files or folders to move too, by working-copy path, as the captain or its crewmate named them": moved to the task-settings guide, "keep: ignored files or folders to move too, by working-copy path, as the captain or its crewmate named them."
3. `create_task` · `placement_requirements`, "Declare systems, chips, exact programs and admission profile.": kept, with "as the task-settings guide spells them" added.
4. `update_task` · `revise_required_action`, "Correct a required action's verified-wrong words; it reopens nothing.": kept, with "as the required-actions guide spells it" added.
5. `create_task`'s call template, `--constraints-json <{kind: 'read-only'|'operation'|'tests-required'|'no-new-deps'|'minimal-diff'|'free'; text?: string}[]>`: moved, a repeat of `spawn_crewmate`'s call template, which still lists the six kinds; `create_task`'s reads `{kind: string; text?: string}[]`.

Shapes the script does not list, since a field's names and allowed values are no sentences:

- `placement_requirements`'s `systems`, `chips`, `tools` and `profile` with their values: moved to the task-settings guide. The sizes of its lists and the characters a program name may hold are no longer served; a refusal names them, and a list from the guide's own values cannot pass them.
- `revise_required_action`'s `source`, `action_id`, `expected_generation`, `patch`, `reason`, `operation_id` and `same_action`: moved to the required-actions guide.
- `create_task`'s six constraint kinds: kept on `spawn_crewmate`'s `constraints`.

Dropped: none.
