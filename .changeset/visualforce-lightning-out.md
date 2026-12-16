---
'@sf-orglens/engine': patch
'sf-orglens': patch
---

A Visualforce page and a Visualforce component refer to the Aura application that `$Lightning.use` starts and to the
Lightning component that `$Lightning.createComponent` creates, by the string the call is given: `confirmed` for
`c:Name`, and `probable` where the code builds the namespace, as `namespace + ':Name'` or `'{!namespace}:Name'`. A call
that names its component in another form, as by a variable, or of a namespace that is not known, is the warning
`NAME_NOT_READ` (decision record 0209).
