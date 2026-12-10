# Notes of the correctness gate

Notes written while the correctness gate is built ([plan](../../plans/correctness-gate.md)). Claims are marked with the
run or the check they come from, `[my reading]` where it does not say it alone, or `[unverified]`. The notes of Phase 4
are in [`../phase-4/`](../phase-4/README.md).

| Note | What it holds |
| --- | --- |
| [compare-benchmark.md](compare-benchmark.md) | The times of `orglens compare` on the two synthetic orgs of pass mark 6 of Phase 4 once an analysis keeps what it resolved (pass mark (4), work package 1, record 0151): with 1 percent of the files different, 6.16 to 7.34 seconds with `--json` in nine runs, and 10.20 to 11.28 seconds without the change in one run of three times on the same machine; what an analysis keeps is a compressed blob of about 1 MiB for a snapshot of 110,000 files. |
| [test-org.md](test-org.md) | What the runs of "Live org" showed of the changes of the gate. Run 48 (`deploy and read`): the three components of work package 2 deploy, the fixture project is whole in the org, and the cross-check missed 0 of 346 pairs; the test org reports both pairs of the trigger of record 0155 and both pairs of the methods of record 0136, and not the write by DML of record 0157. Run 49 (`chunks`): 52 translations differ for the chunks alone, and 1 component of another type differs with the same chunks. |
| [removed-members.md](removed-members.md) | The verdicts of the last 20 commits of nebula-logger once a member a class loses is traced into the second commit (pass mark (5), work package 1, record 0153): all 5,539 are `reached`, where the code before gave 40 `refused`, in the same five commits as the note of Phase 4; a first run without reading the text of the second commit for a removed property gave 147 `unknown` in one commit; nothing else of either codebase moved. |
