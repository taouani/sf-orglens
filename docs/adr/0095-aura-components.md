# 0095. Aura components are read for their controller, their components, their labels and the methods they call

- Status: Accepted
- Date: 2026-12-01
- Decisions: none (builds part B of work package 6 of the Phase 3 plan, with the choices the author made in it, which
  the maintainer can strike)
- Changed by: [0100](0100-the-cross-check-compares-apex-components-and-pages.md), in point 6: the rows of the Dependency API from a component are compared, a pair to a field that an expression names is counted apart, a pair it misses is a warning while an answer does not read the type, and a component that was read has an empty set of attributes
- Changed by: [0101](0101-the-answers-read-apex-and-components-and-pages-in-part.md), in point 6: the analysis lists `AuraDefinitionBundle` among the types it reads in part, and an answer names the type where what is not read of it can name what the answer is about
- Changed by: [0195](0195-an-aura-component-names-static-resources-and-what-its-design-names.md), in points 2,
  3, 4 and 7, as a choice of its author: an expression and a string name static resources, the design names the class
  of a data source and objects, and a label that a comment names is read
- Changed by: [0199](0199-an-aura-component-uses-the-default-tokens.md), in point 7, as a choice of its author: a style sheet of a bundle is read for the tokens it uses, and refers to the bundle `defaultTokens`

## Context

Record [0079](0079-lightning-components-and-visualforce-pages-in-phase-3.md) holds the answer of the maintainer to
question Q1 of the [Phase 3 plan](../plans/phase-3.md): an Aura component refers to the Apex it calls, the fields and
objects it names in an attribute, the labels, and the components it holds. Work package 6 of the plan says what is
read: `controller` refers to the class, `component.get('c.method')` in the JavaScript calls that method at `probable`,
an attribute of an object type refers to the object, `force:recordData` refers to the fields it names, a label in an
expression of the markup or in `$A.get('$Label.c.Name')` refers to the label, and a tag of another component of the
project refers to it. Nothing else of an expression is read.

An Aura component (`AuraDefinitionBundle`) is a folder: a file of markup, which is a component (`.cmp`), an
application (`.app`), an event (`.evt`), an interface (`.intf`) or a collection of tokens (`.tokens`), and beside it a
controller, a helper and a renderer in JavaScript, a file of design, a style sheet, documentation and an SVG. The
snapshot holds every file of it, and no analyser read one until now. The fixture project holds one, `invoicePanel`, and
its answer key 11 references of it and three places where none may be reported. The eight public codebases hold 106
bundles, in four of them.

Record [0094](0094-lightning-web-components.md) brought the reader of markup, the reader of JavaScript and the two
origins `parser:markup` and `parser:javascript`. This part uses them. Part C reads Visualforce pages and part D callouts
and named credentials.

## Decision

1. **Two more things the readers give.** Both are still no parsers, and neither throws for anything a file can hold:
   - The reader of markup also gives the texts between the tags, each with its place (`texts`). A comment, `CDATA`, a
     declaration, an instruction and what a `script` or a `style` holds are no text and end one. A `<` that opens no
     tag stays in its text.
   - The reader of JavaScript also gives every string of a file in quotes (`readStrings`): its value, its place,
     whether it is written with an escape, the name before the bracket it is the first argument after, and whether a
     `+` stands before or after it. A template in backticks is no string of it.
