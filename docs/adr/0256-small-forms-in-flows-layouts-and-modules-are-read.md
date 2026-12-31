# 0256. Small forms of flows, layouts, modules, addresses and security policies are read

- Status: Accepted
- Date: 2026-12-31
- Decisions: none (the second of five steps that lower the number of warnings, which the maintainer asked for and
  approved on 2026-12-30, with the choices the author made in building it, which the maintainer can strike)
- Changes: [0059](0059-the-names-in-a-text-with-merge-fields.md), in points 10 and 11: the braces of a merge field of a
  formula can hold a formula, and a name of a variable outside braces is read;
  [0061](0061-the-elements-of-a-flow.md): what an external service gives back holds no record, and an item of a list is
  of the object of the list; [0094](0094-lightning-web-components.md), in point 2: more modules are of Salesforce;
  [0097](0097-callouts-and-named-credentials.md): the text of an address that Salesforce gives names no named credential;
  [0228](0228-page-layouts-are-read.md), in points 6 and 7: a custom column of a related list of Salesforce is read on
  the object in the name of the list, and an action whose name starts with an underscore is one of Salesforce

## Context

The maintainer asked for a second round on the warnings of their snapshots. Most of what is left is in Apex. Beside it
stood a number of small forms that the readers refused or did not follow, although what they mean is known. Each was
found on a copy of the snapshots of the maintainer, by its form, and then looked for in public repositories with the
search of GitHub. This record holds only forms that public repositories hold too.

- **A flow that calls an external service** reads its answer by the code of the response, `Ask_Tides.2XX.results`. A
  name that starts with a digit was refused, and a loop through such a list was a record of no known object, so every
  name after it was a warning. An external service gives no record of the org.
- **A transform of a flow** names each item of a list, `Get_Lines[$EachItem].Quantity__c`. The bracket was refused, and
  a real use of a field was missed.
- **A formula of a flow** can hold `PRIORVALUE($Record.Status__c)`, without braces, and `{!$Record.Amount__c -
$Record.Paid__c}`, a whole formula in one pair of braces. Record 0059 had read neither, as no public flow it knew
  held one. Both missed real uses of fields.
- **A related list of Salesforce** in a page layout names its object only in its own name, `RelatedCampaignMemberList`.
  A custom field among its columns was not followed.
- **An action of a layout** such as `EmailMessage._Reply`, **a module** such as `lightningsnapin/baseChatMessage`, and
  **an address** such as `URL.getOrgDomainUrl().toExternalForm() + '/services/...'` are all of Salesforce, and each left
  a warning.
- **The condition of a transaction security policy** is a class whose method `evaluate(SObject event)` is given an event.
  The class does not say which. The file of the policy does.

## Decision

1. **What an external service gives a flow holds no record.** An action of the type `externalService`, and a variable or a
   transform of a class that Salesforce makes of a type of the service, whose name starts with `ExternalService__`, hold
   only values of the service. The names after them, among them the codes of its responses such as `2XX`, what a loop
   through a list of them holds, and the names by which a step sorts such a list give no reference and no warning.
2. **`[$EachItem]` after a name says one item of a list.** After the first name it changes nothing of what is known of
   the list: a lookup of records holds records of its object, also for one item. So the names after it are read, in a
   path, in a text, in a formula where it stands alone in its braces, and before `RecordType.DeveloperName` in a
   condition. An item of a resource that gives back values under names of its own, such as a lookup of data, is a record
   of no known object, so the names after it are not followed, with the warning. After the first name behind an action
   or another such resource the mark changes nothing. Anywhere else a name with it is still not read.
3. **A name of a variable outside braces is read in a formula of a flow**, as if it stood in braces: `$Record`, `$User`
   and any other name that starts with `$`. A name outside braces without that sign is still not read, and a warning
   says so.
