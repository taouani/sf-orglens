# Notes of the correctness gate

Notes written while the correctness gate is built ([plan](../../plans/correctness-gate.md)). Claims are marked with the
run or the check they come from, or `[unverified]`. The notes of Phase 4 are in [`../phase-4/`](../phase-4/README.md).

| Note | What it holds |
| --- | --- |
| [compare-benchmark.md](compare-benchmark.md) | The times of `orglens compare` on the two synthetic orgs of pass mark 6 of Phase 4 once an analysis keeps what it resolved (pass mark (4), work package 1, record 0151): with 1 percent of the files different, 6.16 to 7.34 seconds with `--json` in nine runs, and 10.20 to 11.28 seconds without the change in one run of three times on the same machine; what an analysis keeps is a compressed blob of about 1 MiB for a snapshot of 110,000 files. |
