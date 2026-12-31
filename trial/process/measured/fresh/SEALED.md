# The two fresh projects: what was sealed, and how they were chosen

A separate agent chose the two projects, wrote their keys and sealed both on 30 December 2026 at 22:23 UTC, before any
rule of the finder was changed for round 1 of the [process draft](../../../../docs/plans/process-draft.md). The author
of the finder opened them on 31 December 2026, once round 1 was measured and closed. The files here are byte for
byte the sealed ones (SHA-256):

```
2f6153dd576b81611f54d0a628c57ea6976697720364e1aa37b8054e1ed57214  keys/flows.yaml
3a4d5abed24292b05e7376bfa4a07af895bf677d9b15d9840bb49ce387d2f80e  keys/apex.yaml
4d615bf9de9ca6f9c90db151df27b77573fbfe4e7bb395195c500426f2598d1b  notes.md
```

The verdicts were written on 31 December 2026 at 00:10 UTC, before any mark was counted:

```
e952d3e10930504e46e75e390b270554307c0bcf3b351373cc9cdd35cf917245  judged/judged-flows.csv
3970bd1df487bbd0ef987b96206717bee187f93d92e3707da5b8246503c6591a  judged/judged-lifecycles.csv
```

## The rule of the choice

1. The search of GitHub gave 3,216 public repositories that no earlier part of the trial had used. A script counted the
   files of 3,129 of them.
2. A candidate had to be an app for a business with a free licence, and its documentation had to let at least five
   processes be read. For the kind "flows" it had to have at least 8 active flows, 2 of them with screens, and more flows
   than classes. For the kind "Apex" it had to have 20 to 250 classes, a page, a component or a trigger, and fewer flows
   than a quarter of its classes. Classes that are tests do not count. Demos, workshops, course work, libraries and tools
   for administrators were left out.
3. The candidates of each kind, ten and seventeen, were put in the order of the SHA-256 of `owner/name` in small
   letters. The verdict on each was fixed before the sums were computed.
4. The first one that could be measured was taken. For Apex it was the first of the list. For flows it was the second.
   The first one was put aside when the order was known, since a closer look found its documentation too thin for five
   processes. The rule had foreseen that case.

| Kind  | Project                                                                                         | What it is for                                                    |
| ----- | ----------------------------------------------------------------------------------------------- | ----------------------------------------------------------------- |
| Flows | [navikt/crm-ips](https://github.com/navikt/crm-ips)                                             | Follow-up of people on their way to a job or an education         |
| Apex  | [SFDO-Community/TractionThrive-archived-](https://github.com/SFDO-Community/TractionThrive-archived-) | Staff, equipment, supplies and patients of hospitals in a pandemic |

`projects.toml` pins both. The full record of the choice, with every candidate, was sealed too (`choice.md`, SHA-256
`47fbe814574fbe404b9318f06a878a8a8d05e8553e848647cf1f931a0bcb57db`). It stays outside this repository, since it passes
judgement on repositories of private persons by their account names.
