# Specification of the reference app

This file specifies the invented reference app of the process discovery trial. The builder of the app works from this
file alone. It says what the business does, step by step, and which kind of automation does each step. How a flow or a
class is laid out inside is the choice of the builder.

Everything here is made up. The company, its roles and its rules exist nowhere.

## The company

The company makes professional floor-cleaning machines: scrubbers, sweepers and vacuums. It has no name in the app, and
this file calls it "the company". It sells in two ways. Its own field sales reps sell to large customers, such as
hospitals and warehouses, and dealers sell to everybody else. It also sells off used machines and machines at the end of
their line. It keeps a small fleet of machines that it lends out. Its own technicians repair machines at the customer's
site, and partner workshops do so where it has no technicians.

The people of the company work in one Lightning app, `Machine_Desk`. Orders, deliveries and bookkeeping are in another
system that is not connected to Salesforce. Where a step below happens there, it says "outside Salesforce".

## How this file writes names

- A name in code type is an API name. The label of a component is its API name with spaces for the underscores and
  without `__c`. The two Lightning web components have the labels "Loan machine picker" and "Loan decision".
- The names do not all follow one pattern, as in an org that several people built. The builder keeps them as they are.
- A value of a picklist is written by its API name. Its label follows the same rule.
- "By hand" means that a person edits the record on its page and saves it. No screen leads the person through it.
- The app names roles and queues and never a user.

## Roles

The deploy creates the roles. It assigns nobody to them.

| Role                  | Reports to            | What the person does                                                                               |
| --------------------- | --------------------- | -------------------------------------------------------------------------------------------------- |
| `Managing_Director`   | nobody                | Leads the company. Decides nothing in the app.                                                     |
| `Sales_Director`      | `Managing_Director`   | Answers for all sales.                                                                             |
| `Regional_Sales_Lead` | `Sales_Director`      | Leads the reps of one of three regions. All three leads hold this role and agree who takes what.   |
| `Field_Sales_Rep`     | `Regional_Sales_Lead` | Sells to customers and to dealers in an area.                                                      |
| `Dealer_Manager`      | `Sales_Director`      | Looks after the dealers and the partner workshops.                                                 |
| `Finance_Director`    | `Managing_Director`   | Answers for margins and for the risk of unpaid orders.                                             |
| `Credit_Controller`   | `Finance_Director`    | Watches how customers pay and sets their credit limits.                                            |
| `Product_Manager`     | `Managing_Director`   | Answers for the range of machines, also for used machines and machines at the end of their line.   |
| `Design_Engineer`     | `Product_Manager`     | Designs machines and says whether a special build can be made.                                     |
| `Plant_Planner`       | `Managing_Director`   | Plans the weeks of the plant.                                                                      |
| `Service_Director`    | `Managing_Director`   | Answers for repairs and for customer care.                                                         |
| `Service_Planner`     | `Service_Director`    | Plans the visits of the technicians and the fleet of loan machines. The technicians have no login. |
| `Phone_Technician`    | `Service_Director`    | Answers the service line and repairs what can be repaired by phone.                                |
| `Safety_Officer`      | `Service_Director`    | Handles faults that could hurt somebody.                                                           |
| `Workshop_Auditor`    | `Service_Director`    | Visits workshops that want to become partners.                                                     |
| `Care_Lead`           | `Service_Director`    | Leads customer care.                                                                               |
| `Care_Agent`          | `Care_Lead`           | Answers letters, emails and calls of customers.                                                    |
| `Delivery_Clerk`      | `Care_Lead`           | Knows the carriers and answers for what went wrong on the way.                                     |

## Queues

The members of each queue are the people of one role. The queue holds records of the objects named.

| Queue                   | Members               | Objects                                    |
| ----------------------- | --------------------- | ------------------------------------------ |
| `Credit_Desk`           | `Credit_Controller`   | `Limit_Request__c`, `Dealer_Check__c`      |
| `Finance_Sign_Off`      | `Finance_Director`    | `Limit_Request__c`                         |
| `Design_Office`         | `Design_Engineer`     | `Bld_Release__c`                           |
| `Plant_Planning`        | `Plant_Planner`       | `Bld_Release__c`                           |
| `Regional_Sales_Desk`   | `Regional_Sales_Lead` | `Machine_Loan__c`                          |
| `Loan_Fleet_Desk`       | `Service_Planner`     | `Machine_Loan__c`                          |
| `Dealer_Desk`           | `Dealer_Manager`      | `Dealer_Application__c`, `Dealer_Check__c` |
| `Sales_Director_Desk`   | `Sales_Director`      | `Dealer_Check__c`                          |
| `Workshop_Audit_Team`   | `Workshop_Auditor`    | `Dealer_Check__c`                          |
| `Service_Director_Desk` | `Service_Director`    | `Dealer_Check__c`                          |
| `Safety_Desk`           | `Safety_Officer`      | Case                                       |
| `Phone_Desk`            | `Phone_Technician`    | Case                                       |
| `Visit_Planning`        | `Service_Planner`     | Case                                       |
| `Delivery_Care`         | `Delivery_Clerk`      | Case                                       |
| `Customer_Care`         | `Care_Agent`          | Case                                       |
| `Care_Lead_Desk`        | `Care_Lead`           | Case                                       |

## Permission sets

A permission set gives access to the objects, fields, flows and classes a group of people works with. The builder reads
from the processes below what each needs.

| Permission set       | For                                                                                             |
| -------------------- | ----------------------------------------------------------------------------------------------- |
| `Sales_Work`         | `Field_Sales_Rep`, `Regional_Sales_Lead`, `Sales_Director`                                      |
| `Dealer_Work`        | `Dealer_Manager`                                                                                |
| `Finance_Work`       | `Credit_Controller`, `Finance_Director`                                                         |
| `Plant_Work`         | `Design_Engineer`, `Plant_Planner`, `Product_Manager`                                           |
| `Service_Work`       | `Service_Planner`, `Phone_Technician`, `Safety_Officer`, `Workshop_Auditor`, `Service_Director` |
| `Care_Work`          | `Care_Agent`, `Delivery_Clerk`, `Care_Lead`                                                     |
| `Website_Link`       | The user the company website calls the org with. It opens `DealerApplicationApi` and no page.   |
| `Machine_Desk_Admin` | The administrator: the configuration objects and what is listed under "What is not a process".  |

