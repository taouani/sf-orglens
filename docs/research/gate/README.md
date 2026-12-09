# Notes of the correctness gate

Notes written while the correctness gate is built ([plan](../../plans/correctness-gate.md)). Claims are marked with the
run or the check they come from, or `[unverified]`. The notes of Phase 4 are in [`../phase-4/`](../phase-4/README.md).

| Note | What it holds |
| --- | --- |
| [compare-benchmark.md](compare-benchmark.md) | The times of `orglens compare` on the two synthetic orgs of pass mark 6 of Phase 4 once an analysis keeps what it resolved (pass mark (4), work package 1, record 0151): with 1 percent of the files different, 6.25 to 6.70 seconds with `--json` in nine runs, and 10.20 to 11.28 without the change on the same machine; the database grows by about 17.5 MiB for each analysis of 110,000 files. |
