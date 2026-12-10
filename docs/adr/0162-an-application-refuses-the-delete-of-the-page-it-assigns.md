# 0162. An application refuses the delete of the page it assigns

- Status: Accepted
- Date: 2026-12-10
- Decisions: none (made during the build of the correctness gate, from run 51 of "Live org")

## Context

Record [0160](0160-the-pages-an-application-assigns-are-read.md) reads the Lightning pages an application assigns to the
records of an object, and the tabs it shows, with the ways `action-override` and `tab`. It added the page
`Invoice_Record_Page` to the fixture project, which the application `Billing` assigns, and the commit `delete-page` of
the history, which deletes the two. The rules of what breaks (record [0122](0122-the-verdicts-of-a-change.md), held
against the validations of the test org by record
[0124](0124-the-rules-held-against-the-validations-of-the-test-org.md)) had no line for an application: an answer about
the delete of the page, or of a tab an application shows, gave the application `unknown`.

Run 51 of "Live org" validated the commit `delete-page` for the first time
([section 4 of the note of the gate](../research/gate/test-org.md)). The step validates each component a commit takes
away alone, while the org holds the rest. Salesforce refused the delete of the page alone, with a problem that names
the page and no component that refers to it, and took the delete of the application alone. The only component of the
project that refers to the page is the application, which the commit deletes as well and which key v5 gives no
verdict. The step said that validation 34 did not end as the key says. Since run 39, validation 32 has shown that
Salesforce takes the delete of the tab `Invoice__c` while the application shows it.

## Decision

**An application refuses the delete of the Lightning page it assigns, and lets a tab it shows go.**

1. **Two lines join the rules** (`engines/rules.ts`): a delete of a `FlexiPage` that a `CustomApplication` names with
   the way `action-override` is `refused`, with the source run 51, and a delete of anything it names with the way `tab`
   is `reached`, with the source run 39. Each says why in the sentence an answer shows.
2. **No other way of an application gets a line.** The object and the record type an override is for
   (`action-override` to them), the utility bar, the logo and the field of a console stay `unknown`: no validation
   deletes one of them while an application names it. The two lines go further than the validations, and these are
   choices of the author, which the maintainer can strike: the line of the page holds for an override of a profile
   (`profileActionOverrides`) as for one of every user, which validation 34 measured, and the line of a tab holds for
   every tab an application names with the way `tab`, the tab it opens first (`defaultLandingTab`), the tabs of a
   subscriber and the tabs of a console, where validation 32 measured only a tab it shows (`tabs`). The way does not
   tell them apart. Salesforce may refuse the delete of the tab an application opens first `[unverified]`.
3. **The test of the rules holds what run 51 said** (`rules-validations.test.ts`): validation 34 holds the line of the
   page in part, since the problem names no component that refers to the page, validation 32 the line of a tab, and
   validation 35, the application, the lines of the permissions that make it visible. No commit is left out as not
   measured.
4. **The step `validate` counts a component that the commit takes away as well and that the rules have refuse a
   validation as one that refuses it** (`alsoRefusing` of `live/validate-changes.ts`). It is still in the org while
   the validation is made, and has no verdict of the key. The step says so after the components the commit takes away
   as well: "By the rules of the engine, CustomApplication Billing refuses it." A refusal is then as the key says where
   the problems name it, and in part where they name none, and a validation it refuses that Salesforce takes is not as
   the key says. Validation 23, the label, which the flow `Invoice_Recalculate` of the same commit refuses by the rules,
   is as the key says for the components that refuse it in the key, as before.

## Consequences

- `orglens impact <page> --change delete` and an answer about a change of a commit that deletes a Lightning page an
  application assigns, and keeps the application, give the application `refused` where they gave `unknown`, and the
  deletes of a tab give the application `reached`. Where the commit removes the application as well, it is `reached`, as
  any result the second commit removes (record 0123). Key v5 holds no verdict of an application: both commits that
  delete what it names delete it as well. The test of the rules holds each line by a case of its own shape.
- The next run of the step `validate` says that validation 34 is in part as the key says, as I expect `[my reading]`:
  the words of the problem do not say that the application is the cause, and nothing else of the project assigns the
  page. That Salesforce refuses the delete of a page another component assigns, such as an object that overrides an
  action with it, is not measured, and no line says so.
- Record 0124 counts the lines and the validations that hold them as of run 39. This record adds the two lines, and the
  test of the rules lists them with the validations of runs 39 and 51.