2. **What the markup holds.** The files `.cmp`, `.app`, `.evt`, `.intf` and `.design` of a bundle are read, with the
   origin `parser:markup`:
   - The first element, where it is `aura:component`, `aura:application`, `aura:event` or `aura:interface`, names the
     Apex controller: `controller="Name"` refers to the class, `controller="ns.Name"` to `ns__Name` and
     `controller="c.Name"` to `Name`, since `c` is the default namespace, with the `via` `attribute`, `confirmed`. A value of another form is `NAME_NOT_READ`. The first element of a design names none.
   - A tag of the namespace `c`, `<c:name>`, refers to the component of the project of that name, with the `via`
     `tag`: an Aura component, or a Lightning web component where the snapshot defines only that, as an object refers
     to the component that overrides one of its actions (record
     [0070](0070-an-object-refers-to-what-overrides-its-actions.md)). So does `resource` of `aura:dependency`, also
     with `markup://` before it, with the `via` `attribute`.
   - A tag of a namespace of Salesforce gives nothing: `aura`, `auraStorage`, `chatter`, `clients`, `community`,
     `design`, `flexipage`, `flowruntime`, `force`, `forceChatter`, `forceCommunity`, `lightning`,
     `lightningcommunity`, `lightningsnapin`, `ltng`, `salesforceIdentity`, `selfService`, `sfdc`, `siteforce`,
     `support`, `ui` and `wave`. The list is what the author knows of the namespaces of Salesforce and was held
     against no list of Salesforce. A tag of any other namespace is `NAME_NOT_READ`: the component it names is of a
     package or of a namespace of Salesforce the list lacks, and not known here. A tag without a namespace is HTML.
   - The type of `aura:attribute` refers to the object where the model knows the name as one, as `Invoice__c`,
     `Invoice__c[]`, `List<Invoice__c>` and `Set<Invoice__c>`, also with the brackets written as `&lt;` and `&gt;`, as
     XML asks, with the `via` `attribute`, `confirmed`. Any other type gives nothing: `String`, `Object`, `Map`, and
     the name of an Apex class, which this part does not read. The public codebases hold no attribute of a list of an
     object.
   - `force:recordData` refers to each field its literal `fields` names, also across relationships, of the object that
     the attribute it fills is declared with: the attribute of `targetFields`, or of `targetRecord` where there is no
     `targetFields`, written as `{!v.name}`. An `aura:attribute` in an `aura:method` is a parameter of the method and
     no attribute of the component, so it says nothing of `v.name`. The kind is `references`, since the record is read and written, the tier
     `probable`, and the `via` `attribute`. Where that attribute is of no object, is not declared or is not named,
     nothing says which object the fields are of, and each is `PATH_NOT_FOLLOWED`. A field that is not built like a
     name is `NAME_NOT_READ`. `fields` in braces and `layoutType` give nothing.
   - A label in an expression, `{!$Label.c.Name}` or `{#$Label.c.Name}`, in the value of an attribute or in a text
     between the tags, refers to the label `Name`, and `$Label.ns.Name` to `ns__Name`, with the `via` `merge-field`,
     `confirmed`, also inside a longer expression such as `{!format($Label.c.Name, v.count)}`. A string in an
     expression is no name, also where the markup writes its quotes as entities (`&quot;`, `&apos;`). `$Label` in another form, as `$Label.c[v.name]`, is `NAME_NOT_READ`. An expression that is
     not closed is not read. Nothing else of an expression is read.
3. **What the JavaScript holds.** Every file `.js` of a bundle is read, with the origin `parser:javascript`:
   - A string that is exactly `c.name` names a method of the Apex controller where the controller is a class of the
     snapshot whose code is read and that has an `@AuraEnabled` method of that name: then it calls the method, at
     `probable`, with the `via` `text`. Each of several overloads of the name is called. Any other such string names an
     action of the JavaScript or nothing known, and gives nothing, without a warning: so does every such string of a
     component without a controller, with a controller that is not in the snapshot, or with one whose code is not read.
     A string written with an escape, one that a `+` joins with what stands before or after it and the argument of
     `getReference`, which names an action of the JavaScript, are not taken.
   - A string that is exactly `$Label.c.Name`, as `$A.get` takes it, refers to the label, at `probable`, with the
     `via` `text`. `$Label` alone where `get` takes it, a string of the labels of another form and one that a `+`
     joins, as `'$Label.c.' + name`, name the label while the code runs: `NAME_NOT_READ`. So is one written with an
     escape. `$Label` alone elsewhere, as in a comparison, names nothing.
