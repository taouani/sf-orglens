# 0014. Access impact from metadata by default, user assignments opt-in

- Status: Accepted
- Date: 2026-11-11
- Decisions: D4
- Followed by: [0105](0105-permissions-are-read-whole-by-a-retrieve-of-their-own.md), which reads profiles, permission sets, groups and muting permission sets of an org whole, by a retrieve of their own
- Followed by: [0108](0108-sharing-and-checks-of-access-are-recorded-not-judged.md), which records the sharing of each class and whether a query or a DML statement runs as the user, so that the access answer for a field names the code that reads or writes it
- Followed by: [0131](0131-the-answer-about-access.md), which answers who is given access to a component in one snapshot, from metadata, with no user named
- Followed by: [0132](0132-access-gained-and-lost.md), which says which profiles, permission sets and groups gain or lose access between two snapshots, with no user named

## Context

The fourth impact question is who gains or loses access. Answering it fully needs to know which users hold which
profile or permission set, and that is personal data held in records, not metadata.

## Decision

By default, access impact is computed from metadata only: which profiles, permission sets and permission set groups
grant access to a component, and how those grants differ between two snapshots.

Reading user assignments is an explicit opt-in. When enabled it returns counts only.

## Consequences

- No personal data is read unless the user asks for it.
- The default answer is "which permission containers", not "which people". That is enough for most change
  reviews.
- The opt-in path needs its own data-handling rules when it is built.
