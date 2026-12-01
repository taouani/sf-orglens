---
'sf-orglens': patch
'@sf-orglens/engine': patch
---

An impact answer marks its tests. Each result, and the component that was asked about, says in the new field `test`
whether it is test code: a class with `@isTest`, a member of one, or a method marked as a test in another class. The
new field `testClasses` counts the test classes of the answer, each once, also where the answer holds only members of
one. The text says how many results are tests, and the table has a column `TEST` where one is. Tests stay in the
answer. Decision record 0099 has the details.
