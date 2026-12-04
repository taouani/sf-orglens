---
'sf-orglens': patch
'@sf-orglens/engine': patch
---

`orglens impact <component> --change delete` and `--change type:<type>` judge each result on the delete of the
component or the change of the data type of a field: Salesforce refuses the change because of it, it breaks, it still
works, or no rule says. The text lists the results by verdict and says why, and the JSON gives each result its
`verdict` and `why` and the answer its `change` and `verdicts`. A change of type of something that is no field, or to
a type that is none or that the field has, is the new error `CHANGE_INVALID` (decision record 0122).
