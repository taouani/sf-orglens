---
'@sf-orglens/engine': patch
'sf-orglens': patch
---

A snapshot of an org now asks for the folders of email templates under two names, `EmailFolder` and
`EmailTemplateFolder`. An org lists the folders of Lightning email templates only under the second, so a snapshot held
none of the templates of such a folder, and an answer missed what they refer to. A folder of either name is counted as
an `EmailFolder`. An org that answers `INVALID_TYPE` to the second name has no such folder, and any other refusal of it
is a listing of email templates that failed. An email template and its folder that come back under the whole path of
their folders are the listed ones, as a report is, also for `orglens compare`. A snapshot of an org with such folders
holds more templates than before, and every snapshot of it, a refresh too, asks the org once more for each such folder
(decision record 0227).
