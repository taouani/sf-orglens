# real-org, with the fixture project of Phase 4

What the runs against the test org showed after the fixture project grew from 148 to 157 components with the
profile, the permission sets, the group and the muting permission set of Phase 4, recorded on 2 and 3 December 2026.
Nine runs of the workflow "Live org" (`.github/workflows/live-org.yml`) are used, all started by the maintainer on
`main`:

- run 38, with the steps "deploy and read", at the commit of pull request 143;
- run 39, with the steps "deploy, read, access, dates and validate", at the commit of pull request 146. The job took
  10 minutes.
- run 40, with the step "read", at the commit of pull request 154, the first run with the comparison of work package
  3 (section 8);
- run 41, with the step "read", at the commit of pull request 155, which changed the comparison after run 40 (section
  9);
- run 42, with the step "read", at the commit of pull request 157, which gave the fixture profile the user permissions
  of run 41 (section 10);
- run 43, with the step "read", at the commit of pull request 166, the first run with the retrieve of the access
  components of work package 6 (section 11);
- run 44, with the step "read", at the commit of pull request 167, which asks for the definitions of the flows in that
  retrieve (section 12);
- run 45, with the steps "read and refresh", at the commit of pull request 178, the first run with the refresh of work
  package 8 (section 13);
- run 46, with the step "refresh", at the commit of pull request 180, which holds pull request 179, which changed the
  refresh after run 45 (section 14).

Their logs are public. Every number of the org here is taken from those logs, and the numbers of the project from its
files. Nothing was read from the org in another way, and no file of the org was kept. The note of Phase 3,
[`../phase-3/real-org.md`](../phase-3/real-org.md), describes the org and the steps "deploy" and "read". This note says
what is new: the three steps of work package 2 that answer Q4, Q5 and Q6 of the plan (decision records 0105, 0106 and
0107), sections 8 to 10 the comparison of work package 3, sections 11 and 12 the retrieve of the access components of
work package 6, and sections 13 and 14 the refresh of work package 8. Each claim is marked with the run that shows it, such as
`[run 38]`, or with `[my reading]` where it rests on my reading of the code or the files, or with `[unverified]`.

In short:

- **Salesforce accepted the deploy of all 157 components at the first attempt**, with no error `[run 38]`. The
  profile was created, and the analysis of the snapshot misses no pair of the Dependency API: 342 pairs compared, 0
  missed `[run 38]` `[run 39]`.
- **The retrieve of record 0105 gives every access component of the fixture project whole**: every profile,
  permission set, group and muting permission set of the org, with every component they can give access to, 567
  members of 12 types in one retrieve of 45.5 seconds, 595 files and 11.3 MB unzipped `[run 39]`.
- **A profile retrieved alone holds none of its permissions on components**, only its user permissions, as the
  documentation says. A permission set, a group and a muting permission set retrieved alone are whole `[run 39]`.
- **No row of the Dependency API has an end of the four access types** (0 of 669 rows) `[run 39]`. Nothing in the org
  can cross-check what the analysis reads of access.
- **The date of change moves with each deploy that changes an Apex class, a field of a custom object, a field of a
  standard object, a validation rule and one file of a Lightning web component** `[run 39]`. Salesforce said that
  each deploy changed each of the five. The date of the object `Invoice__c` did not move when its field and its rule
  changed. The org gives `Account` no date.
- **Of the 33 validations of the history, 23 ended as the key says** `[run 39]`. Four more were refused as the key
  says, with problems whose names the log does not show. Six did not end as the key says. Five of those show that two
  rules of the key were wrong: in a check-only validation, Salesforce takes the delete of an action that a workflow
  rule runs, and of a permission set or a muting permission set that a group holds. The key is corrected: six
  verdicts are `reached` now, where they were `refused` (section 5).
- **The Metadata API refused to delete a record type and a flow with an active version**, with words that name
  nothing that refers to them `[run 39]`. I read that it refuses those deletes for reasons of its own `[my reading]`,
  so those two validations say nothing of what refers to them.
- **The test org held against the fixture project, component by component, meets pass mark 2** `[run 42]`: every
  component of the project is the same, or the same but for defaults, except the user of the outbound message. Run 40
  found 19 components that differed, which record 0117 answered, and run 41 one, a profile, whose five user permissions
  the fixture holds now (sections 8 to 10).
- **The retrieve of the access components brings all 77 of the test org back** `[run 43]`, and the permission sets of
  the fixture project hold every grant of their files, which meets the second half of pass mark 5. The profile of the
  project lost the 8 entries for flows its chunk had given it, of which those for the 7 flows of the project gave
  nothing. The retrieve held the flows without their definitions. Record 0128 asks for those too, and with them the
  profile got its 8 entries back, and nothing else of the files, the components, the cross-check or the descriptions
  moved `[run 44]`, which I read as the effect of the definitions `[my reading]` (sections 11 and 12).
- **A refresh of the test org held each of the five changes, and its analysis found as many components and
  references as that of a whole snapshot, but 4 components outside the fixture project differed** `[run 45]`: a
  translation of an object, the translations, and two settings of the profiles, which the org had not changed in what
  they mean. Its chunks were planned without what it took over, and so started elsewhere, which I read as the cause of
  at least the translations `[my reading]`. A refresh now plans the chunks of a whole snapshot and leaves out of them
  what it takes over. The refresh took 294.5 seconds, the whole snapshot 204.4 (section 13).
- **With the chunks of a whole snapshot, the refresh of the test org held what the whole snapshot held** `[run 46]`:
  the five changes, the 30 classes and bundles it took over, 5,174 files, 5,315 components and 32,439 references. None
  of the 4 components of run 45 differed. One file differed, of a component outside the fixture project that the org
  handed out otherwise in the first and the whole snapshot as well, as in run 45. I read pass mark 4 as met `[my
  reading]`. The refresh took 217.1 seconds, the whole snapshot 198.1 (section 14).

## Conditions

- The same org as in the notes before: one Developer Edition org, API version 68.0. No other edition, no sandbox, no
  org with person accounts and no org with a namespace of its own was measured.
- Run 38 deployed the fixture project of key v4 for the first time and read the org once. Run 39 deployed the same
  project again and ran the five steps in the order of the workflow, each after the one before it had succeeded.