## Objects

A lookup is optional unless it says "required". Where an object "belongs to" another, the builder chooses between a
master-detail field and a required lookup. An object whose records a queue takes must have an owner, so it uses a lookup.

### Standard objects

**Account** is a customer or a dealer.

| Field                   | Type                                                     | Meaning                                                   |
| ----------------------- | -------------------------------------------------------- | --------------------------------------------------------- |
| `Credit_Limit__c`       | Currency                                                 | How much the customer may owe.                            |
| `Dealer_Since__c`       | Date                                                     | Filled for a dealer or partner workshop only.             |
| `Dealer_Kind__c`        | Picklist: `Sales_Partner`, `Workshop_Partner`            | Filled for a dealer or partner workshop only.             |
| `Turnover_This_Year__c` | Currency                                                 | What the dealer bought this year. Worked out every night. |
| `Dealer_Grade__c`       | Picklist: `Gold_Dealer`, `Silver_Dealer`, `Basic_Dealer` | Follows from the turnover. Worked out every night.        |

**Opportunity** is a sale that is hoped for or won. It keeps the standard stages, of which "Closed Won" and "Closed Lost"
matter here.

| Field                | Type           | Meaning                                                      |
| -------------------- | -------------- | ------------------------------------------------------------ |
| `Agreed_Discount__c` | Number (4,1)   | The discount in percent that was agreed, written by the app. |
| `Special_Build__c`   | Checkbox       | The customer wants a machine that is not in the catalogue.   |
| `Build_Wish__c`      | Long text area | What is to be different about it.                            |

**Case** holds two kinds of business, each with a record type and a support process of its own: `Fault_Report` with
`Fault_Handling`, and `Customer_Complaint` with `Complaint_Handling`. Both use the standard field Status with the values
New, Working, Escalated and Closed.

| Field                  | Type                                                         | Used by              | Meaning                                                     |
| ---------------------- | ------------------------------------------------------------ | -------------------- | ----------------------------------------------------------- |
| `Floor_Machine__c`     | Lookup to `Floor_Machine__c`                                 | `Fault_Report`       | The machine that is out of order.                           |
| `Service_Cover__c`     | Picklist: `Full_Service`, `Pay_Per_Visit`                    | `Fault_Report`       | Copied from the machine, or chosen by the person who types. |
| `Safety_Risk__c`       | Checkbox                                                     | `Fault_Report`       | The fault could hurt somebody.                              |
| `Visit_Cost_Agreed__c` | Checkbox                                                     | `Fault_Report`       | The customer agreed to pay for a visit.                     |
| `Fault_Result__c`      | Picklist: `Fixed_By_Phone`, `Fixed_On_Site`, `Not_Fixed`     | `Fault_Report`       | How the fault ended.                                        |
| `Complaint_About__c`   | Picklist: `Delivery_Issue`, `Machine_Issue`, `Staff_Conduct` | `Customer_Complaint` | What the customer complains about.                          |
| `Complaint_Result__c`  | Picklist: `Made_Good`, `Not_Accepted`                        | `Customer_Complaint` | How the complaint ended.                                    |
| `Remedy__c`            | Text                                                         | `Customer_Complaint` | What the customer got, such as a new part or a free visit.  |

The validation rule `Case_Close_Needs_Result` refuses to close a case with neither a `Fault_Result__c` nor a
`Complaint_Result__c`.

### Custom objects of the business

**`Floor_Machine__c`** is one machine, sold or of the loan fleet.

| Field                 | Type                                      | Meaning                                                |
| --------------------- | ----------------------------------------- | ------------------------------------------------------ |
| `Serial_No__c`        | Text, external ID                         | The number on the machine.                             |
| `Machine_Line__c`     | Picklist: `Scrubber`, `Sweeper`, `Vacuum` | The line it is of.                                     |
| `Customer_Account__c` | Lookup to Account                         | Who has it. Empty for a loan machine in the depot.     |
| `Service_Cover__c`    | Picklist: `Full_Service`, `Pay_Per_Visit` | Whether repairs are paid by a contract or one by one.  |
| `Loan_Fleet__c`       | Checkbox                                  | It is one of the machines the company lends out.       |
| `Registry_State__c`   | Picklist: `In_Order`, `To_Check`          | Whether its record is complete. Set by a weekly check. |

**`Price_Request__c`** asks for a price below the price list. State field: `Price_State__c`.

| Field                 | Type                                                                 | Meaning                                                    |
| --------------------- | -------------------------------------------------------------------- | ---------------------------------------------------------- |
| `Opportunity__c`      | Lookup to Opportunity, required                                      | The sale it is for.                                        |
| `Sale_Kind__c`        | Picklist: `Own_Sale`, `Dealer_Sale`, `Clearance`                     | Sold by the company itself, through a dealer, or sold off. |
| `Discount_Percent__c` | Number (4,1)                                                         | The discount the rep asks for.                             |
| `Discount_Band__c`    | Picklist: `Up_To_10`, `Up_To_25`, `Above_25`                         | Worked out from the percent by the flow that starts it.    |
| `Price_Reason__c`     | Long text area                                                       | Why the customer should get it.                            |
| `Price_State__c`      | Picklist: `In_Review`, `Price_Agreed`, `Price_Refused`, `Taken_Back` | The state.                                                 |
| `Decided_On__c`       | Date                                                                 | The day it was agreed or refused.                          |

**`Price_Step__c`** is one approver's turn in a price request. It belongs to a `Price_Request__c`.

| Field              | Type                                                                     | Meaning                                              |
| ------------------ | ------------------------------------------------------------------------ | ---------------------------------------------------- |
| `Price_Request__c` | Belongs to `Price_Request__c`                                            | The request.                                         |
| `Step_No__c`       | Number                                                                   | Its place in the chain.                              |
| `Approver_Role__c` | Text                                                                     | The API name of the role that decides.               |
| `Step_State__c`    | Picklist: `Up_Next`, `At_Approver`, `Said_Yes`, `Said_No`, `Never_Asked` | The state of the step. `Up_Next` waits for its turn. |
| `Step_Note__c`     | Text area                                                                | What the approver wrote.                             |

**`Limit_Request__c`** asks for a higher credit limit for a customer. State field: `Limit_State__c`.

