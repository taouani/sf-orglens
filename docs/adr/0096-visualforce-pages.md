# 0096. Visualforce pages are read for their controllers and join the logic tier

- Status: Accepted
- Date: 2026-12-01
- Decisions: none (builds part C of work package 6 of the Phase 3 plan and the answer of record 0079, with the choices
  the author made in it, which the maintainer can strike)
- Changed by: [0100](0100-the-cross-check-compares-apex-components-and-pages.md), in point 9: the rows of the Dependency API from a page are compared, a pair to a field or an object that an expression names is counted apart, a pair it misses is a warning while an answer does not read the type, and a page that was read has an empty set of attributes
- Changed by: [0101](0101-the-answers-read-apex-and-components-and-pages-in-part.md), in point 9: the analysis lists `ApexPage` among the types it reads in part, and an answer names the type where what is not read of it can name what the answer is about
- Changed by: [0198](0198-a-visualforce-component-is-read-as-a-page.md), in point 10, as a choice of its author: a Visualforce component is read from its first element as a page is (`readComponent`), its controller and extensions are references, and a template that holds it is counted through it in the cross-check
- Changed by: [0205](0205-a-visualforce-page-names-its-components-resources-and-pages.md), in points 1, 8 and 10, on the maintainer's answer: the rest of the file is read for the Visualforce components it holds as `<c:Name>` and the static resources and pages of `$Resource.Name` and `$Page.Name` in its expressions, and a file the reader of markup cannot read to its end after the first start tag is `FILE_NOT_READ`
- Changed by: [0208](0208-a-visualforce-page-names-its-labels-and-the-pages-it-includes.md), in point 10, on the maintainer's answer: the labels of `$Label` in the expressions of a page and the page of `apex:include` and of `apex:composition` are read
- Changed by: [0209](0209-a-visualforce-page-names-what-it-starts-with-lightning-out.md), in point 10: the scripts of a page are read for the Aura application of `$Lightning.use` and the component of `$Lightning.createComponent`

## Context

Record [0079](0079-lightning-components-and-visualforce-pages-in-phase-3.md) holds the answer of the maintainer to
question Q1 of the [Phase 3 plan](../plans/phase-3.md): a Visualforce page refers to its controller, its extensions
and its standard controller, and `ApexPage` joins the logic tier in the pull request that reads pages. The merge
fields of a page are not read in this phase, and Visualforce components, s-controls and static resources stay outside
the tier and are not analysed. Work package 6 of the plan says the same in one sentence: `controller`, `extensions`
and `standardController` refer to the classes and the object.

A page (`ApexPage`) is two files: its markup (`.page`) and its metadata (`.page-meta.xml`). The first element of the
markup is `apex:page`, and Salesforce saves no page without it. Until now a page had a row and nothing else: an object
could name it as the override of an action (record [0070](0070-an-object-refers-to-what-overrides-its-actions.md)) and
a quick action as what it opens (record 0077), and nothing said what the page itself names. The fixture project holds
two pages, since Salesforce refuses a page with both a controller and a standard controller, and its answer key holds
4 references of them and six places where none may be reported, each a merge field. The package folders of the eight
public codebases hold 103 pages, in five of them.

Record [0094](0094-lightning-web-components.md) brought the reader of markup and the origin `parser:markup`. This part
uses them, and adds no reader.

## Decision

1. **What is read.** The file `.page` of a page is read with the reader of markup, with the origin `parser:markup`,
   up to the end of the start tag of its first element. Where that element is `apex:page`, three of its attributes
   are read, each with the `via` `attribute`, the kind `references` and the tier `confirmed`:
   - `controller` names an Apex class, and the page refers to it.
   - `extensions` names a list of classes between commas, and the page refers to each. A class that is named twice is
     referred to twice, each at its place.
   - `standardController` names an object, and the page refers to it.
2. **The name of a class.** It is one name, or two with a dot between them, and is read as Apex reads the name of a
   type (`ApexTypes.find`, record [0084](0084-the-members-of-a-class-are-components.md)): `Name` is the class of the
   snapshot of that name, and `First.Second` the inner class `Second` of the class `First` where the snapshot holds a
   class `First`, and the class `First__Second` of a managed package otherwise, as code names a class of a package. A
   class that the snapshot does not hold is `unresolved`, or `external` where its name has the prefix of a package.
   Where the snapshot holds the class `First` and knows no `Second` in it, the page refers to the class `First`: the
   code of a class of a managed package is hidden, a class can hold code that does not parse, and without a reader of
   Apex no inner class is known. The reference stands at the first character of the name and holds the name as the
   page writes it. A class is found also where no reader of Apex is given, by the list of the components, and an
   inner class is then its class.
