---
'@sf-orglens/engine': patch
'sf-orglens': patch
---

The analysis of Apex reads a class or a trigger that writes `boolean.valueOf(...)` in small letters, a search with
`WITH USER_MODE` or `WITH SYSTEM_MODE`, or the target of an assignment in brackets, such as `(count) = 0;`. The parser
does not read these forms, and such a class was the error `APEX_MALFORMED`. The reader now repairs them where the
parser fails, without moving a character, and parses the text again. A search keeps its mode, and what it reads runs
as the mode says, as with a query (decision record 0139).
