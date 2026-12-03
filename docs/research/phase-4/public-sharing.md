# The sharing and the checks of access of the public codebases

Work package 7 of the [Phase 4 plan](../../plans/phase-4.md) is accepted when "the counts of the package folders of the
public codebases match finding 6, or the note explains the difference". This note holds that comparison, for the
keywords of sharing and the checks of access that record
[0130](../../adr/0130-the-sharing-of-a-class-and-how-a-statement-runs.md) has the analysis keep. Claims are marked
`[test]` where `extraction-corpora.test.ts` holds them, `[run]` where a short script of the author that is not in the
repository gave them, and `[read]` where the author read the source.

## How it was taken

`[test]` The codebases are those of `fixtures/corpora.toml`, at the commits it pins, read on 3 December 2026 in the
package folders it names, as a snapshot reads them. Finding 6 counts the class files whose text holds the words of a
keyword of sharing or of a check of access, without case, comments included. The test counts the same words in the
same files (`SHARING_WORDS` and `CHECK_WORDS`), and beside them what the analysis keeps: the keyword of each class and
inner class (`attrs.sharing`), and how each statement runs (`attrs.runs` and `attrs.how` of its reads and writes). It
also counts the words in the code alone, with the comments and the contents of the strings blanked out.

`[run]` The breakdowns below that the test does not hold, file by file, come from a script of the author that analysed
each codebase with the engine of the branch and wrote one row per class file.

## The words match finding 6

`[test]` Of the 2,074 class files, 1,120 hold `with sharing`, 93 `without sharing`, 143 `inherited sharing` and 135 a
word of a check, as finding 6 counts. The test that sums the table of every codebase holds the four numbers, and the
test of each codebase holds its own.

`[run]` Finding 6 counts `as user` as a word. Without a word boundary after `user`, one more file counts, which writes
`as UserInfo` and holds no check, and the count is 136. The test uses the boundary.

## Sharing: the analysis finds every keyword the code declares

`[test]` The analysis keeps a keyword for each class and each inner class:

| | Classes of the files | Inner classes |
| --- | ---: | ---: |
| `with` | 1,111 | 36 |
| `without` | 83 | 25 |
| `inherited` | 137 | 11 |
| `none` | 698 | 1,140 |
| interface | 37 | |
| enum | 8 | |
| All | 2,074 | 1,212 |

`[test]` For each file and each keyword, the words stand in the code exactly where the analysis keeps that keyword for
the class of the file or for one of its inner classes. So the files differ from finding 6 only where the words stand
outside the code. `[run]` The columns after the first:

| Keyword | Files with the words (finding 6) | in the code | declared by the class | declared only by an inner class | words only in comments | words only in strings |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| `with` | 1,120 | 1,113 | 1,111 | 2 | 3 | 4 |
| `without` | 93 | 92 | 83 | 9 | 0 | 1 |
| `inherited` | 143 | 142 | 137 | 5 | 0 | 1 |

`[run]` 13 files hold more than one keyword in the code, of the class and of its inner classes, and count once for each,
as in finding 6. 2 of the files whose class declares none have an inner class that declares one.

## Checks: 51 of the 135 files have a statement the analysis marks

`[test]` Of the 135 files with the words of a check, 112 hold them in the code, and 51 have a read or a write of a
query, a search or a DML statement that the analysis marks as running as the user or after a check (`runs` `user` or
`checked`). The numbers of each codebase:

| Codebase | Words | in the code | Marked |
| --- | ---: | ---: | ---: |
| Apex Recipes | 23 | 22 | 17 |
| Nebula Logger | 10 | 10 | 0 |
| NPSP | 58 | 47 | 13 |
| PMM | 11 | 11 | 6 |
| Volunteers for Salesforce | 16 | 9 | 3 |
| Outbound Funds | 4 | 4 | 3 |
| Coral Cloud | 7 | 7 | 7 |
| EDA | 6 | 2 | 2 |
| All | 135 | 112 | 51 |

`[run]` Of the 51 marked files, 49 hold the words in the code. The other 2 hold them only in the text of a query, which
the test blanks as a string and the analysis reads: `RD2_ERecurringDonationsSelector` of NPSP and `ChatterGroupMapper`
of EDA. The 84 files that are not marked are of these kinds:

| Kind | Files |
| --- | ---: |
| The words stand only in comments | 15 |
| The words stand only in strings that no statement of the file runs: `UTIL_Query` of NPSP, which builds the text of `WITH SECURITY_ENFORCED` for others, and 5 tests | 6 |
| The words stand in the code of a class that runs no query, search or DML: helpers of checks, such as `fflib_SecurityUtils`, `UTIL_Permissions` and `PermissionValidator`, and classes that check and hand the result on | 27 |
| The same in a test class | 3 |
| A test class with statements: the words stand in the names of tests or in assertions, and in `DMLRecipes_Tests` an `AccessLevel` is handed to a method of the class tested | 9 |
| A class with statements whose check the rules of record 0130 do not count | 24 |
| All | 84 |