- The step "dates" changed five components of the fixture project in the org for about 20 seconds and sent them back
  (section 4). The step "validate" made nothing: each of its 33 deploys was check-only.

## 1. The deploy

Run 38 deployed the project of key v4 in 53 seconds. Salesforce counted 157 components and found no error: 9 are new
in the org, 30 were changed and 118 were as they were `[run 38]`. The 9 new ones are the components Phase 4 added: the
profile, the two permission sets, the group, the muting permission set, the tab, the application and two classes
`[my reading]`.

Run 39 deployed the same files again, 57 seconds. Salesforce counted 157 components with no error. It said that 0 are
new, **31 were changed and 126 were as they were** `[run 39]`. No file of the project changed between the two runs
`[my reading of the history of the repository]`. Salesforce still counts 31 components as changed when it is sent
the same files again. The log does not say which ones. Flows are probably among them: the org held 5 versions of
flows more after this deploy than after the one of run 38 (section 2) `[my reading]`. Whether the dates of change of
the 31 move with such a deploy was not measured. Section 6 says what that means for a refresh.

## 2. The read step

Both runs read the org as before. The snapshot is `partial` for the same reason as in the runs before them: 6
components that are not of the fixture project did not come back (2 fields, 2 objects and 2 record types of the tier).
The fixture project is whole in it: 157 components listed, 157 retrieved, 188 files `[run 38]` `[run 39]`.

The cross-check `[run 38]` `[run 39]`:

- Run 38 read 613 rows of the Dependency API, run 39 read 669, each whole.
- Rows from a version of a flow that the snapshot does not hold, which are not compared: 164 in run 38, 220 in run 39.
  The org had 13 versions of flows that are neither active nor the latest in run 38, and 18 in run 39, all of the
  same 5 flows. The 56 more rows are those of the 5 more versions, which the deploy of run 39 and the draft the read
  step sends made between the two reads `[my reading]`.
- In both runs, 343 rows compared, which are 342 pairs.
- The analysis has 331 of them, has 6 as a reference to a part of the object Salesforce names, does not read 3 that an
  expression of a page or an Aura component names, and gives nothing on purpose for 2 to a type of Apex that holds no
  metadata, which is `AggregateResult` (decision record 0110).
- **0 missed** in both runs.

The new components of Phase 4 add no row: no row has an end of one of the four access types (section 3).

What the org rewrites in the files of the project `[run 39]`: 60 of the 188 files come back the same byte for byte,
and 128 differ. The log names 80 of them, as in the runs before, and what the other 48 differ in it does not say. Of
those it names, the 30 classes, 9 files of components and the body of the email template differ only by white space
at the end of a line or of the file, and the objects, fields, flows and records of custom metadata by the elements the
notes of Phase 2 and Phase 3 list. One file is new against them: the custom application comes back with the elements
`isNavAutoTempTabsDisabled`, `isNavPersonalizationDisabled`, `isNavTabPersistenceDisabled` and
`isOmniPinnedViewEnabled`, which its file does not have. The log names elements and never their values. Decision
record 0113 builds the table of defaults on these notes, and the step "read" now says how the files differ in what
they mean.

## 3. How the org hands out access (Q4, record 0105)

The step "access" lists the four access types, makes two retrieves, and compares what comes back with the files of the
repository.

What the org lists `[run 39]`: 45 profiles, 8 permission sets, 23 permission set groups and 1 muting permission set.
Of what they can give access to, it lists 399 objects, 34 Apex classes, 2 pages, 6 tabs, 34 applications, 1 custom
permission, 8 flows and 4 record types, and 84 fields.

**Retrieve 1, the five access components of the fixture project alone**, took 4.7 seconds and gave 5 files
`[run 39]`:

- **The profile `Billing_Clerk` came back with none of the 9 entries of the repository that give access to a
  component.** The tenth, which gives nothing, is not in the file either. The file holds 5 user permissions, which
  the repository does not write, and the elements with one value. A profile retrieved alone holds no permission on a
  component that is not in the same retrieve, as the documentation of the Metadata API says.
- **The two permission sets, the group and the muting permission set came back whole.** Every entry of the
  repository came back with the values the repository writes. Three entries of the repository that give nothing,
  where every flag is false, are not in the files of the org: `classAccesses ParserTorture` and
  `fieldPermissions Invoice__c.Legacy_Code__c` of `Invoice_Manager`, and `customPermissions Approve_Large_Invoices` of
  `Invoice_Viewer`. The org does not write such an entry into a permission set. Record 0105 reads no reference from it.

**Retrieve 2, every access component the org lists with every component they can give access to**, is the retrieve of
record 0105 `[run 39]`:

- 567 members of 12 types: the four access types and the eight types they give access to. Of the objects, 2 that only
  a listed field or record type names were asked for as well.
- It ended as succeeded after 45.5 seconds, with 595 files, 869,944 bytes zipped and 11,266,840 bytes unzipped. That
  is 6 %, 2 % and 2 % of the limits of one retrieve (10,000 files, 39 MB zipped, 600 MB unzipped).
- Salesforce said of 4 members that it cannot find them (2 objects and 2 record types), and made 2 other remarks.
  The log does not name them. They may be the 2 objects and 2 record types that the read step does not get back
  either `[my reading]`.
- **All five access components of the fixture project came back whole**, with every entry of the repository as the
  repository writes it, `viewAllFields` and `flowAccesses` among them.

**What a profile holds when it is retrieved with all** `[run 39]`. For a class, an application and a page, the org
writes an entry into a profile for each one of the retrieve, also where the entry gives nothing: `Billing_Clerk` has
34 entries `classAccesses`, of which 33 give nothing, 34 `applicationVisibilities`, of which 6 give nothing, and 2
`pageAccesses`, of which 1 gives nothing. It has 943 entries `fieldPermissions`, of which 832 give nothing, and 193
`tabVisibilities`, of which 6 are hidden. Objects are not written so: of the 399 objects of the retrieve, the profile
has 4 entries `objectPermissions`, and each gives something. The repository writes 10 entries for `Billing_Clerk`. A
permission set holds only the entries that give something.

**The other access components of the org** came back too `[run 39]`: 44 profiles, 6 permission sets and 22 groups,
and no other muting permission set. The 44 profiles hold 41,492 entries `fieldPermissions`, of which 19,603 give
nothing, 8,074 `tabVisibilities`, 1,496 `classAccesses` and 1,378 `objectPermissions`, of which 8 give nothing.
**30 entries `classAccesses`, 8 `objectPermissions` and 2 `pageAccesses` of those profiles give access to components
of the fixture project.** These are grants of profiles of the org that the repository does not hold. An answer about
who can reach a class of the project has to read them, as record 0105 does.

