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
- `drafts/`: what the model wrote, three runs for each project.
- `judged/`: the verdicts, for the draft by rules and for each run of the model.

**The drafts and verdicts of `r2-apex-2` are left out**, since some of its pages carry the first names of people. Its counts
stand in the [results](../../../../docs/research/process-draft/round-2.md).