`[read]` Each of the 24 classes was read by hand. Their checks are of the kinds that point 4 and point 5 of record 0130
leave out, so their statements read as running in system mode:

- 10 check a field, not an object: `BDI_ManageAdvancedMappingCtrl`, `BGE_BatchGiftEntry_UTIL`,
  `CONV_Account_Conversion_BATCH`, `CON_ContactMerge_CTRL`, `HH_Container_LCTRL`, `LVL_LevelEdit_CTRL`,
  `RD2_ElevateInformation_CTRL`, `RD2_EntryFormController`, `RD2_Settings` and `STG_PanelRDCustomFieldMapping_CTRL` of
  NPSP.
- 6 check an object in a method of their own or through a helper: `LogBatchPurgeController` of Nebula Logger, and
  `ALLO_ManageAllocations_CTRL`, `RD2_StatusAutomationService`, `STG_PanelADDRVerification_CTRL`,
  `STG_PanelHealthCheck_CTRL` and `STG_PanelRD_CTRL` of NPSP.
- 3 check in another method than the statement, or before an operation that is no DML: `CanTheUser` of Apex Recipes,
  a helper whose methods check fields and objects and whose one query, of `FieldPermissions`, is in a method without a
  check, `LogBatchPurger` of Nebula Logger and `LD_LeadConvertOverride_CTRL` of NPSP.
- 5 strip records that were read before the strip, or put the records into a variable that is assigned again:
  `ServiceScheduleSelector` of PMM, and `VOL_CTRL_VolunteersBulkEnterHours`, `VOL_CTRL_VolunteersCampaignWizard`,
  `VOL_CTRL_VolunteersJobListing` and `VOL_CTRL_VolunteersJobListingFS` of Volunteers for Salesforce.

None of them is a statement that the rules count and the analysis misses.

## A gap the count found, and closed

`[run]` Before this work package, 3 more classes were among those not marked: `StripInaccessibleRecipes` and
`AccountServiceLayer` of Apex Recipes, and `ServiceDeliveryDomain` of PMM. Their DML writes the records that
`getRecords()` of `stripInaccessible` gives back, without a cast, as in `update as user securityDecision.getRecords()`.
The resolver gave such records no object, so the DML wrote no object and left a `PATH_NOT_FOLLOWED`. It now takes them
as records of the object of the records the call was handed, and record 0130 is corrected in point 5. A name that `get`
or `put` of such a record is given is now read as a field of that object, `probable`, where it was a `PATH_NOT_FOLLOWED`
too. Handed to a method, the records are a `List<SObject>`, as Apex declares them, which chooses the overload a call
goes to.

`[test]` That gives Apex Recipes 4 more `dml` and 4 fewer `PATH_NOT_FOLLOWED`, and PMM 3 and 3. The 4th place of Apex
Recipes is in `AuraEnabledRecipes`, which was marked already through another statement. Each of the 7 places was read
by hand `[read]`, and `extraction-apex-modes.test.ts` holds the rule, the warning that stays for records of no known
object, and the overload, on classes of its own. The sample of Phase 3
(`extraction-corpora-sample.test.ts`) draws without these 7 references, so that its draw stays the one that was read by
hand, and holds that each of them is reported.

## How the statements run

`[test]` The reads and writes that say how their statement runs, by `runs` and `how`:

| Codebase | `user-mode` | `security-enforced` | `access-level` | `as-user` | `strip-inaccessible` | `check` | `system-mode` |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| Apex Recipes | 93 | | 33 | 10 | 1 | | 40 |
| Nebula Logger | | | | | | | |
| NPSP | | 176 | 2 | | | 1 | |
| PMM | | | | | 8 | 70 | |
| Volunteers for Salesforce | | | | | | 50 | |
| Outbound Funds | | 7 | | | | 6 | |
| Coral Cloud | 58 | 16 | | 8 | | 2 | 5 |
| EDA | | 20 | | | | | |

## What is not done

- No statement was judged. Whether a statement that is not marked should run as the user is not asked (record 0108).
- The 24 classes above stay as they are: a check of a field, a check through a helper or in another method, and a
  strip of records read before are not counted, as record 0130 says. The maintainer can widen the rules.
- The counts of the words do not say which files a person would call checked. They are held because finding 6 counted
  them, not because they measure the analysis.
