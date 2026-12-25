/**
 * The words of the problems of a deploy that the step "process app" shows beside the everyday words every step shows
 * (`everydayWords` in `public-log.ts`, decision record 0246).
 *
 * They are in lower case, written down from what Salesforce is known to say of flows, layouts, access, approval
 * processes, Lightning pages, queues, roles, picklists, record types, fields and Apex, and from what the tests of the
 * step showed to be missing in texts of that kind. Words that the names of the Metadata API hold (`metadataWords` in
 * `deploy-process-app.ts`) are not repeated here. The list is of this step alone: the scratch org of the step holds one
 * invented and public project, and the other steps, which read an org the maintainer keeps, go on with the short list.
 */

/** Ordinary English, with the words Salesforce makes of it, such as `batchable`. */
const ORDINARY =
  'ability able about abstract accept accepts accessed accessor accessors accordance according accordion across ' +
  'activatable activate activates activity actual actually add added adding addition additional addresses adjust ' +
  'administrator advanced affected again against ago allocate allocation allotment allows alone along alphabetic ' +
  'alphabetically alternative although ambiguous among anniversary annotation annotations another answer anymore ' +
  'anyone anything apart app appears applications applied applies apply approach appropriate approval approvals ' +
  'approve approvers approving archive area arguments arithmetic around ask asked assignable assigned assigning ' +
  'assignment assigns assistance associated association assume asynchronous attach attached attempt attempted ' +
  'attempting audit authorization automate automated automatically automation avatar avoid aware back backward bad ' +
  'badge bar based batchable became become becomes begin begins behalf behaviour belong belongs better beyond big ' +
  'bigger bind binding bit bits blank blanks blocks bold border both bound boundary bounds box bracket brackets ' +
  'branch branches breadcrumb break breaks briefly bring broken bucket build builds built bundles business byte ' +
  'bytes cache calculate calculated calculation callable called calling callouts calls came care carry cascading ' +
  'cast castable catch cause caused certain chain chance change changes changing character characters checked choose ' +
  'chosen circular circumstances classes clause clean cleanup clear client clock clone close codes collection ' +
  'collections collision colon colour combination combine come comes comma common communicate comparable compare ' +
  'compared compatibility compatible compilation compile compiled compiler compiles completely completion complex ' +
  'comply composer concatenate concern conclude concrete concurrent conditional configure configured confirmed ' +
  'conflicting conflicts confused connection connections consecutive consider consist consistent constraint ' +
  'constraints constructor constructors contain contained containing contents contiguous continue control controller ' +
  'controllers controlling controls conversion conversions convert copy corporate corresponding corrupt corrupted ' +
  'cost counted counter counting counts couple course cover coverage createable creates creating creation credential ' +
  'cross customize cut cycle cycles damage dated day deactivate deactivates deal decide decision declaration ' +
  'declarative declare declared decorated decorators decrease dedicated deep deeper defaults define defines defining ' +
  'definitions degree degrees delegate deletable deletes deliver delivery demand denied deny depend dependencies ' +
  'dependent depends deploying deprecate depth depths describe described design desired destination detected ' +
  'determine determined developer development differ difference different differs difficult digit digits direction ' +
  'directly disable disallow disconnect discover dismiss display displayed distinct documentation dot dots down ' +
  'downgrade downgraded drafts drag due duplicated duplicates earlier early easier easy edited editing edition ' +
  'effective efficient effort eight einstein either eleven eligible eliminate else elsewhere emails embedded emit ' +
  'employ enable enabling encoded encounter encountered encrypted encryption ended ending enforce enforced engine ' +
  'enhance enough enter entered enterprise entire entirely entitlement entitlements entries entry enumeration ' +
  'equivalent escalation escape escaped especially essentials establish etc evaluate evaluated even ever evidence ' +
  'exactly examine example exceed exceeds except exceptions excessive exclusive execute executed execution exit ' +
  'expand expanded expect expecting expects expire expired explain explicit explicitly export exported exports ' +
  'expose exposed exposes express expressions extend extends extent extra face fact factor fall familiar far fast ' +
  'fault faults favor feed fetch few fewer fill filterable filtered final finally finish finished fix fixed flexible ' +
  'focus follow followed follows force foreground foreign forget formatted formatting formed forms fourth fresh ' +
  'front fully further furthermore future gap gateway gather general generated get getter getters getting give given ' +
  'gives go goes good got governor grammar grant granted grantee grants greater grid groupable grouping grow ' +
  'guarantee guest guidance guide half hand handle happen happened happens hard head heap helper hence hides ' +
  'hierarchical hierarchies high higher highest highlights history hit hold holds hour how however human hundred ' +
  'hyphen hyphens identical identifiable identifiers identify ignore ignored illegal images immediate immediately ' +
  'impact implement implemented implements import important imports impossible improve inaccessible inbound ' +
  'including inclusive incompatible incomplete inconsistent increase independent indexed indicate indicates ' +
  'information inherit inheritance inherits init initial initialization initialize initialized initializer ' +
  'initializers initially initiate initiator inline insensitive inserted inside inspect install instance instantiate ' +
  'instantiated instantiation instead intact integration integrity intended interact interest interfaces interpreted ' +
  'interrupt interview interviews introduce invalidate invisible invocable invocations invoke invoked involve ' +
  'irrelevant issue italic item iterable iteration iterator itself job jobs joined just kanban kept keys keystore ' +
  'kill kilobytes kind know knowledge lack last late later latter launch launched layer learn least leave legal ' +
  'lesser let lets letter letters levels library licence licensed life lifecycle likely limited lines linked listed ' +
  'lists literals little locate located lock log logical logout longer look looks lookups loop lose lost lot low ' +
  'lower lowercase lowest machine made main maintain major make makes making malformed mandatory manually mapped ' +
  'mapping margin mark marked masked mass match matched matches matching matter maybe mean means meant mechanism ' +
  'meet meets megabytes mention merge methods midnight migrate milestone mind mini minor minute mismatch miss ' +
  'misspelled modal models modified modifier modifiers modify moment monitor move moved multiline muted muting ' +
  'mutually my namely narrow narrower natural near nearly necessary negative neither nested new newer newest newline ' +
  'next nil nillable nine nobody node nodes non nonblank nonexistent nonstatic noon normal normally note nothing ' +
  'notice notify now nullable numeric numerical obtain obvious occupied occur occurred occurrence occurs off offer ' +
  'office often old older oldest omit omits omni ongoing onto opened operands operate operators opposite option ' +
  'orders ordinary organize orphan orphaned otherwise ought out outbound outcomes outer outside over overall overlap ' +
  'overlapping overlaps overload overloaded overloads overridden overrides overview overwritten own owned owners ' +
  'ownership owns paid pair pairs palette panel parallel parameterized parentheses parenthesis parser parses part ' +
  'partial particular parts pass passed passes past paste pay people per perform performed perhaps period ' +
  'permanently permits permitted person phase pick picklists piece place placed plain plan plus point policy ' +
  'polymorphic polymorphism pool popover populated popup portion positive possible possibly potential power practice ' +
  'precede preceding precise predefined prefer preference prefixed prefixes prepare presence present press prevent ' +
  'prevents preview previous previously pricebook primitive principal prior privilege privileges probably procedure ' +
  'proceed process processed produce product professional program progress prohibited project prolog promote ' +
  'properly protect prove provide provided provider provides provisioned pull push put qualified qualifies qualify ' +
  'quality queried queryable querying question queueable queues quite quota quote raise raised rather ratio raw ' +
  'reach reached reaches real really reason reasonable reasons rebuild recall recalled receive recent recently ' +
  'recognize recognized recommend recommended recompilation recompile recover recursion recursions recursive reduce ' +
  'redundant reevaluate refer referencing referred refers refresh refreshed refuse refused regard regenerate regions ' +
  'register registration regular reinstall reject rejection relation relations relative relevant relied relies ' +
  'reload rely remain remaining remember remote removed removes removing rename renamed render rendered reorder ' +
  'reordered reordering repair reparent reparented reparenting repeated replaced replaces replacing reported ' +
  'represent represents require requirement requirements reserve reserving reset resize resolves respect respective ' +
  'respectively respond responses restart restore restriction restrictions restrictive resubmit resume resumed ' +
  'retain rethrow retire retried retry return returned returning returns reuse revert reviewer revoke revoked rich ' +
  'rights risk roll rollback rolled rollup root round rounding route routing rows running runs safe same satisfied ' +
  'satisfy saved savepoint saves saving say says scalar schedulable schedules schema scheme screen script search ' +
  'security see seek seem seems seen sees selected selecting selection semantics semicolon sender sending sense ' +
  'sensitive sent separate separated separately series serve server services setter setters seven several shall ' +
  'shape sharing shield shorten shorter shown shows shut side sign signal silent similar simply simultaneous ' +
  'simultaneously since singular sites situation six skip skipped skipping slot slow smaller smallest smart soap ' +
  'sobjects social sole solve somehow someone something sometimes somewhere soon sortable sound spaces span specific ' +
  'specification specified specifies specify specifying spelling spinner split stable stale stand standalone started ' +
  'starting starts statement statements statuses stay stopped stops storage store stored straight strategy stream ' +
  'strict strictly strings strong structure styles stylesheets subflow submission submits submitting subordinate ' +
  'subordinates subqueries subquery subscriber subsequent subset succeed successful successfully such sufficient ' +
  'suffixed suffixes suggest suitable sum summarize summarized summarizes sums supplied supply support supporting ' +
  'supports suppose sure suspend swap switch symbol synchronous take taken takes technical tell templates ' +
  'temporarily ten terminate terminated tests their them themselves therefore they thing think third though thought ' +
  'thousand thread three threshold throttle through throughout throw thrown throws thumbnail thus tied tight tile ' +
  'till timeline timeout times toast today together token took tool toolbar tooling top total touch toward trace ' +
  'track tracked tracking traffic trail transaction transition transitions translate treat treated tree trial ' +
  'triggered triggering trouble truly truncate truncated trust try trying turn turned twice two typical typically ' +
  'typo unassigned unauthorized unchecked unclosed uncommon undeclared undelete under underline underscore ' +
  'underscores understand undo uneditable unequal unescaped unexpectedly unfiled uniform uniquely uniqueness ' +
  'universal unless unlike unlock unlocked unnecessary unpublished unqualified unreachable unrecognized unrelated ' +
  'unresolved unsaved unterminated until untitled untouched unusual unzipped up updateable updated updates updating ' +
  'upgrade upgraded upgrading upon upper uppercase urls usable usage useful using usual usually utility vague ' +
  'validate validated validations validity variants variation variety various vary verbose verification verify ' +
  'versus very via viable viewed violate violates violation virtual visit walk want waste watch way web weekday ' +
  'welcome well went what whatever whenever whereas wherever whether which whichever whitespace who whole whom whose ' +
  'why wider widget wild window wire wired wish wizard wonder words work workaround worked workflows works world ' +
  'worse worst worth wrap writable writeable written wrong yes yet yourself zipped zone';

/**
 * What is left of a short form once a mark parts it, as of "you're", "we'll", "e.g." and "permission(s)", and the
 * namespace `c` of a component.
 */
const SHORT_FORMS = 'c don e es g ll re s ve';

/**
 * Words of Apex, of queries, of Lightning components and of files that the declarations of the Metadata API lack: the
 * annotations and keywords a problem of a class names, the endings of the files of a component, and units.
 */
const TECHNICAL =
  '__c __e __mdt __r apexmethod asc auradoc autolaunched bom cls cmp cron css cube dml eof evt facets gb having http ' +
  'https iframe instanceof intf invocablemethod invocablevariable iso isparallel istest js jsonaccess kb lwc mb md ' +
  'mime namespaceaccessible nulls owd remoteaction reparentable restresource sobjectfield soql sosl sso ' +
  'suppresswarnings svg testmethod testsetup testvisible txt typeof ui utf webservice wsdl xmlns xsi';

export const DEPLOY_WORDS: ReadonlySet<string> = new Set(`${ORDINARY} ${SHORT_FORMS} ${TECHNICAL}`.split(' '));
