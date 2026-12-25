# 0243. What is inside a component is shown from its files

- Status: Accepted
- Date: 2026-12-24
- Decisions: none (the maintainer asked on 24 December 2026 for a command that displays the members of a class, the
  fields of an object, the attributes of a field, the elements of a flow and the like of other types, read a proposal
  and chose to build it now, in five pull requests, the fifth a command that lists components; the choices below that
  the proposal did not make are the author's, which the maintainer can strike)

## Context

An answer of `impact` names a class, a method or an element of a flow, and says nothing of what it is. To see the
members of a class or the elements of a flow of a snapshot, the maintainer queried the database by hand. The database
holds little of what such a question asks for: of a component the analysis keeps its key, its name, its place and a few
attributes that the answers need, such as the keyword of sharing of a class. The names of parameters, the type a method
returns, the type of a field and what an element of a flow does are not kept. But a snapshot holds every file of
metadata it read, byte for byte, and the readers of the analysis are there.

## Decision

1. **`orglens show <component>` reads the files of the component when it is asked** (`api/show.ts`,
   `engines/show.ts`). Nothing new is stored: no table, no migration, and no snapshot has to be taken or analysed again.
   No reference, no key and no answer of another command changes. A class takes well under a tenth of a second to read,
   the largest one of the public codebases half a second. The component is named as for `impact`, by the same code, so a
   name that works in one works in the other, also that of a member of a class and of an element of a flow.

2. **A component is shown as three things**: its `attributes`, single facts by name; its `sections`, lists of what it
   holds; and the `elements` of its file of metadata. A type has a view of its own that says what of its files becomes
   an attribute or a section, and **what a view does not say stays in the elements**. So nothing a file of metadata says
   is lost without a word, also not when Salesforce adds an element, and a type without a view of its own is shown
   whole, by its elements. A test holds that for every file of the fixture project against a second reading of its text.
   What the tag of an element says by an attribute is shown as point 11 says, also the type of a value (`xsi:type`). A
   namespace says nothing of an element and is not shown, and `xsi:nil` makes the value of its element `null`.

3. **The first view is that of Apex** (`engines/view-apex.ts`). A class has the sections `variables`, `properties`,
   `constructors`, `methods`, `initializers` and `types`, a trigger the same, always all of them and in this order. The
   members and their keys are those of the analysis, by the same function. What the syntax does not keep, the arguments
   of an annotation and the modifiers of an accessor, is read from the text, past comments and texts.

4. **The second one is that of objects** (`engines/view-objects.ts`): an object, a field, a validation rule, a record
   type, a field set and a record of a custom metadata type. The sections of an object are the components the snapshot
   knows below it, each read from the file that defines it, whether that is a file of its own or the file of the object,
   and its entries have the attributes the part has alone, but not what its elements say beside them. A part that no
   file defines is an entry with its name, since something in the snapshot names it. The file of an object keeps what it
   says of a part that was read in another place among its elements. A field that names a global value set is shown with
   the values of that set. Where the values of a picklist are not known, as those of a set the snapshot lacks, the
   answer says so and never that it has none. An attribute that an element of the file gives has the name of that
   element, so that the Metadata API Developer Guide explains it.

5. **A standard field, which mostly has no file, is shown from what describes its object**, with its type and what it
   points at, and `from` says who said it: the org, where the snapshot holds its description (record
   [0085](0085-an-org-describes-its-objects-through-the-rest-api.md)), and the model of the standard objects the engine
   ships (record [0187](0187-the-engine-ships-a-model-of-the-standard-objects.md)) for a repository and for an object
   the org was not asked about. Which of the two speaks is decided as for an analysis. The type is the word the
   description has for it, such as `reference`, and is not translated into that of a file, which can be `Lookup` or
   `MasterDetail`. An object or a field that nothing in the snapshot names is found this way too, and `inSnapshot` is
   then false. No file defines it, so the answer is `not-held`, with what is known. A name alone that fits an object and
   more means the object (record [0064](0064-a-name-alone-that-fits-an-object-means-the-object.md)), also one that is
   found so.

6. **The third one is that of flows and workflow rules** (`engines/view-flows.ts`, `engines/view-workflows.ts`). An
   element of a flow has a kind, the ways out of it (`next`), whether the flow comes to it (`reached`), and everything
   else its file says as attributes with the names and the structure of the Metadata API: a lookup has the `filters` of
   the file, and not a form that OrgLens made of them. What can stand more than once is always a list, so that a script
   finds one form. The elements are in the order they run, since that is how a person reads a flow. Their places on the
   canvas and what the builder keeps with them are not in the answer about the flow, and are in the answer about the
   element alone. The text says conditions and assignments as phrases, and shortens what is long. A file of workflow
   rules has a section for its rules and one for each kind of action, read from files of their own where a project
   keeps them so.

   Four things follow from reading a file by the names of its elements, each found by the review of this view:

   - A file names a way out of an element only where it leads somewhere. So the way that is taken where no other is,
     `next`, `otherwise` of a decision and a wait and `after-last` of a loop, is in `next` also where the file is
     silent, with `to` null: the flow ends there, and an answer that left it out would say that the element has only
     its way for a fault.
   - An element of a kind the view does not know is shown by the name of its element, with the `kind` `unknown`: a step
     where the flow goes through it, a resource otherwise. A kind that a later version of Salesforce adds must not cut a
     flow in two, with everything behind it said to be reached by nothing.
   - A file writes `true` for a flag and for a text that is this word, such as the name of an outcome. A value is a flag
     only where its name is one of `FLAGS` (`engines/flags.ts`), the names that the Salesforce library declares as flags
     for the types read this way, none of which it declares as a text elsewhere in them.
   - A flow whose file holds no element and no status is one of a managed package that does not show its content
     (record [0144](0144-a-flow-whose-file-holds-no-content-is-not-analysed.md)). It is not shown as a flow without elements:
     `notShown` has the reason `content-hidden`.

   Tests hold what the views know of the files against the types of the Salesforce library: the lists, the ways and the
   branches of a flow, the actions a start can hold, the flags, the elements that name a value, the operators and the
   elements that say how conditions go together.

   The views of the other analysed types are point 11.

7. **What cannot be shown is said, with the exit code `5`.** `notShown` gives a reason and a sentence: no file of the
   snapshot defines the component (`not-held`), Salesforce hides the content of a file, as it does of the code of a
   managed package (`code-hidden`), the snapshot holds no code (`code-missing`), the file of a flow holds none of its
   content (`content-hidden`), the file cannot be read (`not-read`), the file that should hold a part does not
   (`not-found`), or the values of a picklist are not known (`values-not-known`). Where the org listed a component and
   Salesforce did not hand it out, the answer says so, also in the error `COMPONENT_NOT_FOUND`. A component of a
   repository that two folders define is shown from the definition that is read (record
   [0214](0214-a-component-in-two-folders-is-read-from-one.md)), and `otherDefinitions` names the files of the others,
   which are not shown, for an object also those of its parts. A part that has a file of its own and stands in the file
   of its object too is one of these: the issue `KEY_COLLISION` keeps the file that is not read (`details.droppedIn`),
   which a snapshot that was analysed before this record does not have.

8. **A value whose name says that it is a secret is masked** as `[REDACTED]`: by the name of its element, or by the name
   that stands beside it, as in a record of a custom metadata type, in a field update, in the input of an action, in an
   assignment, a condition or a filter of a flow, or for the default value of a field (`NAMED_BY` of `engines/view.ts`).
   The rule is that of the log (`core/redact.ts`), without the suffix of a custom name and a number at its end. A
   number, `true`, `false` and the name of a resource of a flow are not masked, and neither are formulas, text templates
   and custom labels, which are mostly messages. It is a help and no protection: a secret under a harmless name is
   shown, and the files of a snapshot hold every value as Salesforce handed it out.

9. **`--only` shows one section, the attributes or the elements alone**, in any case of letters. A name the component
   has no section of is the new error `SECTION_UNKNOWN` with the exit code `2`, which names those it has: a list that is
   empty and a name that is misspelled must not look alike.

10. **The files of a component are found from the file that defines it**, by rules for a folder of a bundle, for a
    static resource beside its file and for a part in the file of another (`filesOf`, `OTHER_PARTS`), and not from what
    the analysis resolved the files into: that is kept for the comparison and is read only by the version that wrote it
    (record [0151](0151-an-analysis-keeps-what-it-resolved-the-files-into.md)). Tests hold the lists of types against
    the Salesforce library. On the eight public codebases, the files found so were those the analysis had resolved for
    every component compared, of the largest one a sample, but for a translation of an object that lies in two folders,
    whose second file is named in `otherDefinitions`.

11. **The other types that the analysis reads have views of their own, each by a table** (`engines/view-table.ts`). A
    table names the attributes every component of its type has in an answer, and the lists of its file that are
    sections, each with the element that names an entry and the attributes every entry has. Whatever else the file says
    follows under the names of its elements, with an entry or among the elements of the component. So a table that names
    too little hides nothing, and one that names what its type cannot say is found by a test, which holds every name of
    every table against the types of the Salesforce library. An attribute that a table names is in the answer in any
    case, `null` or an empty list where the file is silent, so a script finds one form.

    - **What gives access** (`view-access.ts`): a profile, a permission set, a muting permission set and a permission
      set group. An answer has the entries of the file as the file says them, and judges nothing: an entry that gives
      nothing is an entry, and the answer about a muting permission set has `true` for what the set takes away, which
      the text says in a line of its own. Who is given access to a component is the question of `orglens access` (record
      [0131](0131-the-answer-about-access.md)). An entry is no component and has no key.
    - **A page layout, an email template, a report type, a quick action, an application, a named and an external
      credential, the custom labels, a value set and a custom permission** (`view-others.ts`). The items of the sections
      of a layout are one list, each with its section and its column, and a section says how many items each of its
      columns holds, since two sections can have one label. The layout of a quick action and the sections of a report
      type have the same form. The body of an email template is a file of its own, which the answer names and does not
      print, as it prints no code: of the body of a Visualforce template the first tag is read, which says whom it is
      sent to and what it is about. The content of an attachment is the bytes of a file as a text, and the answer says
      how long it is. A value set that is shown alone says nothing of what controls its values, which only a field can
      say.
    - **A Lightning web component, an Aura component, a Visualforce page and a Visualforce component**
      (`view-markup.ts`). Their files of metadata say little, so their markup and code are read with the readers of the
      analysis, which are no parsers (records [0094](0094-lightning-web-components.md) and
      [0095](0095-aura-components.md)): what the first tag of the markup says, the tags that declare something, each
      with its attributes as the markup writes them, the tags that are components, and the modules the JavaScript
      imports. Such an entry says its file and the line in it. Nothing is resolved, and no expression and no code is
      read: the properties that the code of a Lightning web component makes public are not listed, since no reader of
      the engine reads a declaration of JavaScript. A file whose content Salesforce hides, a file that is not read to
      its end and an import that is not listed are said in `notShown`. A component of which one file is hidden and
      another is not read to its end says both, with the reason of the hidden one.
    - **What the tag of an element says by an attribute is shown in every view**, among what the element holds, and the
      text of such an element under the name `(text)`. The files of some types say most of what they say so, as the
      configuration of a Lightning web component does. Since that shows values which were not shown before, what an
      element with the name of a secret holds is masked whole: its text, what its tag says, but the type of a value
      (`xsi:type`), and the texts of the elements in it. An element that a view reads as a group or as an entry of a
      list, and that holds a text in the place of elements, keeps that text under the same name, so that no text of a
      file is lost.
    - **A view reads a fact whole or not at all.** An element is read as a text, a flag or a number only where it says
      nothing else: its tag has no attribute and it holds no element. A number is one only where the file writes it
      plainly, so that the number says what the file says: `07` and `1e3` stay texts. A group is read as a list only
      where it holds nothing but the entries of the list. What is not read so is `null` or empty as an attribute of the
      component, and stands among its elements as the file writes it. An entry has no elements of its own, so there the
      attribute has the form of the file. Before, a view read the part it understood and dropped the rest: the
      attribute of a tag, a second element of a name, a note beside the objects of a configuration.
    - **No name of an answer is taken by a file.** Some attributes of an entry say what a view counts or puts together
      and no element of that name says: the column of an item, the section of a column, how long a content is, when a
      value can be chosen, the kind of an element of a flow and where it leads. A file can write an element of such a
      name all the same. The attribute then stays what the view says, and what the file writes stands in one attribute
      of the entry, `(written)` (`joined` of `engines/view.ts`). Before, what the file wrote took the place of what the
      view said, so a script read a column that no layout has. The names are lists in the code (`OWN_NAMES`,
      `OWN_OF_FLOW`, `OWN_OF_VALUE`), and tests hold that the Salesforce library declares no element of such a name in
      the types they are of: only a file of another form than the Metadata API has `(written)`.
    - **A file of metadata that holds `(hidden)` and nothing else is a hidden file** (`code-hidden`), for every type,
      and no file that cannot be read as XML. Of a component that is written in markup and code, the other files are
      read all the same, also where the file of metadata is no XML: what it is stands in them.
    - **The names of markup are compared without case**, as markup compares them: a tag that declares something is
      found however its letters are written, an attribute that an answer has by a name of its own has that name, of two
      attributes of one name in a tag the first counts, and a tag that is written in two ways is one component. An
      import is shown as the code writes it, also where it writes a character with an escape: no reader of the engine
      resolves one. A bundle of tokens shows its tokens and what it imports, and an Aura component what its design file
      says beside its attributes.
    - **The body of a Visualforce template is read as the analysis reads it**: in UTF-8, or in ISO-8859-1 where it is
      no text in UTF-8 and the template names that encoding. A first tag that is not closed is said (`not-read`), and
      is not taken for a template that names no recipient.
    - **An entry whose name cannot be the name of a component has no key**, such as a label without a name. Before,
      the answer about the whole file ended with the error of the key.
    - **Every view takes a time that grows with the length of its file, and reads a list of any length.** A tag with
      20,000 attributes and 20,000 methods of an Aura component took 4.5 and 5.2 seconds, since each attribute was
      looked for among those before it and each method among all tags. Both take 0.07 and 0.19 seconds now. Four places
      of the views handed a list to a function as its arguments, which failed for 150,000 entries and not for 100,000:
      the items of a column of a layout, the columns of a section of a report type, the values of the controlling field
      of a value and the resources of a flow. The number at the end of the name of a secret was cut with a pattern
      whose time grew with the square of a run of signs or digits. Tests hold each with a file made for it.
    - **The text names a file of a component from the folder of the component on**, since two folders of a bundle can
      hold a file of one name, and says what the file says of an empty space where that does not fit what the item
      shows. A set of values that holds none says so.
    - **A label that the file of the custom labels holds twice is not noticed**: the reading of a source makes one
      component of the two entries, and no issue says so (issue 334). The answer about the file lists both, and the one
      about the label shows the first. It is not corrected here, since it is in what every command reads.
    - **What a view puts together of several facts is put together only of facts it understands.** A second review of
      the views found the rule of reading a fact whole broken where an answer joins facts. A rule that says when a
      value of a picklist can be chosen, and that names its value in a form that is not understood, still gave the
      values it could read. A way out of an element of a flow whose target the file writes twice was shown as the end
      of the flow. Such a rule is now read whole or left to what the file says (`wholly` of `Facts`). Such a way leads
      nowhere and keeps `targetReference` as the file writes it, which the text shows as `-> ?`, and the order of the
      elements follows a target, a start and a group only in the form that is understood. A list of a Lightning web
      component is read where its element holds nothing but its entries.
    - **What the tag of an entry says is of the entry**, also under the name of an element that is read in another
      place or left to another answer, and a name whose tag says more stays in the answer with what its tag says. A
      rule or an action of a workflow and an element of a flow are named by it all the same, as the analysis reads it,
      so that the entry is the component the snapshot holds. An element that says it has no value (`xsi:nil`) and holds
      a text all the same keeps the text, with what its tag says. A column of a layout that says more than its items
      says it at the place of the column (`layoutColumns`).
    - **`(written)` stands only where a view makes the name.** A resource of a flow has no way out and is reached by
      none, and a value of a value set that is shown alone depends on no field: what a file writes under such a name
      there is a fact of the file as any other.
    - **What a component of markup is stands in the file of its own name.** Before, the first tag of the first file of
      markup in its folder was taken, and so that of another file that sorts before it. Every file of markup still
      declares what it declares, and its entries say their file. The text of an entry of a design file is read around
      a comment and in a section of character data, and only an attribute that stands directly in a method is a
      parameter of it.
    - **Two more places took a time that grew with the square of a length.** What an element leaves to the answer
      about it alone was looked for in a list, and so was each entry that the text of a section counts and does not
      list. An element of a flow that writes its place on the canvas 400,000 times took 33 seconds and takes 0.9, and
      the text of 400,000 overrides of actions that override nothing took 31 seconds and takes 0.1. Tests hold both.
    - **The text says what the JSON says, also under a name it writes in a way of its own.** A third review, of the
      corrections of the second, found no wrong answer on a file of the form the Metadata API has, and nine smaller
      things on files of another form. In three of them the text said less than the JSON. Where an element of a flow
      leads, that the flow comes to it, the parameters of a method and that a field is read from its file are written
      in a way of their own, or left out, only where the attribute has the form in which an answer gives it: what a
      file writes under such a name in an entry that says nothing of its own there, as a resource of a flow does, is
      written as any other fact. A way that leads somewhere says what the tag of its connector writes of a target too,
      and one whose file names an empty target ends. The others: an entry of a flow of a kind that is known has no
      `element` of its own, so what a file writes there is a fact of the file, and the name of the columns of a section
      of a layout is one the answer says something of its own under. The files of a component of markup are found by
      their names without case, as Salesforce compares the names of components. Only the white space of XML is no
      text, so a no-break space is one, and an `xsi:nil` that says neither that an element has a value nor that it has
      none is one more thing its tag says. A file of metadata that Salesforce hides leaves an object and a field their
      attributes, and any other part of an object none, as the document of the command now says.

    The names of every table are held by a file that is read like code, and a test looks for each of them in the
    document of the command. On the eight public codebases every component of these types was shown, 747 of them, with
    every tenth of their 2,926 custom labels and the 13,361 components of 56 types without a view of their own. No
    answer failed. Of the 97,501 texts of elements and the 176 attributes of tags in their files of metadata, none is
    missing in its answer: 65 stand there under the name of a list, as the targets of a Lightning web component do. The
    codebases hold no profile, so the view of a profile is held by the fixture project and the tests alone. On files
    made for the purpose, the command shows a profile of 8.7 MB in 1.5 seconds, a file of 20,000 custom labels in 1.3
    seconds, and a layout, a Lightning web component and an Aura component of 1.4 to 1.9 MB in half a second or less.

12. **`orglens list <type>` lists the components of a type that a snapshot holds** (`api/list.ts`), all of them or with
    `--match` those whose names hold a text, so that one can be named for `show`, `impact` and `access`. Until now a
    name had to be known already, or was read from the database by hand. The list is read from the database alone, where
    the keys of a type are one range of the index of keys, so it reads no file.
    - **The type is required.** `coverage` shows the types a source lists components of, and a list of every component
      of an org is a hundred thousand lines that answer no question.
    - **A component is of the type its key starts with.** What another component contains by its name is listed under
      its own type, since it is what `impact` and `show` are asked about: a field, a validation rule, a record type and
      a field set of an object, a rule and an action of a file of workflow rules, a label and a record of a custom
      metadata type. A part that a key names after `#`, such as a method of a class or an element of a flow, is of no
      type and is not listed: `show` lists what is inside a component. `ofType` of the graph gave only the components
      that nothing contains, and now gives every component of the type. Its other callers ask for the four types that
      give access, which nothing contains, so no answer about access changes.
    - **A name that is no type the snapshot knows is the error `TYPE_UNKNOWN`**, with the exit code `2`, and never an
      empty list, for the reason of point 9. The type is written in any case of letters. The snapshot knows the types
      the source said something of when it was taken, which are the lines of `coverage`, and those it holds a component
      of (`typesOfKeys`): a repository in the metadata format keeps the list views and the custom links of an object in
      its file and lists no such type. An org says something of every type it knows, so the list of a type it has no
      component of is empty there. A repository says something only of the types it holds files of, so the name of a
      type of Salesforce it has no component of is refused there. A list of the types of Salesforce in the engine would
      tell such a name from a misspelled one, and would have to follow every release of Salesforce.
    - **`--match` takes a text and no pattern.** It keeps the names that hold the text, without the case of letters,
      which finds a component of whose name a part is known. A pattern would need quotes in every shell and rules of its
      own, and `--json` hands the whole list to whatever wants to choose otherwise.
    - **The answer says where the snapshot may hold less of the type than the source has.** `complete` is false, and the
      command ends with `5`, where the source lists more components of the type than are in the snapshot with all their
      files, where it refused to list them, where Salesforce never lists them, and where the configuration of the source
      leaves the type out. The text says which in a sentence and names `coverage`, which shows what is missing. The list
      is there all the same, as the answer of every command that ends with `5`. `held` counts what the snapshot holds of
      the type, which is not `retrieved` of `coverage`: an object of which a repository holds only fields is held and
      was not retrieved, and neither was a field that stands in the file of its object.
    - **The counts of the listing are not all a snapshot can lack.** The review of the command made snapshots that the
      counts called whole and that held less than their source, and each is now a reason of its own, with a sentence:
      - `held` is less than `retrieved`. The analysis keeps one of two components whose names differ only in the case
        of letters (decision record 0024) and none of a name or a type that no key can hold, so the snapshot has the
        files of more components than it holds.
      - An error of the reading names the type or no type (`mayLack.readErrors`), by the rule that `compare` reads
        such an error with (`typesAReadingErrorCosts`): a file that could not be read as metadata says nothing of what
        it held. What the listing tells, a component that was listed and did not come back, is in the counts already.
      - An error of the analysis can have cost a component of the type (`mayLack.analysisErrors`): a name that no key
        can hold, for the type the error names, two names of one key, for the type of the key, and a file that was not
        read or an element without a name. The component a file belongs to is in the snapshot whatever its file says, so
        a class that does not parse leaves the list of the classes whole. But the parts that the file of an object, of
        workflow rules or of labels defines are lost with it. So an error about a file counts for the types of the
        parts it can hold (`PARTS`), whether the error names the component, as one whose root element is not that of
        its type does, or only the path, whose component the resolution of the analysis gives. An error about a file
        that belongs to no component, or to one of a type of which nothing says what its file can hold, counts for
        every type. The first form of the rule counted every error without a component for every type and no error with
        one, and a second review found both wrong: a list of the fields was called whole though a field was lost with a
        file whose root element is another, and one stray file in the folder of an object made every list incomplete.
        The lists of the types an object can hold are still called incomplete by a stray file, since the analysis
        reads it as metadata and does not tell it from a file that lost its content.
      - Salesforce reports references of components of the type that the org did not list (`mayLack.notListed`,
        decision record 0226), which `impact` names and no list can hold. The number is the one the cross-check keeps
        for the type (`notListed`). The warnings of the analysis name only those that refer to a component of the
        snapshot, and one for two of the same name. The cross-check compares only the types whose references OrgLens
        reads, so of any other type nothing is said.
    - **What of this is measured.** On the eight public codebases every one of the 258 lists is still whole, and so is
      every list of the fixture project read from the mock org of the tests. Whether `held` is less than `retrieved`
      for a type of a real org without a fault of this kind is not measured: the steps of work package 10 ask for it.
      What neither the source nor an issue shows is in no list and makes none incomplete, as the second label of a name
      that the file of labels holds twice (issue 334).
    - **The command of the last line is written for bash, zsh and PowerShell at once** (`inEveryShell`). The review ran
      the line for a template in the folder `unfiled$public`, and bash asked for another component. A name is written
      as it is where it holds only letters, digits and `_ . : / -`, in double quotes where it holds nothing a shell
      replaces there, and in single quotes where it holds a `$`, a backtick, a backslash or a `!`. Some names have no
      one form: one that holds a `'` beside one of those, one that starts or ends with a blank, which a command takes
      off a name, and one that PowerShell does not hand on. It reads the typographic quotes as the plain ones, and
      before version 7.3 it takes a `"` off an argument of a program and lets a backslash at the end of one keep the
      quote after it. The line names the first component of the list that has a form, and writes `"<type>:<name>"` where
      none has. The hints of `show` use the same rule (`argument`), and fall back to the form of bash where a name has no
      form. The forms were run in bash, and not in zsh or PowerShell: the steps of work package 10 ask for a run in
      PowerShell.
    - **A name of the list is one the other commands take after its type and a colon.** On the eight public codebases,
      each of the 258 lists of a type held the keys the database holds of it, in their order, and each of their 22,160
      names, after its type and a colon, was shown by `show` as the component of its key. Two types of one codebase are
      those the source said nothing of, and four more of it hold components where `coverage` counts none retrieved. A
      name alone is not always found: it means the object where an object has it (decision record 0064), it is refused
      where several components of other types have it, and it is looked for only in the types of the coverage and those
      the engine knows by name (`findComponent`), which leaves out a custom button or a list view in the file of its
      object in a repository in the metadata format. The last is a gap of the commands that take a name, and is not
      closed here.

## Consequences

- The JSON form has one shape for every type, and the names of attributes and sections are part of the contract from
  `0.1.0` on, as `docs/cli.md` lists them.
- `show` says what a file says, not what an org does. The label of a standard field without a file and whether it can be
  left empty are in no file and in no description that a snapshot holds, so they are not shown. The values of a standard
  picklist are in the file of a standard value set, whose name is not that of the field, and OrgLens does not connect
  the two.
- An answer about a standard object of a repository ends with `5` where the project holds no file of the object: its
  settings are not known. Where it holds one, the answer is complete, and the text says how many of the fields are those
  of a list that an org can differ from.
- An object is read with every file of its parts, which takes longer the more it has: a file for each field, record
  type, list view and record.
- The variables that the body of a trigger declares are not listed: the parser reads them as variables of its code, and
  the analysis has no component for them.
- The code of a class is read again for each question. A question about one method reads its whole class.
- A file that is no XML, such as the content of a site, is named and not shown. Of the markup and the code of a
  Lightning component, an Aura component and a page, the answer has what point 11 names, and not the rest.
- The correctness gate is not touched: the command reads no reference and changes none.
- `list` names what a snapshot holds, not what an org has. Where the counts or an issue of the snapshot show that the
  two can differ, the answer says so and ends with `5`, and a component that the org lists and does not hand out is in
  no list. An error of the analysis about a file makes a list incomplete also where the file held nothing of the type:
  the answer knows what a file of its kind can hold, and not what it did.

## Alternatives considered

- **To store more of each component with the analysis.** A question would be answered from the database alone, but every
  snapshot would have to be analysed again, the database would grow with facts that only this command reads, and each
  type would need the same work before anything of it could be shown.
- **To print the file.** It is what a repository gives already, and a class of a thousand lines or a flow of several
  thousand is what the question wants to be spared.
- **A command for each type**, such as `orglens class`. The name of a component says its type, and the commands that
  exist take any component.
- **To show an empty answer for a section that does not exist.** Point 9 says why not.
- **To list every type where `list` is given none.** `coverage` shows the types a source lists components of, with
  what each lacks, and two commands that print nearly the same table would have to be kept alike. The types that
  `coverage` leaves out of its text, those without a component and those whose components stand unread in the files of
  others, are in `details.types` of the error `TYPE_UNKNOWN`.
- **To give an empty list for a name that is no type.** Point 12 says why not.
