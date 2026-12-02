---
'sf-orglens': patch
'@sf-orglens/engine': patch
---

`orglens compare <first> [second]` holds a snapshot of one source against a snapshot of another, or of the same
source, and says which components the second adds, removes and changes: by what their files mean, without what
Salesforce writes into a file where the file gives nothing, and by the references the analyses found. A side is a
source, or `source@<number>` for one of its snapshots. A source named alone is held against the org or sandbox it
`tracks`, or the org it is a sandbox of. A component that one side holds and the other did not read, such as one the
org listed and did not hand out, is listed apart and not compared. The command ends with `0` whether or not the two
differ, and with `5` where the comparison may miss something. The engine has the new method `Workspace.compare`.
Decision records 0103, 0114 and 0115 have the details.
