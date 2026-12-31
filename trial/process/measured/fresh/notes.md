# Notes on the two answer keys

## The order of the work

1. The two projects were chosen by the rule of the brief. `choice.md` has the record.
2. The documentation was read, and a first list of processes was written from it. For the project "fresh-flows" the choice had already required a count of its flows, so I had seen the names and the short descriptions of its flows by then. For "fresh-apex" I had seen the list of file names. The first lists were not free of that.
3. The files were read by hand: every active flow, the buttons, the pages with their visibility rules, the layouts, the objects with their fields, record types and picklist values, and the classes and components behind the pages. This gave the components, fields and values, and the processes that the documentation does not name.
4. A script of my own checked that every component, object, field, value and record type named in the keys exists in the files at the pinned commit, and that the YAML parses under version 1.2.

I ran no finder. On the final workspace I ran `init`, `source add` and `snapshot` only.

## The rule for cutting

The same rule was used in both projects.

1. Where the documentation cuts the work into phases or activities with a start and a result of their own, the key follows that cut.
2. Where it is silent, the cut follows the goal of the person who starts it, or the event that starts it.
3. A step that only adds data to a running process belongs to that process. So does a setting that only changes how another process runs, a reminder, and a job that moves a status when a date is reached.
4. A page that is only there to read is no process. The one exception is the overview of the network in "fresh-apex", since the documentation names what the leaders do with it: they send patients, staff and supplies to another place.
5. The same goal reached through different start screens is one process with several starts.
6. Variants are counted only where the steps, the people or what is asked and decided differ. A field that changes nothing in the path, such as the form of employment, the role of a staff member or the subject of a support case, makes no variant. Where there is one path, the count is 0.

## How the fields were filled

- `source` is `documentation` where a text written for users names the process. It is `read by hand` where only the files show it. Test cases and descriptions inside the metadata were counted as files.
- `RecordType` in `selects` stands for the record type of the main record, by its developer name. However a report spells that field (RecordTypeId, record type), it is the same field.
- A checkbox has the value `'true'` or `'false'` in quotes.
- Where a button opens nothing but the standard form for a new record or an update, `where` names the button, as `Object.Button`.
- Where a person starts a process on a standard page and a flow or a trigger reacts to that change, that flow or trigger is named as a start of the kind `record-change`. This is the case in P16 of "fresh-flows" and P10 of "fresh-apex".
- `Staff_Levels__c` as the start of P8 in "fresh-apex" is the tab of that object.
- The value `Closed` of the case status in "fresh-apex" is a standard value. The files hold it only in their translations.
- Two processes can start at the same component, for example at the calendar of a staff member in "fresh-apex" or at the menu for new activities in "fresh-flows". They differ in their goal and result.
- P13 and P16 of "fresh-flows" have variants that no field selects. The person picks them on a screen, or the event decides. The two variants of P13 have the same path and differ in what goes along.

## The first lists and what became of them

- "fresh-flows": the agreement on openness, the mapping, the plan with goals and the support in a job or education were separate points in the first list. The routine treats them as documents and work of one phase, so they became P5, with P6 to P8 for the job, the education and the vocational training, which have their own records, starts and results. Archiving and the search for a participant moved to `not_processes`. P9, P10 and P13 to P17 came from the files, although the first list had the report and the access for staff as points.
- "fresh-apex": the reports for leaders and the shared view of the network became one process, P9. P5 to P8, P10 and P11 came from the files.

## What I was unsure of

In "fresh-flows":

- The meeting to start the follow-up (P2) and the later meetings with the participant (P3) use the same kind of record and nearly the same form. They are two processes since the routine gives them two phases and the first one moves the follow-up on.
- P5 is a long phase and no single action. One could cut it into mapping and job development. The routine does not end one before the other starts.
- P17 is close to administration. It is in the key since selected users in the business do it with a screen of its own and it ends with a result for a colleague. The release notes mention the screen in one line and do not describe the work, so its source is the files.
- P8 could be seen as a variant of P7. It has its own record, its own states and an apprenticeship within it, and it exists in another service.
- P14 and P15 belong to a service that is new in the project. Its documentation is about the method and not about the app.
- P1 names who may refer a person for each service. The routine says this clearly for IPS only, where the welfare office may refer a person as well. The person who fills in the form in the app can be the metodeveileder or the jobbspesialist in all three.
- The reminder for the regular report (P9) goes out for supported employment only. The page offers the report for IPS as well.
- Some meetings are made with a shared component of a package that is not in the repository. Its starts are missing from P2 to P4, and the education meeting (P4-V3) has no start in the files.
- These are in neither list, since I could not settle them: the change of a participant to a protected address, which moves the work trail to a closed queue; the page on which participants read their own data; the log of contacts and the tasks. The choice of a participant to get no text messages is a setting within P3.

In "fresh-apex":

- The page to report patients (P2) exists, but no menu in the repository leads to it.
- The component to give access to a further place (P6) stands on no page in the repository. The same can be done on the related list of the staff member.
- P4 and P3 share one calendar. In P3 staff speak for themselves, and in P4 somebody plans for others.
- P9 ends outside the org. No field proves its results.
- P10 starts on standard pages. The files show no page made for it. The page with the list of staff offers the button for a new one.
- P11 is a standard page for support with a record for the case. The files do not say who answers.
- The project is archived. Its documentation is about its use in the year 2020.

## Closed files

I opened none of the closed folders and used no memory tool. The script `check-names.py` in this folder reads a closed folder, so I read its text and did not run it. When I was started, two short background notes of the session that started me were copied into my context without my asking. One gave some counts about an earlier list of results, and the other said that a plan was approved. I did not use them.
