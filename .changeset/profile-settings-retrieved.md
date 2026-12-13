---
'@sf-orglens/engine': patch
'sf-orglens': patch
---

A snapshot of an org that holds a profile retrieves every password policy and every setting of a session of a profile
(`ProfilePasswordPolicy` and `ProfileSessionSetting`) the org lists again after the translations, in retrieves of their
own with every profile the snapshot holds, and keeps what comes back of them in the place of what their chunk gave
(decision record 0178). The test org handed such a setting out otherwise from a chunk that held no profile, as in a
refresh that took the profiles over. A setting that does not come back keeps what its chunk gave, and the new warning
`PROFILE_SETTINGS_INCOMPLETE` names it. The note `ACCESS_RETRIEVED` counts the settings (`settings`, `settingsHeld`,
`settingsWhole`), and the progress of the step `access` counts them too (`settings`).
