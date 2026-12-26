# Notes on what the finder from flows did not find

These notes hold the keys against the last runs of the finder from flows with Apex. "Not found" is what the match rule
says, before any match was changed. Where a changed match finds the process after all, the note says so. "Variants not
found" lists the variants of a found process that no variant in the report fits by its values or its path.

## fundraising

Found by the rule: P2, P3, P4, P5, P6 and P10.

### Processes not found

- **P1 Record a gift from a donor.** The documentation names the gift (GiftTransaction) as the main record of outright
  gifts, pledge payments and other income. The report lists the four entries of the guided gift entry, each with the
  commitment (GiftCommitment) as its only main record. The gift stands in the same flow, in the elements that create it,
  so the work is there and the second record is missing. The entry on a commitment records a payment and nothing else, so
  its match is changed to P1, and P1 counts as found after that change.
- **P7 Grant request.** The documentation has a gift officer carry an opportunity with the record type Grant to Awarded or
  Declined. The report lists nothing in its place. The process runs by hand on a standard page of Salesforce. In the
  project it stands only in a record type, a sales process and the list of stages.
- **P8 Major gift cultivation.** The documentation has a gift officer carry an opportunity with the record type Major_Gift
  to Pledged or Declined, with the tasks of an action plan. The report lists nothing in its place. In the project it
  stands in the record type, the list of stages and the action plan template FQS_Moves_Management, and no flow or class
  runs it.
- **P9 Stewardship plan for a donor.** The documentation has a gift officer launch an action plan on the donor and work off
  its tasks. The report lists nothing in its place. It stands in the action plan template FQS_Stewardship alone.

### Variants not found

- **P2, all three: pledge, grant payout, recurring gift.** The three kinds are a value of
  FQS_Gift_Commitment_Category__c. The report lists the three values among the outcomes, and as variants the two ways of a
  technical decision, Decide_GTD_After. The kind is chosen on screens of the flow FQS_Guided_Gift_Entry_Account: recurring
  or not on the first screen, pledge or grant payout on the screens Details_Pledge and Details_Scheduled.
- **P4, all five templates of a batch.** The report lists no variant. The template is a choice on the first screen of
  FQS_Create_Gift_Batch, and its five values stand in the step that creates the batch.
- **P5, the donor without an email address or who wants no email.** The report lists two variants, and both are ways of
  sending the email, with the full or with a partial tax deduction. The way to a person stands in the next decision of the
  same flow, Route_Email_Or_Task, which asks for the address and the wish of the donor. The queue that gets the task is
  looked up by its name in the flow.
- **P6, the gift of the entry tier.** The two other tiers are found by their values. The entry tier is the way "otherwise"
  of the decision Resolve_Gift_Tier, so the report lists it without a value. See also the last part of these notes.
- **P10, the three models of a year.** The key counts them and writes none out. The report lists two variants, for event
  campaigns and for all others, which come from the flow that sets up the list of member statuses. By number they cover
  two of the three, but they are something else. The models are a choice on the screen Screen_Choose_Model of the flow, and
  no field keeps the choice.

## stakeholder

Found by the rule: P3, without variants in the key.

### Processes not found

- **P1 Set up and keep a household.** The documentation describes work on a household, which is an account. The report lists
  the right screen, SMQS_Screen_Manage_Household, with the relationship between two members as its main record. That
  record is a side step of the flow. The account is created there too, in the element Create_New_Household_Account. With
  the changed match, P1 is found. Its two variants, a new household and a change of an existing one, are not listed. They
  stand on the screen Create_New_Or_Existing_Household and in the decisions around it.
- **P2 Keep the contact information of a stakeholder up to date.** The documentation describes work on the address, the phone
  and the email of a stakeholder. The report lists the right screen, SMQS_Screen_Manage_ContactPoints, with the phone as
  its main record and the kinds of phone as its outcomes. With the changed match, P2 is found. The report lists two ways,
  adding and managing, in place of the three variants address, phone and email. The three stand in the decision
  Decision_Route_Type and in three subflows. The buttons that mark an address as undeliverable or a phone as invalid are
  quick actions that change a record, and the report does not name them.
