---
'@sf-orglens/engine': patch
'sf-orglens': patch
---

Two components that come back under names that differ only in case, such as an Aura bundle of the org's own and one of
a package, are no longer asked for in one retrieve, where Salesforce hands out the files of only one of them. The
component of the package is held under the name the org lists it with, as for names that are the same. An object, a
flow and a name with a dot or a slash, which are not held so, are still asked for together (decision record 0142).
