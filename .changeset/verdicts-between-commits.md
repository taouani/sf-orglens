---
'sf-orglens': patch
'@sf-orglens/engine': patch
---

`orglens impact --base --head` judges a removed component on its delete, and a field whose data type changed on that
change, as `--change` does for one component: the text, the JSON and the Markdown give the verdicts, and
`counts.verdicts` adds them up. `--fail-on refused`, `breaks` or `unknown` ends `orglens impact` with the exit code `3`
where a result has that verdict or a stronger one, with `--change` or between two commits (decision record 0123).
