---
'@sf-orglens/engine': patch
'sf-orglens': patch
---

A merge field of a Lightning email template whose first name is an object is read as a field of that object, whatever
the related record of the template is of and also where the template names none: `{{{Case.Subject}}}` reads the subject
of a case. Before, only `Recipient`, `Sender`, `Organization` and the object of the related record were known, and any
other merge field left the warning `NAME_NOT_READ` and no reference, so an answer about a field missed most Lightning
templates of a large org that show it. A merge field between two braces, `{{Case.Subject}}`, is read too. The body of an
email template of any kind refers to the asset file it names by an address, `/file-asset/Name` or
`/file-asset-public/Name`, or by `{[devName:Name]}`, as a retrieve writes the address of an image: `probable`, with the
way `address` (decision record 0229).