**The Dependency API reports nothing of access**: none of the 669 rows has an end of one of the four types `[run 39]`.
What the analysis reads of access cannot be cross-checked against the org. The key is the only check.

The step took 64 seconds, with 57 requests.

## 4. Which dates of change move (Q5, record 0106)

The step "dates" listed the org as a snapshot does, deployed five components of the fixture project changed, listed
it again, deployed the five as the repository holds them, and listed it a third time `[run 39]`. Of an object, the
deploys sent only the changed field or rule, without the object's own elements. Salesforce took that form.

Each listing took 7.6 to 7.8 seconds and gave 1,796 components of 333 types. **895 of them have a date of change**:
the org gives the rest no date, or the first instant of 1970, which the step counts as none. The org refused to list
`ContentWorkspace` each time, as it refuses in the read step (`INVALID_FIELD`). The step made 1,023 requests and took
38 seconds.

Both deploys took 7 seconds each. Salesforce accepted all five each time and said of each that the deploy changed it.

| Component | Why it is one of the five | Date with the change | Date with the files sent back |
| --- | --- | --- | --- |
| ApexClass `InvoiceService` | code, a component of its own | moved | moved |
| CustomField `Invoice__c.Amount__c` | a field of a custom object | moved | moved |
| CustomField `Account.Credit_Limit__c` | a field of a standard object | moved | moved |
| ValidationRule `Invoice__c.Paid_Requires_Paid_Date` | a part of an object that is not a field | moved | moved |
| LightningComponentBundle `invoiceBadge` | one file of a bundle of several files | moved | moved |
| CustomObject `Invoice__c` | the object of a changed field and rule | did not move | did not move |
| CustomObject `Account` | the object of a changed field | no date | no date |

**Between two listings, nothing else in the org moved**: exactly these 5 dates moved each time, no component got a
new id, and none came or went `[run 39]`. `ContentWorkspace`, which the org refused to list, is not compared.

So, in the test org:

- **The date of a class, a field, a validation rule and a Lightning web component moves with a change**, also when the
  change is in one file of the bundle or in the label of a field of a standard object.
- **The date of a custom object does not follow its fields and rules.** A field and a rule are listed with dates of
  their own, and those move.
- **A standard object has no date.** Record 0106 expected that its date does not follow its fields. The org gives it
  none at all.

No other type was measured. Every other type, ApexTrigger among them, gets no measure from this run.

## 5. What the validations say (Q6, record 0107)

The step "validate" sent 33 check-only deploys in about 3 minutes `[run 39]`: one for the change of type, and 32 that
each delete what a commit of `fixtures/history` deletes, one component, or two in validations 18 and 22. Salesforce
made nothing of them. For each, the step says whether Salesforce would take the change, and holds that against the
verdicts of key v4.

**23 of the 33 ended as the key says.** Salesforce refused 10 of them and named in its problems some or all of the
components that refuse them in the key: the delete of the object `Tax_Code__c`, the global value set, the class
`InvoiceController`, the Lightning web component `invoiceBadge`, the email template, the record of custom metadata,
the email folder, the custom label, the custom permission and the email alert. It took the 13 others, where the key has
nothing that refuses them: the trigger, the page `InvoiceList`, the named credential, the field set, the quick
action, the report type, the validation rule, the workflow rule with its field update, the profile, the Aura
component, the group, the tab and the application.

**4 were refused as the key says, and the log does not name the components that refuse them**, since the problem is
of a form the step does not know and shows only its everyday words:

- 1, the change of `Invoice__c.Due_Date__c` from a date to a text. Its everyday words are "Cannot … type … to
  existing …". Whether Salesforce refused it for the Apex and the formulas that name the field, as the key says, is
  not shown. The full message is on the page "Deployment Status" of the test org `[unverified]`.
- 2, the delete of `Invoice__c.Amount__c`: "This custom field is referenced … in …", twice.
- 10, the delete of the flow `Invoice_Recalculate`: "insufficient access … on … id". The words do not show the cause.
  I read that the Metadata API does not delete a flow with an active version `[my reading]`. If so, the validation
  says nothing of the subflow element of `Invoice_After_Save` that the key has refuse it. That the subflow is the
  cause is not ruled out.
- 31, the delete of the external credential: "This … is referenced … in … the … and … Named … Parameter …". The words
  fit the named credential that the key has refuse it, but do not name it `[my reading]`.

**6 did not end as the key says** `[run 39]`:

- 15, the delete of the record type `Invoice__c.Credit_Note`: Salesforce refused it, with "Cannot … record type …
  API". I read that the Metadata API does not delete a record type at all `[my reading]`. The key has two components
  that refer to it, one that breaks and one that is reached. The validation says nothing of them, and the key stays
  as it is.
- 19, 20 and 21, the delete of the field update `Invoice__c.Stamp_Legacy_Code`, the outbound message
  `Invoice__c.Notify_Ledger` and the task `Invoice__c.Follow_Up_On_Void`: **Salesforce would take each delete, though
  a workflow rule runs the action.** The key said `refused` for the rule. The rules of 19 and 20 are active, the rule
  `Follow_Up_When_Void` of 21 is not `[my reading of the files]`.
- 24 and 25, the delete of the permission set `Invoice_Viewer` and the muting permission set `Invoice_No_Create`:
  **Salesforce would take each delete, though the group `Billing_Team` holds it.** The key said `refused` for the
  group.

**The key is corrected** in the pull request of this note, as `fixtures/README.md` asks:

- `refused` becomes `reached` for the three workflow rules of validations 19 to 21.
- `refused` becomes `reached` for the group of validations 24 and 25.
- `refused` becomes `reached` for the workflow rule `Remind_When_Sent`, which runs the email alert of validation 29.
  Salesforce refused that delete with two problems, both in the words of a problem from a version of a flow, and named
  the flow `Invoice_After_Save` `[run 39]`. Neither problem is shown to come from the rule. By the same rule as for the
  other actions, the rule does not refuse it `[my reading]`.
