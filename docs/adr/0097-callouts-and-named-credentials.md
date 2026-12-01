# 0097. The address of a request of Apex names its named credential, and a named credential its external credential

- Status: Accepted
- Date: 2026-12-01
- Decisions: none (builds part D of work package 6 of the Phase 3 plan, with the choices the author made in it, which
  the maintainer can strike)

## Context

Work package 6 of the [Phase 3 plan](../plans/phase-3.md) ends with two sentences: a text that begins with `callout:`
in a method that makes a request refers to the named credential at `probable`, and a named credential refers to the
external credential it uses. The fixture project holds one of each since work package 1: the method
`InvoiceCalloutService.send` gives its request the address `'callout:Billing_Gateway/invoices'`, and the named
credential `Billing_Gateway` names the external credential `Billing_Gateway_Auth` in one of its parameters. The answer
key holds both references with the `via` `credential`, the first at `probable`.

`NamedCredential` is of the logic tier since record [0004](0004-metadata-coverage-tiers.md). Until now a named
credential had a row and nothing else, and every answer named the type among those that are not analysed. An external
credential (`ExternalCredential`) is outside the tier and is a target only.

Apex has one way to give a request its address: `setEndpoint` of `HttpRequest`. Where the address begins with
`callout:`, Salesforce takes the name after it for a named credential and sends the request to the address the named
credential holds, with what follows the name added. The resolver of Apex follows how a member builds a text since
record [0090](0090-the-resolver-of-apex-reads-names-in-texts.md), reads again at each call what a method does with a
text it is handed (record [0091](0091-the-resolver-of-apex-reads-texts-from-the-calls.md)) and knows the texts that
records of custom metadata types hold (record [0092](0092-the-resolver-of-apex-reads-names-held-by-metadata.md)). This
part gives it one more place where a text names something.

The Dependency API of the test org reports neither pair of the fixture
([research note](../research/phase-3/real-org.md)): not the class to the named credential, and not the named
credential to its external credential.

The package folders of the eight public codebases hold 18 calls of `setEndpoint`, in four of them, and two named
credentials, both of the older kind, which names no external credential.

## Decision

1. **Where an address is read.** A call of `setEndpoint` with one argument, on a value whose type is `HttpRequest`,
   also written `System.HttpRequest`, hands the request its address. Where the argument is a text, each text it can be
   is read as an address. The value can be a variable, a member, what a method or `new HttpRequest()` gives, an item
   of a list or a cast. Nothing else is taken for an address: not a text that begins with `callout:` and is given to
   no request, not another method of a request, and not a method `setEndpoint` of a value of another type or of no
   known type.
2. **What an address names.** An address that begins with `callout:`, in any case of letters, names the named
   credential whose name follows: the characters of a name that stand there, up to the first character that is none,
   such as `/` or `?`, to the end of the text, or to a part of the text that is not known. So
   `'callout:Billing_Gateway/invoices'` and `'callout:Billing_Gateway' + path` both name `Billing_Gateway`. The
   member refers to the named credential, with the kind `references`, the `via` `credential`, the origin
   `parser:apex` and the tier `probable`, as every name in a text (record 0090). The reference stands where the first
   character of the name stands in the code and holds the name as the code writes it. It is `resolved` where the
   snapshot holds a named credential of that name, in any case of letters, `external` where the name has the prefix
   of a package and the snapshot does not hold it, and `unresolved` otherwise. `attrs.step` says which step found the
   name, as for a name in a text (record [0093](0093-the-coverage-counts-the-names-in-texts.md)): `written` where
   the address is one literal of the member, `metadata` where a record of a custom metadata type holds it, and
   `built` otherwise.
3. **What names nothing.** An address that begins with something else, such as `https://`, names no named credential,
   whatever follows and whether or not it is known. Nor does one that begins with `callout:` and has no name behind
   it: `'callout:'`, `'callout:/x'`, `'callout: Name'`, and a name that does not start with a letter. An argument
   that is no text gives nothing. None of these gives a warning.