- **P4 Record the affiliation of an individual with an organization, and P5 Record the affiliation between two groups.** The
  documentation tells three kinds of relationship apart, each with its own object. The report lists one process for the
  screen that starts all three, with the record of P3. The records of P4 and P5 are created in the same flow, behind the
  decision What_type_of_record_to_create. In the first run the same row had the record of P4, so P4 was found then and P3
  was not.

## title-change

Found by the rule: P1.

### Variants not found

- **P1, both: hired more than 60 days ago without an approval, hired 60 days ago or less with the approval of the manager.**
  The report lists no variant, though it has all the results. The two ways stand in the decision Hire_Date of the flow
  Agent_Case_Flow_Title_Change, on a computed number of days, so no value of a field selects them. The manager is the
  approver of the approval process Employee_Title_Change_Approval, a user field of the case.

## travel

Found by the rule: P1 and P2, with both variants of P2. Nothing is missing. The questionnaire after the trip, the third
outcome of P1, is not among the outcomes of the row. It lies in an OmniStudio part outside the folder that is read, and in
that folder only its value in the list of statuses and on the status path stands.

## pmm

Found by the rule: P3, P4 and P6.

### Processes not found

- **P1 Plan and run a program with its services and cohorts.** The help texts tell of a program with a status, a planned
  start and end and the people it is for. The report lists nothing in its place. It runs by hand on standard pages of
  Salesforce, and in the project it stands in the object and its list of statuses.
- **P2 Enroll a client in a program and follow them to the end.** The help texts and labels tell of the stages from an
  application to Completed or Withdrawn. The report lists nothing in its place. It starts with quick actions that open the
  standard form for a new program engagement or with the window newProgramEngagement, and people move it on by hand, on a
  path that lists the stages. No class creates or moves it.
- **P5 Hold a session and track attendance.** The labels tell of a session whose attendance is taken and which is then
  complete. The report lists the right component, attendance, with the service delivery as its main record in place of the
  session. With the changed match, P5 is found. The status of the session is set in the JavaScript of the component, and
  a setting can replace the value Complete.

### Variants not found

- **P3, all four: a single session, a daily, a weekly and a monthly series.** The report lists no variant. They are the
  values of the field Frequency__c, chosen in the window newServiceSchedule. The class ServiceScheduleService makes the
  dates from them.
- **P6, both: for one client, for a group of clients.** The report lists no variant. For one client the quick actions open
  the standard form of Salesforce. For a group there is a component of its own, groupServiceDeliveries, inside the
  component that the report lists. No field keeps the difference.

## volunteers

Found by the rule: P1, P2, P3, P4, P5, P6 and P8. P2 is found through the wrong row: the page
VolunteersBatchJobsProgress, a helper for the nightly job, shares an outcome with it. The right row is
PersonalSiteJobListing, which has the contact as its main record. Without the change, P2 counts as found for a wrong
reason.

### Processes not found

- **P7 Plan the repeating shifts of a job.** The labels and help texts tell of a schedule on a job from which the shifts are
  created. The report lists the row "Volunteer Hours: Status", which starts at the right trigger, VOL_JRS_MaintainShifts,
  and at the nightly job. Its main record is the volunteer hours in place of the schedule, because the nightly job also
  serves the repeating work of a volunteer. The rule matched that row to P3. With the changed match, P7 is found.
- **P9 Send an email to the volunteers of a campaign, a job or a shift.** The labels tell of a page from which the volunteer
  manager writes to all volunteers of one of the three. The report lists the right page, SendBulkEmail, with the job as its
  main record. That comes from a step which saves the text of the email on a job to have it cleaned by Salesforce, and
  then takes the save back, so nothing is written. With the changed match, P9 is found. Its
  three variants are not listed. They stand in the class VOL_CTRL_SendBulkEmail, which looks at which id the page was
  opened with.

### Variants not found

The report lists no variant for any process of this source, and the key counts them without writing any out.