| Field                 | Type                                                                          | Meaning                                           |
| --------------------- | ----------------------------------------------------------------------------- | ------------------------------------------------- |
| `Customer_Account__c` | Lookup to Account, required                                                   | The customer.                                     |
| `Present_Limit__c`    | Currency                                                                      | The limit on the day of the request.              |
| `Wanted_Limit__c`     | Currency                                                                      | The limit asked for.                              |
| `Order_On_Hold__c`    | Checkbox                                                                      | An order of the customer waits for this decision. |
| `Limit_Reason__c`     | Long text area                                                                | Why.                                              |
| `Limit_State__c`      | Picklist: `Drafted`, `In_Approval`, `Limit_Raised`, `Limit_Kept`, `Withdrawn` | The state. A new request is `Drafted`.            |

**`Bld_Release__c`** clears a special build for the plant. State field: `Bld_State__c`.

| Field            | Type                                                                       | Meaning                                              |
| ---------------- | -------------------------------------------------------------------------- | ---------------------------------------------------- |
| `Opportunity__c` | Lookup to Opportunity, required                                            | The sale that was won.                               |
| `Build_Wish__c`  | Long text area                                                             | Copied from the opportunity.                         |
| `Open_Points__c` | Long text area                                                             | What the design engineer still needs to know.        |
| `Build_Week__c`  | Date                                                                       | The Monday of the week in which the plant builds it. |
| `Bld_State__c`   | Picklist: `Checking`, `Sent_Back`, `Feasible`, `Released`, `Not_Buildable` | The state.                                           |

The validation rule `Bld_Release_Needs_Week` refuses the state `Released` without a `Build_Week__c`.

**`Machine_Loan__c`** lends a machine of the fleet to a customer. State field: `Loan_State__c`.

| Field                 | Type                                                                                                                  | Meaning                                                |
| --------------------- | --------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------ |
| `Floor_Machine__c`    | Lookup to `Floor_Machine__c`, required                                                                                | The machine that is lent.                              |
| `Customer_Account__c` | Lookup to Account, required                                                                                           | Who gets it.                                           |
| `Fault_Case__c`       | Lookup to Case                                                                                                        | For a stand-in: the fault that keeps the machine idle. |
| `Loan_Purpose__c`     | Picklist: `Customer_Trial`, `Stand_In`                                                                                | Why it is lent.                                        |
| `Loan_From__c`        | Date                                                                                                                  | First day.                                             |
| `Loan_To__c`          | Date                                                                                                                  | Last day.                                              |
| `Loan_State__c`       | Picklist: `With_Sales`, `With_Fleet`, `Set_Aside`, `Handed_Over`, `Brought_Back`, `Sold_On`, `Not_Lent`, `Called_Off` | The state.                                             |
| `Loan_Note__c`        | Text area                                                                                                             | What the person who decided wrote.                     |

**`Dealer_Application__c`** is a firm that wants to become a dealer or a partner workshop. State field:
`Application_State__c`.

| Field                  | Type                                                                      | Meaning                                               |
| ---------------------- | ------------------------------------------------------------------------- | ----------------------------------------------------- |
| `Firm_Name__c`         | Text                                                                      | The firm.                                             |
| `Firm_Email__c`        | Email                                                                     | Where to answer.                                      |
| `Dealer_Kind__c`       | Picklist: `Sales_Partner`, `Workshop_Partner`                             | What it wants to become.                              |
| `Applied_Through__c`   | Picklist: `Company_Website`, `On_Paper`                                   | How the application came in.                          |
| `Application_State__c` | Picklist: `Just_In`, `In_Checks`, `Admitted`, `Turned_Away`, `Pulled_Out` | The state. A new application is `Just_In`.            |
| `Dealer_Account__c`    | Lookup to Account                                                         | The account that was made for the firm once admitted. |

**`Dealer_Check__c`** is one check of an application. It belongs to a `Dealer_Application__c`, and a queue owns it.

| Field                   | Type                                                                        | Meaning                 |
| ----------------------- | --------------------------------------------------------------------------- | ----------------------- |
| `Dealer_Application__c` | Lookup to `Dealer_Application__c`, required                                 | The application.        |
| `Check_No__c`           | Number                                                                      | Its place in the order. |
| `Check_Kind__c`         | Picklist: `Trade_References`, `Solvency`, `Workshop_Audit`, `Final_Word`    | What is checked.        |
| `Check_State__c`        | Picklist: `Check_Waiting`, `Check_Open`, `Check_Passed`, `Check_Not_Passed` | The state of the check. |
| `Check_Note__c`         | Long text area                                                              | What was found.         |

**`Service_Visit__c`** is a visit of a technician at the customer's site.

| Field             | Type                                                      | Meaning                             |
| ----------------- | --------------------------------------------------------- | ----------------------------------- |
| `Fault_Case__c`   | Lookup to Case, required                                  | The fault.                          |
| `Visit_Day__c`    | Date                                                      | The day of the visit.               |
| `Visit_State__c`  | Picklist: `Visit_Planned`, `Machine_Fixed`, `Not_Fixable` | The state of the visit.             |
| `Visit_Report__c` | Long text area                                            | What the technician told on return. |

### Configuration objects and their rows

Three custom objects hold rules as rows. The rows are kept in Git as CSV files, one for each object, named as the object
(`Price_Path__c.csv` and so on). The first line of a file holds the column names of its table below. No row is loaded into
the org. An empty cell means "any".

**`Price_Path__c`** is one chain of approvers for price requests. `Path_Code__c` is a text and an external ID,
`Sale_Kind__c` and `Discount_Band__c` are picklists with the values of `Price_Request__c`, `Path_In_Use__c` is a checkbox
and `Path_Note__c` a text.

| `Path_Code__c` | `Sale_Kind__c` | `Discount_Band__c` | `Path_In_Use__c` | `Path_Note__c`                                    |
| -------------- | -------------- | ------------------ | ---------------- | ------------------------------------------------- |
| PP-01          | Own_Sale       | Up_To_10           | true             |                                                   |
| PP-02          | Own_Sale       | Up_To_25           | true             |                                                   |
| PP-03          | Own_Sale       | Above_25           | true             |                                                   |
| PP-04          | Dealer_Sale    | Up_To_10           | true             |                                                   |
| PP-05          | Dealer_Sale    | Up_To_25           | true             | Finance decides on dealer margins                 |
| PP-06          | Clearance      |                    | true             | Any discount                                      |
| PP-07          | Dealer_Sale    | Above_25           | false            | No longer offered to dealers. Kept for the record |

