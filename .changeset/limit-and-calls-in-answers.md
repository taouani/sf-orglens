---
'sf-orglens': patch
'@sf-orglens/engine': patch
---

`impact --limit <number>` lists at most that many results, the first by depth and then by key, and says how many it
left out: the new fields `limit` and `beyondLimit` of the answer, a reason in the first lines, and a line below the
table. Such an answer is not complete, and every chain of a listed result is listed. Each result has the new field
`viaCalls`: true where only calls lead to it, so that it does not name the component and calls a method, or starts a
flow, that does. `impact --no-calls` leaves such results out of the text and says how many, and the JSON output keeps
them. Without the options, the text is as before. Decision record 0111 has the details.
