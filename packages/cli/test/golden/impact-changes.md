## What refers to the changes

From commit `<base>` to commit `<head>` of `project`, by OrgLens <version>.
The second commit removes 2 components and changes 1, and 1 member or element of them differs.
The answer is not complete: the 3 answers are not complete, as each says below.

3 changes are asked about, and 34 components refer to them. A component without an answer differs only through its parts, which are asked about. The answers about 2 changes are judged on a delete or a change of type. Salesforce refuses a change because of 12 of their results. 4 break and 13 still work.

| Change | Component | Asked in | Found | Complete | Verdicts |
| --- | --- | --- | ---: | --- | --- |
| changed | `ApexClass:invoicepricing` | – | – | – | – |
| changed | ↳ `ApexClass:invoicepricing#method:discount(account)` | second commit | 5 | no | – |
| removed | `CustomField:invoice__c.paid_date__c` | first commit | 29 | no | 12 refused, 4 breaks, 13 reached |
| removed | `CustomField:invoice__c.unused_field__c` | first commit | 0 | no | none |

### Access gained and lost

Access of commit `<head>` held against commit `<base>`: 1 profile, permission set or muting permission set gains or loses access. No user is named: which users hold a profile or a permission set is kept in records of the org, which OrgLens does not read.

Gains is what commit `<head>` gives and commit `<base>` does not, and loses the other way round. Of a muting permission set, it is what it takes away from the permission sets of its groups.

| Type | Name | Component | Gains | Loses |
| --- | --- | --- | --- | --- |
| PermissionSet | `Invoice_Manager` | `CustomField:invoice__c.paid_date__c` (removed) | – | read, edit |

<details>
<summary><code>ApexClass:invoicepricing#method:discount(account)</code>: 5 components refer to it</summary>

The answer is not complete: 3 types are not analysed yet, and 3 types are read only in part, and 4 warnings of the analysis bear on the answer.

| Depth | Component | Confidence | Kind | Refers to | Where |
| ---: | --- | --- | --- | --- | --- |
| 1 | `ApexClass:standardpricing` | confirmed | calls | `ApexClass:invoicepricing#method:discount(account)` | `force-app/main/default/classes/StandardPricing.cls:14` |
| 1 | `ApexClass:standardpricing#method:discount(account)` | confirmed | calls | `ApexClass:invoicepricing#method:discount(account)` | `force-app/main/default/classes/StandardPricing.cls:14` |
| 2 | `ApexClass:standardpricing#method:price(invoice__c)` | confirmed | calls | `ApexClass:standardpricing#method:discount(account)` | `force-app/main/default/classes/StandardPricing.cls:10` |
| 3 | `ApexClass:invoicepricingtest` (test) | probable | calls | `ApexClass:standardpricing#method:price(invoice__c)` | `force-app/main/default/classes/InvoicePricingTest.cls:20` |
| 3 | `ApexClass:invoicepricingtest#method:pricesthelineslessthediscount()` (test) | probable | calls | `ApexClass:standardpricing#method:price(invoice__c)` | `force-app/main/default/classes/InvoicePricingTest.cls:20` |

</details>

<details>
<summary><code>CustomField:invoice__c.paid_date__c</code>: 29 components refer to it</summary>

The answer is not complete: 3 types are not analysed yet, and 3 types are read only in part, and 4 warnings of the analysis bear on the answer.
Each component is judged on the delete.
Salesforce refuses the delete because of 12 of them. 4 break and 13 still work.

