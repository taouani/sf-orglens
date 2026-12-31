# The four new projects of round 2: what was sealed, and how they were chosen

Two agents, one for each kind, chose the projects, wrote the keys and sealed them on 31 December 2026 by 02:02 UTC, before
any code was changed for round 2 of the [process draft](../../../../docs/plans/process-draft.md). The author of the finder
opened them the same day, once the marks were counted. The keys are byte for byte the sealed ones, and the plan has held
their SHA-256 since before the measured runs.

## The rule of the choice

Each agent went down the order of candidates that was sealed in round 1 ([rule](../fresh/SEALED.md)) and took the next
two projects of its kind that could be measured, each from another owner. Projects and owners of round 1 were left out.

| Id           | Project                                                                                 | What it is for                                              | Processes |
| ------------ | --------------------------------------------------------------------------------------- | ----------------------------------------------------------- | --------- |
| `r2-flows-1` | [SalesforceLabs/AIGovAppRepo](https://github.com/SalesforceLabs/AIGovAppRepo)           | Deciding on models of artificial intelligence and their use | 9         |
| `r2-flows-2` | [bcgov/hlth-ivf](https://github.com/bcgov/hlth-ivf)                                     | Public funding of a medical treatment                       | 7         |
| `r2-apex-1`  | [haribaskarvr/SignZero](https://github.com/haribaskarvr/SignZero)                       | Signing documents                                           | 5         |
| `r2-apex-2`  | [milindhg/RestaurantManagement](https://github.com/milindhg/RestaurantManagement)       | Running a chain of restaurants                              | 8         |

For flows, six candidates were passed over: one is the project of round 1 and one was put aside there, two belonged to
owners that the trial had used before, and two to the owner of the first one taken. For Apex, one candidate was passed over because its
documentation gives only three processes, one is the project of round 1, and two belonged to an owner already taken.

## What is here

- `keys/`: the four keys.
- `projects.toml`: the projects at their commits.
- `brief-of-the-model.md` and `brief-of-the-judge.md`: what the runs of the model and the judges were told. Only the paths
  of the folders were made shorter afterwards.
- `brief-of-the-model-large-org.md`: the same for one draft of a large org, which nobody can read as a whole. It was written
  after the marks were counted.
- `drafts/`: what the model wrote, three runs for each project.
- `judged/`: the verdicts, for the draft by rules and for each run of the model.

**The drafts and verdicts of `r2-apex-2` are left out**, since some of its pages carry the first names of people. So the
marks of Apex can't be counted again from this repository. These are the counts of that project:

| Draft       | Entries | A, not recognised | A, processes | B      | C      | Whole draft, not recognised | Main record |
| ----------- | ------- | ----------------- | ------------ | ------ | ------ | --------------------------- | ----------- |
| Rules       | 34      | 1 of 22           | 4 of 8       | 6 of 8 | None   | 8 of 34                     | 17 of 26    |
| Model, 1    | 12      | 0 of 10           | 7 of 8       | 8 of 8 | 7 of 8 | 0 of 12                     | 8 of 12     |
| Model, 2    | 10      | 0 of 9            | 7 of 8       | 8 of 8 | 7 of 8 | 0 of 10                     | 8 of 10     |
| Model, 3    | 9       | 0 of 9            | 7 of 8       | 7 of 8 | 7 of 8 | 0 of 9                      | 7 of 9      |
