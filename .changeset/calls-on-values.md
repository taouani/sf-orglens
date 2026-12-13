---
'@sf-orglens/engine': patch
'sf-orglens': patch
---

A method of Apex that is handed a text, such as the address of a request or the text of a query, says nothing of it
where every call reads it again, also where it has the name of a method of a type of Salesforce. A call on a value runs
no static method, a private method is reached only from code of its own class, or from a test where it is
`@TestVisible`, and a call on a value of a type of Salesforce or of a package, such as `new Http().send(request)`,
counts only where a class of the snapshot extends or implements that type. Before, a `private static` method `send` that set the address of a request warned that the
address was not known, while the same method under another name did not (decision record 0156).
