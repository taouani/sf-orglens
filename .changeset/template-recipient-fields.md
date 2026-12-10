---
'@sf-orglens/engine': patch
'sf-orglens': patch
---

A Lightning email template that names a field of its recipient, `{{{Recipient.Field}}}`, now reads that field on each
of a contact, a lead and a user that a file of the snapshot or the description of the org defines it on, `possible`.
Before, the field was not followed, with the warning `PATH_NOT_FOLLOWED`, which stays where none of the three defines
it and for a path through a relationship of the recipient. A snapshot of an org whose Dependency API reports such a
pair has no `REFERENCE_MISSED` for it any more (decision record 0167).
