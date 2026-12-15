---
'@sf-orglens/engine': patch
'sf-orglens': patch
---

Where the Dependency API refuses the query of a group of the components of a type, as a large org refused the query of
a group of its Visualforce pages with `UNKNOWN_EXCEPTION`, the group is asked for in two halves, down to the one
component the org fails on, whose rows alone are then in doubt. Before the org answered a group of the part, the group
after the first that fails and then the halves are asked, and after five groups that fail the part is given up, with
one query counted as failed. A group whose query runs out of time is not halved. Before, a group that failed was not
asked for in parts, and where it was the first of its part, it ended the asking, and no row of the type was read
(decision record 0203). A known row of a component whose group was answered now has to come again also where another
group of the part failed.
