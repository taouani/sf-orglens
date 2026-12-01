# The describe helpers of NPSP and EDA

Work package 1 of the [Phase 4 plan](../../plans/phase-4.md) adds a warning where a text reaches `get` of a map that a
class keeps and fills with `Schema.getGlobalDescribe()` (record
[0112](../../adr/0112-a-name-taken-from-the-describe-a-class-keeps-is-not-followed.md)). The plan takes the 91 places of
NPSP and 46 of EDA of the search of Phase 3 as the measure: "each gets the warning, or the note says why not". This note
holds the measure. Claims are marked `[run]` where a command gave them and `[read]` where the author read the source.

## How it was taken

`[run]` `pnpm run corpora:proof missed npsp eda --all`, as in Phase 3
([public-codebases.md](../phase-3/public-codebases.md), "The search for missed names"), on the commits that
`fixtures/corpora.toml` pins, once on `main` at `beba1a0` and once with the change of record 0112, on 1 December 2026.
The search takes every word of the classes and triggers that ends like a custom name and stands outside a comment, and
counts a place as covered where a reference of Apex starts at it, where a warning stands at it, or where a warning of
its line names the word among the names it did not follow. A place of the measure is one that is not covered and stands
on a line that calls `UTIL_Describe` or `UTIL_Describe_API`, counted in the listing of every place.

The warnings of the change were counted from the issues of the analysis with a short script of the author that is not
in the repository.

## The places of the measure

| | NPSP | EDA |
| --- | --- | --- |
| Not covered on a line that calls a helper, before | 91 | 46 |
| of them covered now, by the warning | 72 | 34 |
| of them not covered now | 19 | 12 |

`[run]` Each of the 31 places that stay is the name of a field, the second argument of a helper:

| Helper method | NPSP | EDA |
| --- | --- | --- |
| `getFieldLabel` | 16 | |
| `getFieldLabelSafe` | 1 | |
| `getDefaultSelectOption` | 1 | |
| `getLightningSelectOptions` | 1 | |
| `getFieldDescribe` | | 7 |
| `getpicklistEntriesLabelToAPIMap` | | 4 |
| `getPicklistEntriesApiToLabelMap` | | 1 |

`[read]` The helpers take such a field out of maps of fields that their class keeps and fills from the describe of an
object, `fieldTokens` and `fieldDescribes` of NPSP. The object of the same call gets the warning, since the helper
takes it out of `gd`, and the warning names the object and not the field. A rule for maps of fields that a class fills
from the describe of an object would read them. The plan does not have it, and record 0112 leaves it to the maintainer.
An answer about such a field does not hold the member that calls the helper, and does not say that it may miss it.

## Everything the search counts

| | NPSP | EDA |
| --- | --- | --- |
| Words with a custom ending | 39,304 | 17,673 |
| Not covered, before | 2,842 | 455 |
| Not covered, now | 2,705 | 404 |
| of them in a class the analysis marks as a test, before and now | 1,179 and 1,167 | 354 and 322 |
| Covered now on a line that calls no helper | 65 | 17 |
| Covered before and not now | 0 | 0 |

`[run]` The 65 places of NPSP are texts handed to a method that adds the prefix of the package (24), keys or elements of
a collection (24), arguments of a call that the analysis does not read as a name (15), a text kept in a variable and a
value of a choice. The 17 of EDA are texts handed to a method that adds the prefix of the package. `[read]` Most of them
reach a helper through a constant, a variable or another method, such as `UTIL_Permissions.canRead` of NPSP and the
methods of `UTIL_Describe` of EDA that call each other, which is what the note of Phase 3 called the lower bound of the
91 and 46. They were not read one by one.

## The warnings

`[run]` The analysis of NPSP writes 506 warnings of record 0112, 261 of them with the name of the object and 108 in a
file of a test class. EDA has 279, 182 with a name and 150 in a file of a test class. All of them are of the variable
`gd` of `UTIL_Describe` (`details.keptIn` `ApexClass:util_describe#var:gd`): no warning is of another variable. The
names include texts of tests that name no object, such as `invalidobject__c`.

Each such warning ends at an object, so it bears on every answer about what refers to a component that holds an object,
not only on one about the object it names (record 0112, point 6). What that does to the length of the list of warnings
in such answers was not measured.

## Volunteers for Salesforce

`[run]` The search of Phase 3 did not take Volunteers for Salesforce, and the plan does not measure it. Its
`UTIL_Describe` keeps the map of every object in `gd` too, and the analysis writes 139 warnings of record 0112 there, 82
of them with the name of the object and 19 in a file of a test class. The same search on it, before and after: 208
places not covered and 156 now, 52 covered, none lost. The 110 places not covered that stand on a line that calls
`UTIL_Describe` are all handed to `StrTokenNSPrefix`, which adds the prefix of the package and describes nothing.

## Every codebase

`[run]` The counts of `extraction-corpora.test.ts` over the eight codebases: NPSP has 504 more `PATH_NOT_FOLLOWED`,
Volunteers for Salesforce 139 and EDA 277, and the five others none. At 2 places of NPSP and 2 of EDA a warning about
the object of a query whose text is not known stood already; the two warnings at one place are one now, with the message
of the new one and the same end, as the resolver joins any two warnings at one place. A script compared the warnings one
by one.

## Not verified

- No impact answer of NPSP or EDA was asked for this note. That an answer about an object now counts these warnings
  follows from record 0074 and its tests, not from a run.
- The places were counted by the line they stand on, as in Phase 3. A place on a line that calls a helper whose name
  reaches no helper would be counted all the same.
