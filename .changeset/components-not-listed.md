---
'@sf-orglens/engine': patch
'sf-orglens': patch
---

An answer of `orglens impact` about what refers to a component now names the components that the org did not list and
that the Dependency API of Salesforce reports to refer to a component of the answer, such as an email template of a
folder the listing of the org does not go through. The snapshot does not hold such a component, so it is no result: it
is named apart, in `notCovered.notListed`, the answer says that it may miss something, and the command ends with `5`.
Where the reading of the API does not show that it read every row of such components of a type, the answer names the
type in `notCovered.notListedCutOff`. The cross-check counts such components per type (`notListed` and `fromNotListed`
of the comparison of `coverage`), and each pair is a warning `NOT_LISTED` of the analysis. `orglens analyse` makes them
for a snapshot that is there, without the org (decision record 0226).
