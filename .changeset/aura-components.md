---
'sf-orglens': patch
'@sf-orglens/engine': patch
---

The analysis reads Aura components: their markup and the strings of their JavaScript. The markup refers to the Apex
controller, to the component it extends, the interfaces it implements, the events it handles and registers and the
components of the project it holds or needs, to the object of an attribute, to the fields that `force:recordData`
lists, to the object and the fields that base components name, and to each label in an expression
(`{!$Label.c.Name}`). In the JavaScript, a string `c.name` calls the `@AuraEnabled` method of that name of the
controller of the component, or of a component it extends, a string `$Label.c.Name` refers to the label, a string
`c:name` to the component and a string `e.c:name` to the event, all `probable`. Their origins are `parser:markup` and `parser:javascript`, whose rows in the table of origins now count
Aura components too. A controller, a component or a label of a form that is not known is the warning
`NAME_NOT_READ`. Answers find these components by their references, and still name `AuraDefinitionBundle` among the
types they do not cover. An analysis written by an older version has no reference of an Aura component until the
snapshot is analysed again (`orglens analyse`). Decision record 0095 has the details.