4. **The braces of a merge field in a formula can hold a formula.** What stands in them is a name where it is built like
   one, and is otherwise read as a formula whose names are all names of the flow, if it is one that is read as a whole
   and names something. Else it is what it was, a name that is not read. The braces hold the formula together as
   brackets do. So `orglens compare`, which compares a formula by its tokens (record
   [0117](0117-what-run-40-changes-in-the-comparison.md)), takes `{!A - B}` and `({!A} - {!B})` for the same formula, no
   longer sees a difference in the white space within such braces, and sees one in the case of a text within them.
5. **A custom column of a related list of Salesforce is read on the object in the name of the list**, `probable`, where a
   file or a description defines a field of that name there: `RelatedCampaignMemberList` shows campaign members, and
   `RelatedContactList` contacts. Where nothing defines it there, the warning `PATH_NOT_FOLLOWED` stays, so a list whose
   name holds no object, such as `RelatedContactRoleList`, is as before. `RelatedCampaignList` is left out: on a contact
   or a lead it is the history of the campaigns of the person, whose columns are of the member or of the campaign.
6. **An action of a layout whose name starts with an underscore after the object is of Salesforce**, and gives nothing. No
   component has such a name.
7. **The modules `lightningsnapin/`, `commerce/` and `experience/` are of Salesforce**, as `lightning/` is, and an import
   of one gives nothing.
8. **`toExternalForm()` of a `URL` gives a text that begins with `http`.** So an address that begins with it names no
   named credential, and nothing is said of it. The rest of the text is not known, as before. It is so for a value the
   code declares as a `URL` and for what `getOrgDomainUrl`, `getSalesforceBaseUrl` and `getCurrentRequestUrl` of that
   class give. A method of that name of any other value can be one of a class of the snapshot, and keeps its warning.
9. **The event of a transaction security policy is the record its condition is given.** Where the policies that name a
   class, or a class that extends it, as their condition are all of one event, the parameter of the method `evaluate` of
   the class holds a record of it, declared as an `SObject`. A field that the code reads with `get` is a field of the
   event. It is not so where the method asks its parameter for its kind, with `instanceof` or a `switch`: such code is
   written for several events. Nor is it where the file of a policy of the class names nothing built like an event
   (`...Event` or `...EventStore`), or where a file of any policy cannot be read, since it could name the class. The type
   `TransactionSecurityPolicy` is still not analysed: nothing else of its file is read, a policy has no reference to its
   class, and a file of one that cannot be read is no issue.

## What was considered

- **A table of the related lists of Salesforce and their objects.** Record 0228 found that no such table is known to be
  whole. The rule of point 5 needs none, and a field that the object has by its file is what makes the name sure enough.
- **Reading any name outside braces in a formula of a flow.** No public flow was found that holds one without the dollar
  sign, so the warning stays.
- **Analysing transaction security policies.** An answer about a class would then name the policy whose condition it is.
  That is a new analysed type, with its place in every answer, and not part of lowering the warnings.

## Consequences

- In the public codebases of the tests five warnings go away: four of layouts of EDA, whose two columns of
  `RelatedContactList` are now references to the fields of `Contact` that EDA defines, and one of an address in NPSP.
  They hold none of the other forms. No reference is lost.
- The fixture project holds none of the forms, and no entry of the answer key changes.
- Two probes of `fixtures/merge-field-probes.yaml` say something else than before, as points 3 and 4 have it, and five are
  new.
- A snapshot that is there is read the new way by `orglens analyse <source>`. A comparison reads the formulas of flows
  the new way at once, as point 4 says.
- A review of the change found that three of its first rules hid something: `toExternalForm()` of any value, the event of a
  policy in code that is written for several events, and `[$EachItem]` after a lookup of data. The rules above are the
  corrected ones, each with a test.

## What is not known

- No flow with these forms was deployed for this record. That Salesforce takes them rests on the public repositories that
  hold them in the files an org gave them.
- Whether every related list of Salesforce shows the object its name holds. The Dependency API of Salesforce reports no
  row of such a column, as record 0228 says, so nothing can check the reference: it is `probable`.
- A custom button of such a list is still the warning `NAME_NOT_READ`.
- A class that is the condition of a policy can also be called by other code with another event. What it is given there is
  not read into the method.
