# 0112. A name taken from the describe a class keeps is not followed, and says so

- Status: Accepted
- Date: 2026-12-01
- Decisions: none (builds work package 1 of the Phase 4 plan, with the choices the author made in it, which the
  maintainer can strike)
- Changed by: [0259](0259-a-variable-of-a-class-holds-what-the-code-gives-it.md), in every point: the map
  of every object that a class keeps is followed, and the warning with `details.keptIn` is gone

## Context

The resolver of Apex reads the names in the texts a member builds where `Schema.getGlobalDescribe()` and the map it
gives take them (record [0090](0090-the-resolver-of-apex-reads-names-in-texts.md)), and reads again at each call of a
method of the snapshot what the method does with a text it is handed (record
[0091](0091-the-resolver-of-apex-reads-texts-from-the-calls.md)). The describe helpers of NPSP and EDA
(`UTIL_Describe`) do not use the map where they ask for it: they keep it in a variable of their class, `gd`, which a
method fills once, and take the object out of it with `gd.get(objectName)`. To the resolver, `get` of a map that a
variable of a class holds is no describe. So a name handed to such a helper gave no reference and no warning: an answer
about the object did not hold the member that calls the helper, and did not say that it may miss it. The search of
Phase 3 counted 91 places of NPSP and 46 of EDA that are not covered on a line that calls `UTIL_Describe` or
`UTIL_Describe_API` ([public-codebases.md](../research/phase-3/public-codebases.md), "The search for missed names").

Work package 1 of the [Phase 4 plan](../plans/phase-4.md) says: "A text that the resolver of Apex follows into a method
that hands it to `get` of a map the class keeps, where the map is filled from `Schema.getGlobalDescribe()`, leaves a
`PATH_NOT_FOLLOWED` with the reason that the describe is kept by the class. The 91 places of NPSP and 46 of EDA of the
search of Phase 3 are the measure: each gets the warning, or the note says why not." The maintainer approved the plan
on 1 December 2026.

## Decision

**`get` of a map that a variable of a class keeps, where code fills the variable with `Schema.getGlobalDescribe()`,
leaves a `PATH_NOT_FOLLOWED` where the text it is given stands: the object the text names is not followed.**

That is what the plan says. The statements below are choices of the author of this record. The maintainer can strike
any of them.

1. **A variable keeps the map where code fills it with the call.** Its value is `Schema.getGlobalDescribe()`, or code
   of the snapshot assigns the call to it: `gd = ...` in its class or a class in it, `this.gd = ...` or
   `Describer.gd = ...` anywhere. A cast, a choice (`?:`) whose ways hold the call and `??` with the call on a side
   count. A parameter of the same name hides the variable, and so does a local of the same name in its block. A
   variable is looked at only where its declared type is a map. Whether the code that fills it runs before the `get` is
   not asked: the analysis does not follow the order in which code runs.
2. **A constant is the map itself.** A `static final` variable with a value is read as the value, as before: `get` of it
   gives a `probable` reference to the object, as a local that holds the map does (record 0090). Only a variable that
   code can fill at any time keeps the map, also one whose value is the call and which is not `static` or not `final`.
3. **The warning is a path that is not followed.** It has `details.endsAt` `object`, `details.notFollowed` the name of
   the object as the text writes it, or nothing where the text is not known, and `details.keptIn` the key of the
   variable. Where the texts at one place can name several objects, as the texts a method gives back, which all stand at
   its call, one warning names them all, and its message the first three and how many more. Where a warning of another
   kind stands at the same place, the two are one, with the message of the one the resolver gives first. The message
   names the variable as the code writes it, after its classes (`Describer.gd`). It is a warning of a text:
   `details.via` is `text`, and the coverage of `parser:apex` counts it with the paths a text leads to (record
   [0093](0093-the-coverage-counts-the-names-in-texts.md)).
4. **The warning stands where the name stands.** A text the method builds itself warns in the method. A text the method
   is handed warns at each call that hands it, where the characters of the call stand (record 0091), and the method
   says nothing of its parameter, as for any text it is handed. So in NPSP the warning stands on the line that calls the
   helper, in the member that calls it.
5. **No reference is guessed.** The plan asks for the warning. A reference, as a local map gives, would say that the
   variable holds the map of every object when `get` runs, which the analysis does not know, and a name that is wrong
   would give a reference to an object the code may never ask for.
6. **The warning bears as every path that ends at an object** (record
   [0074](0074-a-warning-counts-where-it-can-bear-on-the-answer.md)): on an answer about what refers to a component that
   holds an object, and on an answer about what the member refers to. It is not narrowed to the object it names: the
   rule of record 0074 reads the names as names of fields, and an object is matched by its type alone. So it also bears
   on an answer that holds a field whose name the name of the object can be.
7. **The fields the helpers take out of their maps are not read.** The helpers also keep the describes of objects and
   the maps of their fields, and take a field out of those with a name they are handed
   (`getFieldLabel('Contact', 'Primary_Organization__c')`). The warning names the object, which is taken out of `gd`,
   and not the field. Reading them would be a rule for maps of fields that a class fills from the describe of an object,
   which the plan does not have. It is left to the maintainer.

## Consequences

- Of the 91 places of NPSP, 72 get the warning, and of the 46 of EDA, 34. The other 19 and 12 are names of fields handed
  to the helpers, which point 7 leaves. Another 65 places of NPSP and 17 of EDA that stand on other lines are covered
  too: most of them, as far as they were read, reach the helper through a constant, a variable or another method. No
  place that was covered is not covered any more. The note
  [describe-helpers.md](../research/phase-4/describe-helpers.md) has the numbers and how they were taken.
- An answer about what refers to an object of NPSP, EDA or Volunteers for Salesforce that a helper describes is not
  complete where a member hands its name to the helper, and says why. The analysis writes 506 such warnings in NPSP, 279
  in EDA and 139 in Volunteers for Salesforce, all of them of the variable `gd` of a class `UTIL_Describe`, and none in
  the five other public codebases. At 2 places of NPSP and 2 of EDA such a warning stands where a warning about a query
  of no known object stood, and the resolver joins the two into one, with the message of the new warning, which it
  gives first. Each bears on every answer that holds an object, not only on one about the object it names, so such
  answers count more warnings than before.
- An answer about a field that a helper describes stays as it was: it neither holds the member nor says that it may
  miss it.