4. **What is not known.** Where the address can begin with `callout:` and its beginning, or the start of the name, is
   a part that is not known, as in `'callout:' + name`, in `host + path` or where a field of a record holds the
   address, no reference is made. The warning `PATH_NOT_FOLLOWED` says that the address of the request is a text that
   is not known here, so the named credential it can name was not followed. It stands where the part that is not
   known enters the address, with `details.via` `text`, an empty `details.notFollowed` and the new end
   `details.endsAt` `credential`.
5. **A text from a call, a constant or a record.** The address is a text as any other of record 0090: a constant, a
   variable, a text another method gives back, a format and a text put together of pieces are followed. What a
   method does with an address it is handed as a `String` is read again at each call, as record 0091 says: the call
   reports the named credential its text names, at its own place, and the method says nothing of the parameter where
   every call of it is known. A call reports a name only where a character of the name, or of the `callout:` that
   makes it one, is its own. A method that writes both itself, as in `setEndpoint('callout:Billing' + path)`,
   reports the name once, where it stands, and a call that gives the path says nothing. A field of a record of a
   custom metadata type that holds a text gives the addresses its records hold, at the place where the code reads the
   field (record 0092).
6. **Counted with the names in texts.** The row of `parser:apex` of the coverage counts a named credential among the
   names in texts, by its step, and the warning of point 4 among the paths not followed that a text leads to (record
   0093). No new number is added.
7. **A named credential is read as XML**, with the origin `parser:xml` (`extraction/named-credentials.ts`). Each of
   its parameters (`namedCredentialParameters`) that names an external credential (`externalCredential`) refers to
   it, with the kind `references`, the `via` `credential` and the tier `confirmed`, at the place of the name. The name
   is read as the file writes it, as in every file of XML: `resolved` where the snapshot holds the external
   credential, `external` where the name has the prefix of a package, `unresolved` otherwise. A value that is not
   built like a name is `NAME_NOT_READ`. A named credential of the older kind, which holds its address and its
   sign-in itself, has no such parameter and refers to nothing.
8. **`NamedCredential` is among the types the analysis read** (`analysis.types`) from this version. An answer no
   longer names it among the types that are not analysed, the coverage counts its components as analysed, and its
   rows of the Dependency API are compared. The logic tier is unchanged, with 29 names: the type was of it already.
9. **Which answers the warning bears on.** The address of a request can name a named credential and nothing else. So
   the warning of point 4 bears on an answer about what refers to a component only where the answer holds a named
   credential, as the start or as a result (`engines/warnings.ts`, record
   [0074](0074-a-warning-counts-where-it-can-bear-on-the-answer.md)): on the answer about a named credential, and on
   the answer about an external credential that a named credential of the snapshot refers to. For what a component
   refers to, it bears as every warning does, where the walk went from its member. The store reads the new end
   (`readAnalysisWarnings`). An older version that reads an analysis of this one takes a warning with an end it does
   not know for one that bears on every answer.
10. **The cross-check counts both pairs with a reason.** A pair whose every reference has the `via` `credential` and
    that no row of the Dependency API reports is counted under the new reason `credential` of `notReported`, and not
    listed among the pairs only OrgLens has: the test org reported neither pair. The contract of the output says that
    a later version can add a reason. A row for such a pair, should an org report one, is compared as any other. The
    rows from classes are not compared before work package 7, so today only the pair of a named credential shows.
