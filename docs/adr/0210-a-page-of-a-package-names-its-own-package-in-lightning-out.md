# 0210. A page of a package names a component of its package by the namespace of the package in Lightning Out

- Status: Accepted
- Date: 2026-12-17
- Decisions: none (the rule of work package 5 of the correctness gate, `docs/plans/correctness-gate.md`, that a fault
  that misses a dependency is corrected in the gate, with the choices the author made in building it, which the
  maintainer can strike)
- Changes: [0209](0209-a-visualforce-page-names-what-it-starts-with-lightning-out.md), points 3 and 5 and its list of
  what is not done: a page of a package that names a component of its package by the namespace of the package refers
  to it

## Context

Record [0209](0209-a-visualforce-page-names-what-it-starts-with-lightning-out.md) reads the first argument of
`$Lightning.use` and `$Lightning.createComponent` in a Visualforce page. `c:Name` is the page's own namespace, and any
other namespace that is not one of Aura's own is the warning `NAME_NOT_READ`. Its list of what is not done named a page
of a package that names a component of its own package by the namespace of the package.

The analysis of the org of work package 5 with record 0209 found the one pair from a page to an Aura application that it
had missed. It also gave new warnings `NAME_NOT_READ` for a namespace that is not known, and each of them is of a page
of a managed package, `ns__Page`, whose call names an application or a component as `ns:Name`, with the namespace of
its own package. The code of a package is written for the namespace it is installed under, so such a page starts the
application of its own package: the analysis missed a dependency that is there, and the gate corrects it.

## Decision

**In a page or a Visualforce component of a package, `ns__Page`, the first argument `ns:Name` of a call of Lightning
Out, with the namespace of the package in any case of letters, names the component of the package as `c:Name` does:
`confirmed`, with the `via` `text`.**

1. **The namespace of the page.** It is the prefix of the page's name, as the other names of a page are resolved
   (record [0205](0205-a-visualforce-page-names-its-components-resources-and-pages.md)). Whether the org lists the page
   as a component of an installed package plays no part, and nothing of a snapshot of a repository is of a package,
   but a page named with a prefix is read the same way.
2. **The target.** The name is resolved in the page's package, `ns__Name`, as for `c:Name`, by the rules of record
   0209, point 4. Where the snapshot does not hold the component, the reference is `external`.
3. **What stays.** Another namespace, also in a page of a package, stays the warning `NAME_NOT_READ`, and a page
   without a prefix that writes a namespace stays it too.
4. **Choice of the author, which the maintainer can strike: the rule is not extended to tags.** A tag `<ns:Name>` of a
   Visualforce component in a page of the package `ns`, which record 0205 reads only with `c`, and a tag or a string of
   an Aura component of a package with the namespace of its package (record [0095](0095-aura-components.md)) are left
   as they are. The org of work package 5 showed none of them, and whether Salesforce hands out the code of a package in
   those forms was not checked.

## Consequences

- The public codebases hold no page whose name has a prefix, so their counts do not move, and the fixture project
  holds no call of Lightning Out, so key v5 and the golden files do not move.
- The next analysis of the org of work package 5 shows the warnings gone and the pages of its packages referring to
  the applications and components of their packages. This is not verified yet.
- Not done: the tags and strings of point 4, which stay the warning `NAME_NOT_READ` or give nothing as before; a page of
  an org with a namespace of its own that the org lists without the prefix, which writes that namespace and stays the
  warning; and what record 0209 lists as not done otherwise.

## Earlier prototypes

[legacy.md](legacy.md) states what became of the six decision records kept by one of the earlier prototypes.
