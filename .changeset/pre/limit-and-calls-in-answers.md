---
'sf-orglens': patch
'@sf-orglens/engine': patch
---

`impact --limit <number>` lists that many results, the first by depth and then by key, and says how many it left out:
the new fields `limit` and `beyondLimit` of the answer, a reason in the first lines, and a line below the table. Such an
answer is not complete. Each listed result keeps its chain: a class, a flow or a constructor among the first is listed
with the member, the element or the initialiser whose reference it holds, also where that comes after the limit, so that
the answer can list a few more, and a component of a package stays left out as before. Each result has the new field
`viaCalls`: true where the chain the answer holds for it goes through a call of a method, or a start of a flow, before
the reference that names the component, or with `--outgoing` the result. `impact --no-calls` leaves such results out of
the text and says how many, and the JSON output keeps them. Without the options, the text is as before. Decision record
0111 has the details.