- The two rules of `VERDICT_RULES` in `fixture-key.test.ts` and of `fixtures/README.md` change with them. The key
  holds 79 verdicts `refused`, 12 `breaks` and 27 `reached` now, of 118.

A check-only deploy cannot tell `breaks` from `reached`. I chose `reached` for both rules `[my reading]`. Salesforce
keeps an action of a rule and a member of a group as a link to the component, and I expect it to remove the link with
the component, as a permission goes with a deleted field. The rule or the group then loses what the deleted component
did, and nothing else. `breaks` is for a component that fails or shows a gap once its target is gone, such as a query
built as text, or a merge field of an email template that stays empty. Whether a delete that is made removes the
link, rather than leave the rule or the group with a link to nothing, is `[unverified]`.

Three points speak for `breaks`, and the maintainer can choose it:

- `Stamp_Code_When_Paid` and `Follow_Up_When_Void` run one action each. After the delete they do nothing at all,
  which is close to a merge field that shows nothing where it showed a value.
- Without `Invoice_No_Create`, the group `Billing_Team` gives create on `Invoice__c`, which its description says it
  does not. The access of the group gets wider.
- With `reached`, `--fail-on breaks` (record 0107) does not stop the change for them. The answer still lists them.

With the corrected key, the same run would give 28 of 33 as the key says, 4 in part, and 1 not as the key says, the
record type `[my reading]`.

**What the problems name.** For each validation Salesforce refused, the components of the fixture project that the
step found in the whole text of its problems `[run 39]`. A name "by its name" is the name of the component, a name "in
words" is the last part of its name without its suffix and with spaces for underscores, as a label often is, and "a
name of more than one" fits several components. The log shows only the everyday words among the first 60 words of a
problem, so the count of how often they repeat is a count within those 60 words: a problem may hold more. Record 0124
holds the rules against these names (`rules-validations.test.ts`).

| Validation                                       | Problems, and how often their words repeat                          | What the step found                                                                                                                       |
| ------------------------------------------------ | ------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------- |
| 1, the type of `Invoice__c.Due_Date__c`          | one, once                                                           | nothing                                                                                                                                   |
| 2, the field `Invoice__c.Amount__c`              | one, twice                                                          | nothing                                                                                                                                   |
| 3, the object `Tax_Code__c`                      | one, three times, each with "Version", and the start of a fourth    | the validation rule `Invoice__c.Tax_Rate_Matches_Code`, by its name                                                                       |
| 4, the global value set `Billing_Region`         | one, twice                                                          | the value set and the fields `Account.Billing_Region__c` and `User.Billing_Region__c`, each in words and a name of more than one         |
| 5, the class `InvoiceController`                 | one, twice, each with "Component"                                   | `invoiceSummary` and the Aura component `invoicePanel`, by their names                                                                    |
| 8, the Lightning web component `invoiceBadge`    | one, twice, each with "Component"                                   | `invoiceSummary` and `invoicePanel`, by their names                                                                                       |
| 10, the flow `Invoice_Recalculate`               | one, once                                                           | nothing                                                                                                                                   |
| 11, the email template                           | one, once                                                           | the email alert `Invoice__c.Invoice_Overdue_Alert`, in words                                                                              |
| 12, the record of custom metadata                | one, once                                                           | the type `Billing_Rule__mdt`, in words, and the validation rule `Invoice__c.Large_Amount_Needs_Permission`, by its name                   |
| 15, the record type `Invoice__c.Credit_Note`     | one, once                                                           | nothing                                                                                                                                   |
| 22, the email folder with the template           | two: of the template once, of the folder once                       | of the template the email alert, in words; of the folder the application and the folder `Billing`, each a name of more than one, and the template, in words |
| 23, the custom label `Overdue_Notice`            | one, three times, the last cut: once with "Component", twice with "Version" | `invoiceSummary`, by its name                                                                                                             |
| 27, the custom permission                        | one, three times, the last cut: once with "Component", twice with "Version" | `invoiceSummary`, by its name                                                                                                             |
| 29, the email alert                              | one, twice, each with "Version"                                     | the flow `Invoice_After_Save`, by its name                                                                                                |
| 31, the external credential                      | one, once                                                           | nothing                                                                                                                                   |

## 6. What follows for the work packages

- **Work package 5 (the rules of a change)** takes the two corrected rules. If the reading of section 5 holds, an
  answer about the delete of a record type or of a flow with an active version could say that the Metadata API
  refuses that delete whatever refers to the component. That is a proposal, not a decision. Record 0124 holds the
  rules of record 0122 against what run 39 said: no line of them contradicts it, and it leaves a question about
  validations 23 and 27 open.
- **Work package 6 (access)** reads the profiles and permission sets from the retrieve of record 0105, which gives
  them whole. A profile retrieved with all holds an entry for each class, application and page, and many entries for
  fields and tabs, most of them entries that give nothing. The analysis has to leave out an entry whose every flag is
  false or whose tab is hidden. It cannot hold what it reads against the Dependency API.
- **The cost of the permissions (record 0106, point 7)**: in the test org, retrieve 2 asked for 567 members and took
  45.5 seconds, with 11.3 MB unzipped. The profiles hold 41,492 field permissions: about 44 profiles times 943 fields.
  That product grows with an org. The size of the target of record 0037 was not measured.
- **Work package 8 (refresh)** can trust the dates of `ApexClass`, `CustomField`, `ValidationRule` and
  `LightningComponentBundle`. Every other type is retrieved every time. So is a component the org gives no date, and
  that is about half of what the test org lists (901 of 1,796). The date of a custom object does not show that its
  fields or rules changed. Since a part comes with its object in a retrieve, a changed field or rule has to make the
  refresh retrieve its object again `[my reading]`. A deploy of unchanged files makes Salesforce change some
  components all the same (31 in run 39). If their dates move, a refresh retrieves them again. That costs time and
  misses nothing.

## 7. What was not measured

- Whether a delete that is made does what its check-only validation says, and whether the rule and the group of
  section 5 run on without the deleted component.
- The full text of the problems of a form the step does not know, among them the refused change of type and the
  refused deletes of the record type and the flow. Only the page "Deployment Status" of the test org shows them.
- Which 31 components Salesforce counted as changed in the deploy of run 39, and whether their dates moved.
- The dates of every type other than the five of section 4, and which types the 901 components without a date are of.
- The time and the size of retrieve 2 in an org of the size of record 0037.
- Any org other than the one Developer Edition org.