11. **Choices of the author, which the maintainer can strike.** The plan does not name these:
    - **The address of a request, and not any text of a method that makes a request.** The plan says "a text that
      begins with `callout:` in a method that makes a request". This part reads the text where a request is given it,
      which is where Salesforce reads it, and follows the text from wherever it comes. A text that begins with
      `callout:` and that the method gives to nothing the snapshot knows, such as a class of a managed package, is
      not read, and no warning says so.
    - **A name is whole where what follows it is not known.** In `'callout:Billing' + rest` the name is taken to be
      `Billing`, as the usual form `'callout:Name' + '/path'` has it. Where `rest` begins with a character of a name,
      the reference names a named credential that does not exist, and is `unresolved`, or names another one. Across
      a call it is the same: a method that writes `'callout:Bill' + rest` reports `Bill`, and a call that gives
      `'ing/x'` reports `Billing` beside it.
    - **Any case of letters of `callout:`.** Whether Salesforce reads `CALLOUT:` so was not measured against an org.
      No public codebase writes it in another case.
    - **A warning where the beginning is not known.** An address that a setting, a parameter of a method that code
      outside the snapshot can call, or a variable of no known text holds is warned about, although most such
      addresses begin with `https://`. The warning bears only on the answers of point 9, and raises the count of
      paths not followed of the coverage.
    - **A method that is handed the beginning of an address and adds a part it does not know itself**, as in
      `setEndpoint(base + this.token)`, keeps its warning whatever its calls give, as rule 3 of record 0091 has it for
      a name. Where every call gives a beginning that is no `callout:`, that warning is one too many, and where a call
      does not know the beginning either, the request has two warnings, one in the method and one at the call. NPSP
      has one such method.
    - **Every parameter that names an external credential is read**, whatever `parameterType` it has. Salesforce
      writes the name in the parameter of the type `Authentication`.
    - **The tier `confirmed` of the reference of a named credential** also where the snapshot does not hold the
      external credential: the element can hold nothing else.
    - **`NamedCredential` counts as read now**, although not everything of its file is read (point 12). It is read
      as XML and for what the plan asks, as the other types of `analysis.types` are, and none of its references waits
      for the answers of work package 7.
12. **Not done.**
    - Nothing of an external credential is read: not the authentication provider or the certificate it names, and not
      its principals, which permission sets grant. `ExternalCredential` stays among the types an answer names as not
      analysed, for every question. The table of record
      [0073](0073-an-answer-leaves-out-a-type-that-can-name-nothing-of-it.md) (`engines/can-name.ts`) gets no line
      for it: each line is held against the types that `@jsforce/jsforce-node` declares, and the library declares no
      `ExternalCredential`. `NamedCredential` needs no line any more.
    - Of a named credential, the certificate and the authentication provider that one of the older kind names
      (`certificate`, `authProvider`, `jwtSigningCertificate`), and the parameters of the newer kind that name a
      certificate, are not read.
    - A merge field of a credential in a header or a body, as `{!$Credential.Billing_Gateway_Auth.Token}`, is not
      read.
    - The address of a class that `WSDL2Apex` generates, which a member variable `endpoint_x` holds, is not read.
      It can begin with `callout:` too.
    - Other metadata that names a named credential is not read: an external data source, a registration of an
      external service and an action of a flow that makes a request. The Phase 3 plan does not ask for them.
    - Where the snapshot holds a class of its own with the name `HttpRequest`, a variable declared as
      `System.HttpRequest` is taken for that class, since the resolver reads the name of a type without `System` in
      front (record [0087](0087-the-resolver-of-apex-and-the-tier-of-a-name-nothing-checks.md)). The address is then
      not read, and no warning says so. No public codebase has such a class.
    - The rows of the Dependency API from classes are not compared yet, and classes are not among the types an answer
      counts as read (work package 7).

## Consequences

- The fixture project gives both references of its key, each at its place and tier, and no other reference with the
  `via` `credential` (`extraction-credentials.test.ts`). The answer key is unchanged. A snapshot of the fixture
  project holds 880 references, 2 more, and counts one more name in a text that is written as one literal, 16.
- `NamedCredential` leaves the types that an answer about the fixture project names as not analysed: 22 golden
  files of answers, 12 of the engine and 10 of the command line, lose its entry or its line, and the first line of
  each answer of the command line counts 6 such types where it counted 7. Nothing else moves in them. The answer
  about the external credential `Billing_Gateway_Auth` holds the named credential and, behind it, the method
  `send`. The test that works out the answer of every component from the key alone passes.
