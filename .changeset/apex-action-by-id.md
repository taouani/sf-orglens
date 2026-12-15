---
'@sf-orglens/engine': patch
'sf-orglens': patch
---

An Apex action of a flow that names its class as Salesforce does where it gives no name, by the first 15 characters of
the id of the class and `NotFound`, calls the class the org lists with that id and its invocable method, and its
parameters are the invocable variables of that class. Before, such a name was not read (`NAME_NOT_READ`), and the flow
referred to no class (decision record 0202).