- **P1, three:** the person is on file, or is new and kept as a contact, or is new and kept as a lead. They stand in the
  class VOL_SharedCode, which looks for a contact that fits, and for the lead in the second page, VolunteersSignup.
- **P2, three:** for a shift, for a job without shifts, for a job whose sign-up is on another website. They stand in what the
  page VolunteersJobListingFS shows for a job, which depends on its number of shifts and on the field External_Signup_Url__c.
- **P3, two:** to a job, to a shift of a job. They stand in the class VOL_CTRL_VolunteersFind, which asks whether a shift was
  chosen.
- **P4, two:** for a shift, for a time frame without a shift. They stand in the class VOL_CTRL_VolunteersReportHours, in the
  same form.
- **P6, two:** with sample jobs and shifts, as a copy of an earlier campaign. They stand in the class
  VOL_CTRL_VolunteersCampaignWizard, which asks whether a campaign to copy was chosen.

## reference-app

Found by the rule: P1, P2, P4, P5, P6 and P7, with all variants of P2 and P5.

### Processes not found

- **P3 Release of a special build.** The specification starts it with a sale that is won and ends it with Released or
  Not_Buildable, both set by hand. The report cuts it in two. The row "Opportunity" has the start, the flow
  Won_Special_Build, with the opportunity as its main record. The row "Bld Release" has the right record but starts at the
  flow Bld_Release_Moves, in the middle. The two are joined only by what people do: an engineer takes the release from a
  queue and sets its state. With the match changed for the row "Opportunity", P3 is found. The two results stand in the
  list of states, and one of them also in a decision of Bld_Release_Moves.

### Variants not found

- **P1, all six paths of a special price.** The specification selects a path by the kind of sale and the band of the
  discount, in the rows of Price_Path__c and Price_Path_Step__c. The rule matched P1 to the row in which a lost sale takes
  requests back, which has no variant. The row Ask Special Price lists three, by the kind of sale alone, and joins the
  approvers of all bands into one path. Only the clearance is right there, because it has one path for any discount. With
  the changed match that one is found and five are still missing.
- **P4, both: a trial at a customer, a stand-in.** The report lists no variant. The specification sends a trial to
  Regional_Sales_Desk first and a stand-in straight to Loan_Fleet_Desk. The rule stands in a condition of the Apex class
  LoanMachineController.
- **P6, all three: a safety risk, a machine in full service, a machine paid per visit.** The report lists the two record
  types of Case as variants of the row that the rule matched, and none for the screen flow that takes the call. The three
  stand in the case assignment rule Care_Desk_Routing, with their fields, their values and their queues.
- **P7, all three: a delivery, a machine, the conduct of staff.** The report lists the two record types of Case in their
  place, one of which is the other process. The three stand in the same assignment rule.

## Entries of a key that now look wrong or weak

No key was changed.

- **fundraising, P6-V1.** The key selects the variant by FQS_Is_Entry_Gift__c = true. The flow never asks for that field. The
  entry tier is what is left when a gift is of neither other tier, and gifts too small for any tier go the same way. The
  value describes most of these gifts and does not select the way, so the entry asks for something the project does not
  say.
- **volunteers, the notes on the workflow rule "Volunteer Signup - Contact".** The key calls it a step of P1. Its description
  in the project says that it also runs after a sign-up on the page for jobs, so it is a step of P2 as well. No entry of the
  key depends on this.
- **volunteers, P9.** The main record, the volunteer hours, is a weak choice. The page reads the hours to find who gets the
  email and never changes them. The campaign, the job or the shift from which the email is sent is what a user would name,
  and there are three of them. The key itself says that it was unsure.
- **stakeholder, P2.** The main record, the account, is right for the person at work and weak for a comparison with files. The
  records that change are the address, the phone and the email. The key says so itself. A list that names
  one of these three as the record does not match.
- **fundraising, P1 and P2.** Not wrong, but strict: one screen flow does both, and the documentation presents it as one
  feature. The cut follows the two primary records that the document on the entry scenarios names.
