# 0251. A report type joins an object by its lookup field, and lists fields of campaigns in the campaign history

- Status: Accepted
- Date: 2026-12-30
- Decisions: none (asked for by the maintainer on 2026-12-29, who wants fewer warnings on the snapshots of orgs and
  repositories, and approved this change on 2026-12-30, with the choices the author made in building it, which the
  maintainer can strike)
- Changes: [0077](0077-email-templates-report-types-and-quick-actions.md), in point 3: a join and a column of a report
  type are read in more forms, a join can refer to an object, and a column of a campaign history is a
  field of the campaign member or of its campaign

## Context

Record [0077](0077-email-templates-report-types-and-quick-actions.md) reads a join of a report type as a child
relationship that a file, a description or a short list names, and a column as names joined by dots. The maintainer
asked why the snapshots of their orgs and repositories leave so many warnings. Report types were among the causes, and
their warnings weigh more than others: a warning `PATH_NOT_FOLLOWED` of a join bears on every answer about what refers
to a component, because the lookup field behind the join can have any name.

A look at a copy of the maintainer's snapshots, with forms and counts only, showed which names were refused. Public
repositories hold the same forms.

- **A join can be an object and its lookup field**, `Case$OwnerId` of a user. Salesforce writes it where the
  relationship of that lookup field has no name: a user has no relationship "cases I own", so nothing could name it. The
  dollar sign is in no name, so the whole join was refused, and with it every column behind it.
- **A column can say what a lookup field leads to**, `WorkItem-Case.Subject` of `AgentWork`. The field `WorkItemId` can
  lead to records of several objects, and the part after the hyphen says which one is meant. The hyphen is in no name
  either.
- **`Activities`** is the join of the tasks and events of a record. No description names a relationship `Activities`:
  Salesforce describes `Tasks`, `Events`, `OpenActivities` and `ActivityHistories`. The columns behind it are fields of
  `Activity`, the object that holds the fields of tasks and events.
- **A join can have the name of an object**, such as `Knowledge__kav`, where no relationship of that name is described.

The look also showed a fault that left no warning. The columns behind `Account.Contacts.CampaignMembers` were read as
fields of `CampaignMember`. Most of them are fields of `Campaign`: the related list of a contact is called "Campaign
History", and shows a campaign and the status of the member in one row. So an answer about a field
of a campaign lacked those report types, and one about a field of the campaign member of the same name could hold them
wrongly.

## Decision

1. **`Child$Lookup` joins the records of the object `Child` whose field `Lookup` leads to the object before it.** The
   join is a `references` to that field, `via: join`, at the tier of any other join, and the columns behind it are
   fields of `Child`. The child and the field may be custom. The field is resolved as the field at the end
   of a column is: a custom field that no file defines is `unresolved`, and one of Salesforce is taken as it is written,
   whether or not a description names it. The form is read in the joins and in the tables of the
   columns, and nowhere else: a column that holds a dollar sign is not read, with the warning `NAME_NOT_READ`.
2. **`Activities` leads to the object `Activity`, and `FeedItems` to `FeedItem`,** where the object before it has no
   child relationship of that name. The join `Activities` is a `references` to the object, because several lookup fields
   lead there and the name says none of them. The one of `FeedItems` is a `references` to `FeedItem.ParentId`, the only
   field that leads from a post to its record.
3. **A join with the name of an object leads to that object, `probable`,** where no relationship of that name is known
   and the snapshot knows the object: from its own file, a description, the list of the objects of the org or the model of
   the standard objects. It is a `references` to the object, since the lookup field is not known. Everything behind it is
   `probable` too. A custom object is left out, but for one of articles (`__kav`): the relationship of a custom lookup
   field ends with `__r`, so a join that ends with `__c` is in no form that is known.
4. **`Lookup-Object` in a column is the lookup field `Lookup`, and what follows it is read on `Object`,** `probable`,
   where the snapshot knows that object. The lookup field itself is as certain as in any other column. Where the snapshot
   does not know the object, the lookup field is read and the rest is not followed, with the warning. The name of a custom
   object counts as known, as everywhere: a field of one that nothing defines is `unresolved`. A column that ends with such a name is a `references` to the lookup field.
