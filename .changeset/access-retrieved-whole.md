---
'@sf-orglens/engine': patch
'sf-orglens': patch
---

A snapshot of an org retrieves its profiles, permission sets, permission set groups and muting permission sets again
after the chunks, in a retrieve of their own with every class, page, object, application, custom permission, tab,
flow, page layout and record type the chunks brought, and the definition of each flow, without which a profile came
back from a test org with no entry for a flow (decision record 0128), so that each holds every access setting and an answer holds
every grant. What comes back of the four types replaces what the chunks held, also for one whose chunk failed. A
retrieve that fails is tried again in two halves. The note `ACCESS_RETRIEVED` says what was asked for and how long it
took, and the warning `ACCESS_INCOMPLETE` now names only the components that did not come back. `snapshot` says on the
standard error stream when it makes this retrieve. Decision record 0126 has the details.
