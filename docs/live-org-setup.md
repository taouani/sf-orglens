# Setting up the test org and the Dev Hub

OrgLens is tested against one real Salesforce org: a free Developer Edition org that holds nothing but the fixture
project. This page is the checklist for the maintainer who owns that org. It takes about 20 minutes and is done once.
Section 6 sets up a second org, the Dev Hub that scratch orgs for two public codebases, for the model of the standard
objects and for the reference app of the process trial are created from.

At the end of sections 1 to 5, four secrets exist in a protected environment of the GitHub repository, and section 6
adds four more. Only the workflow `live-org.yml`
reads them: when a maintainer starts it by hand, and once a week by itself, to log in and do nothing else. Nobody
else, and no tool, ever holds the key. The section "What the workflow does in the org" says what a run that is
started by hand can do beyond logging in.

These steps follow the Salesforce documentation as of November 2026. They were written without access to an org, so
a label on the screen may differ. If one does, note it and correct this page.

## Before you start

- Use a **new** Developer Edition org, and use it for nothing else. The key you create gives full access to this
  org. An org with no real data makes that harmless.
- You need `openssl`. macOS and Linux have it. On Windows it comes with Git for Windows: use "Git Bash".
- Do not paste the key, the consumer key, the user name or the address of the org into an issue, a pull request, a
  chat or a file of the repository. They go into GitHub secrets and nowhere else.

## 1. Sign up for the org

1. Open <https://developer.salesforce.com/signup> and sign up. Use an email address you read, and choose a user name
   you do not use anywhere else, for example `orglens-ci@<something unique>.example`. A user name has the form of an
   email address and does not have to be a real one.
2. Follow the link in the email, set a password and log in.
3. In Setup, enter `My Domain` in the Quick Find box and open **My Domain**. Copy the value of **Current My Domain
   URL**, and put `https://` in front of it. It looks like `https://<name>-dev-ed.develop.my.salesforce.com`. This is
   the **login URL** for step 4.

## 2. Create the key and the certificate

In a terminal, in a new folder outside any Git repository:

```sh
openssl genpkey -algorithm RSA -pkeyopt rsa_keygen_bits:2048 -out orglens-ci.key
openssl req -new -x509 -sha256 -days 730 -key orglens-ci.key -out orglens-ci.crt -subj "/CN=orglens-ci"
```

In Git Bash on Windows, write `-subj "//CN=orglens-ci"` with two slashes. With one, Git Bash takes the value for
a path and rewrites it, and `openssl` fails.

`orglens-ci.key` is the private key. It is the secret. `orglens-ci.crt` is the certificate. It is not secret, and it
is the file Salesforce gets. The certificate is valid for two years. After that, repeat steps 2 to 4 with a new pair.

## 3. Create the external client app in the org

1. In Setup, enter `App Manager` in the Quick Find box and open **App Manager**.
2. Click **New External Client App**.
3. Name it `OrgLens CI` and enter your email address as the contact.
4. Under **API (Enable OAuth Settings)**, click **Enable OAuth**.
5. In **Callback URL**, enter `http://localhost:1717/OauthRedirect`. The value is required and is never used.
6. In **OAuth Scopes**, select **Manage user data via APIs (api)** and **Perform requests at any time
   (refresh_token, offline_access)**.
7. In **Flow Enablement**, select **Enable JWT Bearer Flow**.
8. Click **Upload Files** and upload `orglens-ci.crt`.
9. Click **Create**.
10. Click **Edit**, then open the **Policies** tab and **OAuth Policies**.
11. In **Plugin Policies**, set **Permitted Users** to `Admin approved users are pre-authorized` and confirm with
    **OK**.
12. In **App Policies**, select the profile **System Administrator**. This is the profile of the user you signed up
    with. It lets every user with that profile log in through the app. In an org that has one user and is used for
    nothing else, that is the one user. The narrower way is to create a permission set, assign it to that user
    only, and select it here under **Select Permission Sets** instead of the profile.
13. Click **Save**.
14. Open the **Settings** tab, then **OAuth Settings**, and click **Consumer Key and Secret**. Salesforce sends a
    verification code by email. Enter it, click **Verify**, and copy the **Consumer Key**. The consumer secret is not
    needed.

A new app can take up to ten minutes before Salesforce accepts logins with it.

## 4. Store the four secrets in GitHub

The secrets live in an environment, not in the repository as a whole. An environment does not tie its secrets to
one workflow file: any workflow that runs from an allowed branch and names the environment gets them. What
protects them is the rule in step 2, which allows only `main`, together with the review every change to `main`
goes through, and your approval of each run if you choose step 3.

1. In the repository on GitHub, open **Settings**, then **Environments**, and click **New environment**. Name it
   `live-org`.
2. Under **Deployment branches and tags**, choose **Selected branches and tags** and add the branch `main`. A
   workflow that runs from any other branch, or from a pull request, then cannot read the secrets.
3. Optional, and recommended: tick **Required reviewers** and add yourself. Every run of the workflow then waits for
   your approval. A run on a schedule would wait for it too.
4. Under **Environment secrets**, add these four:

| Name                         | Value                                                                                                                    |
| ---------------------------- | ------------------------------------------------------------------------------------------------------------------------ |
| `ORGLENS_TEST_ORG_LOGIN_URL` | The login URL from step 1, for example `https://<name>-dev-ed.develop.my.salesforce.com`                                 |
| `ORGLENS_TEST_ORG_USERNAME`  | The user name you signed up with                                                                                         |
| `ORGLENS_TEST_ORG_CLIENT_ID` | The consumer key from step 3                                                                                             |
| `ORGLENS_TEST_ORG_JWT_KEY`   | The whole content of `orglens-ci.key`, including the lines `-----BEGIN PRIVATE KEY-----` and `-----END PRIVATE KEY-----` |

5. Delete `orglens-ci.key` from your computer, or move it into a password manager. GitHub cannot show a secret
   again, and it does not need to: a lost key is replaced by repeating steps 2 to 4.

## 5. Check it

Open **Actions**, choose **Live org**, click **Run workflow** on the branch `main`, and approve the run if you made
yourself a required reviewer. The step **Log in** logs in to the org and says whether that worked, and prints the
API version of the org.

The log of the step can be read by everyone. The step therefore prints no text that Salesforce, a Salesforce
library or OrgLens wrote: not the address of the org, the id of the org, the user name, a token, or a message. It
prints sentences of its own with error codes, names of variables, and the answer of Salesforce to a refused login
if that answer is word for word one of a list of known texts in `scripts/live-org-login.mjs`. Anything else is
"not shown".

If the login fails, the step names codes. This is what they mean:

| What the step says                | What it means                                                                                                                                                                                                                                                                                                                |
| --------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| secrets are missing               | A secret is not set in the environment `live-org`, or has another name than in the table above.                                                                                                                                                                                                                              |
| `JWT_INVALID`                     | A secret holds something that cannot be used. The line "Variable" names it: the key is not the whole key file, or the login URL is not an `https` address.                                                                                                                                                                   |
| `JWT_REJECTED`                    | Salesforce refused the login. The line "Answer of Salesforce" gives its error code, and its description if it is a known one. Usual causes: a wrong consumer key or user name, the certificate is not the one of the key, the user is not allowed to use the app (step 3, 11 to 12), or the app is younger than ten minutes. |
| `ORG_UNREACHABLE`                 | No answer came. The line "Network" says how: `ENOTFOUND` means that the login URL names no host, so check the secret `ORGLENS_TEST_ORG_LOGIN_URL` against step 1. `TIMEOUT` or `ECONNRESET` can also be a failure of the network of the runner, so start the workflow again first.                                           |
| `REQUEST_FAILED`                  | Something answered, and not as Salesforce does. The login URL may lead to another site.                                                                                                                                                                                                                                      |
| `SESSION_EXPIRED`                 | Salesforce issued a session and does not accept it. The app needs the OAuth scope `api` (step 3).                                                                                                                                                                                                                            |
| "orglens init" failed, or similar | OrgLens itself failed before it tried to log in. That is a bug in OrgLens or in the workflow, not in the set-up.                                                                                                                                                                                                             |
| anything else                     | The line names an error code. `docs/cli.md` lists them.                                                                                                                                                                                                                                                                      |