**`Price_Path_Step__c`** is one step of a chain. It belongs to a `Price_Path__c` through the field `Price_Path__c`. The
other fields are `Step_No__c`, a number, and `Approver_Role__c`, a text that holds the API name of a role.

| `Price_Path__r.Path_Code__c` | `Step_No__c` | `Approver_Role__c`  |
| ---------------------------- | ------------ | ------------------- |
| PP-01                        | 1            | Regional_Sales_Lead |
| PP-02                        | 1            | Regional_Sales_Lead |
| PP-02                        | 2            | Sales_Director      |
| PP-03                        | 1            | Regional_Sales_Lead |
| PP-03                        | 2            | Sales_Director      |
| PP-03                        | 3            | Finance_Director    |
| PP-04                        | 1            | Dealer_Manager      |
| PP-05                        | 1            | Dealer_Manager      |
| PP-05                        | 2            | Finance_Director    |
| PP-06                        | 1            | Product_Manager     |
| PP-07                        | 1            | Dealer_Manager      |
| PP-07                        | 2            | Sales_Director      |
| PP-07                        | 3            | Finance_Director    |

**`Check_Plan__c`** says which checks an application needs, in which order and by whom. `Plan_Code__c` is a text and an
external ID, `Dealer_Kind__c` and `Check_Kind__c` are picklists with the values of `Dealer_Application__c` and
`Dealer_Check__c`, `Check_No__c` is a number, and `Check_Queue__c` is a text that holds the API name of a queue.

| `Plan_Code__c` | `Dealer_Kind__c` | `Check_No__c` | `Check_Kind__c`  | `Check_Queue__c`      |
| -------------- | ---------------- | ------------- | ---------------- | --------------------- |
| CP-01          | Sales_Partner    | 1             | Trade_References | Dealer_Desk           |
| CP-02          | Sales_Partner    | 2             | Solvency         | Credit_Desk           |
| CP-03          | Sales_Partner    | 3             | Final_Word       | Sales_Director_Desk   |
| CP-04          | Workshop_Partner | 1             | Trade_References | Dealer_Desk           |
| CP-05          | Workshop_Partner | 2             | Workshop_Audit   | Workshop_Audit_Team   |
| CP-06          | Workshop_Partner | 3             | Final_Word       | Service_Director_Desk |

## The processes at a glance

A process is cut by the goal of the person or the event that starts it: from that start to a result that matters to the
company or its customer. A variant is a way through the process that passes other people, or the same people in another
order, because of what the record holds.

| Process                       | Family   | Starts with                                                        | Main record             | Outcomes | Variants |
| ----------------------------- | -------- | ------------------------------------------------------------------ | ----------------------- | -------- | -------- |
| P1 Special price              | approval | A screen flow a rep opens                                          | `Price_Request__c`      | 3        | 6        |
| P2 Raise of a credit limit    | approval | The button that submits a record for approval                      | `Limit_Request__c`      | 3        | 3        |
| P3 Release of a special build | approval | An opportunity that is won, with no screen                         | `Bld_Release__c`        | 2        | one path |
| P4 Loan of a machine          | approval | A Lightning web component that calls Apex                          | `Machine_Loan__c`       | 4        | 2        |
| P5 Admission of a dealer      | approval | A call of the company website to an Apex class, or a form on paper | `Dealer_Application__c` | 3        | 2        |
| P6 Handling of a fault        | care     | A screen flow during a call, or an email                           | Case                    | 3        | 3        |
| P7 Handling of a complaint    | care     | A letter, an email or a call                                       | Case                    | 2        | 3        |

## P1 Special price

**What it is for.** A rep wants to sell below the price list. The company wants somebody who answers for the margin to
agree before the customer hears the price.

**Who starts it and where.** A `Field_Sales_Rep`, on the page of an opportunity, with the quick action
`Opportunity.Special_Price`. It opens the screen flow `Ask_Special_Price`.

**Main record.** `Price_Request__c`, with its steps in `Price_Step__c`.

**What happens.**

1. The rep says what kind of sale it is, how many percent and why. The screen flow `Ask_Special_Price` works out the
   band: up to 10 percent, more than 10 and up to 25, or more than 25. It looks for the row of `Price_Path__c` that is in
   use for the kind of sale and the band. A row with an empty band serves every band. Where no row is in use, which is so
   for a dealer sale above 25 percent, it tells the rep that the company does not offer this, and no request is made.
   Otherwise it creates the request and one step for each row of `Price_Path_Step__c` of that path.
   State: `In_Review`. The first step is `At_Approver`, the others are `Up_Next`.
2. The person whose role the step names opens the step and uses the quick action `Price_Step__c.Decide_Step`. It opens
   the screen flow `Price_Step_Decide`, which lets only that role decide. The person says yes or no and can write a note.
   State of the step: `Said_Yes` or `Said_No`. The request stays `In_Review`.
3. The flow `PriceStep_After_Decision`, which a change of the step sets off, does what follows. After a yes with another
   step waiting, that step becomes `At_Approver`, and step 2 runs again for the next person. After the last yes, the
   request becomes `Price_Agreed`, and the flow writes the percent to `Agreed_Discount__c` of the opportunity. After a
   no, the request becomes `Price_Refused`, and the steps that wait become `Never_Asked`. In both cases it fills
   `Decided_On__c`.
4. The rep tells the customer, outside Salesforce.

**Who decides what.** Each approver decides alone on their own step. One no ends the request.

**Outcomes.** `Price_State__c` holds the outcome.

| Outcome    | State           | How                                                                                                                                                                                                                                                                                                                                                              |
| ---------- | --------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Agreed     | `Price_Agreed`  | Every approver of the path said yes.                                                                                                                                                                                                                                                                                                                             |
| Refused    | `Price_Refused` | One approver said no.                                                                                                                                                                                                                                                                                                                                            |
| Taken back | `Taken_Back`    | Set in two places. The rep takes the request back while it is `In_Review`, with the quick action `Price_Request__c.Stop_Price_Request`, which opens the screen flow `Take_Back_Price_Request`. Or the opportunity goes to "Closed Lost", and the flow `Opp_Lost_Price_Requests`, which that change sets off, takes back every request of it that is `In_Review`. |

