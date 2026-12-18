# 0168. A snapshot of an org asks the org for the list of its objects

- Status: Accepted
- Date: 2026-12-11
- Decisions: none (the request for the list of the objects of an org, which the maintainer approved with the plan of
  the correctness gate on 9 December 2026, with the choices the author made in building it, which the maintainer can
  strike)
- Changed by: [0172](0172-a-field-of-the-object-of-an-aggregate-query.md), in point 5 and in the consequence about
  `AggregateResult`, as a choice of its author: the test org lists `AggregateResult` `[my reading]`, as what run 58 of
  "Live org" printed suggests, and neither it nor `Name` is an object to a reader where the org lists it
- Changed by: [0187](0187-the-engine-ships-a-model-of-the-standard-objects.md), with the plan of the correctness gate the maintainer approved: an object of the model of the standard objects counts as one the org lists
- Changed by: [0207](0207-a-snapshot-describes-the-objects-its-flows-read.md), in point 3, as a choice of its author:
  the org is asked for the list of its objects before the descriptions, which the list chooses some of
- Changed by: [0211](0211-a-snapshot-asks-again-for-the-object-list.md), in points 1, 3 and
  4, as a choice of its author: where the org gave no list, it is asked once more after the descriptions, so it is
  one request, with its repetitions, or two, and the number of requests counts both

## Context

Finding 11 of the [plan of the correctness gate](../plans/correctness-gate.md) lists the gaps that the snapshots of a
large org of the maintainer's own choosing showed. One of them is "a standard object that the snapshot holds no file of
and the short lists of the model lack". Apex names such an object as a type, in a token or after `new`, and the
Dependency API reports the pair. The analysis gave no reference: a name that no file defines, that has no suffix of a
custom object and that the short lists of `extraction/model.ts` do not name is taken for a type of Salesforce, such as
`Database.SaveResult`, and gives nothing (record [0084](0084-the-members-of-a-class-are-components.md), point 4). Record
0084 said that a snapshot of an org has a component for each object the org lists. That holds for the objects the
Metadata API lists as `CustomObject`, and not for every object of an org: an org has objects that the Metadata API does
not list, and that it describes through its REST API all the same.

Work package 2 of the plan says: "A snapshot of an org asks the org once for the list of its objects
(`GET /services/data/v<version>/sobjects`) beside their descriptions, so that a standard object is known whether or not
the snapshot holds a file of it and the short lists of the model name it. Record 0080 (point 5) keeps those lists as
short as they are, and writes no more of Salesforce by hand." The maintainer approved the request with the plan on 9
December 2026 ("Approve as recommended"). Record [0080](0080-an-org-describes-its-objects-to-a-snapshot.md) (point 6)
asks of every new request about metadata a record, a test that holds it, a line in the data rules, an answer of the
mock org, a run of "Live org", and a store migration with a record of its own. The migration is record
[0169](0169-the-list-of-the-objects-of-an-org-in-the-store.md).

## Decision

The request and the line in the data rules are what the maintainer approved. The statements below are choices of the
author of this record, which the maintainer can strike.

1. **One request of the REST API**: `GET /services/data/v<version>/sobjects`, with the version of the API the snapshot
   reads the Metadata API with (`listObjects` in `sources/describe.ts`). It is the call Salesforce documents for the
   objects of an org, and a test holds its address with the others (`org-descriptions.test.ts`). It is sent once, with
   the time limit and the repetitions of a description (60 seconds, and twice more where no answer came).
2. **Only the names of the objects are kept**, sorted and each once. The answer says of each object more, such as its
   label, whether it is custom and its addresses, and that is dropped where it is read. An answer without `sobjects`, or
   with an entry that has no name, is no list: `NOT_AN_OBJECT_LIST`. The list names objects and holds no value of a
   record. Like a description it follows the permissions of the user who logs in `[unverified]`: an object that user
   cannot see may be missing from it.
3. **The org is asked after the descriptions and before the snapshot ends**, always, also with `--no-cross-check` and
   for a snapshot that holds no object. A snapshot that is interrupted before it ends asks again when it is continued,
   and the new reading replaces the one it held, with its warning. The progress has no step of its own: it is one
   request.