4. **Choices of the author, which the maintainer can strike.** The plan does not name these:
   - **What a component extends, implements, handles and fires.** `extends` and `implements` of the first element,
     `event` of `aura:handler` and `type` of `aura:registerEvent` refer to the Aura component of the project they
     name (`c:name`), with the `via` `attribute`, `confirmed`, and never to a Lightning web component. Those of a
     namespace of Salesforce give nothing, those of another namespace are `NAME_NOT_READ`. An event, an interface and
     a component that is extended cannot be changed without looking at who names them, which is the question of an
     impact answer. The public codebases hold 79 such references.
   - **The controllers of the components it extends.** A component has the methods of the controller of the component
     it extends too. So a string `c.name` is held against the controller of the component first, then against that of
     the component it extends, and so on, and calls the method of the nearest that has one. EDA needs it: 10 of its
     components extend `STG_CMP_Base`, and 5 of them call methods of its controller.
   - **Any string, not only the argument of `get`.** The plan says `component.get('c.method')`. The name of the
     variable before `.get` is free, and the codebases also hand such a string to a helper of their own, so the string
     alone is read, wherever it stands. What keeps it right is the rule above: it must name an `@AuraEnabled` method
     of a controller of the component.
   - **The base components.** `objectApiName` of a base component (`lightning:...`) and `fieldName` of
     `lightning:inputField` and `lightning:outputField` are read as in a template of a Lightning web component (record
     0094, point 3), by the same code.
   - **The design.** The file `.design` is read for its labels, which its attributes name as `{!$Label.c.Name}`. EDA
     holds 4.
   - **The components and the events the JavaScript names.** A string that is exactly `c:name`, as
     `$A.createComponent` and the body of a modal take it, refers to the component of the project, an Aura component
     or a Lightning web component where the snapshot defines only that. A string that is exactly `e.c:name`, as
     `$A.get` takes it to fire an event, refers to the Aura event. Both are `probable` with the `via` `text`, and one
     that names nothing of the snapshot is `unresolved`, as a tag is. One that a `+` joins, is written with an escape
     or is of another form is `NAME_NOT_READ`. The review of the pull request asked for it: the public codebases hold
     35 such strings, and 11 of their components are named by nothing else.
5. **Kept and counted.** The references of every file of a bundle belong to the bundle. The rows of
   `parser:javascript` and `parser:markup` of the work of the analysis count the Aura components with the Lightning
   web components. A file a reader cannot read to its end is `FILE_NOT_READ`, as for a Lightning web component.
6. **Not in the answers yet.** As for Apex and Lightning web components, the analysis does not list
   `AuraDefinitionBundle` among the types it read until the answers take these components in, in work package 7. An
   answer finds a component by its references, and still names the type among those it does not cover. The rows of the
   Dependency API from a component are not compared.
7. **Not done.**
   - An expression is read for its labels only: `{!v.record.Status__c}` names no field, and `{!c.save}` no method.
   - The JavaScript is not followed. A method whose name the code builds or holds in a variable, as
     `component.get(name)` and `component.get('c.' + name)`, gives nothing and no warning: the string does not say
     that a method is meant. The public codebases hold 3 such places. A template in backticks gives nothing, also where
     it names a label or a component, and neither does a label that a comment names, the form Salesforce documents for
     a label whose name the code builds. The public codebases hold neither.
   - The reader of JavaScript takes a regular expression that starts a statement after a `)` or a `}` for a division
     (record 0094, point 1). Where that makes it stop, the file is `FILE_NOT_READ`. No file of an Aura component of
     the public codebases is.
   - The type of an attribute that is an Apex class gives no reference.
   - Of a design, `sfdc:object` and the data sources of its attributes are not read.
   - The files `.tokens`, `.auradoc`, `.css` and `.svg` of a bundle are not read.

## Consequences

