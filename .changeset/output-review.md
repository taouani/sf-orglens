---
'sf-orglens': patch
---

The schema of the JSON output and `docs/cli.md` say what may change once `0.1.0` freezes the output (decision record
0190). A text for a person can change its wording: `message` and `hint` of an error, `message` of an issue and of a
warning, `why` of a result of `impact`, `note` of a type of the coverage and `summary` of a check of `doctor`. A field of
`details` is part of the contract where `docs/cli.md` names it. Values of a field named `kind`, `origin`, `resolution`,
`via` or `reason` can be added, as those of a `state` or a `status`. The schema no longer allows the origins
`symboltable` and `dependency-api` and the resolution `dynamic`, which no version writes, `running` and `failed` for the
latest snapshot of a source in `status`, or `resolved` for an entry of `unresolved` of an answer of `impact`. It
describes `note` of a type of the coverage and names the checks of `doctor`, and `docs/cli.md` names the reason
`WORK_FOLDER_CHANGED` of `WORKSPACE_IO`. No output changes.