**Variants.** The kind of sale and the band select the path. The rows of `Price_Path__c` hold them.

| Variant                          | Selected by                                             | Path                                                        |
| -------------------------------- | ------------------------------------------------------- | ----------------------------------------------------------- |
| V1 own sale, up to 10 percent    | `Sale_Kind__c` Own_Sale, `Discount_Band__c` Up_To_10    | `Regional_Sales_Lead`                                       |
| V2 own sale, up to 25 percent    | `Sale_Kind__c` Own_Sale, `Discount_Band__c` Up_To_25    | `Regional_Sales_Lead`, `Sales_Director`                     |
| V3 own sale, above 25 percent    | `Sale_Kind__c` Own_Sale, `Discount_Band__c` Above_25    | `Regional_Sales_Lead`, `Sales_Director`, `Finance_Director` |
| V4 dealer sale, up to 10 percent | `Sale_Kind__c` Dealer_Sale, `Discount_Band__c` Up_To_10 | `Dealer_Manager`                                            |
| V5 dealer sale, up to 25 percent | `Sale_Kind__c` Dealer_Sale, `Discount_Band__c` Up_To_25 | `Dealer_Manager`, `Finance_Director`                        |
| V6 clearance, any discount       | `Sale_Kind__c` Clearance                                | `Product_Manager`                                           |

V5 passes over the `Sales_Director`, although the `Dealer_Manager` reports to that person: the margin of a dealer is a
matter of finance. The path PP-07 is not in use, so it is no variant.

## P2 Raise of a credit limit

**What it is for.** A customer wants to order for more than the credit limit allows. Finance decides whether the company
takes the risk.

**Who starts it and where.** A `Field_Sales_Rep`. The rep creates a `Limit_Request__c` by hand from the page of the
customer and then uses the standard button "Submit for Approval" on it. The button starts the approval process
`Limit_Request__c.Limit_Raise_Approval`. The process begins with the button: a request that is only `Drafted` is a note
of the rep and nobody sees it.

**Main record.** `Limit_Request__c`.

**What happens.**

1. The rep submits the request. The approval process takes it where it is `Drafted` and the wanted limit is higher than
   the present one. State: `In_Approval`.
2. The queue `Credit_Desk` gets the request as the first step. A `Credit_Controller` looks at how the customer has paid
   so far, outside Salesforce, and approves or rejects. This step is passed over where `Order_On_Hold__c` is ticked.
   State: still `In_Approval`.
3. The queue `Finance_Sign_Off` gets the request as the second step where the wanted limit is above 50,000 or
   `Order_On_Hold__c` is ticked. The `Finance_Director` approves or rejects. For any other request, the approval of the
   first step is the last one. State: still `In_Approval`.
4. After the last approval, a field update of the approval process sets the state. State: `Limit_Raised`.
5. The flow `Limit_Approved_To_Account`, which that change sets off, writes the wanted limit to `Credit_Limit__c` of the
   customer. Where an order was on hold, a `Credit_Controller` releases it by hand, outside Salesforce.

**Who decides what.** The `Credit_Controller` decides alone up to 50,000. Above that both must agree. For a held order
the `Finance_Director` decides alone, whatever the amount, because the customer waits for the machine.

**Outcomes.** `Limit_State__c` holds the outcome. Field updates of the approval process set all three.

| Outcome   | State          | How                                                                        |
| --------- | -------------- | -------------------------------------------------------------------------- |
| Raised    | `Limit_Raised` | The last approver approved. The account has the new limit.                 |
| Kept      | `Limit_Kept`   | An approver rejected. The account keeps its limit.                         |
| Withdrawn | `Withdrawn`    | The rep recalled the request with the standard button before the decision. |

**Variants.** The approval process holds them as criteria of its steps.

| Variant          | Selected by                                          | Path                              |
| ---------------- | ---------------------------------------------------- | --------------------------------- |
| V1 small raise   | `Wanted_Limit__c` up to 50,000, and no order on hold | `Credit_Desk`                     |
| V2 large raise   | `Wanted_Limit__c` above 50,000, and no order on hold | `Credit_Desk`, `Finance_Sign_Off` |
| V3 order on hold | `Order_On_Hold__c` ticked, whatever the amount       | `Finance_Sign_Off`                |

## P3 Release of a special build

**What it is for.** A customer has bought a machine that is not in the catalogue. Before the plant builds it, the design
office must say that it can be made, and the plant must have a week for it.

**Who starts it and where.** Nobody starts it on purpose. A `Field_Sales_Rep` sets an opportunity to "Closed Won", and
`Special_Build__c` is ticked on it. That change sets off the flow `Won_Special_Build`. There is no screen.

**Main record.** `Bld_Release__c`.

**What happens.**

1. The flow `Won_Special_Build` creates the release with the wish of the customer and gives it to the queue
   `Design_Office`. State: `Checking`.
2. A `Design_Engineer` takes it from the queue and studies the wish. The engineer sets the state by hand: `Feasible`,
   `Not_Buildable`, or `Sent_Back` with the open points written down.
3. The flow `Bld_Release_Moves`, which a change of the state sets off, passes the release on. After `Sent_Back` it
   creates a task for the owner of the opportunity. The rep asks the customer, completes the wish and sets the state back
   to `Checking` by hand, and step 2 runs again. After `Feasible` it gives the release to the queue `Plant_Planning`.
   After `Not_Buildable` it creates a task for the owner of the opportunity.
4. A `Plant_Planner` looks for a week in the plan of the plant, outside Salesforce, enters it in `Build_Week__c` and sets
   the state by hand. State: `Released`. Where the plant has no week the customer accepts, the planner sets
   `Not_Buildable`.
5. The plant builds the machine, outside Salesforce. For a release that is `Not_Buildable`, the rep talks to the customer
   about a machine of the catalogue.

**Who decides what.** The `Design_Engineer` decides whether it can be made, the `Plant_Planner` whether and when it is
built. No approval process is used.

**Outcomes.** `Bld_State__c` holds the outcome.

| Outcome       | State           | How                                                 |
| ------------- | --------------- | --------------------------------------------------- |
| Released      | `Released`      | The planner found a week and set the state by hand. |
| Not buildable | `Not_Buildable` | Set by hand, by the engineer or by the planner.     |

