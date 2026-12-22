# 0227. The folders of Lightning email templates are listed under their second name

- Status: Accepted
- Date: 2026-12-22
- Decisions: none (a gap that work package 5 of the correctness gate (`docs/plans/correctness-gate.md`) found in the
  snapshots of the orgs of the maintainer, which the gate corrects because answers missed dependencies, with the
  choices the author made in building it, which the maintainer can strike)
- Changes: [0032](0032-reading-an-org.md), in one point: the type of the folders of email templates is listed under
  two names, and a folder of either is a folder of the first
- Changes: [0072](0072-a-folder-in-a-folder-comes-back-under-its-whole-path.md), in one point: the rule holds for an
  email template and its folder too
- Changes: [0115](0115-the-command-that-compares-two-snapshots.md), in one point: a component that an org listed and
  did not hand out is found under the whole path of its folders also where it is an email template or its folder

## Context

Work package 5 of the correctness gate (`docs/plans/correctness-gate.md`) holds the analysis against the orgs of the
maintainer. An answer about a field lacked email templates that the page of Salesforce names for that field. Record
[0226](0226-a-component-the-org-did-not-list-is-named.md) made an answer name such a template where the Dependency API
of Salesforce reports it. This record is about why the snapshot does not hold it.

An email template lies in a folder, and the inventory lists such a type folder by folder (record
[0032](0032-reading-an-org.md)): it asks the org for the folders, by the type `EmailFolder`, and then for the
templates of each folder and of the folder of what is in none. What Salesforce documents of the Metadata API says of
`EmailFolder` that it is for the email templates of Salesforce Classic only, and names another type,
`EmailTemplateFolder`, for the folders of Lightning email templates.

The maintainer listed both on an org with the Salesforce CLI. The forms, without a name or a count of that org:

- Asked for `EmailTemplateFolder`, the org lists many times the folders it lists for `EmailFolder`. Each has an id of
  a folder, a file below `email/` and a name of one part, with no folder around it.
- The same listing names the folder of what is in no folder, `unfiled$public`, without an id. The test org names it
  where it is asked for `EmailFolder` too: there it is a component that is listed and not handed out, a warning that
  every snapshot of the test org holds (`docs/research/phase-0/real-org.md`, run 4).
- Asked for `EmailTemplate` with one of those folders, the org lists the templates of it as it lists any, as
  `Folder/Name`, each with an id.

So the snapshots of that org never asked for most of its folders of email templates, and held none of their
templates. An org does not describe either type of folder: it says of `EmailTemplate` that it lies in folders, and the
inventory took the name of the type of its folders from a list of its own, which had the first name alone.

The Salesforce library knows the second name. Its registry holds `EmailTemplateFolder` as another name of
`EmailFolder` (`aliasFor`), and where it reads the components of an org itself, it lists every type of its registry,
so both names, asks for the templates of each folder it is given, and takes a folder of the second name for a
component of the first type.

## Decision

1. **The inventory asks for the folders of email templates under both names** (`ALSO_LISTED_AS` of
   `sources/inventory.ts`): `EmailFolder` first, then `EmailTemplateFolder`. That is one more request for an
   inventory, and one for each folder the second name gives.
2. **A folder listed under the second name is a component of the type `EmailFolder`**, as the library takes it. A
   retrieve asks for it under `EmailTemplate`, as for any folder, the library reads what comes back as an
   `EmailFolder`, and the snapshot holds it under that type. The second name is no type of the inventory, also where
   an org describes it as one, so no component is counted under two types. Only where an org describes it and describes
   neither the first name nor a type that lies in such folders is it a type as any other.
3. **Where an org lists a folder under both names, the entry of the first one is kept**, with its id and its date. The
   templates of the folder are listed once.
4. **The folder of what is in no folder is left out of the second listing.** No retrieve was seen to hand it out,
   and what lies in it is listed in any case, so the second name adds no component that is listed and not handed out.
   Where an org names it under the first name, as the test org does, that entry stays what it was. To leave it out
   there too is a change of its own, which would hold for the folders of reports as well, and is not made here.
5. **An org that says it does not know the second name has no such folder.** A refusal with the code `INVALID_TYPE`,
   with which an org says that it does not know a type or cannot use it, is no listing that failed, and leaves no
   issue: the name is the only way an org shows such folders, so an org that cannot use it has none.
6. **Any other refusal of the second name is a listing that failed.** The failure is of `EmailFolder`, says
   `Listed as EmailTemplateFolder` before what the org said, and makes the listing of `EmailTemplate` one that failed
   too, as a refusal of the first name does. Email templates are of the logic tier, so the snapshot is partial
   (record [0046](0046-complete-over-the-logic-tier.md)): the org may have more templates than it listed.
