# 0159. A flow reaches the object of a lookup through the field

- Status: Accepted
- Date: 2026-12-10
- Decisions: none (a known gap that work package 2 of the plan of the correctness gate reads, with the choices the author
  made in it, which the maintainer can strike)

## Context

Finding 11 of the [plan of the correctness gate](../plans/correctness-gate.md) lists the pairs that the Dependency API
of a large org of the maintainer's own choosing reported and the analysis lacked. One kind of them is from a flow to an
object, where the flow names a lookup or master-detail field that leads to the object, such as `$Record.Invoice__c` of a
flow on a line of an invoice, and no field of the object. Each such pair is the error `REFERENCE_MISSED` of the
analysis (record [0101](0101-the-answers-read-apex-and-components-and-pages-in-part.md)), so the analysis of such an org
is never complete. Work package 2 of the plan says that the gate reads it: "Each gets a case of the fixture project and
entries of key v5, and "Live org" measures whether the test org reports it."

The analysis has the two references that make up the pair. The flow reads or writes the field, at the place where the
name stands (record [0061](0061-the-elements-of-a-flow.md)), and the field refers to the object it leads to, with the
`via` `lookup` (record [0041](0041-components-and-names-written-in-xml.md)). An impact answer about what refers to
the object holds the field, and behind it the flow, one level further. The answer key says, of the same name in three
flows of the fixture project, that it is the field and not the object: version 2 holds the negatives "The lookup field
of the line, not the object." at line 164 of `Invoice_After_Save`, line 250 of `Invoice_Recalculate` and line 122 of
`Invoice_Review_Screen`, and every later version holds them as they are. A reference from the flow to the object at that
place would break them.

## Decision

**A pair Salesforce reports from a flow to an object, which the analysis lacks, is counted in the field
`throughLookup` of the cross-check, and is no issue, where the analysis has a reference from the flow to a field that
refers to the object with the `via` `lookup`.** The analysis makes no reference for it.

The statements below are choices of the author of this record. The maintainer can strike any of them.

1. **The gate reads the pair by counting it, not by a reference.** The plan says that the gate reads the known gaps
   whose pair an impact answer needs. An answer needs this one only where it would not find the flow otherwise, and it
   finds it through the field. A reference to the object would say twice what the two references say, would break the
   negatives of every version of the key since version 2, and would put the flow into every answer about the object
   one level nearer than the field it names.
2. **Only a pair from a flow counts there** (`lookupOf` of `engines/cross-check.ts`), as the large org showed it. A pair
   from Apex or from another type to the object of a lookup it names stays in `missed`, until an org shows that
   Salesforce reports it.
3. **The field can have any name, and the flow can name it in any way.** It counts where the analysis has the field
   referring to the object of the pair with the `via` `lookup`, which only the file of the field gives (`referenceTo`),
   whether or not the field is named like the object. The reference of the flow to the field can be of any kind and of
   any confidence, as the pair of the API is one of two components and says nothing of how the flow names the field.
4. **A pair is counted there only where the analysis lacks it**, after the pairs it has, those it has through a part of
   the object, those an expression names (`notRead`) and those to a type that holds no metadata (`noMetadata`). A flow
   that names a field of the object has its pair covered by that part already.
5. **`pairs` is the sum of `agreed`, `coveredByPart` and the lengths of `missed`, `notRead`, `noMetadata` and
   `throughLookup`.** In `--json` the field is always there, as a list of pairs with `from` and `to`, sorted as the
   others are. A comparison stored by an earlier version has no `throughLookup`: it is read with the field empty, and
   such a pair stays in its `missed` until `orglens analyse` compares again, as record
   [0110](0110-a-pair-to-a-type-that-holds-no-metadata-is-counted-apart.md) says of `noMetadata`.
6. **The text output** adds to the sentence of the counts that the analysis "has N from a flow through a lookup field
   that leads to the object", and lists the pairs below it with a sentence that says why they are no error.
7. **The read step of "Live org" prints each such pair** on a line of its own, `- through a lookup  <flow> -> <object>`,
   as it prints the other lists of the comparison.
8. **The fixture project holds a flow for the case**, `Invoice_Line_Orphan`: it runs before a line of an invoice is
   saved, compares the field `Invoice__c` of the line with nothing, and sets `Is_Billable__c` of the line. It names no
   field of the invoice. Key v5 keys its references and holds the negative of the other three flows at its name of the
   field. The mock org of the tests does not report the pair: whether the test org reports it is measured by "Live
   org" first.

## Consequences

- An analysis of an org whose Dependency API reports such pairs is complete where they were its only errors.
- Whether the test org reports the pair from `Invoice_Line_Orphan` to `Invoice__c` is not measured. The next "Live org"
  run with the step `deploy and read` deploys the flow and shows it, in `throughLookup` if the org reports the pair and
  nowhere if it does not. The org of the maintainer shows how many of its pairs of this kind move out of `missed` in work
  package 5.
- The other pairs from a flow to an object that the large org showed, where no lookup of the flow leads to the object,
  stay in `missed`. So does a pair through a lookup whose file names no object, such as a standard lookup of an object
  every org has: the description of the org steers how a relationship is walked (record
  [0141](0141-every-reader-walks-a-relationship-the-description-names.md)), but makes no reference
  from the field to the object, so an answer about the object would not hold the flow either.
- A flow that names the lookup field and also the object in a way the analysis does not read has the second miss hidden
  behind the first: the pair is counted here, as the API names only the two components. An answer about the object
  still holds the flow, through the field.
- `engines-cross-check.test.ts` holds a pair to the object a lookup of a flow leads to, and `org-cross-check.test.ts` a
  stored comparison without the field. `packages/cli/test/cross-check.test.ts` holds the text and the JSON. The tests of
  the flows hold the references of the new flow against key v5.