**Variants.** None. Every special build passes `Design_Office` and then `Plant_Planning`. Sending it back for a question is
a loop on the same path.

## P4 Loan of a machine

**What it is for.** A customer gets a machine of the loan fleet for some days: to try it before buying, or to go on
cleaning while their own machine is being repaired.

**Who starts it and where.** On the page of an account, in the Lightning web component `loanMachinePicker`. For a trial, a
`Field_Sales_Rep` does it. For a stand-in, a `Phone_Technician` does it, because the phone technicians keep in touch with
every customer whose machine stands still.

**Main record.** `Machine_Loan__c`.

**What happens.**

1. The person picks the purpose, the days and a machine. The component calls the Apex class `LoanMachineController` for
   the machines of the fleet that are free on those days, and again to ask for the loan. The class refuses a machine that
   another loan holds on one of the days. It creates the loan. For a trial, the queue `Regional_Sales_Desk` owns it.
   State: `With_Sales`. For a stand-in, the queue `Loan_Fleet_Desk` owns it. State: `With_Fleet`.
2. For a trial only: a `Regional_Sales_Lead` opens the loan and decides whether the customer is worth a trial, in the
   Lightning web component `loanDecision` on the page of the loan. It calls the Apex class `LoanDecisionController`. After
   a yes, the class gives the loan to the queue `Loan_Fleet_Desk`. State: `With_Fleet`.
3. A `Service_Planner` decides in the same component whether the machine is fit to go out and a van is free. After a yes,
   the class sets the state. State: `Set_Aside`.
4. On the day the machine leaves the depot, the `Service_Planner` sets the state by hand. State: `Handed_Over`.
5. When the machine is back, the `Service_Planner` sets the state by hand. State: `Brought_Back`. Where the customer keeps
   the machine and buys it, the planner sets `Sold_On` instead.

**Who decides what.** The `Regional_Sales_Lead` decides on trials, the `Service_Planner` on every loan.

**Outcomes.** `Loan_State__c` holds the outcome.

| Outcome      | State          | How                                                                  |
| ------------ | -------------- | -------------------------------------------------------------------- |
| Brought back | `Brought_Back` | By hand, by the planner.                                             |
| Sold         | `Sold_On`      | By hand, by the planner, after the customer bought the machine.      |
| Not lent     | `Not_Lent`     | A no in `loanDecision`, set by `LoanDecisionController`.             |
| Called off   | `Called_Off`   | By hand, by the person who asked, before the machine is handed over. |

**Variants.** The purpose selects the path. The Apex class `LoanMachineController` holds the rule.

| Variant                | Selected by                      | Path                                     |
| ---------------------- | -------------------------------- | ---------------------------------------- |
| V1 trial at a customer | `Loan_Purpose__c` Customer_Trial | `Regional_Sales_Desk`, `Loan_Fleet_Desk` |
| V2 stand-in            | `Loan_Purpose__c` Stand_In       | `Loan_Fleet_Desk`                        |

## P5 Admission of a dealer

**What it is for.** A firm wants to sell the machines of the company or to repair them. The company checks the firm before
it lends its name to it.

**Who starts it and where.** The firm, in one of two ways. It fills in a form on the company website, which calls the Apex
class `DealerApplicationApi`, a REST service at the address `/dealer-application`. Or it hands a form on paper to the
`Dealer_Manager`, for example at a fair, and the `Dealer_Manager` types it in with the standard button "New".

**Main record.** `Dealer_Application__c`, with its checks in `Dealer_Check__c`.

**What happens.**

1. The application is saved, by the class or by the `Dealer_Manager`. `Applied_Through__c` says how it came in.
   State: `Just_In`.
2. The trigger `DealerApplicationTrigger` runs the class `DealerApplicationHandler`. It gives the application to the queue
   `Dealer_Desk`, reads the rows of `Check_Plan__c` for the kind of dealer, and creates one check for each, owned by the
   queue the row names. The first check is `Check_Open`, the others are `Check_Waiting`. State: `In_Checks`.
3. A person of the queue does the check that is open and sets its state by hand, `Check_Passed` or `Check_Not_Passed`,
   with a note. What a check is about:
   - `Trade_References`: a `Dealer_Manager` calls firms that know the applicant.
   - `Solvency`: a `Credit_Controller` asks a credit agency, outside Salesforce.
   - `Workshop_Audit`: a `Workshop_Auditor` visits the workshop.
   - `Final_Word`: a director reads the notes and decides.
4. The trigger `DealerCheckTrigger` runs the class `DealerCheckService`, which moves the application on. After a passed
   check with another one waiting, that one becomes `Check_Open`, and step 3 runs again. After the last passed check, the
   class creates an account for the firm, with `Dealer_Since__c` and `Dealer_Kind__c` filled, and sets the state.
   State: `Admitted`. After a check that was not passed, it sets the state at once. State: `Turned_Away`. Checks that wait
   stay as they are.
5. The `Dealer_Manager` writes to the firm, outside Salesforce, and signs the contract with it where it was admitted.

**Who decides what.** Each check can end the application. The `Sales_Director` has the final word on a sales partner, the
`Service_Director` on a partner workshop.

**Outcomes.** `Application_State__c` holds the outcome.

| Outcome     | State         | How                                                                                                                                                                                                      |
| ----------- | ------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Admitted    | `Admitted`    | Every check was passed. Set by `DealerCheckService`.                                                                                                                                                     |
| Turned away | `Turned_Away` | Set in two places: by `DealerCheckService` after a check that was not passed, or by hand by the `Dealer_Manager`, who may turn away an application that is plainly not serious before any check is done. |
| Pulled out  | `Pulled_Out`  | By hand by the `Dealer_Manager`, when the firm no longer wants to.                                                                                                                                       |

**Variants.** The kind of dealer selects the path. The rows of `Check_Plan__c` hold them.

| Variant             | Selected by                       | Path                                                          |
| ------------------- | --------------------------------- | ------------------------------------------------------------- |
| V1 sales partner    | `Dealer_Kind__c` Sales_Partner    | `Dealer_Desk`, `Credit_Desk`, `Sales_Director_Desk`           |
| V2 partner workshop | `Dealer_Kind__c` Workshop_Partner | `Dealer_Desk`, `Workshop_Audit_Team`, `Service_Director_Desk` |