| Verdict | Depth | Component | Confidence | Kind | Refers to | Where |
| --- | ---: | --- | --- | --- | --- | --- |
| refused | 1 | `ApexClass:invoiceaccess` | confirmed | reads | `CustomField:invoice__c.paid_date__c` | `force-app/main/default/classes/InvoiceAccess.cls:27` |
| refused | 1 | `ApexClass:invoiceaccess#method:checked()` | confirmed | reads | `CustomField:invoice__c.paid_date__c` | `force-app/main/default/classes/InvoiceAccess.cls:27` |
| refused | 1 | `ApexClass:invoiceservice` | confirmed | reads | `CustomField:invoice__c.paid_date__c` | `force-app/main/default/classes/InvoiceService.cls:21` |
| refused | 1 | `ApexClass:invoiceservice#method:markpaid(id)` | confirmed | reads | `CustomField:invoice__c.paid_date__c` | `force-app/main/default/classes/InvoiceService.cls:21` |
| refused | 1 | `ApexClass:invoiceservicetest` (test) | confirmed | reads | `CustomField:invoice__c.paid_date__c` | `force-app/main/default/classes/InvoiceServiceTest.cls:17` |
| refused | 1 | `ApexClass:invoiceservicetest#method:marksaninvoiceaspaid()` (test) | confirmed | reads | `CustomField:invoice__c.paid_date__c` | `force-app/main/default/classes/InvoiceServiceTest.cls:17` |
| refused | 1 | `ApexClass:invoicetriggerhandler` | confirmed | writes | `CustomField:invoice__c.paid_date__c` | `force-app/main/default/classes/InvoiceTriggerHandler.cls:22` |
| refused | 1 | `ApexClass:invoicetriggerhandler#method:beforeupdate(list<sobject>,map<id,sobject>)` | confirmed | writes | `CustomField:invoice__c.paid_date__c` | `force-app/main/default/classes/InvoiceTriggerHandler.cls:22` |
| refused | 1 | `Flow:invoice_purge_void` | confirmed | reads | `CustomField:invoice__c.paid_date__c` | `force-app/main/default/flows/Invoice_Purge_Void.flow-meta.xml:14` |
| refused | 1 | `Flow:invoice_purge_void#element:was_never_paid` | confirmed | reads | `CustomField:invoice__c.paid_date__c` | `force-app/main/default/flows/Invoice_Purge_Void.flow-meta.xml:14` |
| refused | 1 | `ValidationRule:invoice__c.paid_requires_paid_date` | confirmed | reads | `CustomField:invoice__c.paid_date__c` | `force-app/main/default/objects/Invoice__c/validationRules/Paid_Requires_Paid_Date.validationRule-meta.xml:7` |
| refused | 1 | `WorkflowRule:invoice__c.stamp_code_when_paid` | confirmed | reads | `CustomField:invoice__c.paid_date__c` | `force-app/main/default/workflows/Invoice__c.workflow-meta.xml:113` |
| breaks | 1 | `ApexClass:invoicequeries` | probable | reads | `CustomField:invoice__c.paid_date__c` | `force-app/main/default/classes/InvoiceQueries.cls:29` |
| breaks | 1 | `ApexClass:invoicequeries#method:paidinvoices()` | probable | reads | `CustomField:invoice__c.paid_date__c` | `force-app/main/default/classes/InvoiceQueries.cls:29` |
| breaks | 1 | `ApexClass:invoiceselector` | probable | reads | `CustomField:invoice__c.paid_date__c` | `force-app/main/default/classes/InvoiceSelector.cls:6` |
| breaks | 1 | `ApexClass:invoiceselector#method:bystatus(string)` | probable | reads | `CustomField:invoice__c.paid_date__c` | `force-app/main/default/classes/InvoiceSelector.cls:6` |
| reached | 1 | `PermissionSet:invoice_manager` | confirmed | grants | `CustomField:invoice__c.paid_date__c` | `force-app/main/default/permissionsets/Invoice_Manager.permissionset-meta.xml:40` |
| reached | 2 | `ApexClass:invoicecontroller` | confirmed | calls | `ApexClass:invoiceservice#method:markpaid(id)` | `force-app/main/default/classes/InvoiceController.cls:20` |
| reached | 2 | `ApexClass:invoicecontroller#method:pay(id)` | confirmed | calls | `ApexClass:invoiceservice#method:markpaid(id)` | `force-app/main/default/classes/InvoiceController.cls:20` |
| reached | 2 | `ApexClass:invoicepaidaction` | confirmed | calls | `ApexClass:invoiceservice#method:markpaid(id)` | `force-app/main/default/classes/InvoicePaidAction.cls:8` |

9 more are not listed here. `orglens impact "CustomField:invoice__c.paid_date__c" --source project --change delete` lists them in a snapshot of commit `<base>`, such as `orglens snapshot project --ref <base>` takes.

</details>

<details>
<summary><code>CustomField:invoice__c.unused_field__c</code>: nothing that was analysed refers to it</summary>

The answer is not complete: 3 types are not analysed yet, and 3 types are read only in part, and 4 warnings of the analysis bear on the answer.

</details>

<sub>OrgLens lists what refers to each change. Of a removed component and of a field whose type changed, it judges each result by its rules, and says `unknown` where no rule covers it. What an answer does not cover is listed in full where its change is asked about alone with `orglens impact`, in a snapshot of the same commit or source.</sub>