- The fixture project gives the 11 references of its key for `invoicePanel`, each at its place, kind and tier, and none
  at its three forbidden places (`extraction-aura.test.ts`). The answer key is unchanged. Impact answers about
  `Invoice__c.Amount__c`, `Account.Tier__c` and `Invoice__c` now hold `invoicePanel`, and the golden files of those
  three answers change with it: each gains its row, and nothing else moves. The test that works out the answer of
  every component from the key alone takes the 11 references in, and passes.
- On the eight public codebases (`extraction-corpora.test.ts`), every file of markup and of JavaScript of an Aura
  component is read to its end:

  | Codebase       | Bundles | With JavaScript | With markup | References | Warnings |
  | -------------- | ------: | --------------: | ----------: | ---------: | -------: |
  | EDA            |      45 |              35 |          45 |        426 |        1 |
  | NPSP           |      54 |              32 |          53 |        531 |        1 |
  | Outbound Funds |       1 |               1 |           1 |         16 |        0 |
  | PMM            |       6 |               5 |           6 |          6 |        0 |

  The other four hold none. The bundle of NPSP without markup is a collection of tokens. Of the 979 references, 440
  are labels of the markup, 166 labels of the JavaScript, 83 calls of methods, 19 controllers, 212 Aura components, 55
  Lightning web components and 4 objects, and 19 name a label of a package that the codebase does not hold. Of the
  components, 35 are named by a string of the JavaScript, and each is one the codebase defines. The two warnings are
  `NAME_NOT_READ` where the code asks for `$A.get('$Label')`. No tag is of a namespace that is not known.

- Three counts of the codebases were held against a search of their text, file by file: the labels in expressions,
  the tags `<c:` and the names `c:` in attributes. Each agrees. 6 strings `c.name` name no method: each is an action
  of the JavaScript handed to `addHandler`, in the component `autocomplete` of NPSP and of EDA, which has no
  controller. A search of the JavaScript for strings that start with `c:` or `e.c:` finds 35, and each is a
  reference. 25 references of NPSP and 22 of EDA, drawn at random before the strings of components were read, and
  every one of Outbound Funds and PMM were checked by hand against their code.
- Everything else the analysis gives on the eight codebases, the references, the issues and the rows of work of every
  component that is no Aura component, is the same as on `main`. The analysis of NPSP took 8.8 s and 9.3 s and that of
  EDA 2.9 s and 2.8 s, against 9.2 s and 8.9 s and 3.1 s and 2.9 s on `main`, each the median of five runs, in two
  rounds on one machine: the reading of the bundles costs less than the noise of the machine.
- Of 170 faults planted one at a time in the new code, the tests catch 168. The two they miss take an end off the
  pattern that a string `c.name` must fit, which changes nothing the analysis gives: what stands after `c.` must be
  the name of a method anyway. Of 28 more, planted in what the review of the pull request changed, they catch
  every one.
- The analysis is held by small components written in `extraction-aura.test.ts`: the forms of a controller, the rule
  of `@AuraEnabled`, overloads, a method of an inner class, the argument of `getReference`, a string that is joined or
  written with an escape, the controllers of the components a component extends, also where one has none, is of a
  package, is not there, or where components extend each other in a circle, the labels in attributes and texts, in
  longer expressions, in strings of expressions, also with their quotes as entities, and in forms that are not known,
  the components and the events that strings of the JavaScript name, what a component extends, implements, handles,
  registers and needs, a tag of each kind of namespace, the types of attributes, a parameter of a method of the name
  of an attribute, `force:recordData` with each kind of target, the base components, an application, an event, an interface and a design, the files that are
  not read, a component below a folder named `__tests__`, a file that is not UTF-8 and a file that is not read to
  its end. `extraction-markup.test.ts` holds the texts between the tags and `extraction-javascript.test.ts` the
  strings.
- `docs/cli.md` says what is read of an Aura component and names it in the rows of `NAME_NOT_READ` and
  `FILE_NOT_READ`. No shape of `--json` changes. An analysis written by an older version has no reference of an Aura
  component until the snapshot is analysed again.
