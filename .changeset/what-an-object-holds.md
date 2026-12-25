---
'@sf-orglens/engine': patch
'sf-orglens': patch
---

`orglens show` has a view of its own for objects and what belongs to them. An object is shown with its settings, its
fields with their types, its record types, validation rules, field sets, list views and other parts, and a custom
metadata type with its records. A field is shown with every attribute its file gives and the values of its picklist, also
those of a global value set, a validation rule with its condition and message, a record type with its picklist values, a
field set with its fields in order, and a record of a custom metadata type with the value of each field. A standard field
without a file is shown with the type and the objects that the org gave when it described the object, or for a repository
from the list of standard fields OrgLens ships, and `from` says which. The answer has a new value `inSnapshot`, which is
false for an object or a field that only such a description knows. `notShown` has the new reason `values-not-known`, for a
picklist whose values OrgLens does not know (decision record 0243).

The issue `KEY_COLLISION` now says which of the two names is kept, and its details name the file that is not read.