A run that is started from another branch than `main` never reaches the step: GitHub refuses the job, because the
environment `live-org` only accepts `main`. That is the behaviour GitHub documents for an environment with a
branch rule. It was not tried here.

When the step shows too little to find the cause, the full message is seen by logging in on a machine of your own.
If you have the Salesforce CLI, you can check the login on your own machine before you delete the key:

```sh
sf org login jwt --client-id <consumer key> --jwt-key-file orglens-ci.key --username <user name> --instance-url <login URL>
```

## 6. The Dev Hub for scratch orgs

Work package 3 of the [plan of the correctness gate](plans/correctness-gate.md) deploys two public codebases,
apex-recipes and nebula-logger, to a scratch org each, reads and cross-checks them, and deletes the org (decision record
[0147](adr/0147-two-public-codebases-are-cross-checked-on-scratch-orgs.md)). Scratch orgs are created from a Dev Hub. The
Dev Hub is a Developer Edition org of its own, not the test org, because as far as this project knows Dev Hub cannot be
turned off in an org once it is on; that was not verified. These steps are done once, as those for the test org.

1. Sign up for another new Developer Edition org, as in section 1, with a user name you use nowhere else. Its **login
   URL** is its My Domain URL, found as in section 1.
2. In Setup, enter `Dev Hub` in the Quick Find box, open **Dev Hub** and turn on **Enable Dev Hub**.
3. Create a key and a certificate of its own, as in section 2, with the name `orglens-devhub`:

   ```sh
   openssl genpkey -algorithm RSA -pkeyopt rsa_keygen_bits:2048 -out orglens-devhub.key
   openssl req -new -x509 -sha256 -days 730 -key orglens-devhub.key -out orglens-devhub.crt -subj "/CN=orglens-devhub"
   ```

   In Git Bash on Windows, write `-subj "//CN=orglens-devhub"`, as in section 2.

4. Create the external client app in the Dev Hub as in section 3, with the name `OrgLens Dev Hub CI` and the
   certificate `orglens-devhub.crt`.
5. Store four more secrets in the environment `live-org`, as in section 4:

| Name                        | Value                                                                       |
| --------------------------- | --------------------------------------------------------------------------- |
| `ORGLENS_DEV_HUB_LOGIN_URL` | The login URL of the Dev Hub, from step 1 of this section                   |
| `ORGLENS_DEV_HUB_USERNAME`  | The user name you signed up for the Dev Hub with                            |
| `ORGLENS_DEV_HUB_CLIENT_ID` | The consumer key of the app of step 4 of this section                       |
| `ORGLENS_DEV_HUB_JWT_KEY`   | The whole content of `orglens-devhub.key`, with its first and its last line |

6. Delete `orglens-devhub.key` from your computer, or move it into a password manager, as in section 4.
7. Start the workflow with the choice "dev hub login". The step **Log in to the Dev Hub** logs in with these secrets
   and says whether that worked, as the step **Log in** does for the test org. Its codes mean what the table of section
   5 says, with the secrets `ORGLENS_DEV_HUB_…` where the table names `ORGLENS_TEST_ORG_…`. Only that step, the two
   steps of the choice "codebases", the step of the choice "standard" and the step of the choice "process app" that
   deploys get the secrets of the Dev Hub.

An external client app is enough to log in to the Dev Hub. For the scratch orgs it creates, the Salesforce DX guide asks
for a connected app instead, and the creation of connected apps is off by default since Spring '26
([corpora-and-proof.md](research/phase-0/corpora-and-proof.md)). The Salesforce library this repository pins names a way
around it: the signup of a scratch org uses Salesforce's own connected app, `PlatformCLI`, and the scratch org is logged
in to with the code the signup gives, not with the key (decision record
[0181](adr/0181-the-live-org-workflow-logs-in-to-the-dev-hub.md)). The choice "codebases", which creates the scratch
orgs, takes that way (decision record [0182](adr/0182-the-live-org-workflow-cross-checks-two-codebases-on-scratch-orgs.md)).
Whether it works shows with its first run. If it does not, a connected app that Salesforce Support lets the Dev Hub
create, or a stored login of the Salesforce CLI, are the ways left, and nothing of them is asked of you before that run
shows it is needed.

## What the workflow does in the org