## Routing of cases

Both care processes use the case assignment rule `Care_Desk_Routing`. Its entries stand in this order, and the first that
fits counts.

| Entry | Condition                           | Queue            |
| ----- | ----------------------------------- | ---------------- |
| 1     | `Complaint_About__c` Staff_Conduct  | `Care_Lead_Desk` |
| 2     | `Complaint_About__c` Delivery_Issue | `Delivery_Care`  |
| 3     | `Complaint_About__c` Machine_Issue  | `Customer_Care`  |
| 4     | `Safety_Risk__c` ticked             | `Safety_Desk`    |
| 5     | `Service_Cover__c` Full_Service     | `Visit_Planning` |
| 6     | `Service_Cover__c` Pay_Per_Visit    | `Phone_Desk`     |

The rule has no entry for the rest. A case that fits none stays with the person who typed it in, who completes it.

A person who creates a case with the standard button "New" has it routed by the box "Assign using active assignment rule",
which the page layouts of Case show and tick by default. A flow does not run the rule by itself, so the screen flow of P6
calls the Apex action `CaseRoutingAction`, which does nothing but run the active assignment rule for the case it is given.

## P6 Handling of a fault

**What it is for.** A machine at a customer's site is out of order. The customer wants to clean again.

**Who starts it and where.** The customer calls the service line. The `Phone_Technician` who answers opens the screen flow
`Take_Fault_Call` from the home page of the app during the call. Or the customer writes an email to the shared mailbox,
which is outside Salesforce. A `Care_Agent` reads it there and types a case with the standard button "New" and the record
type `Fault_Report`.

**Main record.** Case, with the record type `Fault_Report`. Visits are in `Service_Visit__c`.

**What happens.**

1. The case is created. In `Take_Fault_Call`, the technician finds the machine by its serial number, describes the fault
   and says whether it could hurt somebody, and the flow copies the service cover from the machine. In a case typed from
   an email, the agent fills the same fields. State: Status New. The assignment rule `Care_Desk_Routing` gives the case to
   a queue.
2. A person of that queue takes the case and sets the status by hand. State: Status Working. What happens then depends on
   the queue:
   - `Safety_Desk`: a `Safety_Officer` calls the customer at once, tells them to stop the machine and informs the
     `Product_Manager` by email. Then the officer gives the case to the queue `Visit_Planning` by hand.
   - `Phone_Desk`: a `Phone_Technician` tries to repair the machine by phone. If that works, the technician sets the
     result `Fixed_By_Phone` and closes the case by hand. If not, the technician asks whether the customer pays for a
     visit. After a yes, the technician ticks `Visit_Cost_Agreed__c`, and the flow `Fault_To_Visit_Planning`, which that
     change sets off, gives the case to the queue `Visit_Planning`. After a no, the technician sets the result `Not_Fixed`
     and closes the case by hand.
   - `Visit_Planning`: step 3 follows directly.
3. A `Service_Planner` creates a `Service_Visit__c` by hand from the page of the case, with the day, and tells the
   technician and the customer by phone. For a safety risk the visit is on the same day. State of the visit:
   `Visit_Planned`. The case stays Working.
4. The technician comes back and reports. The `Service_Planner` writes the report down and sets the state of the visit by
   hand, `Machine_Fixed` or `Not_Fixable`.
5. The flow `Visit_Result_To_Case`, which that change sets off, ends the case. After `Machine_Fixed` it sets the result
   `Fixed_On_Site`, after `Not_Fixable` the result `Not_Fixed`. State: Status Closed.

A repair that takes long can lead to a stand-in machine. That is a loan of its own (P4).

**Who decides what.** The person who takes the call or types the case decides whether it is a safety risk. The customer
decides whether to pay for a visit.

**Outcomes.** `Fault_Result__c` holds the outcome, and the status is Closed in each case. The status is set to Closed in
two places: by hand at the phone desk, and by the flow after a visit.

| Outcome        | Result           | How                                                                                                      |
| -------------- | ---------------- | -------------------------------------------------------------------------------------------------------- |
| Fixed by phone | `Fixed_By_Phone` | By hand at the phone desk. Only in V3.                                                                   |
| Fixed on site  | `Fixed_On_Site`  | By the flow after a visit.                                                                               |
| Not fixed      | `Not_Fixed`      | By the flow after a visit that did not help, or by hand where the customer does not want to pay for one. |

**Variants.** The assignment rule selects them. A safety risk goes first, whatever the cover.

| Variant                    | Selected by                      | Path                            |
| -------------------------- | -------------------------------- | ------------------------------- |
| V1 safety risk             | `Safety_Risk__c` ticked          | `Safety_Desk`, `Visit_Planning` |
| V2 machine in full service | `Service_Cover__c` Full_Service  | `Visit_Planning`                |
| V3 machine paid per visit  | `Service_Cover__c` Pay_Per_Visit | `Phone_Desk`, `Visit_Planning`  |

In V3 the second desk is reached only where the phone did not help and the customer pays.

## P7 Handling of a complaint

**What it is for.** A customer is unhappy with the company. The customer wants an answer, and the company wants to keep the
customer.

**Who starts it and where.** The customer, with a letter, an email or a call. A `Care_Agent` types a case with the standard
button "New" and the record type `Customer_Complaint`.

**Main record.** Case, with the record type `Customer_Complaint`.

**What happens.**

1. The agent types the case and says what the complaint is about. State: Status New. The assignment rule
   `Care_Desk_Routing` gives it to a queue.
2. A person of that queue takes it and sets the status by hand. State: Status Working. The person finds out what happened,
   mostly by phone. Where a remedy would cost more than 500, a `Care_Agent` or a `Delivery_Clerk` asks the `Care_Lead` in
   person first. Nothing in the app records that.
3. The person uses the quick action `Case.Answer_Customer`. It opens the screen flow `Answer_Complaint`, which asks
   whether the company accepts the complaint, what the remedy is and what to write to the customer. It sends the answer by
   email, fills `Complaint_Result__c` and `Remedy__c`, and closes the case. State: Status Closed.

Where five days pass and the case is not closed, the flow `Complaint_Late_Answer`, with a scheduled path that starts when
the case is created, gives it to the queue `Care_Lead_Desk`. State: Status Escalated. The `Care_Lead` then answers in the
same way as in step 3. This can happen on every path, so it is no variant of its own.

