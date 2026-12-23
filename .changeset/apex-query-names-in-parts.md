---
'@sf-orglens/engine': patch
'sf-orglens': patch
---

Where one method of Apex writes a part of a query and a call of it gives the rest, every name is now found. A field of
which the method writes the first characters and the call the others was left out without a word, and so were a field
behind a relationship that the call names, as in `'SELECT ' + p + '.Name FROM Contact'`, and what a query names that is
no query without what the call gives (decision record 0234).