- On the eight public codebases (`extraction-corpora.test.ts`), the 18 calls of `setEndpoint` in the package folders
  give 1 reference and 8 warnings:

  | Codebase      | Calls | References | Warnings | Other beginning |
  | ------------- | ----: | ---------: | -------: | --------------: |
  | Apex Recipes  |     3 |          0 |        1 |               2 |
  | Coral Cloud   |     2 |          1 |        0 |               1 |
  | Nebula Logger |     7 |          0 |        1 |               6 |
  | NPSP          |     6 |          0 |        6 |               1 |

  The reference is `WeatherService` of Coral Cloud to the named credential `Weather_Endpoint` of the same codebase,
  which is `resolved`. The warning of Apex Recipes is `'callout:' + this.namedCredentialName` of its `RestClient`: a
  named credential it could be is in the codebase, and the analysis cannot tell which one a caller sets. The other
  seven warnings are addresses that begin with a part the code does not show: a setting, a member variable, or what
  a method of Salesforce or of the codebase gives. Five of the six calls of NPSP are warned about, one of them twice
  (point 11), and the sixth writes `https://`, as each call under "Other beginning" does, in a literal or a constant
  that the address begins with. Each of the 8 warnings and each of the 10 calls without one was read by hand in its
  file. The two named credentials of the codebases are of the older kind and give no reference.

- Everything else the analysis gives on the eight codebases and on the fixture project, the references that name no
  credential, the issues that are no warning about an address, and every component with its attributes, is the same
  as on `main`. The rows of work differ by what this part adds and by nothing else: one more component read as XML
  for each named credential, and the names and paths of point 6. The analysis of NPSP took 9.6 s and 8.7 s, against
  9.4 s and 9.2 s on `main`, and that of Nebula Logger 1.9 s and 2.0 s, against 2.1 s and 1.9 s, each the median of
  five runs, in two rounds on one machine: the differences are the noise of the machine.
- Faults were planted in the code of this part, one at a time, and the tests run against each. In a first round, 9
  of 81 faults were not caught. Six asked for tests, which were added, and one of them showed that a method that
  writes `'callout:Billing' + path` made each call that gives the path repeat its reference: a call now reports a
  name only where a character of the name, or of `callout:`, is its own (point 5). In a second round, on the final
  code, the tests catch 87 of 90 faults. The three others change nothing the analysis gives: attributes `null` in
  place of `{}` for the reading of a named credential, which the analysis merges as nothing; the place of a name set
  at every piece before its first character, where the last one set is the same; and a request of a type of any
  kind, where only a named type can be `HttpRequest`.
- The analysis is held by small classes and files written in `extraction-credentials.test.ts`: an address that is a
  literal, with and without a path, in pieces, through a constant, a variable, a method, a format and a record of
  custom metadata, in another case of letters, on a request that is a member, a list item, a cast and what a method
  gives, a named credential the snapshot does not hold and one of a package, each address of a value that can be
  two, every form that names nothing, every place where the beginning or the name is not known, a private and a
  public method that are handed the address, with calls of the same and of another class, a method that writes the
  name and is handed what follows it, one that is handed `callout:` or a part of the name, and a class of the
  snapshot that has the name of the type of the request; and a named credential with one external credential, with
  several, of each resolution, of a package, of the older kind, without a parameter, with an empty value, with an
  element of the name outside a parameter, with a value that is no name, and a file that is no XML. The reader of an
  address is held piece by piece in `extraction-apex-texts.test.ts`, the warnings that bear in
  `engines-warnings.test.ts` and `impact.test.ts`, the end the store reads in `store-analysis.test.ts`, and the reason
  of the cross-check in `engines-cross-check.test.ts`.
- `docs/cli.md` says what is read of a callout and of a named credential, names the `via` `credential`, the end
  `credential` of a `PATH_NOT_FOLLOWED` and the answers it bears on, and the reason `credential` of the cross-check,
  and `packages/cli/schemas/output.schema.json` names the reason. No shape of `--json` changes: `details.endsAt` and
  `reason` are texts that gain a value. An analysis written by an older version has no reference of a callout or of
  a named credential, and still names `NamedCredential` as not analysed, until the snapshot is analysed again.