3. **The object.** It is one name, resolved as every other reader's: `resolved` where a file defines the object,
   `external` where it is one every org has or one of a package, and `unresolved` otherwise. The tier is `confirmed`
   in each case, since the attribute can hold nothing but an object. That differs from a name in Apex, which is
   `probable` where nothing checks that it is an object (record 0087): there the name could be a class.
4. **A page of a package.** A page whose own name has the prefix of a package (`ns__Page`) is of that package, and
   names what is of its package without the prefix, as the code of a package does. In such a page `Name` is the class
   `ns__Name`, `First.Second` is the inner class `Second` of the class `ns__First` where the snapshot holds that
   class, and the class `First__Second` otherwise, and the custom object `Thing__c` is the object `ns__Thing__c`. A
   name with a prefix of its own (`ns__Thing__c`, `other__Thing__c`, `other.Name`) and the name of a standard object
   are taken as written. So a page of a package refers to nothing of the org that has the same name, and what the
   snapshot does not hold of the package is `external`. The reference holds the name as the page writes it. A class
   of three names, as `ns.First.Second`, is not read (point 5). The name of a page of the org holds no two
   underscores in a row, since Salesforce refuses such a name.
5. **What is not built like a name.** A class of more than two names, a name with a character that no name has, an
   expression in braces, and a list where one name is asked for (`controller`, `standardController`) are
   `NAME_NOT_READ`, at the place of the value, and give no reference. An empty value and an attribute without a value
   name nothing and give no warning. A name that is `unresolved` gives no warning, as for every other reader.
6. **`ApexPage` joins the logic tier**, as record 0079 decided. The list of `core/tiers.ts` has 29 names and replaces
   the list of record [0077](0077-email-templates-report-types-and-quick-actions.md). From this version, a page that
   an org lists and Salesforce does not hand out, a listing of pages the org refuses, a retrieve of pages that fails
   and a file of a page that cannot be read as metadata are an `error`, and the snapshot is `partial`. A snapshot
   keeps the judgement of the version that took it (record 0068). The key `exclude_types` of `orglens.toml` refuses
   `ApexPage` from this version, as it refuses every type of the list: a file that names it was read before and is
   an error now. `ApexComponent` is not on the list.