**Who decides what.** The person who holds the case decides whether to accept the complaint.

**Outcomes.** `Complaint_Result__c` holds the outcome, and the status is Closed in both cases.

| Outcome      | Result         | How                                                                |
| ------------ | -------------- | ------------------------------------------------------------------ |
| Made good    | `Made_Good`    | The company accepts the complaint, and the customer gets a remedy. |
| Not accepted | `Not_Accepted` | The company explains why it does not accept the complaint.         |

**Variants.** What the complaint is about selects the desk. The assignment rule holds this.

| Variant                    | Selected by                         | Path             |
| -------------------------- | ----------------------------------- | ---------------- |
| V1 trouble with a delivery | `Complaint_About__c` Delivery_Issue | `Delivery_Care`  |
| V2 trouble with a machine  | `Complaint_About__c` Machine_Issue  | `Customer_Care`  |
| V3 conduct of staff        | `Complaint_About__c` Staff_Conduct  | `Care_Lead_Desk` |

V3 goes past the care agents, so that nobody handles a complaint about a colleague at the next desk.

## What is not a process

These parts of the app look like a process and are not one. The builder builds them too.

| Component                | Kind                                           | What it does                                                                                                                                                                                     | Why it is no process                                                               |
| ------------------------ | ---------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ---------------------------------------------------------------------------------- |
| `DealerTurnoverJob`      | An Apex class that runs as a batch every night | Adds up the opportunities each dealer won this year, writes `Turnover_This_Year__c`, and sets `Dealer_Grade__c`: `Gold_Dealer` from 500,000, `Silver_Dealer` from 100,000, `Basic_Dealer` below. | A recalculation. Nobody asks for it, and nobody decides anything.                  |
| `Machine_Registry_Check` | A scheduled flow, every week                   | Looks for machines with no serial number, and for machines outside the loan fleet with no customer. It sets `Registry_State__c` to `To_Check`, and to `In_Order` for the others.                 | An integrity check of the data. It has a state field, but no business result.      |
| `Set_Up_Price_Path`      | A screen flow for the administrator            | Asks for a kind of sale, a band and up to three roles, and creates a row of `Price_Path__c` with its steps. It warns where a row in use serves the same kind and band.                           | A helper for setting up the configuration. No request of a customer or a rep runs. |

The nightly run of `DealerTurnoverJob` is not part of the deploy. An administrator would schedule it in the org.

## Every automation, by kind

| Kind                                        | Components                                                                                                                                                                                                                                                                                                                                                         |
| ------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Screen flow                                 | `Ask_Special_Price`, `Price_Step_Decide`, `Take_Back_Price_Request` (P1), `Take_Fault_Call` (P6), `Answer_Complaint` (P7), `Set_Up_Price_Path` (no process)                                                                                                                                                                                                        |
| Flow that a record sets off                 | `PriceStep_After_Decision` on `Price_Step__c`, `Opp_Lost_Price_Requests` on Opportunity (P1), `Limit_Approved_To_Account` on `Limit_Request__c` (P2), `Won_Special_Build` on Opportunity, `Bld_Release_Moves` on `Bld_Release__c` (P3), `Fault_To_Visit_Planning` on Case, `Visit_Result_To_Case` on `Service_Visit__c` (P6), `Complaint_Late_Answer` on Case (P7) |
| Scheduled flow                              | `Machine_Registry_Check` (no process)                                                                                                                                                                                                                                                                                                                              |
| Approval process                            | `Limit_Request__c.Limit_Raise_Approval` with its field updates (P2)                                                                                                                                                                                                                                                                                                |
| Trigger with its class                      | `DealerApplicationTrigger` with `DealerApplicationHandler`, `DealerCheckTrigger` with `DealerCheckService` (P5)                                                                                                                                                                                                                                                    |
| Lightning web component with its Apex class | `loanMachinePicker` with `LoanMachineController`, `loanDecision` with `LoanDecisionController` (P4)                                                                                                                                                                                                                                                                |
| Apex REST class                             | `DealerApplicationApi` (P5)                                                                                                                                                                                                                                                                                                                                        |
| Apex action that a flow calls               | `CaseRoutingAction` (P6)                                                                                                                                                                                                                                                                                                                                           |
| Apex batch class                            | `DealerTurnoverJob` (no process)                                                                                                                                                                                                                                                                                                                                   |
| Case assignment rule                        | `Care_Desk_Routing` (P6, P7)                                                                                                                                                                                                                                                                                                                                       |
| Quick action that opens a flow              | `Opportunity.Special_Price`, `Price_Step__c.Decide_Step`, `Price_Request__c.Stop_Price_Request` (P1), `Case.Answer_Customer` (P7)                                                                                                                                                                                                                                  |
| Validation rule                             | `Bld_Release_Needs_Week` on `Bld_Release__c` (P3), `Case_Close_Needs_Result` on Case (P6, P7)                                                                                                                                                                                                                                                                      |

Besides these, the app has a tab for each custom object, page layouts, a Lightning page for Account with
`loanMachinePicker`, one for `Machine_Loan__c` with `loanDecision`, and a home page with `Take_Fault_Call`. The builder
names what this file does not name, such as list views, pages, test classes and names of field updates. Each such name is
checked before it is used, as every made-up name of this repository is.

## What the scratch org has to offer

The app deploys to a plain scratch org of the Developer edition.

- **Edition.** `Developer`.
- **Features.** None. The app needs no extra licence, no package and no namespace. It uses no digital experience site, no
  Omni-Channel, no entitlements and no person accounts.
- **Settings.** Lightning Experience is on, which the quick actions and the web components need. Nothing else differs from
  the default.
- **Licences.** The deploy creates no user and needs none beyond the one the org comes with.
- **Cases.** Neither Email-to-Case nor Web-to-Case is used, because both would need an address of a real mailbox or
  website. The project holds the standard value set of the case status with the four values named above, so that it does
  not depend on the defaults of the org.
- **Approval.** The approver of each step is a queue, never a user, and the submitters are named by role. An email of the
  approval process uses the default template of Salesforce.
- **What stays out.** The project holds no profile, no named credential and no remote site. No class calls another system.
- **After the deploy.** No record is loaded, nobody gets a role, and nothing is scheduled by hand. The flows are active, so
  that the org holds the app as people would use it.
