# 0099. An impact answer marks its tests and counts its test classes

- Status: Accepted
- Date: 2026-12-01
- Decisions: none (builds part B of work package 7 of the Phase 3 plan and record 0081, with the choices the author
  made in it, which the maintainer can strike)

## Context

The maintainer chose that a test class stays in an impact answer, that each result that is a test is marked, and that
the summary of an answer counts the test classes in it (record
[0081](0081-a-test-class-stays-in-an-answer-and-is-marked.md), answer (a) of Q3 of the
[Phase 3 plan](../plans/phase-3.md)). Record 0081 said that the mark and the count become part of the JSON output in
the pull request of work package 7 that builds them. The analysis has marked them since work package 3 (record
[0084](0084-the-members-of-a-class-are-components.md)): a test class, each of its members and a test method carry
`test` in their attributes. Since record [0098](0098-an-answer-takes-a-class-with-its-members.md), a member that is
found brings its class into an answer about what refers to a component, and with `--outgoing` it does not.

## Decision

**Each component of an answer says whether it is test code, and the answer counts the test classes it holds.**

That is what record 0081 decided. The statements below are choices of the author of this record. The maintainer can
strike any of them.

1. **The mark is `test`**, `true` or `false`, on each result and on the component that was asked about, read from the
   attributes the analysis keeps. It is `true` for a class that carries `@isTest`, for each of its members, an inner
   class and its members included, and for a method that carries `@isTest` or `testMethod` in a class that is no test
   class, which Apex allowed up to API version 27.0.
2. **The count is `testClasses`**, a number of the answer. A class counts once, whether `results` holds the class,
   members of it or both. The class is the top-level one: Apex allows `@isTest` on a top-level class only, and an
   inner class of a test class is a test with it. It counts where the class itself is a test class: a test method of
   a class that is no test class marks the method, and counts no class. Where `results` holds a member of a test
   class and not the class, as with `--outgoing`, the class is looked up in the snapshot. The count is of the
   results the answer holds, so a result left out as a component of a managed package is not counted.
3. **The text says it twice.** Below the count of the results, a line says how many of them are tests, and in how
   many test classes where one of them is of a test class, such as "5 of them are tests, in 2 test classes, and TEST
   marks them." and "1 of them is a test, and TEST marks it.". The table then has a column `TEST` with `yes` or `no`,
   after `COMPONENT`, as it has a column `PACKAGE` where a result is of a package. An answer without a test has
   neither. The text marks the results: that the component that was asked about is a test stands in the JSON only.

## Consequences

- This changes the contract of the command `impact`: the JSON has the fields `test` and `testClasses`, and the text a
  line and a column. The schema of the output, `docs/cli.md` and a changeset say so. Nothing of the contract is fixed
  before the first version without a pre-release part (record [0053](0053-a-pre-release-is-published-on-npm.md)).
- On the fixture project, the answers mark the two test classes and their members and change in nothing else: the
  answer about `Account.Tier__c` holds 5 tests in 2 test classes, and the one about `Invoice_Line__c.Quantity__c` 3 in
  1. Every golden answer was held against the one before, with the marks taken away.
- A test of the command line holds a method of the older form in a class that is no test, marked and not counted,
  and an answer with `--outgoing` from a test that holds three methods of two other test classes without the
  classes, which counts each class once.
- An answer gives no way to leave tests out: that was option (b) of Q3, which the maintainer did not choose.
- Not verified: no answer about a real org was asked.