5. **A column alone that names a lookup field of Salesforce by its relationship is that field also where only the object
   says that it has it,** as `CampaignMemberRecordType` of a campaign is `CampaignMemberRecordTypeId`. Before, that was
   done for the lookup fields of the short list only.
6. **In a campaign history, a column is a field of the campaign member or of the campaign.** The campaign history is a
   join whose lookup field is `ContactId`, `LeadId` or `AccountId` of `CampaignMember`, whatever its name:
   `CampaignMembers` of a contact or a lead, and `PersonCampaignMembers` of an account. `CampaignMembers` of a campaign is
   none: there the members are the members. The first name of the column is looked for
   on both objects, by what the files, the descriptions and the model of the standard objects say of them (record
   [0187](0187-the-engine-ships-a-model-of-the-standard-objects.md)):

   | What is known of the field                                           | The column is a field of                                                   |
   | -------------------------------------------------------------------- | -------------------------------------------------------------------------- |
   | One has it, the other is known to lack it                            | That one, at the tier of any other column                                  |
   | One has it, nothing is known of the other                            | That one, `probable`                                                       |
   | Both have it, such as `Status`                                       | Both, `possible`                                                           |
   | Neither is known to have it, a field of a package or the record type | Both, `possible`                                                           |
   | Neither has it, a custom field                                       | None: it is `unresolved`, as on any other object                           |
   | Neither has it, or it is not known, a standard                       | None: it is not followed, with a warning that says that nothing says whose |

   A field of a package is one a repository has no file of, and a description lacks what the user may not see, so nothing
   says that neither object has it. Every object can have record types, and the model of the standard objects is of an org
   without one.

   A join behind the campaign history is a relationship of the member or of the campaign, and is not followed where both
   have one of that name. So a second `CampaignMembers` behind the first is the one of the campaign, as a member has no
   relationship of that name.

7. **What is not known stays a warning.** A relationship that no file, no description and no list names leaves the
   warning as before, and nothing is guessed from the sound of a name. Such names are left in the snapshots I looked at.

## What was considered

- **Leaving out the warnings of report types.** It would have lowered the number and nothing else. A report type that is
  not followed is a component an answer may lack.
- **Taking every column of the campaign history as a field of the campaign, or of both.** The first is wrong for the
  fields only a member has, such as `HasResponded`. The second gives an answer about any field of a member report types
  that cannot name it.
- **Referring from `Activities` to `Task` and `Event`.** A custom field of an activity is a field of `Activity`, and its
  file is of that object. A field named on a task would be found under another name than its file has.

## Consequences

- The fixture project has three report types more, of a form each: the cases of a user (`Case$OwnerId`), the activities
  of an account and the campaign history of a contact. Answer key v5 has their 18 references. Whether Salesforce takes
  the three files is for the next run of "Live org" to say, which deploys the project.
- A snapshot that is there is read in the new way by `orglens analyse <source>`. No new snapshot is needed.
- Nothing changes in the output or in the database. More references of report types are found, and fewer warnings are
  left. `CustomObject:activity` and fields of standard objects that no answer named before can be asked about.
- Run 29 of "Live org" showed that the Dependency API reports nothing of the report type the project had (record 0077).
  The pairs of the three new ones are counted with the same reason, `report-type`, or with those of standard fields and
  objects, and not listed. The next run says whether it reports anything of them.

## What is not known

- The rule for the campaign history rests on the columns of report types of one org and of public repositories: which
  names stand in that table, and which of the two objects has a field of that name. I found no page of the documentation
  of Salesforce that says it. That is why a field both objects have is `possible` on both.
- `WorkItem-Case` is read by its form and by the lookup field, which can lead to a case. I know no page of the
  documentation that describes the form.
- An account can be a campaign member where the org has turned that on. No snapshot I looked at holds such a report type,
  and I read its table as that of a contact.
- Whether a report type can join what a campaign history leads to beyond a second `CampaignMembers` was not seen.