## 8. The comparison of run 40 (record 0117)

Run 40 ran the step "read" on 2 December 2026 at 14:30 UTC, at the commit of pull request 154, with the comparison of
records 0113 to 0116 whole. It deployed nothing: the org held the project as the deploy of run 39 left it `[my
reading]`. The snapshot took 263 seconds and was `partial` for the same 6 components of the org as before. The
fixture project was whole in it: 157 components, 188 files. The cross-check compared 342 pairs and missed 0 `[run 40]`.

**The files** `[run 40]`. Of the 188 files of the project, 60 came back the same byte for byte. Held by what they mean,
110 are the same, 62 the same but for defaults the table explains, 2 differ only by entries the snapshot reads in part,
and 14 differ otherwise. **Every line of the table explained every difference of its element**: 36 lines, each of
whose elements differed in at least one file. Their values are confirmed by this run (`confirmedBy: 40`).

**The components** `[run 40]`. The comparison of the engine held the 157 components of the project: 75 the same, 60
the same but for defaults, 1 changed only by the user of the outbound message, 2 changed only by entries read in
part, and **19 changed otherwise**. The pass mark of work package 3 is not met. The 19 are of seven kinds. The log
names elements and never values, so what the org writes in place of the repository is my reading where it says so.

1. **Six flows differ in `locationX` and `locationY`** of their elements, 3 to 15 places each. The six are laid out
   automatically: the value `CanvasMode` of each is `AUTO_LAYOUT_CANVAS`. The seventh flow, which is not, kept its
   places. In such a flow the builder works the places out each time it shows it `[my reading]`, so the places in a
   file mean nothing.
2. **Three fields differ in `precision`**: `Invoice__c.Grand_Total__c`, `Invoice__c.Total__c` and
   `Invoice_Line__c.Line_Amount__c`, the three fields of the project with a formula and a precision. Salesforce writes
   a precision of its own for a formula `[my reading]`.
3. **Three formulas differ**: those of the fields `Invoice__c.Parent_Account_Name__c` and `Invoice__c.Summary__c`, and
   that of the workflow rule `Stamp_Code_When_Paid`. The first writes a relationship in upper case, the second a field
   in mixed case after a comment, and the third stands on six lines with indents. That the org writes names as they
   are defined and white space of its own is my reading `[unverified]`: the log shows no value.
4. **The recipients of the email alert `Invoice_Overdue_Alert` stand in another order.**
5. **Three field updates have `reevaluateOnChange`**, which their files do not have. The value is not shown. `false`
   is what Salesforce writes for a field update that does not ask for it `[my reading]`.
6. **The profile `Billing_Clerk` has 1,302 entries of ten lists that the repository does not write**:
   `applicationVisibilities` 33, `classAccesses` 33, `fieldPermissions` 941, `flowAccesses` 8, `layoutAssignments` 85,
   `objectPermissions` 3, `pageAccesses` 1, `recordTypeVisibilities` 1, `tabVisibilities` 192 and `userPermissions` 5.
   Section 3 says why: a profile retrieved with every component holds an entry for each component of the retrieve,
   most of them entries that give nothing. The two permission sets that differ only by entries read in part lack the
   three entries of the repository that give nothing (section 3).
7. **The record types `Invoice__c.Credit_Note` and `Invoice__c.Standard_Invoice` have a reference only the org holds**,
   to the field `Invoice__c.Sub_Status__c`. Their files differ only where the table explains it: the org writes an
   entry `picklistValues` for each picklist of the object, and the analysis reads a reference from that entry.

Record 0117 answers each kind: the places of a flow laid out automatically and the precision of a field with a formula
are lines that explain any value where both sides are so; a formula is compared by its tokens; the recipients of an
alert are a set; `reevaluateOnChange` is a line with `false`; an entry of a list of permissions that gives nothing is a
line, and so is one that names a component the other side does not define; and a reference no longer makes a
component changed. The new lines have no `confirmedBy` until a run shows their values.

**What is left** `[my reading]`. Of the 1,302 entries of the profile, those of the five user permissions name no
component and give something, so no rule explains them: they are what Salesforce gives a new profile of its license.
The next run should show the profile as the only component of the 19 that still differs, with the user of the outbound
message. Whether the 3 entries `objectPermissions` and the 111 entries `fieldPermissions` that give something name only
components the repository does not define, as standard objects and fields, the next run shows too.

## 9. The comparison of run 41

Run 41 ran the step "read" on 2 December 2026 at 19:19 UTC, at the commit of pull request 155, which made the changes
of record 0117. It deployed nothing. The snapshot took 183 seconds and was `partial` for the same 6 components of the
org as before: 2 custom fields, 2 custom objects and 2 record types that the org lists and does not hand out, none of
the fixture project. The fixture project was whole in it: 157 components, 188 files. The cross-check compared 343 rows,
which are 342 pairs, and missed 0 `[run 41]`.

**The files** `[run 41]`. Held by what they mean, 110 of the 188 files are the same, 76 the same but for defaults the
table explains, 1 differs only by the user of the outbound message, none only by entries the snapshot reads in part,
and 1 differs otherwise. Each line of the table written for one element, as against the lines made for every list of
permissions, explained every difference of its element where that element differed. So did the four such lines that
record 0117 added: the places of the elements of the six flows laid out automatically, the precision of the three
fields with a formula, and `reevaluateOnChange` of the three field updates. They are confirmed by this run
(`confirmedBy: 41`). The three formulas, compared by their tokens, and the recipients of the email alert, held as a
set, no longer differ. The two permission sets of section 8 that differed only by entries read in part are the same
but for defaults: their three entries that give nothing are explained.

The lines made for every list of permissions are of two kinds: an entry that gives nothing, and an entry of an org
that names a component the other side does not define (`OUTSIDE`). The log says of an element that a line explains
it, not which line. Five of those lines are confirmed all the same, because no other line could explain their
element `[my reading]`. The three entries the org left out of the two permission sets are entries of the repository,
and `OUTSIDE` holds an entry of an org alone, so the lines of entries that give nothing explained them:
`classAccesses`, `customPermissions` and `fieldPermissions` of a permission set. The 192 entries `tabVisibilities` and
the 85 entries `layoutAssignments` of the profile have no line of entries that give nothing, so `OUTSIDE` explained
them. In the other lists of the profile both kinds can explain an entry, and those lines stay without `confirmedBy`.

