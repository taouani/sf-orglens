# Phase 3 research notes

Notes written while Phase 3 is built. Claims are marked with the run or the check they come from, or
`[unverified]`. The notes of Phase 2 are in [`../phase-2/`](../phase-2/README.md).

| Note | What it holds |
| --- | --- |
| [real-org.md](real-org.md) | What run 31 against the test org showed with the fixture project of Phase 3: Salesforce accepted all 148 components at the first deploy, which pairs of the entries of Phase 3 the Dependency API reports from Apex, Lightning web components, an Aura component, pages and a named credential, what it reports that the key does not hold, and that a snapshot holds the standard fields of `Account` and `Contact` but no child relationship of a standard lookup. |
| [impact-times.md](impact-times.md) | The impact times of the synthetic org on 1 December 2026, with Apex in the answers, against the close of Phase 2: each method found brings its class, 3,011 more results at factor 1 and 6,020 at factor 2, and the times grew by about as much, but for two medians at factor 2 that grew more. Every first call and median is under 4 seconds at factor 2. |
| [public-codebases.md](public-codebases.md) | What the analysis of Phase 3 reports for the Apex, the components, the pages and the Apex actions of flows of the eight public codebases, held against their source on 1 December 2026 (work package 9): every class and trigger read without an error, a sample of 400 references read by hand with none wrong, a search for missed names over NPSP and EDA with one cause corrected and one left (describe helpers), the calls against `apex-ls` (751 of 766), and the time and memory of the commands on NPSP, EDA and a made-up source of 1.6 million lines. |
| [reference-sample.tsv](reference-sample.tsv) | The sample of 400 references of that note, as paths, places, keys and the commit of each codebase, with the verdict of each. `extraction-corpora-sample.test.ts` holds it against the analysis. |
| [since-the-draw.tsv](since-the-draw.tsv) | The references of Phase 3 that later work added or took away, where they are too many to list in `extraction-corpora-sample.test.ts`, by the decision record that moved them, each read by hand. The test holds the draw of the sample against them (decision record 0219). |

The notes are kept as written and are not updated when later work supersedes them. The phase plan and the decision
records are the current truth.