A run that is started by hand asks what it should do after the login (**Run workflow**, field "What the run does
after it has logged in"). The weekly run always logs in only, to the test org and to the Dev Hub of section 6.

| Choice                                   | What the run does                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                 |
| ---------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| login only                               | Logs in. This is the default.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                     |
| dev hub login                            | Logs in to the test org and then to the Dev Hub of section 6, with the secrets of each, and does nothing in either.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                               |
| deploy                                   | Puts the fixture project `fixtures/billing-sfdx` into the org, as one deploy that is taken back as a whole if Salesforce does not accept a part of it. No Apex test is run.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                       |
| read                                     | Takes a snapshot of the org with the engine, as `orglens snapshot` does, and prints what it holds in numbers: among them the files of Account, Contact and PersonAccount, the files of standard fields of any object, and the files in which the child relationship `Contacts` stands, by element or folder. It compares each file of the fixture project that came back with the repository by what it means (decision record 0113), and prints by type and element where they differ and whether the table of defaults of the engine explains it, without a value. It takes a snapshot of the fixture project in the same workspace and holds the org against it with the comparison of `orglens compare` (decision records 0114 and 0115): it names each component of the project that is not the same, with the elements of its differences and the kinds of the references only one side holds, and counts per type what only the org holds, without a name. A name the org gives is shown only where it is a key of the project, of its analysis or a target of its answer key. The pass mark of work package 3 of Phase 4 is that every component of the project is the same but the user of the outbound message. A component that differs only by entries the snapshot reads in part does not meet it either. It is counted apart, with a warning of its own: since decision record 0126 a snapshot retrieves the permissions again with what they can give access to, so only a component that did not come back in that retrieve should have such entries. The step prints what that retrieve did, in numbers. The snapshot asks the org to describe the objects it holds a file of, and the step prints whether the descriptions hold the fields of the fixture project. It asks the Dependency API, and the step prints how its rows compare with the analysis, and which pairs of the answer key they report for the entries of Phases 2 and 3, by kind and by the type that refers, with the pairs a phase adds apart. The snapshot is written to a temporary folder of the runner and deleted when the step ends. |
| deploy and read                          | Both, in this order. The org is read only if the deploy succeeded.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                |
| probe                                    | Asks the org what Salesforce itself knows about references: the rows of the Dependency API and the symbol tables of the Apex compiler. It prints how much of the answer key of the fixture project each of the two reports, which versions of the flows of the project the org holds, and what it hands out for one flow asked for by the number of a version. Nothing is written to the org.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                     |
| read and probe                           | Both, in this order. The org is asked about references only if the read step did not fail.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                        |
| refresh                                  | Takes a snapshot of the org, sends it 23 components of the step "dates" changed, all but the permission sets and their group, takes a snapshot that refreshes the first and a whole one, then a second refresh, of the whole snapshot, and a second whole snapshot, and sends them back as the repository holds them (decision records 0106, 0133, 0176 and 0177). It prints how long each part of each snapshot took, what each refresh took over and how it compares with the whole snapshot after it, and fails where a component it took over differs or where the second refresh retrieved the profiles and permission sets again. It is meant for an org that holds the project already. After it the org holds the project as before.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                      |
| read and refresh                         | Both, in this order. The refresh runs only if the read step did not fail.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                         |
| chunks                                   | Takes three whole snapshots of the org, the second with chunks of a smaller weight, and holds them against each other with the comparison of the engine (decision record [0154](adr/0154-a-translation-differs-with-its-chunk.md)). It prints by type what the second holds otherwise than the first and the third, which hold it alike, and what the first and the third hold otherwise. It sends nothing to the org.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                            |
| draft                                    | Sends one flow of the fixture project once more, as a draft that differs from the version the project holds. It is meant for an org that holds the project already. Nothing but the project and this draft is ever deployed to the test org.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                      |
| draft, read and probe                    | All three, in this order, each only if the one before it did not fail.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                            |
| access                                   | Retrieves the profiles, permission sets, permission set groups and muting permission sets of the org: those of the fixture project alone, and then all of them with every object, class, page, tab, application, custom permission, flow and record type the org lists, as decision record 0105 has it. It prints what each retrieve gives of them against the repository, by element and in numbers, how long the second one takes and how large it is, and which rows of the Dependency API have an end of these types. Nothing is written to the org.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                          |
| dates                                    | Lists the org as a snapshot does, sends it 26 components of the fixture project changed, one of each type a refresh could take over or that gives access, but for a tab, a flow and a page layout, and two fields, lists it again, sends them back as the repository holds them, and lists it a third time (decision records 0106, 0174 and 0176). It prints which dates of change moved, by type, and of the changed components by name, with what Salesforce said of each. It is meant for an org that holds the project already. After it the org holds the project as before.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                 |
| validate                                 | Asks the org to validate each delete and each change of type of the history of the fixture project (`fixtures/history`), one after the other, as a deploy that Salesforce checks and does not make (`checkOnly`). It prints whether Salesforce would take each and how that compares with the answer key. Nothing is changed in the org. It is meant for an org that holds the project.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                           |
| deploy, read, access, dates and validate | All five, in this order, each only if the one before it did not fail.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                             |
| codebases                                | Fetches the public codebases apex-recipes and nebula-logger at the commits of `fixtures/corpora.toml` and logs in to the Dev Hub of section 6. For each codebase it creates a scratch org from the Dev Hub with the definition the codebase holds for one, deploys the codebase to it without running Apex tests, takes a snapshot of it with the engine, prints what the snapshot holds and how the rows of the Dependency API compare with the analysis, and deletes the scratch org, also after a failure (decision record [0182](adr/0182-the-live-org-workflow-cross-checks-two-codebases-on-scratch-orgs.md)). It fails where the analysis missed a reference Salesforce reports. The second codebase is cross-checked also where the first failed. The test org plays no part. A run creates two scratch orgs, which count against how many the Dev Hub may create in a day and hold at once: as far as is known, 6 and 3 for a Developer Edition org, which was not checked. A scratch org that a cancelled run leaves behind ends after a day, or can be deleted in the Dev Hub on the list **Active Scratch Orgs**.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                     |
| standard                                 | Logs in to the Dev Hub of section 6, creates a scratch org from it with the definition `fixtures/standard-model/scratch-def.json` (the edition Enterprise and five features), asks it for the list of its objects and for the description of each standard one, and deletes it, also after a failure (decision record [0186](adr/0186-the-standard-model-is-taken-from-a-scratch-org.md)). Nothing is deployed but the settings of the definition, which the creation of a scratch org sends, and no record is read. The model of the standard objects and fields leaves the run as the artifact **standard-model** on the page of the run, kept for 7 days, and the log prints its size, its SHA-256, how many objects and fields it holds, and whether each feature shows in it. The test org plays no part. A run creates one scratch org.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                     |
| process app                              | Fetches the reference app of the trial of process discovery as data from the branch `claude/process-trial-sealed`, in a step that gets no secret and prints the commit, and logs in to the Dev Hub of section 6. It creates a scratch org from the Dev Hub with the definition `trial/process/scratch-def.json` (the edition Developer, no sample data and no feature), deploys the app to it without running Apex tests and without a record, takes a snapshot of it with the engine, says whether that is complete, and deletes the scratch org, also after a failure (decision record [0246](adr/0246-live-org-deploys-the-reference-app-of-the-process-trial.md)). It fails where Salesforce refuses the app, and prints each problem. Then it runs the finders and the scorer of the trial on that snapshot and on the app as Git holds it, prints the numbers of each run and how the two differ, and fails where a finder throws or takes too long (decision record [0249](adr/0249-live-org-runs-the-finders-of-the-process-trial.md)). The test org plays no part. A run creates one scratch org. The section "The reference app of the process trial" says how to start it and what its answers mean.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                   |

The deploy of the fixture project is what changes the test org in this repository, with the steps "dates" and "refresh",
which change 26 and 23 of its components and put them back. The step "codebases" deploys to scratch orgs of its own,
which it deletes, and so does the step "process app", to one. The step "standard" creates one, sends it nothing but the
settings of its definition and deletes it. The three that change the test org are tools of the tests
(`packages/engine/test/live/deploy-fixture.ts`, `measure-dates.ts` and `refresh-org.ts`), as the others are, not a part
of OrgLens: OrgLens itself only reads. The step "validate" sends check-only deploys, which
change nothing. The deploy adds the components of `fixtures/billing-sfdx`: custom objects with their fields and
validation rules, a custom setting, a custom metadata type with its records, fields on the standard objects Account and
User, a global value set, a custom label, a custom permission and Apex classes and a trigger; since Phase 2 flows, the
workflow rules of two objects, two record types, a field set, an email template with its folder, a report type and a
quick action; and since Phase 3 more Apex classes and a second trigger, a platform event, two Lightning web components,
an Aura component, two Visualforce pages, and a named credential on the reserved domain `example.com` with the external
credential it signs in with, which holds no secret; and since Phase 4 a custom profile, two permission sets, a
permission set group with a muting permission set, the tab of the invoice, an application and two more Apex classes; and
since the correctness gate more classes, a third trigger, flows, a Lightning page, a Visualforce component with an email
template that holds it, an Aura component, and a page layout of the invoice; and with decision record 0252 three more
report types, of standard objects. The profile and the permission sets are
assigned to nobody. `fixtures/README.md` lists them all. It removes nothing. To take the fixture project out of the org
again, delete those components in Setup, or start over with a new org.

The deploy tool sends two things that are not the files of the repository as they are (the steps "dates" and
"refresh" send a third, described below):

- The outbound message of the project names the user Salesforce sends it as. The file holds a made-up user name,
  which no org has. The step "deploy" writes the user it logs in as in its place, in the copy it sends. That name
  is in no file of the repository and in no log. After the deploy it is in the outbound message of the test org,
  so a snapshot of the test org holds it, in the temporary folder of the read step, which is deleted.
- The step "draft" sends the flow `Invoice_Recalculate` once more, as a draft that reads another field
  (`Paid_Date__c` where the file reads `Due_Date__c`). After it the org holds an active version of the flow and
  a newer draft, which is what the read step and the probe then report on. It is a step of its own, so that
  the org can be read before it and after it, and so that no step waits for two deploys.

What the step "draft" did on the test org, on 23 November 2026 (`docs/research/phase-2/real-org.md` has the
runs):

- **The deploy of the draft added a version and left the active version active.** The flow has version 1, which
  is active, and version 2, which is a draft.
- **A read after the step "draft" holds the draft, and not the active version.** The reference of the Metadata
  API says of the name of the file of a flow: "If you don't specify a version number, the flow is the latest
  version." The plan of Phase 2 and decision record 0057 expected the active version. That went to the
  maintainer, who chose that the active version is analysed (decision record 0060). Since that step the answer
  key, which is about the file of the repository, does not describe that flow as the test org hands it out for
  its name: it is off by the reference to `Paid_Date__c`.

What follows is not verified:

- **No tool takes the draft out again.** A version of a flow is deleted by hand, in Setup under **Flows**. I
  expect that a run of "deploy" after it makes the version of the project the latest one again, as a new version
  or in the place of the draft, and did not see it.
- **A flow can have 50 versions.** Whether a run of "deploy" adds a version to each of the flows when nothing
  in them changed is not verified. The probe prints the number of versions of each flow.

The step "validate" (`packages/engine/test/live/validate-changes.ts`) sends deploys that Salesforce only checks
(`checkOnly`), as decision record [0107](adr/0107-the-rules-of-what-breaks-come-from-the-documentation.md) has it.
Salesforce checks such a deploy as it would one that is made, says whether it would take it, and makes nothing of it.
Each is made of files of the repository: a manifest that names components of the fixture project to delete, or a field
whose type a commit of the history changes, as that commit writes it. There is one validation for each component that a
commit of the history takes away, with what the commit takes away inside it, and one for each change of type: 42 in all.
A file of workflow rules and the file of labels cannot be named in a delete: what the commit takes away of them is, so
one validation can hold a rule and its action. A folder of email templates is deleted with the template the commit takes
away in it, and that template has a validation of its own as well. No test is run. The step reads of every answer of the
org whether it says that the validation is only checked. On the first answer that does not, it asks the org to cancel
the validation and stops at once: the fixture project should then be deployed again. The step sends no further
validation after 45 minutes and waits 10 minutes at most for one, so that it ends within its limit of 60 minutes. That a
validation shows on the page **Deployment Status** of the org is expected and not verified.

The org must hold the fixture project as the repository has it, because the history starts from it. Each validation is
compared with the answer key: Salesforce should refuse a change where the key has a component that refuses it, and take
it where none does. The step says how many validations ended as the key says, ends with a warning for those that did
not, and fails only when a validation could not be made. Of two components it says apart that Salesforce refuses their
delete whatever refers to them, as earlier runs showed: a record type, and the only page layout of an object. Where
Salesforce and the key disagree, the key takes what Salesforce says, in the pull request that records the run.

The step "access" (`packages/engine/test/live/measure-access.ts`) measures what decision record
[0105](adr/0105-permissions-are-read-whole-by-a-retrieve-of-their-own.md) chose: a snapshot reads profiles and
permission sets whole, by a retrieve of their own. Retrieve 1 asks for the five access components of the fixture
project alone. Retrieve 2 asks for every profile, permission set, permission set group and muting permission set the
org lists, with every component of the types they can give access to that the org lists, and, as a snapshot does,
every object that only a listed field or record type names. A type the org does not list is left out of retrieve 2,
and the step goes on and fails at its end. For each access component of the fixture project the step prints a table
by element: the entries of the repository, those of the file of each retrieve, those of the repository that came
back with the values it writes, and of retrieve 2 those that give access to a component of the fixture project and
those that give nothing (every flag false, or a tab hidden). In a muting permission set a flag that is true takes
access away, so there the two columns count the entries that mute something of the fixture project and those that
mute nothing. It names the entries of the repository that did not come back as written, and the child elements the
org writes otherwise or beside them, never a value. An entry of the repository that gives nothing and is not in the
file of the org is named apart and does not count, since record 0105 reads no reference from it. An entry without a
target, such as the layout of a record type, is known by all it holds, so one of which the org writes a child element
more or less is named as not in the file. Of the other access components of the org it prints numbers only. It ends
with a warning where retrieve 2 does not give an access component of the fixture project as the repository writes it,
or where the rows of the Dependency API were not read, and fails where a type is not listed or a retrieve does not end
as succeeded. It waits for a retrieve 20 minutes at most and for both 40 minutes, and does not read the Dependency API
after 45 minutes, so it ends within the 60 minutes of the step. Of retrieve 2 only the files of the four types are
read, in memory, and none is kept. That a profile retrieved alone holds no permission on a component is what the
documentation of the Metadata API says, and the step measures it. The dates of change that a listing gives are
measured by the step "dates", which lists the org before and after it deploys changed files.

The step "dates" (`packages/engine/test/live/measure-dates.ts`) measures what decision records
[0106](adr/0106-a-snapshot-of-an-org-can-refresh-the-one-before.md) and
[0174](adr/0174-the-step-dates-changes-a-component-of-each-type-of-the-project.md) and
[0176](adr/0176-the-step-dates-changes-the-permission-sets-and-their-group.md) need: a refresh of a snapshot trusts the
date of change of a type only where the test org shows that it moves with a change. Nothing changes in the test org
otherwise, so the step lists the org as a snapshot does, deploys 26 components of the fixture project changed, lists the
org again, deploys them as the repository holds them, and lists it a third time.

The five of record 0106, by the file that is changed, and why each:

- `classes/InvoiceService.cls`, a comment line added at its end: code, a component of its own, the most common change.
- `objects/Invoice__c/fields/Amount__c.field-meta.xml`, its label: a field of a custom object. Whether the date of the
  object moves with it is measured too.
- `objects/Account/fields/Credit_Limit__c.field-meta.xml`, its label: a field of a standard object. Record 0106
  expects that the date of a standard object does not follow its fields, and that is not verified.
- `objects/Invoice__c/validationRules/Paid_Requires_Paid_Date.validationRule-meta.xml`, its error message: a part of
  an object that is not a field. Objects are most of an org, and a part comes with its object in a retrieve.
- `lwc/invoiceBadge/invoiceBadge.js`, a comment line added at its end: one file of a bundle of several files.

Record 0174 adds one component of each other type the project holds that a refresh could take over, for step 2 of the
faster refresh of record [0150](adr/0150-the-refresh-is-made-faster-in-four-steps.md), the profile among them, whose
date step 3 needs:

- code: the trigger `InvoiceLineTrigger`, a comment line at its end; the page `InvoiceList` and the Visualforce
  component `InvoiceLinesTable`, a comment before the end tag of the page or the component; the Aura component
  `invoiceNudge`, a comment line before the end of the object its controller is;
- the text of the email template `Billing/Invoice_Overdue`, a line at its end, and the name of its folder `Billing`,
  which is its label;
- the description of the application `Billing`, the custom permission `Approve_Large_Invoices`, the external
  credential `Billing_Gateway_Auth`, the Lightning page `Invoice_Record_Page`, the global value set `Billing_Region`,
  the named credential `Billing_Gateway`, the quick action `Invoice__c.New_Line`, the report type
  `Invoices_with_Lines`, the field update `Invoice_Line__c.Stamp_Tax_Code_Of_Invoice` of workflow rules and the
  profile `Billing_Clerk`;
- the label of the record `Billing_Rule.Default` of custom metadata, and the short description of the custom label
  `Overdue_Notice`.

Record 0176 adds the three that give access beside the profile, for step 3 of record 0150: the description of the
permission set `Invoice_Manager` and of the permission set group `Billing_Team`, and the label of the muting permission
set `Invoice_No_Create`. The group holds both permission sets of the project and the muting one, and a change of a set
that a group holds makes Salesforce calculate the group again. The three change in the same deploy as the others, so the
date of the group cannot tell its own change from such a calculation. The step "refresh" does not send the three: the
file of a group holds its status, and a refresh and the whole snapshot after it could hold two states of one
calculation. Whether Salesforce refuses a deploy of a set while the group is being calculated is not known. Where it
refuses the deploy back, the org holds all 26 changed, the step says so, and the step "refresh" sends nothing until the
step "deploy" has put them back.

The project holds more types, which get no measure, and a refresh retrieves each of them every time: the tab of
`Invoice__c`, whose only text is its motif, of which the values the org takes are not written down here; flows, since
every deploy of a flow leaves a version of it in the org; and the page layout of the invoice, which came after the runs
that measured the dates (decision record 0228). Nor is the second permission set, `Invoice_Viewer`, nor any other part
of an object changed, a record type or a field set among them, or of a file of workflow rules, a rule, an alert, a task
or an outbound message: each comes with its file. A type that the project holds no component of, such as a report or a
static resource, is not measured either. Four of the measured types are parts of the file of another component: the
fields, the validation rule, the label and the field update. A part comes with the component of its file in a retrieve,
so the step prints the date of that component too.

What is sent: each component with the other files that are its own, as they are, for each object a file that holds
only its changed parts, the two fields and the rule, and the file of the labels and the file of the workflow rules of
`Invoice_Line__c` whole, with the rule beside the changed field update. The Salesforce library writes the object's own
elements into the file of a custom object as well (its label, its sharing model and the like), which a change made in
Setup does not send. The step leaves them out, so that the date of the object can move only with its parts. The
manifest names the 26, the folder as an email template, as the Metadata API names a folder, and the labels and the
workflow rules of `Invoice_Line__c` with the rule. Both deploys run no test
and are taken back as a whole if Salesforce does not accept a part. The step sends nothing once 15 of its 40 minutes
have passed, and stops the listing after the change once 25 have passed, so that the deploy back keeps its 10
minutes. The second deploy is sent whatever became of the first, so the org holds the project as before. If the step
stops in between, the next deploy of the fixture project puts the files back.

A deploy measures the date of a component where both listings around it hold the component, the org did not refuse to
list its type, and each listing gives it a date. The date moved where the two dates differ, whatever Salesforce says
of the component, and did not otherwise, unless Salesforce says that the deploy left the component as it was: then
the deploy does not show whether it moves. The date moves where it moved with both deploys, and does not where it did
not move with one of them. A component that both listings hold without a date has none; otherwise the date is not
known. A type takes the verdict of its component that says the most, so one field whose date did not move is enough.
The org gives standard objects the first instant of 1970 as their date, which the step counts as none. For each pair of listings the step prints, by type where something moved,
how many components the org lists, how many have a date, how many dates moved, how many of them it names, and how many
components have a new id, are new or are gone; a type the org refused to list in one of the two is marked as not
compared. It names the components of the fixture project and its objects whose date moved, says of each of the 26 and
of the components their changed parts are in, the objects `Invoice__c` and `Account`, the workflow rules of
`Invoice_Line__c` and the labels, whether its date moved with each deploy and what Salesforce said of it in its answer
to each deploy, and sums up by type. It prints no date. It fails where the org cannot be listed, does not list the 26
or refuses to list their types or objects, a deploy fails, or the date of one of the 26 is not known, and ends with a
warning where the date of one of them did not move with a deploy that changed it, and where Salesforce says that a
deploy left one as it was: a type that Salesforce never says it changed would otherwise fail every run. A component the org lists
without a date is a result, and no warning. Where the org refuses to list the workflow rules or the labels, only their
line is not known.

The step "refresh" (`packages/engine/test/live/refresh-org.ts`) shows on the test org what decision record
[0133](adr/0133-what-a-refresh-takes-over.md) builds: a snapshot of an org that refreshes the one before holds what a
whole snapshot holds (pass mark 4 of Phase 4). The step takes a snapshot of the org in a temporary folder and checks
that it holds 23 components of the step "dates", all but the permission sets and their group, as the repository holds
them. One that holds a change already shows that a run before stopped between its two deploys: then nothing is sent, and
the step asks for a run of "deploy". Otherwise it sends the 23 changed in the same way as the step "dates", takes a
snapshot that refreshes the first, takes a whole snapshot (`--full`), takes a second refresh, of the whole snapshot, in
which nothing changed in the org since, and a second whole snapshot, logs in again, and sends them back as the
repository holds them. The deploy back is sent whatever became of the snapshots once the deploy of the changed files was
begun. No snapshot of the step asks the Dependency API, which the read step holds the analysis against.

The step prints the time and the counts of each snapshot, how long each of its parts took (to open the workspace and log
in, to list the org, to plan the chunks, store the listing and take over files, to retrieve the chunks, to retrieve the
access components and translations again, to retrieve the active versions of flows, to describe and list the objects and
end the snapshot, and to analyse and store; a part runs from the first event of its step to that of the next, but the
listing ends at its last event), how many components of each type the refresh took over, of each of the 23 whether the
refresh took it over, whether its file in the refresh holds the change and whether it is as in the whole snapshot, and
how many of the other components of the fixture project of the types a refresh takes over it took over. Then it holds
the refresh against the whole snapshot: the files by path and content, the coverage of each type, the status, the number
of components and references the analyses found, and the comparison of the engine. The first snapshot tells the refresh
from the org. A difference in a component the refresh took over is the refresh's fault, and so is one in a component
both retrieved that the first and the whole snapshot hold alike, as a profile that names fewer classes, pages,
applications or custom permissions in the refresh: either fails the step, as does one of the 23 that the refresh does
not hold as changed or took over, a refresh that took nothing over, another status, a missing analysis, and a component
one of the two did not read. A difference in a component that the org changed between the first and the whole snapshot
is the org's: the run does not show pass mark 4 for it, and the step ends with a warning and without the line of the
pass mark. A component of the fixture project of those types that did not change and that the refresh retrieved, since
the org listed it with another date, ends the step with a warning too, but the refresh still holds what the whole
snapshot holds, and the line of the pass mark is shown. The step names what differs where it is of the fixture project,
counts the other components by type and the other files in all.

The step holds the second refresh against the second whole snapshot in the same way, with the first whole snapshot in
the place of the first snapshot (decision record [0177](adr/0177-a-refresh-takes-over-the-access-components.md)).
Nothing that gives access changed between them, so the second refresh must take over the profiles, permission sets,
their groups and the muting permission sets and not retrieve them again; where it retrieves them, the step fails, and a
line says why, naming the first component where it is of the fixture project and its type otherwise. The first refresh
retrieves them again, since the profile changed, and a line says so. The step prints how long the second refresh took
against the second whole snapshot, and warns where it did not take less time, which pass mark 6 of the plan of the
gate asks once the four steps of record 0150 are built.

The step sends nothing once 20 of its 75 minutes have passed, takes no snapshot after the refresh once 45 have passed,
and does not wait for a snapshot once 60 have passed, so that the deploy back keeps its 10 minutes. A snapshot it did
not wait for goes on until the process ends, 5 seconds after the last line of the step was sent.

The step "chunks" (`packages/engine/test/live/chunks-org.ts`) measures what decision record
[0154](adr/0154-a-translation-differs-with-its-chunk.md) says the comparison warns of: a component that an org hands out
otherwise where its retrieve asks for other components with it, such as a translation. The step takes three whole
snapshots of the org in a temporary folder, none of which asks the Dependency API: the first and the third with the
chunks a snapshot plans, and the second with chunks of a weight of 1,000, so that its retrieves ask for the same
components in other company. The comparison of the engine then holds the second against the first and against the third,
and the first against the third. What the second holds otherwise than both others, which hold it alike, differs for the
chunks alone, and what the first and the third hold otherwise is the org's. The step prints the time and the chunks of
each snapshot, both by type with the number of differences of their files, and what the comparison counts as
translations that may differ for the chunks alone. Of what one snapshot holds and another did not read, it counts apart
what the second snapshot lacks, or alone holds, where the first and the third agree. It warns where a component differs
for the chunks alone and the comparison does not count it as a translation that may: one of a type outside
`RETRIEVE_DEPENDENT_TYPES`, or one that comes or goes and is outside `RETRIEVE_DEPENDENT_PARTS`. It names no component,
and fails only where a snapshot cannot be taken or the snapshots cannot be compared. It starts no snapshot once 40 of
its 60 minutes have passed, and waits for none once 50 have.

The probe reads through the Tooling API (`packages/engine/test/live/probe-org.ts`). The objects it asks for describe
metadata: `MetadataComponentDependency`, which it reads with the reader of the engine
(`packages/engine/src/sources/dependency-api.ts`), `ApexClass` with its symbol table, and `CustomObject`, `CustomField`,
`ValidationRule`, `ApexTrigger`, `FlowDefinition` and `Flow` for the names behind the ids. The last two also say which
versions of a flow the org holds and which one is active. The test org answered the queries for them as they are written
on 23 November 2026. A query an org refuses is said in the log, and the step goes on. No record of the data of the org
is read. The read step asks for what the engine asks for: `MetadataComponentDependency`, and `FlowDefinition` and `Flow`
for the ids of the versions of flows (decision records 0067 and 0078). It finds the components of a row by the ids the
org listed them with, and a version of a flow by the ids `FlowDefinition` and `Flow` name. A symbol table with
references to other classes can only be had by compiling a copy of a class in the org, which writes to the org, so the
probe does not do that.

Last, the probe asks the Metadata API for one flow of the fixture project, the one the step "draft" sends once
more: by its name, by the file of its `FlowDefinition`, and by its name with the number of a version, such as
`Invoice_Recalculate-1`, each in a retrieve of its own (`packages/engine/test/live/flow-versions.ts`). It asks for
five numbers at most, the active version first and then from the newest down, and names the versions it left out.
As a control it asks for one number the org holds no version for. It prints for each name whether a file came back,
the state the file names, and whether it is the draft or the version that was sent as active. An org hands out the
draft when it is asked for the flow by its name, and the active version is the one OrgLens analyses (decision
record 0060), so the last lines say whether the active version can be asked for by its number. In run 22, of 23
November 2026, they said that it can. They can say it only while the org holds a draft that is newer than the
active version: where the name alone gives the active version, the step says that it cannot tell. What it says
holds for the test org and the API version of the run. The reference of the Metadata API speaks of a change at
version 44, and no older version is asked. A retrieve that fails or does not end is said to give no answer, and
after one that does not end no other is started. The part is left out where the org did not say which versions of
the flow it holds. No file is kept.

The row of a custom object holds its name without the ending, and a custom metadata type ends in `__mdt`, not in
`__c`. So a field and a rule are asked for with the name of their object (`EntityDefinition.QualifiedApiName`).
Where the org refuses that, the probe reads without it, names every custom object with `__c`, marks the pairs
that rest on such a name as "by name", and ends with a warning. The test org accepted that in both queries on 15
November 2026 and named all 5 of its custom objects. A row of the Dependency API about a record of a custom
metadata type has the name of that type as its type, as the two probes of that day showed together. Whether its name holds the type before a dot was not seen, so the probe reads
both. Of a type it does not show, its log says whether it ends in `__mdt`.

What the steps print follows the same rule as the login step, with a wider list of what a sentence may hold
(`packages/engine/test/live/public-log.ts`):

- numbers, and codes of OrgLens, of Salesforce and of the network,
- names of metadata types (`CustomField`), of the elements of a metadata file (`trackHistory`) and of the folders
  of the source format (`classes`). They are the vocabulary of the Metadata API and the same in every org.
- names and paths of the fixture project, which this repository holds anyway,
- a problem Salesforce reports for a component of the fixture project in a deploy, if the whole text has one of
  the forms listed in `deploy-fixture.ts` and every name in it is a word of the fixture project or of the
  platform. Anything else is "not shown", and is read on the page **Deployment Status** in the Setup of the org.
- of a problem of a validation, which components of the fixture project it names: their type and name as the answer
  key writes them, where their name, the last part of it after a dot or a slash, or that part in words (the label
  `Invoice Recalculate` of the flow `Invoice_Recalculate`) stands in the problem as a whole word
  (`namedIn` in `validate-changes.ts`). A name written as only a name is, with an underscore, a digit or a capital
  inside a word, counts in any case. A name that is a plain word, such as `Billing`, counts only as it is written
  and not before a word with a capital, and a last part only where it is written as a name and no dot or slash
  stands before it. Where names overlap, the longest counts, and a name of more than one component is printed with
  a note that says so. What is printed comes from the key and not from the problem.
- of a file of a profile, a permission set, a permission set group or a muting permission set: the names of its
  elements, how many entries each holds and how many of them give access to a component of the fixture project or
  give nothing, the targets of the entries of the repository, which the repository writes, which child elements of
  such an entry the org writes otherwise or beside them, and whether an element with one value is as the repository
  writes it (`measure-access.ts`). No value of a file of the org is printed, and no name of an access component of the
  org that is not of the fixture project.
- of the listing of the org: for each type where something moved between two listings, how many components it lists
  and how many have a date of change, how many dates moved, how many components have a new id, are new or are gone,
  and of a component of the fixture project or of an object of its fields whether its date moved and what Salesforce
  said of it in its answer to a deploy (`measure-dates.ts`). No date is printed, and no name of another component.
- of a refresh of a snapshot of the org: the times and counts of its three snapshots, how long each part of each
  snapshot took, how many components of each type the refresh took over, of each of the 23 changed components whether it
  was taken over and whether its file holds the change and is as in the whole snapshot, and of what differs between the
  refresh and the whole snapshot, or between the first and the whole snapshot, the name and the path where it is of the
  fixture project, else the type of a component with a count, and of a file only a count (`refresh-org.ts`).
- of three snapshots with two plans of chunks: the times and the chunks of each, and of what differs between them the
  type of a component with a count and the number of differences of their files (`chunks-org.ts`).
- of a problem of a deploy and of a remark of Salesforce about a retrieve in a form the step does not know, and of
  what a library says about a file it cannot read: the words of a short list of everyday words
  (`everydayWords` in `public-log.ts`). Every other word, every
  number, everything in quotes or brackets and every path of a file is left out. That says what kind of message
  it is. No word comes out that is not of the list. A name that stands in a message without quotes and holds
  words of the list can leave those words behind: "Error" of a layout that is called "Error Layout".
- of a file the engine could not read as metadata: its first folder and the ending of its name, if they are
  words of the source format (`reports`, `.report-meta.xml`), and how deep it lies. Of a component the engine
  could not read: its type and how its name is built.
- from a symbol table of a class of the fixture project: the names of its fields (`externalReferences`), and a
  method or a type if every word of it is a word of the fixture project or of Apex.
- about a component that is not of the fixture project: how its name is built, with `a` in the place of every run
  of letters, digits and underscores (`a.a`, `a/a`), and whether the object or the folder it belongs to came back.
- about a pair the analysis missed with a component that is not of the fixture project: the types of its two ends
  where they are types of the Metadata API, whether the one that refers is of a package, whether the snapshot holds
  it and its file of code and how many lines that has, how many components are below it and the codes of the issues
  of the analysis on it and on them, the missed pairs among them, how the name of an object referred to ends (one of
  the endings of `objectKind`, such as `__c` or `__mdt`, no ending of a custom object, or an ending that is not
  shown), whether the snapshot holds it, how often that name stands in the file as a word of its own, in quotes and
  in a comment, and of those how often before a dot and after `FROM`, and the references of the analysis from the
  component and those below it by kind and the type they lead to, and of those to a name that ends as the name of
  the one referred to, the type and the resolution. Kinds and resolutions are words of OrgLens
  (`missedOutsideLines` in `read-org.ts`). At most 10 such pairs are described.

A step never prints the name of a component that is not of the fixture project, a message of Salesforce or of a
library in another form, the address or the id of the org, or the user name. On top of the forms, a line that
holds a word of the settings of the login is replaced as a whole.

The work of a step is done in a second process that has no output of its own: its standard streams lead nowhere.
The only way out of it is a channel to the first process, and only the lines of the log of the tool are sent over
it (`packages/engine/test/live/own-output.ts`). So nothing a library writes or an error says can reach the log of
the run, whichever way it is written. What is left to trust is the log of the tool itself.

No file of the org is uploaded or kept. The temporary folder of a snapshot is removed when the step ends. If the
step is killed from outside, for example by its time limit, the folder goes with the machine of the run, which
GitHub throws away.

With "deploy and read", the org is not read if the deploy failed. Start a run with "read" for that.

The step "Read the org" fails when the snapshot does not end, or when a component or a file of the fixture project
is missing in it. A real org lists components that it does not hand out, so the snapshot of the test org is
"partial" for reasons that have nothing to do with the fixture project. The step says so in a warning and does not
fail for it.

Before the cross-check, the same step shows how the org described the objects the snapshot holds a file of or its
flows read (decision records [0085](adr/0085-an-org-describes-its-objects-through-the-rest-api.md) and
[0207](adr/0207-a-snapshot-describes-the-objects-its-flows-read.md)): how many were asked for and described, and whether
the descriptions of the objects of the fixture project hold its fields, those the mock org of the tests writes for every
object of a kind and the standard fields of `Account` and `User` it writes. A field whose type, objects of a lookup or
name of a relationship differ from what the mock org writes is named, and so is a child relationship of the mock org
that is not in a description. A name that only the org has is counted and not shown. The step fails when the org
described no object of the fixture project, and ends with a warning when a field of the fixture project that has a file
is not in a description: the user the run logs in as may not see it.

The same step shows the cross-check of the snapshot (decision record
[0045](adr/0045-the-cross-check-of-a-snapshot.md)): how many rows the Dependency API gave, how many are from a
type that is not analysed yet, how many name a component the org did not list, and how many pairs of components
the analysis has, has through a part of an object, and missed. A pair is named only if both of its components are
of the fixture project. Of the others the step gives the number. The step fails when nothing was compared, and
when the analysis missed a pair that Salesforce reports.

The test org holds fewer rows than half the 2,000 at which Salesforce cuts a query off, so the engine never has to
ask per pair of types or per group of components there. The step therefore reads the rows twice more: as the
snapshot does it, with the query for every row and one query per type of the component that refers (decision
record [0069](adr/0069-an-answer-below-the-limit-can-be-cut-off.md)), and just after it through a session that
shortens every answer to 30 rows and calls it ended. Every request still goes to the org as it is. Both readings
are given the ids the snapshot asked with, so that a part near the limit is asked for per group of components as
the snapshot asks for it. The engine then asks per type, per pair of types and per group of components, and the
step says whether the parts give the same rows as the reading just before. It fails when the parts give a row
that the reading just before did not give, and when the engine calls the reading in parts whole and a row is
lacking.

It also fails when answers of the Dependency API do not agree with each other: one of the two readings counts a
query whose answer lacks a row that another query gave. The reader says how many queries it counts for that. A
query that the reading in parts counts for another reason does not fail the step: one component alone can hold 30
rows, and a part cannot be asked for per component where one of its rows comes from a component the org did not
list, such as a version of a flow that is neither the active nor the latest one. A snapshot does not keep how many
of its queries were counted because answers do not agree. So for the snapshot, and for the reading just after it,
the step fails as well where a query is counted as cut off though no query failed and the reading holds fewer
rows than half of what an answer gives at most: only an answer that lacks a row another query gave, or one that
says that it holds more rows than it gave, is known to cause that. The org can change between two queries and
between the readings, so a second run tells whether a failure is one of the engine.

The step ends with a warning when the org refuses one of those queries. Whenever a request of that reading
failed, the step prints the condition of its query, with the names of the metadata types and the number of ids in
the place of the ids, and how many queries and requests had that condition. Whenever the parts lack a row or give
one too many, it counts those rows by the types of their two ends. It reads the rows again also when the reading
of the snapshot is not whole. It does not try the parts when the reading just before is not whole or when the org
holds fewer than 30 rows, and says so. Of both readings it says how many answers said that they hold more rows
than they gave (`totalSize`), as the org gave them. The engine takes an answer as near the limit where it says
that it holds half the limit or more, which is 30 rows for the reading in parts.

The step "Ask Salesforce about references" fails when the org answers neither the Dependency API nor the query for
the symbol tables. One query of the Dependency API gives at most 2,000 rows, and an answer that Salesforce cut off
can hold fewer, so the reader of the engine asks per type, and per pair of types where an answer holds half the
limit or more. Where a query is still cut off or fails, rows are missing, or may be. The step then ends with a
warning, and the number of pairs it reports is a lower bound. A pair that only the name of a field or of a rule
gives, because the org did not say which object the id belongs to, is marked "by name" and not counted.

The steps were tested against a mock org only before their first run. What the first runs showed is in
[`docs/research/phase-0/real-org.md`](research/phase-0/real-org.md).

## The reference app of the process trial

The [trial of process discovery](plans/process-trial.md) had an invented reference app, which is in
`trial/process/measured` since the trial ended on 25 December 2026. The step takes it from the branch
`claude/process-trial-sealed`, where it waited during the trial. The branch is kept and holds the same app. The choice
"process app" deploys it to a scratch org of its own, takes a snapshot, deletes the org, and then runs the finders of the
trial on that snapshot and on the app as Git holds it (`packages/engine/test/live/deploy-process-app.ts` and
`process-runs.ts`, decision records
[0245](adr/0245-the-reference-app-of-the-process-trial-is-deployed-to-a-scratch-org.md),
[0246](adr/0246-live-org-deploys-the-reference-app-of-the-process-trial.md) and
[0249](adr/0249-live-org-runs-the-finders-of-the-process-trial.md)). It needs the Dev Hub of section
6 and nothing more to set up. The trial needs no further run. To start one all the same:

1. In the repository on GitHub, open **Actions** and select **Live org** in the list on the left.
2. Click **Run workflow**. Leave **Use workflow from** at `main`: the secrets go to a run from `main` only, and the run
   takes the app from its branch by itself.
3. In the field "What the run does after it has logged in", choose `process app`, and click **Run workflow**.
4. If you made yourself a required reviewer of the environment, open the run and approve it.
5. Read the log when the run has ended. The step **Fetch the reference app of the process trial** names the commit it
   took, and the step **Deploy the reference app of the process trial to a scratch org** says what became of it and what
   the finders found in it.

Where the deploy failed, the last line of the second step says whether the run counts as a failed deploy. Only a deploy
that Salesforce refused with at least one problem of a component counts. After four of them the app is read from Git only.
Where the deploy went well, a line says that Salesforce took every file, and the lines about the finders follow it, once
the scratch org is deleted or could not be. Where the snapshot of the scratch org did not end, or not in time, that line
is the last one, and no finder runs.

| What the step says                                                      | What it means                                                                                                                                                                                                                                                                                                                                                                                                                                                                                  | Counts                |
| ----------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------- |
| Nothing was sent, or The reference app was not sent                     | The answer key or the manifest of the app is missing or is not one the trial reads, or the folder does not hold an app the step sends as it is: it holds a link or a `.forceignore`, its project file changes files on the way, a file cannot be converted, or the Salesforce library would leave a file of a package folder out or send one of two files that define one component. Where a file is at fault, the lines name it. No scratch org was created. The app is mended on its branch. | No                    |
| the scratch org was not created                                         | The Dev Hub made no org, for instance because it holds or created as many as it may. The line "Code of the signup" or the code beside the sentence says why. The app was not sent. Start the run again later.                                                                                                                                                                                                                                                                                  | No                    |
| The deploy could not be started, or did not end within 20 minutes       | The scratch org was there, and the step saw no end of the deploy. Start the run again.                                                                                                                                                                                                                                                                                                                                                                                                         | No                    |
| the deploy of the reference app was cancelled                           | Someone or something cancelled the deploy in the scratch org. The lines name the problems Salesforce had found by then. Start the run again.                                                                                                                                                                                                                                                                                                                                                   | No                    |
| the deploy of the reference app failed without a problem of a component | Salesforce ended the deploy with an error of its own, or with warnings only. The lines give its code and what it says of the deploy as a whole. Start the run again.                                                                                                                                                                                                                                                                                                                           | No                    |
| Salesforce refused the reference app                                    | The lines below it name each problem: the component, the file in the zip file, the line and the column, and what Salesforce says, with … for each word that may not be printed. The app is mended on its branch, and nothing is changed on `main`.                                                                                                                                                                                                                                             | Yes                   |
| The snapshot of the scratch org is not complete                         | A warning. The app is in the org, and the lines name the types that were not read. A component of the app that is missing is named in a warning of its own.                                                                                                                                                                                                                                                                                                                                    | No                    |
| The scratch org was not deleted                                         | The org ends after a day, or can be deleted in the Dev Hub on the list **Active Scratch Orgs**. The finders run all the same where the snapshot was taken.                                                                                                                                                                                                                                                                                                                                     | See the deploy's line |

In the text of a problem, a word is shown where it is an everyday word, a word of the metadata of Salesforce or a word of
the files of the app. Whatever holds an `@`, an address, an id written in groups and the name of a host with a common
ending are masked whatever their words are, so an annotation such as `@AuraEnabled` shows as … too. A problem whose
meaning is lost behind … names words that the list of the step lacks (`packages/engine/test/live/deploy-words.ts`), which
a pull request on `main` adds.

If the first step fails, it says whether the branch, its folder `trial/process/measured` or the app in it is missing.
Nothing was sent then.

What the lines about the finders mean:

- **8 runs of the finders follow** begins them. The trial has two finders, and each makes four runs: with Apex and
  without it, on the app as its scratch org handed it out and as Git holds it. **The marks of the trial count the runs
  with Apex.** Those without it stand beside them. No run of this step is judged.
- **The run of the finder … on the scratch org**, or **on Git**, begins the numbers of one run. Those on the scratch org
  come first. Mark 1 is the share of the processes and variants of the answer key that were found, over the families of
  processes that the line names, and where there are several, the next line has it for each. `P1` and the like are the
  ids of processes of the key, which say nothing of the app. Of a run on Git only what is not as on the scratch org is
  said.
- **The scratch org against Git** says how the two reports differ, and at which component of the app each process starts
  that is not the same in both. Differences are no failure: the runner looks at them.
- **Mark 1 of every run** is the list to look at first. The last line of a run that made it to the finders says how many
  of the runs and of the comparisons are made. Mark 2 is left open there, since nothing is judged in the step.
- **The run of the finder … threw an error**, **did not end within 180 seconds**, **was not counted** or any other reason
  in the place of its numbers is a fault of the trial and not of the app or the org. The step has failed, and the deploy
  does not count as a failed one. The other runs are made all the same. Tell the runner.
- **The snapshot of the reference app as Git holds it was not taken** says that nothing is compared. The step has failed,
  and the lines above it say what the runs on the scratch org gave. Start the run again, and tell the runner if it says so
  twice.

No file of the runs is kept. The page of the run holds the log and nothing else.

## Keeping the org alive

Salesforce may deactivate a Developer Edition org that nobody logs in to for a long time. The workflow therefore
also runs by itself every Monday. That run logs in and does nothing else, as the maintainer decided on
2026-11-12, and it logs in to the Dev Hub of section 6 as well, which is a Developer Edition org too. It also shows
within a week when a key or an app has stopped working.

What follows is how GitHub documents schedules, as far as this project knows it. None of it was verified.

- A failed run on a schedule is reported to one person: according to the documentation of GitHub, the user who
  last changed the schedule in the workflow file, or the user who switched the workflow on again after it was
  switched off. The workflow file of this project was committed by an automated author, so who that person is
  here is not known. The first weekly run shows it: the page of the run names who it runs as. Until then, look at
  the page of the workflow now and then.
- If you made yourself a required reviewer of the environment, the weekly run waits for your approval like every
  other run. A run that waits may hold up the next one, because the workflow runs one at a time.
- GitHub stops the schedule of a public repository that has had no activity for 60 days. The schedule is switched
  on again on the page of the workflow under **Actions**. From then on, the notices about failed runs go to
  whoever switched it on.
- Whether a login through the API counts for Salesforce as a login was not verified. Logging in to the org yourself
  every few months is the safe addition.
- The job is skipped in a repository of another name. If this repository is renamed or moved, the name in
  `live-org.yml` has to follow, or the weekly run shows as skipped and logs in to nothing.

If the org is lost anyway, sign up for a new one and repeat this page. The fixture project is deployed again by
the same workflow: start it with the choice "deploy".

## If the key may have leaked

1. In the org, open the external client app and upload a new certificate, or delete the app. No new login is
   possible with the old key from then on.
2. End the sessions that exist already. A token that was issued before stays valid until its session ends. In
   Setup, open **Session Management**, select the sessions of the user and click **Remove**. In the external
   client app, under the OAuth usage of the app, revoke its tokens for the user.
3. Replace the secret `ORGLENS_TEST_ORG_JWT_KEY`, or `ORGLENS_DEV_HUB_JWT_KEY` for the key of the Dev Hub.

Changing the password of the user does not help: a login with a key does not use the password.