The run answers the question that section 8 left open: every entry of the nine lists of the profile that name
components is explained `[run 41]`, the 3 of `objectPermissions` and the 941 of `fieldPermissions` among them. A line
of entries that give nothing cannot explain an entry that gives something, so the entries that give something, which
section 3 counts, name only components the repository does not define `[my reading]`.

**The components** `[run 41]`. Of the 157 components of the project, 77 are the same, 78 the same but for defaults, 1
changed only by the user of the outbound message, none changed only by entries read in part, and 1 changed otherwise:
the profile `Billing_Clerk`. Its only differences are five user permissions the org added: `ActivitiesAccess`,
`AllowViewKnowledge`, `ChatterInternalUser`, `LightningConsoleAllowedForUser` and `ViewHelpLink`. That is what section
8 said this run would show. The two record types of kind 7 of section 8 are among the 78 that are the same but for
defaults, with the reference only the org holds, which makes no difference (record 0117, point 8).

**What follows.** The five user permissions name no component and give something, so no line can explain them. As the
maintainer chose (record 0117, point 11), the profile of the fixture project now holds them, enabled. The org holds them
already, so the step "read" alone shows whether the profile then compares as the same, and with it whether pass mark 2
of the plan is met `[my reading]`: every component of the project the same but for the user of the outbound message,
and every difference outside it a component the project does not hold. The second half held in run 41: the 4,940
components that differ outside the project are all components only the org holds.

## 10. The comparison of run 42

Run 42 ran the step "read" on 2 December 2026 at 21:00 UTC, at the commit of pull request 157. It deployed nothing:
the org held the five user permissions of the profile `Billing_Clerk` already. Pull request 157 gave them to the
profile of the fixture project, and the commit of the run holds pull request 156 too, which makes a component whose
file holds parts differ as its parts do (record 0118). The snapshot took 233 seconds and was `partial` for the same 6
components of the org as before, none of the fixture project. The fixture project was whole in it: 157 components,
188 files. The cross-check compared 343 rows, which are 342 pairs, and missed 0 `[run 42]`.

**The files** `[run 42]`. Held by what they mean, 110 of the 188 files are the same, 77 the same but for defaults the
table explains, and 1 differs only by the user of the outbound message. None differs only by entries the snapshot
reads in part, and none differs otherwise. The file of the profile is among the 77: the five user permissions are the
same on both sides, and the lines of record 0117 explain every other entry of the org, as in run 41 (section 9).

**The components** `[run 42]`. Of the 157 components of the project, 76 are the same, 79 the same but for defaults, 2
changed only by the user of the outbound message, and none changed only by entries read in part, changed otherwise,
missing from the org or not read by it. The profile moved from changed otherwise to the same but for defaults. The
second component changed only by the user is the file of the workflow rules of `Invoice__c`, which holds the outbound
message: with record 0118 it differs as the message inside it does. The log counts components and does not name these
two, so which two they are is my reading of the code `[my reading]`. The two record types of section 9 are still the
same but for defaults, with the reference only the org holds. The 4,940 components that differ outside the project are
all components only the org holds.

**Pass mark 2 is met** `[run 42]`: every component of the fixture project is the same, but for the user of the outbound
message, which the tool of the tests changes on the way, and every difference outside it is a component the project does
not hold. The tool prints a warning where a component of the project differs otherwise or only by entries read in part,
and run 42 printed neither: its two warnings say that the snapshot of the org is partial and that fields of the project
are not in the descriptions of their objects. Two things the mark rests on are not shown by the run alone. That "the
same" holds the 79 components that are the same but for defaults is my reading of the mark, as in section 9
`[my reading]`. And the comparison says of itself that it is not complete, because the snapshot of the org is partial;
the 6 components the org did not hand out are none of the project, and the log counts 0 components of the project that
the org did not read `[run 42]`.

## 11. The retrieve of the access components in run 43 (records 0126 and 0128)

Run 43 ran the step "read" on 3 December 2026 at 07:05 UTC, at the commit of pull request 166. It is the first run
with the readers of record 0125 and the retrieve of record 0126. It deployed nothing. The snapshot took 310 seconds
and was `partial` for the same 6 components of the org as in run 42, none of the fixture project. The fixture project
was whole in it: 157 components, 188 files. The cross-check compared 343 rows, which are 342 pairs, and missed 0
`[run 43]`.

**The retrieve** `[run 43]`. After the 3 chunks, the snapshot retrieved the 77 profiles, permission sets, groups and
muting permission sets the org lists again, with 653 components they can give access to, in 1 retrieve of 59.0
seconds. All 77 came back. The warning `ACCESS_INCOMPLETE` of the types `PermissionSet` and `Profile`, which run 42
had, is gone, and the note `ACCESS_RETRIEVED` is in its place. The snapshot asked the Metadata API 410 times, 19 more
than in run 42, and held the same 5,174 files, with 387,622 bytes more, which I read as the entries the profiles now
hold for components their chunks did not hold `[my reading]`. The observations are 59, as in run 42: the note took the
place of the warning.

**The files and the components** `[run 43]`. They are as in run 42 (section 10). Of the 188 files, 110 are the same,
77 the same but for defaults the table explains, 1 differs only by the user of the outbound message, and none differs
only by entries read in part or otherwise. Of the 157 components, 76 are the same, 79 the same but for defaults and 2
changed only by the user of the outbound message. The two permission sets, the group and the muting permission set of
the project hold every entry of their files: the only entries of theirs that the comparison explains are the three of
the repository that give nothing, which the org does not write (section 3). The profile `Billing_Clerk` is now one of
3 components that are the same with references only one side holds, which make no difference (record 0117): it grants
components of the org that the project does not hold, and refers to others. Run 42 had no reader of profiles, so it
had no such reference.

**Pass mark 5 is met in its second half** `[run 43]`: each permission set of the fixture project comes back from the
test org with every grant its file holds. The first half, every profile, permission set and group of the public
codebases read without an error, is in [the note of the public permissions](public-permissions.md), with the reading
of one file named as a profile that holds a manifest, which is for the maintainer to accept.

**The cross-check** `[run 43]`. The analysis has 31,502 references of kinds the Dependency API does not report, of
which 31,006 have the reason `permission`: references from the four types, of which no row of the API has an end
(section 3). The other 496 are as in run 42.