7. **Choices of the author, which the maintainer can strike.** Neither the plan nor record 0079 names these:
   - **Two names with a dot.** Record 0079 says "the classes". The rule of point 2 takes `First.Second` for an inner
     class or for a class of a package, as Apex does. Whether Salesforce takes an inner class as the controller of a
     page was not measured against an org. Where it does not, no page that deploys names one, and the rule changes
     nothing. The rule knows no namespace `c`: `c.Ctrl` is the class `c__Ctrl` of a package, and `external`, where
     the snapshot holds no class `c`. An inner enum or interface is found as an inner class is, and Salesforce
     refuses a page that names one. The public codebases hold no name with a dot.
   - **The class in the place of an inner class that is not known** (point 2). It is given also where the code of the
     class was read and declares no such inner class. Salesforce refuses such a page, so none that deploys has one.
   - **The namespace of a page of a package** (point 4). It follows from how Salesforce reads the names in a package,
     and was not measured against an org with an installed package: what Salesforce hands out as the markup of such a
     page is not known. Where the names come with the prefix, the rule changes nothing. Where no markup is handed
     out, each such page gives the warning that it holds no element. The fixture project and the public codebases
     hold no page of a package. The Lightning components and the classes of a package are not read so
     ([issue 122](https://github.com/taouani/sf-orglens/issues/122)).
   - **Any case of letters.** The names of the element and of the three attributes are read in any case of letters:
     `standardcontroller` is read as `standardController` is. The author knows Visualforce to read them so, and did
     not measure it against an org. The public codebases write every one of them in the case of the documentation.
   - **A page that does not start with `apex:page`.** Nothing is read of it, and a warning `NAME_NOT_READ` says so,
     at the first element, or at the start of a file that holds no element: an answer about a class could miss such a
     page. An `apex:page` further down is not looked for.
   - **The object at `confirmed`** also where nothing of the snapshot defines it (point 3).
8. **Kept and counted.** The references belong to the page. The row of `parser:markup` of the work of the analysis
   counts the pages whose file was read with the Lightning web components and the Aura components. The reader ends
   after the first start tag (`readMarkup` with `first-element`), so what is not closed further down, such as a
   comment, is not read and stops nothing. A file that ends before the end of its first start tag, or in a comment
   or an instruction before it, is `FILE_NOT_READ` and gives no reference, and no second warning says that the page
   holds no element. A file that is no UTF-8 or cannot be read is an error of the page, as for a component. Each of
   these files counts for the row as a file that was not read.
9. **Not in the answers yet.** As for Apex, Lightning web components and Aura components, the analysis does not list
   `ApexPage` among the types it read. An answer finds a page by its references, and still names the type among those
   it does not cover. Work package 7 keeps it there for the merge expressions of a page. The rows of the Dependency
   API from a page are not compared.
10. **Not done.**
    - No expression is read: `{!invoices}`, `{!Invoice__c.Name}` and `action="{!init}"` name no property, no field and
      no method, and neither do `$Label`, `$Resource`, `$ObjectType`, `$Setup`, `$Permission` and `$RemoteAction`.
      Record 0079 leaves them to a later phase. The six forbidden places of the answer key are such expressions.
    - No other element is read: not a Visualforce component of the project (`<c:name>`), a page that is included
      (`apex:include`), a template (`apex:composition`), a flow (`flow:interview`) or a script.
    - A Visualforce component (`ApexComponent`) is not read, although it names its controller as a page does. Record
      0079 keeps it outside. So an answer about a class does not find a component it controls. The type is one an
      answer names as not analysed. The package folders of the public codebases hold 25 of them, 19 of NPSP and 6 of
      Volunteers for Salesforce.
    - The file of metadata of a page is not read.
    - A page without its file of markup has a row and no reference, and no warning says so. No public codebase holds
      one.

## Consequences

- The fixture project gives the 4 references of its key for its two pages, each at its place and tier, and none at
  the six forbidden places (`extraction-visualforce.test.ts`). The answer key is unchanged. The impact answer about
  `Invoice__c` now holds the page `InvoiceDetail`, and the golden files of that answer, of the engine and of the
  command line, gain its row. That of the command line also counts it in its first line, 140 components and 129 of
  them directly, one more of each. Nothing else moves. The test that works out the answer of every component from the
  key alone takes the 4 references in, and passes. A snapshot of the fixture project holds 878 references, 4 more.
- On the eight public codebases (`extraction-corpora.test.ts`), the first start tag of every page is read, every
  page starts with `apex:page`, and no warning comes:

  | Codebase                  | Pages | References | To classes | To objects |
  | ------------------------- | ----: | ---------: | ---------: | ---------: |
  | Coral Cloud               |     1 |          1 |          1 |          0 |
  | EDA                       |     1 |          1 |          1 |          0 |
  | Nebula Logger             |     1 |          2 |          1 |          1 |
  | NPSP                      |    79 |        101 |         76 |         25 |
  | Volunteers for Salesforce |    21 |         21 |         20 |          1 |

  The other three hold no page. Each of the 99 classes is one the codebase defines. Of the 27 objects, 10 are objects
  the codebase defines, 14 are objects every org has (`Account`, `Contact`, `Opportunity`, `Campaign`, `Lead`) and 3
  are objects of the packages NPSP builds on, all `external`. Three pages name none of the three attributes, two of
  NPSP and one of Volunteers for Salesforce.

- A script that searched the first tag of each of the 103 files for the three attributes, without the reader of
  markup, found the same names as the references of the analysis, file by file. The references were not checked by
  hand one by one beyond that.
- Everything else the analysis gives on the eight codebases, the references, the issues and the rows of work of every
  component that is no page, is the same as on `main`. Reading the 100 pages of NPSP and of Volunteers for Salesforce
  takes 3 ms by itself, and took 8 ms while the reader read each file to its end. The analysis of NPSP took 9.2 s and
  9.6 s, against 8.7 s and 8.9 s on `main`, and that of Volunteers for Salesforce 0.60 s and 0.42 s, against 0.46 s
  and 0.48 s, each the median of five runs, in two rounds on one machine: the differences are the noise of the
  machine. These times were taken while the reader read each file to its end, and not again after.
- Of 102 faults planted one at a time in the new code, in the reader of markup where it ends early and in the choice
  of a reader for a file, the tests catch 99. The three they miss change nothing for a file that exists: one asks
  whether a file is markup before it asks whether it is JavaScript, and no file is both, one reads a file `.cmp` in a
  Lightning web component as a template, which no Lightning web component holds, and one takes the last `apex:page`
  of the elements, of which the reader gives one.
- The analysis is held by small pages written in `extraction-visualforce.test.ts`: a class of the snapshot, of a
  package and an inner class, each also where it is not there, an inner class of a class whose code is hidden, does
  not parse or is not there, with and without a reader of Apex, the pages of a package with each form of a name, the
  case of letters, the spaces around a value, a list of extensions with empty items and a class named twice, an
  object of each resolution, each form that is not read, a long value, an empty value and an attribute without one,
  a page with everything that is not read after its first element, a page that starts with another element or holds
  none, a page without its file of markup, a Visualforce component, a file with something that is not closed before
  and after the end of its first start tag, one that is no UTF-8 and one that cannot be read. A test of the logic
  tier holds that every type of which the fixture project gives a reference is of the tier.
- `docs/cli.md` lists `ApexPage` in the logic tier, says what is read of a page, and names pages in the rows of
  `NAME_NOT_READ` and `FILE_NOT_READ` and in the row of `parser:markup`. No shape of `--json` changes. An analysis
  written by an older version has no reference of a page until the snapshot is analysed again.
