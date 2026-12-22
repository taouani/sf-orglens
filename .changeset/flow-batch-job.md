---
'@sf-orglens/engine': patch
'sf-orglens': patch
---

A flow that runs a batch job, with an action of the type `batchJobAction`, refers to the definition of the batch job
of its name, a component of the type `BatchProcessJobDefinition`. Before, the action gave no reference, and a pair that
the Dependency API reports from such a flow was the error `REFERENCE_MISSED` of the analysis. On the delete of the
definition the flow is `refused`, by the rule for a flow, which is not measured for this action. The definition itself
is not read (decision record 0222).