**The entries for flows of the profile** `[run 43]`. The table of explained differences of run 42 had a line for the
profile `Billing_Clerk`: 8 entries `flowAccesses` that the org added, all explained. Run 43 has no such line, and
every other line of the profile is as in run 42. The profile came back from the retrieve of record 0126 with no entry
`flowAccesses`, and the retrieve of record 0105 in run 39 gave it none either, though both held every flow. That
retrieve gave none of the other 44 profiles an entry `flowAccesses`, but each an entry for every class, application
and page, also where the entry gives nothing `[run 39]`. The org has 8 flows, 7 of them of the project, so the 8
entries of run 42 were one for each flow, and since the comparison explained those of the 7 flows the project defines,
they gave nothing `[my reading]`. The chunks ask for the definitions of the flows (`FlowDefinition`) too, and the two
retrieves of the access components did not. An issue of the Salesforce command line reports that a profile got its
entry `flowAccesses` once the definition of the flow was in the retrieve
([forcedotcom/cli#2856](https://github.com/forcedotcom/cli/issues/2856)) `[unverified]`. Record 0128 makes the
retrieve ask for the definitions. Run 43 lost no grant of the project, as its profile gives access to no flow. A
profile of another org that does would have lost it where Salesforce leaves such an entry out as it left out these
`[unverified]`: every entry `flowAccesses` of a profile seen so far gave nothing.

**What the next run shows.** With record 0128, the line of the 8 entries `flowAccesses` of the profile should come
back in the explained differences, and the line of the retrieve counts the definitions of the flows `[my reading]`.
Whether an entry that gives access to a flow comes back with them is not shown on the test org: the profile of the
project gives access to no flow. Run 44 showed the first two (section 12).

## 12. The definitions of the flows in run 44 (record 0128)

Run 44 ran the step "read" on 3 December 2026 at 09:40 UTC, at the commit of pull request 167, which makes the retrieve
of the access components ask for the definition of each flow (record 0128). It deployed nothing. The snapshot took 263
seconds and was `partial` for the same 6 components of the org as in runs 42 and 43, none of the fixture project. The
cross-check compared 343 rows, which are 342 pairs, and missed 0 `[run 44]`.

**The retrieve** `[run 44]`. After the 3 chunks, the snapshot retrieved the 77 profiles, permission sets, groups and
muting permission sets again, with the same 653 components they can give access to and 8 definitions of flows, one for
each flow of the org, in 1 retrieve of 66.9 seconds, 7.9 seconds more than in run 43. All 77 came back whole. The
snapshot asked the Metadata API 405 times, 5 fewer than in run 43. A snapshot asks whether a retrieve has ended at
most every 5 seconds, the first chunk took 143.8 seconds where it took 190.6, and the second chunk and the retrieve of
the access components took 4.0 and 7.9 seconds more, so I read the 5 as fewer of those questions `[my reading]`. The
largest memory of the process was 623 MB, 627 in run 43. The snapshot held the same 5,174 files, with 41,715 bytes
more, which is 45 times 927. Eight entries `flowAccesses` that give nothing take about 900 bytes in the form of the
file of the profile of the project, with the names of its 7 flows and an eighth, and the test org has 45 profiles, 44
of which only the org holds, so I read the bytes as the same 8 entries in each profile `[my reading]`. The public log
does not show the entries of a profile outside the project.

**The entries for flows of the profile** `[run 44]`. The table of explained differences has the line of run 42 again:
the profile `Billing_Clerk`, `flowAccesses`, the org added, 1 file, 8 entries, 8 explained. Apart from that line, the
line of the retrieve and the times, the requests, the memory and the bytes above, the output of the step is the same
as in run 43, line by line: the files of the project (110 the same, 77 the same but for defaults, 1 different only by
the user of the outbound message), its components (76, 79 and 2), the 3 components with references only one side
holds, the cross-check and the descriptions. Of what can move what the org hands out, pull request 167 changed only the
members of that retrieve, besides its note and the line the step prints of it, and nothing was deployed between the
two runs, so the definitions brought the entries back `[my reading]`. That is
what [forcedotcom/cli#2856](https://github.com/forcedotcom/cli/issues/2856) reports, and what record 0128 expected.
The entries give nothing, so the analysis has no reference more, and the cross-check is as in run 43.

**What is still not shown.** Whether an entry that gives access to a flow comes back is not shown on the test org, as
the profile of the project gives access to no flow. Where the retrieve does not hold the definition of a flow, because
a source leaves `FlowDefinition` out or its definition did not come back, a profile can lack its entry for that flow,
and no warning says so: record 0128 left the warning until this run, and it is not built yet.

## 13. The refresh of run 45 (record 0133)

Run 45 ran the steps "read and refresh" on 3 December 2026 from 20:33 UTC, at the commit of pull request 178, the first
run with the step "refresh" of work package 8. In the step "read", the snapshot took 324.2 seconds and was `partial`,
the fixture project was whole in it (157 components, 188 files), its files and components were the same, the same but
for defaults or different only by the user of the outbound message in the numbers of run 44 (110, 77 and 1 files; 76,
79 and 2 components), and the cross-check compared 343 rows, which are 342 pairs, and missed 0. The largest memory of
the process was 636 MB `[run 45]`. The step "refresh" took a snapshot of the test org, deployed the five changes of the
step "dates" (section 4), refreshed the snapshot, took a whole snapshot with `--full`, and deployed the five components
back as the project holds them. Both deploys ended as `Succeeded`, with 5 components changed and no error `[run 45]`.

**What the refresh took over** `[run 45]`. The org listed 1,796 components each time. The refresh took over 30 of
them, 29 classes and 1 Lightning web component, and the step says that it took over each of the 30 classes and bundles
of the fixture project that did not change, so the 30 are those. It retrieved the rest in 2 chunks, as the first and
the whole snapshot did. Each of the five changes was retrieved, and each of their files held the change and was the
same as in the whole snapshot. The refresh and the whole snapshot held 5,174 files each, were both `partial`, as every
snapshot of the test org is, and listed, retrieved and analysed each type alike. Their analyses found as many
components and references: 5,315 and 32,439 each. The step compares the analyses by their numbers.

**What differed** `[run 45]`. 5 paths differed between the refresh and the whole snapshot, none of them of a component
the refresh took over, and the comparison of the engine found 5 components that differ between the two: 1 that the org
changed between the first and the whole snapshot, and 4 that it did not change, of the types `CustomObjectTranslation`,
`Translations`, `ProfilePasswordPolicy` and `ProfileSessionSetting`, 1 each. The step failed on those 4, as pass mark
4 asks. Of the 5 paths, 3 the first and the whole snapshot held alike, and 2 the org handed out otherwise in those two
as well. Besides the five changes, the comparison of the first and the whole snapshot found one component changed, of
the type `CleanDataService`, which has one file. No type of the 5 components is analysed, so each of them differs by a
file, and each holds one of the 5 paths. So one of the 2 paths is of the component of the type `CleanDataService`, and
the other of one of the 4 components that the org did not change in what they mean: the org handed out that file with
other bytes in the first and in the whole snapshot, though both were planned alike `[my reading]`. The public log names
none of these paths.

**Why** `[my reading]`. The first chunk of the snapshot of the step "read" held 861 components of 54 types, and the
second 581 of 16 types, in the order of the types and the names, and a third retrieve held 4 more. The chunks of the
refresh were planned of what it did not take over, so without 29 classes and 1 Lightning web component the first
chunk reached further into the list, and took in components that a whole snapshot retrieves with the second. The log
does not show the members of a chunk. As far as I know, a retrieve hands out the translations only of the components
it also asks for `[unverified]`, so a translation in either chunk held other entries. Whether the settings of a profile
depend in the same way on what else their retrieve asks for, the log does not show `[unverified]`, and one of the 4
components came back with other bytes from two snapshots that were planned alike, so not every difference need come
from the chunks. Record 0133 now plans the chunks of a refresh as those of a whole snapshot, of everything the org
lists, and leaves out of each what is taken over. A test with chunks of a small weight holds the retrieves of a refresh
against those of a whole snapshot. The next run of the step shows whether the 4 components are then the same.

**The times** `[run 45]`. The first snapshot took 206.7 seconds, the refresh 294.5 and the whole snapshot 204.4. The
snapshot of the step "read", just before, took 324.2 seconds, of which its first chunk took 171.7 and the retrieve of
the access components 76.6. The log gives no time of a chunk of the step "refresh", so it does not show where the 90
seconds more of the refresh went. A refresh asks the org for 30 components fewer than a whole snapshot and does
nothing more with it, and the first chunk of a snapshot of the test org took 190.6, 143.8 and 171.7 seconds in runs 43,
44 and 45, so I read the 90 seconds as the time the org took, not as a cost of the refresh `[my reading]`. The next
run shows the times again. The target of 5 minutes for an org of 100,000 components (record 0037) is not shown by the
test org either way.

**What the run shows of every snapshot** `[my reading]`. Where what a chunk gives of a translation depends on what else
it asks for, it does so in a whole snapshot as in a refresh. A snapshot of an org then holds a translation as its chunk
gives it, which need not be every entry of the org, and two snapshots whose chunks differ, such as an org and its
sandbox where one holds more, can differ in a translation for that alone. The analysis reads no translation, so no
impact answer is changed by it, but `orglens compare` can list such a component as changed. A profile, which is of the
logic tier, depends on what else its retrieve asks for too, as section 3 showed. The retrieve of the access components
replaces it with what it holds when it is asked for with every component it can give access to (records 0126 and
0128), and only where that retrieve fails is it kept as its chunk gave it. The plan of the correctness gate takes this
up.

## 14. The refresh of run 46 (record 0133)

Run 46 ran the step "refresh" alone on 3 December 2026 from 22:30 UTC, at the commit of pull request 180, which holds
pull request 179: a refresh plans its chunks as a whole snapshot does, of everything the org lists, and leaves out of
each what it takes over (section 13). The job took 13 minutes. Both deploys ended as `Succeeded`, after 7 and 10
seconds, with 5 components changed and no error `[run 46]`.

**What the refresh took over** `[run 46]`. The org listed 1,796 components each time, and each of the three snapshots
was retrieved in 2 chunks. The refresh took over 30 components, 29 classes and 1 Lightning web component, and the step
says that it took over each of the 30 classes and bundles of the fixture project that did not change, so the 30 are
those, as in run 45. Each of the five changes was retrieved, and each of their files held the change and was the same
as in the whole snapshot. The refresh and the whole snapshot held 5,174 files each, were both `partial`, and listed,
retrieved and analysed each type alike. Their analyses found 5,315 components and 32,439 references each.

**What differed** `[run 46]`. 1 path differed between the refresh and the whole snapshot. It is of no component the
refresh took over, and the org handed it out otherwise in the first and the whole snapshot as well. The comparison of
the engine found 1 component that differs between the refresh and the whole snapshot, which both retrieved and which the
org changed between the first and the whole snapshot: of the type `CleanDataService`, outside the fixture project, which
the comparison of the first and the whole snapshot found changed besides the five changes, as in run 45. None of the 4
components of run 45 differed. The step ends with a warning and not with an error: where the org changed nothing between
the first and the whole snapshot, the refresh holds what the whole snapshot holds, and for the one component the org
did change, the run cannot show pass mark 4.

**What this shows** `[my reading]`. The 4 components of run 45 came from the plan of the chunks, as section 13 read
it: with the chunks of a whole snapshot, a refresh holds them as a whole snapshot does. The component of the type
`CleanDataService` changed between the first and the whole snapshot in both runs, and nothing deployed it: I read that
the org hands out its file with other bytes from one retrieve to the next, and not that the refresh holds it wrongly.
The public log does not show what in the file differs, and the analysis reads no file of that type. I read pass mark 4
as met. The report of the phase asks the maintainer whether that one file leaves it met.

**The times** `[run 46]`. The first snapshot took 301.3 seconds, the refresh 217.1 and the whole snapshot 198.1. In run
45 the refresh was the slowest of the three, and in run 46 the first snapshot. The refresh asks the org for 30
components fewer than a whole snapshot and took 19 seconds more here, and 90 more in run 45 `[run 45]` `[run 46]`. I
read the differences as the time the org took, as section 13 did, and the refresh as no faster than a whole snapshot of
the test org, since it retrieves the permissions with every object each time (record 0106) `[my reading]`. The step
prints no memory, so the memory of the refresh is not measured.
