---
'@sf-orglens/engine': patch
'sf-orglens': patch
---

Where one method of Apex writes a part of a query and a call of it gives the rest, the call now names everything that
the method does not name itself. A field of which the method writes the first characters and the call the others was
left out without a word, and so were a field behind a relationship that the call names, as in
`'SELECT ' + p + '.Name FROM Contact'`, what a query names that is no query without what the call gives, and a field
that a call gives as a part of what `String.join` puts between two items (decision record 0234).