4. **A failure of the org never fails the snapshot.** A request that got no answer after the repetitions, a refusal, a
   session the org does not accept and an answer that is no list leave no list, and the warning `OBJECT_LIST_NOT_READ`
   of the reading, with the code of the failure and the number of requests in its details. It makes the snapshot
   neither partial nor its analysis incomplete. A fault of this machine or of the code is thrown, as for a description.
5. **An object the org lists is an object to every reader** (`ModelInput.listed` of `extraction/model.ts`). It is an
   object (`isObject`), and its reference is `external` with a key, also where the name has the suffix of a custom
   object that no file defines, such as the share object `Invoice__Share`. So in Apex a type, a token and a `new` of a
   listed object refer to it, and in Aura the type of an attribute and in a flow the type of a variable of an Apex
   action do as well. A field of such an object is as one of an object of the snapshot: a standard one is `external`
   and `probable`, and a custom one that no file defines is `unresolved`. A field of an object of a package that the
   snapshot holds no part of stays `external`, listed or not, since the package explains it.
6. **The tier of a listed object.** One the org lists by a custom name is a known one (`knowsObject`), and a name of it
   keeps the tier of its syntax, as one of an object every org has (record
   [0087](0087-the-resolver-of-apex-and-the-tier-of-a-name-nothing-checks.md), point 4). One that only the list knows by
   a name without a suffix (`listedOnly`) is not: Salesforce has Apex classes of some names that orgs list, such as
   `Site`, `Network`, `Domain`, `Location` and `Address`, and nothing tells the analysis which of the two the code
   means. A reference of Apex to it is `probable`, as one to an object nothing checks. A call of a method on such a
   name, such as `Site.getBaseUrl()`, is one of the class, since an object has no method of its own to call so, and
   gives nothing. Which of the two Apex takes for a type is not verified.
7. **A name the list lacks is as it was.** The list says what is, not what is not: an object the user cannot see is
   missing from it, and the short lists of the model, the names of the files and the suffix of a custom object still
   make an object of a name. Nothing is made `unresolved` because the list lacks it.
8. **The list names no relationship.** An object of the snapshot whose name is that of a relationship, such as
   `Account`, leads a relationship of that name there where no file says where it leads. An object the org lists does
   not, so that an object such as `Name`, which an org lists, does not become where a relationship of that name leads.
9. **The analysis reads the list from the store**, so `analyse` needs no org, and an analysis of a snapshot without a
   list, of a repository or taken by an earlier version, reads as before. The report of a snapshot says how the org
   listed its objects (`descriptions.list` of the JSON output of `snapshot` and `coverage`, and a line of text after
   the one about the descriptions), and `null` for a snapshot an earlier version took or that has not got so far.

This changes the data rules of `CLAUDE.md`, which name every request the engine makes to an org: through the REST API
the engine also asks once for the list of the objects of the org. It changes record [0009](0009-one-ingestion-path.md)
in its point on what is read from an org, record 0080 in point 1, record
[0085](0085-an-org-describes-its-objects-through-the-rest-api.md) in point 1, where a test holds every address the
engine asks for, and record 0087 in point 4, where an object the org lists by a custom name keeps the tier of its
syntax. It corrects record 0084 in its consequence that a snapshot of an org has a component for each object the org
has.

## Consequences

- In a snapshot of an org, Apex that uses an object the Metadata API does not list, and that the short lists do not
  name, refers to it. Whether the cross-check of a large org then misses fewer pairs is not verified: the first snapshot
  of work package 5 shows it.
- The mock org of the tests lists the objects it describes and those their lookups and child relationships name, which
  are names this repository holds. The fixture project names no object that only the list makes known, so no count of
  the tests of the fixture moves. A test of the resolver and one of a snapshot of the mock org show what the list
  changes.
- The step "read" of "Live org" says how many objects the test org lists, how long the request took, and which of the
  objects the mock org lists are missing from it, and warns where one is. Until a run shows it, whether the test org
  answers the request as it is written here is not verified, and neither is the size of the answer of a large org,
  which is one text of the REST API.
- A snapshot takes one request longer. The workspace database holds a few kilobytes more for each snapshot of an org.
- Whether `AggregateResult`, the type of the rows of a query with an aggregate function, is on the list of an org is
  not known `[unverified]`. Where it is, `List<AggregateResult>` refers to it, and the pair the Dependency API reports
  to it is agreed instead of counted in `noMetadata` (record [0110](0110-a-pair-to-a-type-that-holds-no-metadata-is-counted-apart.md)).
