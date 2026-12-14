# 0195. An Aura component names static resources, and its design a class and objects

- Status: Accepted
- Date: 2026-12-14
- Decisions: none (a correction of work package 5 of the correctness gate, with the choices the author made in it,
  which the maintainer can strike)
- Changes: [0095](0095-aura-components.md), points 2, 3, 4 and 7: what an expression, a string and a comment of the
  JavaScript and the design are read for

## Context

Work package 5 of the correctness gate (`docs/plans/correctness-gate.md`) holds the analysis against the org of the
maintainer, a large org that no test can hold. Its second snapshot left warnings `REFERENCE_MISSED` from Aura components
that the reader of record [0095](0095-aura-components.md) does not read. A script of the maintainer showed the lines
that name each target as forms:

- From an Aura component to a static resource, where an expression of its markup names it: `{!$Resource.Name}`, also
  with a path after it, as `{!$Resource.Name + '/css/all.css'}`, in `ltng:require`, `img`, `source` and
  `lightning:container`.
- From an Aura component to an Apex class, where an attribute of its design names the class that gives its values:
  `<design:attribute datasource="apex://Name"/>`, as the file of metadata of a Lightning web component does (record
  [0183](0183-five-readings-that-the-two-codebases-showed-missing.md)).
- From an Aura component to an object, where its design names it among the objects on whose pages it can stand:
  `<sfdc:objects><sfdc:object>Name</sfdc:object></sfdc:objects>`, as a target of a Lightning web component does
  (record [0191](0191-a-lightning-web-component-names-channels-assets-and-objects.md)).
- From an Aura component to a label, where only a comment of its JavaScript names it, `// ... $A.get("$Label.c.Name")`.

Record 0095 reads only the labels of an expression, nothing of the design but its labels, and steps over the comments
of the JavaScript.

## Decision

**An expression of the markup and a string of the JavaScript of an Aura component are read for the static resources
they name, the design for the class of a data source and for its objects, and a comment of the JavaScript for the
labels it names.**

The statements below are choices of the author of this record. The maintainer can strike any of them.

1. **`$Resource.Name` is read as `$Label.c.Name` is.** In an expression, `{!...}` or `{#...}`, of the value of an
   attribute or of a text, it refers to the static resource `Name`, `confirmed`, with the `via` `merge-field`, and a
   path after it is no part of the name. A static resource of a package is named with the prefix of its package,
   `$Resource.ns__Name`, which is its full name. In a string of the JavaScript, as `$A.get('$Resource.Name')` takes
   it, it refers to the resource `probable` with the `via` `text`, as a label does. A form with more after the name,
   as `$Resource.Name.css`, `$Resource[v.name]` or `$Resource` alone, in an expression or as a string that `get`
   takes, and a string joined with another or written with an escape are the warning `NAME_NOT_READ`.
2. **The design is read as the file of metadata of a Lightning web component is.** `datasource="apex://Name"` of a
   `design:attribute` refers to the Apex class, `confirmed`, with the `via` `datasource`, and a list of values names
   nothing. The text of an element `sfdc:object` refers to the object, `confirmed`, with the `via` `target`, and a
   comment beside it is no part of it. An element without its end tag gives nothing. A class or an object that is not
   built like a name, and an element that holds more than one text, a section of `CDATA` or another element, are
   `NAME_NOT_READ`. Only a file `.design` is read so. The origin stays `parser:markup`, as for every file of the markup
   of an Aura component.
3. **A label that a comment of the JavaScript names refers to it, `probable`, with the `via` `comment`.** Salesforce
   documents a label that a comment names as the way to make known to a component a label whose name its code builds
   (record 0095, point 7), and reported such a pair. The code may use the label by a name it builds, or not at all,
   so the reference is `probable`, as a string of the JavaScript is. It is not `possible`, which needs a target the
   snapshot holds. Only `$Label.ns.Name` is read in a comment, where a point that ends a sentence can follow it, and
   nothing in a comment is a warning. The reader of JavaScript gives the places of the comments it steps over
   (`comments` of `readStrings`), and a `//` or a `/*` in a string, a template or a regular expression starts none.
4. **Verdicts.** A static resource of an expression is judged by the line of `RULES` for what the markup of an Aura
   component names in an expression: `refused`. That Salesforce refuses the delete of a static resource the markup
   names was not asked of the test org `[my reading]`. One of a string is judged by the line for a string of the
   JavaScript: `breaks`. No line covers the `via` `datasource`, `target` or `comment` from an Aura component, so such
   a reference is `unknown`, as it is from a Lightning web component.

## Consequences

- In the next snapshot of the org of work package 5, the pairs to static resources, to the class of the data source,
  to the object of the design and to the label of the comment are found `[my reading]`.
- The table of what is not read (`engines/can-name.ts`) keeps static resources, objects and labels among what an Aura
  component can name, since the JavaScript can build their names while it runs. Its text says what is read now.
- Not done: the pairs from an Aura component to another Aura component that no file of the first names. Whether
  Salesforce reports them through a component that the first holds or extends is not known yet, and a later correction
  answers it.
- Neither the fixture project nor the test org holds such a form, so the Dependency API of the test org was not asked
  about such a pair. `extraction-aura.test.ts` holds what the analysis makes of each form, with its places,
  `extraction-javascript.test.ts` the comments the reader gives, and `engines-rules.test.ts` the verdicts.
- Of the public codebases, NPSP alone holds such forms: two static resources in one expression of a component and one
  object of a design, all three defined by the codebase. No codebase names a static resource in a string of the
  JavaScript, a data source in a design or a label in a comment. `extraction-corpora.test.ts` counts the three, and
  the sample of Phase 3 counts them as a form added since its draw, which none of the sample is.
