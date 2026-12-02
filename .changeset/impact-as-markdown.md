---
'sf-orglens': patch
---

`orglens impact --base --head --markdown <file>` writes the answer about the changes between two commits also into a
file, as Markdown for a comment on a pull request: a table of the changes, and for each answer what the text says of it,
such as why it is not complete, and its first 20 results, in at most 60,000 characters. `docs/ci.md` has a workflow of
GitHub Actions that posts it on each pull request, with no secret and no org. Decision record 0121 has the details.
