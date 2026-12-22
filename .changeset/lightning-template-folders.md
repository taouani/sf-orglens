---
'@sf-orglens/engine': patch
'sf-orglens': patch
---

A snapshot of an org now asks for the folders of email templates under two names, `EmailFolder` and
`EmailTemplateFolder`. An org lists the folders of Lightning email templates only under the second, so a snapshot held
none of the templates of such a folder, and an answer missed what they refer to. A folder of either name is counted as
an `EmailFolder`, and an org that refuses the second name has a listing of email templates that failed. A snapshot of
an org with such folders holds more templates than before and takes longer the first time (decision record 0227).
