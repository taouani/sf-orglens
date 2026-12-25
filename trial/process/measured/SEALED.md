# What is sealed, and since when

The answer keys and the specification of the reference app are sealed since 25 December 2026. The maintainer read a
sample of the specification and a sample of the keys of the six public projects, and accepted both as they stood. No
measured run had been made, and no finder had been run on a measured source.

From this commit on, no file below `keys/` and `spec/` changes before the last measured run. The reference app in
`reference-sfdx/` may still change until an org has accepted it, and only so that it does what the specification says.
Its rows in `reference-sfdx/exports/` change only with it.

A measured run copies the key it used into its folder, so a run can be held against these sums (SHA-256).

```
4aea2f1e6c1d97e9483f40c855c3846d566139ce7a613a6f5c4ee30507ac7d26  keys/fundraising.yaml
19e65ba0a31e2dafb4228891d325c2d74f94d0f66425aa7d6d424431df4a59ad  keys/pmm.yaml
08acb120949ca3c412923c3531b605a0dd80ea2116e069c610dde6ba06a29f8c  keys/reference-app.yaml
d43c252ea5528f0532388dcb17544e5fa8c9dac11e3e78f6889f922532038676  keys/stakeholder.yaml
ac72c0356be5f104b8b2b20057e5eaba306daa6c2471496236fab1fe36a54c27  keys/title-change.yaml
2e795faf37c055bf12d80004de52eb2c28023e5cf82ad691b6cd1eb5122a76cf  keys/travel.yaml
d0eba7defac41bc05bfca54f3290aade681cfa341464556b0576d99078cf837a  keys/volunteers.yaml
0a44f3a3b91b2a0546eeb88b92a28fd337fb7fbae9a0fb00551f4bd5015407bf  spec/reference-app.md
```

The keys were checked with `trial/process/src/check-key.ts` of the branch `claude/process-trial-ground` at `2d4ca45d`:
all seven are accepted, with 40 processes and 73 variants.

An org accepted the app on 25 December 2026, in run 86 of "Live org", at the commit `99c117a2`. From then on
`reference-sfdx/` is sealed as well.

`manifests/` holds the manifest of the measured runs of the app, written by the runner, and the rows of `exports/` in the
form of an export from an org (`manifests/rows/`). It is an input of a run and no part of what is measured. It was
written before the first measured run, and a change to it would be told in the results.