7. **An email template and its folder that come back under the whole path of their folders are the listed ones**, by the
   rule of record [0072](0072-a-folder-in-a-folder-comes-back-under-its-whole-path.md) and under its conditions, with
   what that record names as not done: of two folders of one name that come back in one retrieve neither is taken, and
   of two that come back in two retrieves a row stands for the first. A folder of Lightning email templates can lie in
   another, as a folder of reports can, and a folder of Salesforce Classic cannot. That record left email templates out,
   since an org listed no folder of them that could lie in one. Without the rule, each template in such a folder would
   be an error of the snapshot, listed and not handed out, where an org hands it out as it hands out a report.
   `orglens compare` finds a component an org listed and did not hand out under such a path too (`notHandedOut`, record
   [0115](0115-the-command-that-compares-two-snapshots.md)).

## Consequences

- A snapshot of an org with folders of Lightning email templates lists them and their templates, retrieves them and
  analyses the templates (records [0077](0077-email-templates-report-types-and-quick-actions.md) and
  [0167](0167-a-field-of-the-recipient-of-a-lightning-template.md)). The org lists each with its id, so the
  cross-check compares the rows of the Dependency API from them, and an answer holds them as results. What record
  0226 names apart is then what the org lists under neither name.
- A snapshot of such an org takes longer and holds more: the templates of every such folder are retrieved the first
  time, and taken over by a refresh after that, as the templates of the other folders are (record
  [0175](0175-a-refresh-takes-over-the-types-whose-dates-moved-in-run-60.md)). One that came back under the whole
  path of its folders is retrieved by every refresh: a refresh takes over only what the snapshot before holds under
  the name the org listed it with (`heldAsListed`). That is the safe side, and it costs time.
- Not measured: what a retrieve hands out of such a folder. The listing names the file of the folder where it names
  that of a folder of the first name, below `email/`, and the library reads a file there as an `EmailFolder` and asks
  for a folder of either name as the engine does, under `EmailTemplate`. A folder that does not come back is a
  warning, since `EmailFolder` is outside the logic tier.
- Not measured: whether an org hands out every template it lists so. One that it lists and does not hand out is an
  error of the snapshot, as for any component of the logic tier.
- Not measured: a folder of Lightning email templates inside another. The listing that was seen holds no name with a
  folder around it, as an org lists a folder of reports that lies in another. Whether an org hands such a template
  out under the whole path, as it does a report, or does not find it by the listed name, was not seen. In the first
  case the rule of point 7 takes it, with the note `RETRIEVED_UNDER_ANOTHER_NAME`. In the second it is an error of
  the snapshot, listed and not handed out, and this record is to be changed by what an org shows.
- Not measured: how a reference names a template in a folder that lies in another. An email alert and a quick action
  name a template as `Folder/Name`. Where a snapshot holds the template under the whole path, such a reference does
  not find it, and an answer about the template lacks what names it so.
- Not measured: the date of a folder that an org lists under the second name. A refresh takes a folder of email
  templates over where the org lists it with the id and the date it had (record
  [0175](0175-a-refresh-takes-over-the-types-whose-dates-moved-in-run-60.md)), since run 60 of "Live org" saw the
  date of a folder listed under the first name move. No reader reads the file of a folder.
- Not measured: two folders of one name, one of each kind. Point 3 takes a folder that both listings name for one
  folder and compares no id: the entry of the second listing is dropped. As far as is known, Salesforce gives a
  folder of email templates a name no other one has, of either kind.
- Not measured: what an org without Lightning email templates answers to the second name. Where it answers with a
  list without a folder, or with `INVALID_TYPE`, nothing changes for it. Where it refuses another way, its snapshot
  is partial, and a run of "Live org" shows which it is for the test org.
- Not measured: what the reader of email templates misses in the templates of such folders. The cross-check says it
  for a snapshot, as an error `REFERENCE_MISSED`.
- Not done: other types of folders. No second name is known for the folders of reports, dashboards and documents.
- Not verified on an org. The tests hold a mock org that lists a folder only under the second name, with the folder of
  what is in none beside it, and the snapshot of it is the snapshot of the same org with the folder under the first
  name. The fixture project holds no folder of Lightning email templates, so the test org lists none: a run of "Live
  org" shows only what the test org answers to the second name. A new snapshot of an org of the maintainer's shows the
  rest.
