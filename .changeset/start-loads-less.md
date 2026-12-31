---
'@sf-orglens/engine': patch
'sf-orglens': patch
---

A command starts faster: it loads only the part of the engine it uses. `orglens status`, for one, no longer loads the
analysis of Apex, the snapshot of an org or what answers `impact`, `compare` and `show` (decision record 0134).
