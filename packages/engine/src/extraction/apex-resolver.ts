/**
 * What the code of Apex refers to (decision records 0087 to 0091): the fields of records it reads and writes, also
 * through relationships, the variables and properties of classes, the tokens of objects and fields, the objects that
 * DML writes, the objects and fields that queries and searches read, the methods and constructors it calls, the enums
 * whose values it names, and what the texts it builds or hands to a method name.
 *
 * It runs once every class and trigger was read (`apex.ts`), on the declarations the reader kept: an index of the
 * classes of the snapshot with the declared types of their variables, properties and methods, the classes they
 * extend and implement and the classes around them. A member is read with its scopes: a name is a local variable or
 * a parameter, then a variable or a property of its class, of a class it extends or of a class around it, then a
 * class, then an object, then a namespace of Salesforce. The type of each expression is worked out as far as the
 * declarations say, and nothing is guessed beyond them.
 *
 * A name of an object or a field is checked against the files and the descriptions of the snapshot
 * (`apex-schema.ts`). One that nothing checks is `probable`. What cannot be resolved has a warning, and nothing is
 * dropped without one where the code shows that it refers to something: a relationship whose end is not known, a
 * name of a relationship that is guessed, a name the org did not describe, DML on records of no known object, a
 * subquery through a child relationship of no known object, the fields after `ELSE` of a `TYPEOF`, and `FIELDS()`
 * of a query, which reads fields it does not name.
 *
 * A query in brackets reads the object after `FROM` and every field it names, in any clause, from a record of that
 * object, also in a subquery through a child relationship, which refers to the lookup field behind the relationship.
 * What it binds is read as code. A search reads each object it returns and the fields named there. Each is named as
 * the query or the search names it (`via`).
 *
 * A call of a method of the snapshot refers to the method that the type of what it is made on, its name, and the
 * number and the types of its arguments choose, as Apex chooses it, and to each method that a class that extends the
 * class of the value runs in its place. A `new` of a class calls the constructor its arguments choose, or the class
 * where it declares none or where they choose one that every exception has. A call into a class whose code is not
 * read refers to the class, with the name of the method. Where the types do not tell the methods apart, each is
 * `probable`.
 *
 * A text that a query or a search of `Database` or `Search` runs, or that `get`, `put`, `getSObject`, a describe or
 * `Type.forName` is given, names what it holds, at `probable` at most (decision record 0090). How a member builds the
 * text is followed, with its constants and the texts that methods of the snapshot give back. What a method does with
 * a text it is handed as a `String` is read again at each call of it, with the text the call gives (decision record
 * 0091). A field of a record of a custom metadata type gives the texts the records of the snapshot hold in it, and a
 * field set the fields it shows (decision record 0092).
 *
 * Each field and object a query, a search or a DML statement reads or writes says how the statement runs, where the
 * code says so: as the user, after a check of access on its object in the member, or in system mode (decision record
 * 0130). Nothing is judged.
 */
import { createHash } from 'node:crypto';
import type { JsonValue } from '../core/errors.ts';
import { foldName, type ComponentKey } from '../core/keys.ts';
import { CONFIDENCE_TIERS, validateReference, type ConfidenceTier, type Reference } from '../core/references.ts';
import { cut, type AnalysisIssue } from './analysed.ts';
import { MOST_NAMES_SHOWN } from './raw-references.ts';
import { forName, type ApexPart, type ApexTypes } from './apex.ts';
import { compares, isCounted, isSo, isTextMethod, saysIsSo } from './apex-text-methods.ts';
import type { ApexSchema, Asking, Checked, HeldTexts, Shape } from './apex-schema.ts';
import { shapeOfLike } from './apex-schema.ts';
import type {
  ApexReader,
  BoundCondition,
  Condition as QueryCondition,
  Declared,
  Expr,
  FieldPath,
  Name,
  Param,
  Pos,
  Query,
  Search,
  Stmt,
  TypeOf,
  TypeRef,
  When,
} from './apex-syntax.ts';
import { type GivenByName, givenByName, keptByName } from './apex-describes.ts';
import { HeldVariables, MOST_PIECES_OF_A_LIST, type Put, type PutsInto } from './apex-held.ts';
import { KeyedMaps, type MapVariable } from './apex-keyed-maps.ts';
import { anew, grown, Rounds } from './apex-loops.ts';
import {
  appended,
  asItem,
  inLoopOf,
  loopOf,
  isItem,
  isOfRound,
  noneText,
  ofNamedType,
  notEmpty,
  ofRound,
  asLists,
  BY_NO_CALL,
  cutInto,
  asCalled,
  atCall,
  canBeOfOne,
  canHold,
  chosenBy,
  type Change,
  changedAs,
  composed,
  conditionKey,
  classesGiving,
  conditionsOf,
  credentialIn,
  couldBe,
  crossedAtCall,
  distinct,
  entriesOf,
  entryOf,
  valuesAt,
  either as eitherText,
  EVERY_KEY,
  formatted,
  fieldIn,
  freed,
  heldByCalls,
  heldByNew,
  heldList,
  heldPlaces,
  handedOn,
  heldText,
  isLiteral,
  isGapAlone,
  isNullText,
  isOfSomeEntry,
  isPlain,
  itemAt,
  itemsOf,
  argBesideOther,
  eitherUnder,
  withoutNull,
  argList,
  NO_TEXT,
  NOT_FOLLOWED,
  argText,
  charsBeside,
  holdsGap,
  holdsParam,
  holdsPart,
  holdsNoneOf,
  holdsOneOf,
  holdsVariable,
  itemKey,
  holePlaces,
  partsLeft,
  leftAs,
  holeText,
  isCutShort,
  isLeftOut,
  isOfAnotherUse,
  isOfOneObject,
  joined,
  keyOfParam,
  keptUnder,
  keyText,
  known,
  MOST_HELD,
  NEVER,
  leavesOut,
  listOf,
  literalText,
  loosely,
  loosened,
  madeWhere,
  marked,
  MOST_TEXTS,
  movedTo,
  nameIn,
  placed,
  separated,
  startsAsGiven,
  textKey,
  usedAt,
  variableAlone,
  withHeld,
  withParams,
  withAField,
  withValues,
  ofEveryRound,
  offInside,
  ofNoPlaces,
  OTHERS,
  othersAt,
  OWN,
  ownIn,
  paramList,
  pairOf,
  piecesByWord,
  piecesWith,
  withoutNobody,
  pairsOf,
  partsBetween,
  paramOfKey,
  QUERY_WORDS,
  saidOf,
  wordText,
  textsOfOne,
  under,
  type Composed,
  type Condition,
  type Given,
  type GivenValues,
  type Like,
  type HeldLists,
  isAnything,
  isAnywhere,
  isCrossed,
  isHeldByObject,
  ofObject,
  ANY_OBJECT,
  madeAnywhere,
  madeAt,
  givenBy,
  givenByClass,
  isMadeElsewhere,
  isOfManyCalls,
  isOfUnknownCall,
  appendedAll,
  holdingEach,
  meets,
  tiedAs,
  GIVEN_BY_NONE,
  GIVEN_TO_OTHERS,
  GIVEN_BY_PARAMS,
  FOR,
  givenByCalls,
  givenFor,
  madeAtOne,
  madeFor,
  newOf,
  givenAfter,
  givenOfParams,
  isWrittenHere,
  isPlace,
  madeTogether,
  isSomewhere,
  objectHolds,
  type ObjectReached,
  textsOfMaker,
  textsOn,
  textsThrough,
  tiesThrough,
  textsWithin,
  tieThrough,
  type HoleOf,
  type ArgOf,
  type ListsGiven,
  type Mark,
  type Holding,
  type OwnHeld,
  type Reader,
  type Shown,
  type Text,
  type Texts,
  type Without,
  isFolded,
  isFollowed,
  isGivenByNone,
  isOfNoRecord,
  isOfNothing,
  isOfOneRecord,
  isOfSomeRecord,
  samePlace,
  withoutGiver,
  isGivenAt,
  isGivenOnlyAt,
  OF_NO_RECORD,
  plus,
  OF_ONE_OBJECT,
  looksOf,
  madeWith,
  joinedRight,
  outsideBrackets,
  partsAround,
  partsToLeaveOut,
  replacedWith,
  withParts,
  allKnown,
  withoutItems,
} from './apex-texts.ts';
import {
  type DoneWith,
  doesWith,
  GIVES_A_LIST,
  givenMore,
  givesMore,
  heldNameOf,
  heldOfExpr,
  READS_A_LIST,
  secondNames,
  type SecondNames,
  stepsTo,
} from './apex-shared-lists.ts';
import {
  bindsOf,
  eachExpr,
  eachExprAndBind,
  eachExprWithLocals,
  eachStmt,
  isExpr,
  isGivenFirst,
  replaced,
} from './apex-walk.ts';
import {
  isGivenToCustomObjects,
  isGivenToSome,
  isLookupOfShare,
  isOfNoCustomObject,
  lookupFieldOf,
  type Target,
} from './model.ts';
import { plainNamespaceOf } from './names.ts';
import type { PageWords } from './visualforce.ts';

/** The type of the script of a DataWeave resource, which Salesforce makes for each: `DataWeaveScriptResource.Name`. */
const DATA_WEAVE = /^DataWeaveScriptResource\.([A-Za-z][A-Za-z0-9_]*)$/i;

/** The suffix of the object of the shares of the records of a custom object: `Invoice__Share` of `Invoice__c`. */
const SHARE = /__Share$/i;

/** A class or a trigger of the snapshot, with the parts of it that are components. */
export interface ApexUnitInput {
  readonly key: ComponentKey;
  readonly type: 'ApexClass' | 'ApexTrigger';
  readonly file: string;
  /** The class or the trigger first, then each member after the type it stands in, as `readApexUnit` gives them. */
  readonly parts: readonly { readonly key: ComponentKey; readonly part: ApexPart }[];
}

export interface ApexResolver {
  /**
   * What the member of this key refers to beyond the types it uses, and the warnings about it. Empty for a class,
   * an interface and an enum themselves, and for a key the resolver was not given.
   */
  resolve(key: ComponentKey): { readonly references: Reference[]; readonly issues: AnalysisIssue[] };
}

// ---------------------------------------------------------------- the classes of the snapshot

interface UnitInfo {
  readonly key: ComponentKey;
  readonly type: 'ApexClass' | 'ApexTrigger';
  readonly file: string;
  /** The object of a trigger. */
  readonly object: string | undefined;
}

interface ClassInfo {
  readonly key: ComponentKey;
  readonly kind: 'class' | 'interface' | 'enum' | 'trigger';
  readonly unit: UnitInfo;
  readonly outer: ClassInfo | undefined;
  readonly extends: TypeRef | undefined;
  /** The class a class extends and the interfaces it implements, or the interfaces an interface extends. */
  readonly supertypes: readonly TypeRef[];
  /** The values of an enum, folded. */
  readonly values: ReadonlySet<string>;
  /** The variables and properties, by folded name. */
  readonly vars: Map<string, VarInfo>;
  /** The methods by folded name, and the constructors under the name `<init>`. */
  readonly methods: Map<string, MethodInfo[]>;
  /** The classes, interfaces and enums it declares, by folded name. */
  readonly inner: Map<string, ClassInfo>;
  /** `global`: code outside the snapshot can use it. */
  readonly global: boolean;
  /** `abstract`: it need not declare the methods of the interfaces it implements. */
  readonly abstract: boolean;
}

/** A class of the snapshot whose code is not read, as `findClass` gives it: its key. */
interface Opaque {
  readonly opaque: Target;
}

const isOpaque = (found: ClassInfo | Opaque | undefined): found is Opaque => found !== undefined && 'opaque' in found;

interface VarInfo {
  readonly key: ComponentKey;
  readonly owner: ClassInfo;
  readonly type: TypeRef;
  /** `static final`: a constant, whose value is followed where it is used. */
  readonly constant: boolean;
  /** Of a variable, and not of a property: what stands in front of it. */
  readonly field?: Declared & { readonly static: boolean };
  /** Of a property: what stands in front of it, and the bodies of its accessors. */
  readonly property?: Declared & { readonly static: boolean; readonly accessors: readonly Stmt[] };
  readonly init: Expr | undefined;
  /** The type of the value of a constant, once it was worked out. */
  value: Type | 'working' | undefined;
  /** The texts of the value of a constant, without places, once it was worked out. `null`: it is no text known. */
  texts: Texts | null | undefined;
  /** The items of a constant list or set of texts, once worked out (decision record 0180). `null`: none known. */
  list?: Texts | null;
}

/**
 * A variable of a class that holds a list or a set of texts, or a map of texts to such lists, and that only the code of
 * the file of the class fills, in ways the resolver sees (decision record 0235).
 */
interface HeldVar {
  /** Its number, which stands for it in a text (`Piece.variable`). */
  readonly id: number;
  readonly member: VarInfo;
  readonly map: boolean;
  /** It holds one text, and its items are the texts that it can be (decision record 0259). */
  readonly text?: true;
  /**
   * It holds records, a token or a describe of any object, and the texts are the names of the objects that these can be
   * of (decision record 0259).
   */
  readonly objects?: true;
  /** It holds a map of texts to texts, or to records of custom metadata, as the list of its entries (`entryOf`). */
  readonly entries?: true;
  /** It holds a list or a map that the code gives more by a call, as `records.add(record)` does. */
  readonly adds?: true;
  /** It is no variable of the code: it stands for the records that this method of a batch job finds (`objectsLocated`). */
  readonly locatedBy?: MethodInfo;
}

/**
 * Stands in the name of a variable of a class whose text a member gives (`Resolver.withOwnTexts`), between the name as
 * the code writes it and the number of the variable. No name of Apex holds it.
 */
const OF_CLASS = '\u0000';

/** A method or a constructor of a class or a trigger. */
interface MethodInfo {
  readonly key: ComponentKey;
  readonly owner: ClassInfo;
  /** Its name, folded, and `<init>` for a constructor. */
  readonly name: string;
  /** The name and the signature its key ends in, which a method that overrides it has too: `price(invoice__c)`. */
  readonly sub: string;
  readonly params: readonly Param[];
  readonly returns: TypeRef | undefined;
  readonly static: boolean;
  /** A class that extends its class can override it: it is virtual, abstract, an override or of an interface. */
  readonly open: boolean;
  /** A constructor that every exception has, which a call of refers to the class (`constructorsOf`). */
  readonly builtin?: boolean;
  /** Its modifiers and annotations, folded, as the reader gives them. */
  readonly modifiers: readonly string[];
  readonly annotations: readonly string[];
}

/** A member of a class or a trigger that has a body to read, with what holds it. */
interface MemberInfo {
  readonly part: ApexPart;
  /** The class or the trigger it stands in, or the class itself for a type. */
  readonly holder: ClassInfo;
}

// ---------------------------------------------------------------- types and values

type Type =
  /**
   * A record. `object` is `undefined` for `SObject` and where it is not known which object a record is of. `named` are
   * the texts that name the object then, as of a record that a call gives a method (decision record 0257).
   */
  | ({
      readonly k: 'record';
      readonly object: string | undefined;
      /** The relationship the record was reached through, where it leads to no known object. */
      readonly through?: Through;
      /**
       * Of a custom metadata type: the names of the records it can be, where the code names them, as
       * `Billing_Rule__mdt.getInstance('Invoice_Late_Fee')` does, and `null` for a record the code makes with `new`,
       * whose fields hold what the code puts in them (decision record 0092). Of a record a query gives: the records of
       * the snapshot that can meet the conditions of its `WHERE`, where they leave some out (decision record 0223).
       */
      readonly names?: readonly (string | null)[];
      /**
       * Beside `names`, which holds `null` alone: the code runs here for no record of the snapshot, as a condition on
       * the record says (`OF_NO_RECORD`, decision record 0255).
       */
      readonly isOfNone?: true;
      /**
       * Beside `names`: the conditions of the query that gives the record which compare a field with a parameter of the
       * method that is read, so that the call says which of the records it is (decision record 0230).
       */
      readonly asked?: readonly Asked[];
      /**
       * Beside `names`: the conditions under which it is the record of a name, in each way it can be, by the folded name
       * (decision record 0259). What a lookup of a record leads to, as `rule.Target__r`, hangs on which record that is,
       * and what a variable of a class holds on who gave it.
       */
      readonly from?: ReadonlyMap<string, readonly (readonly Condition[])[]>;
      /**
       * Where a variable of the object that the method is of holds it, whose calls say which records those are: the number
       * of the condition on what the variable holds (`numberHeld`), and the variable where the method is reported, whose
       * calls read the records of the objects that they are made on, which are all of them where `isAll` (decision
       * record 0263).
       */
      readonly ofHeld?: { readonly number: number; readonly variable?: number; readonly isAll?: boolean };
      /**
       * Where only a text names the object, as of the records of `Database.query('SELECT Id FROM Invoice__c')`: DML on
       * them writes the object `probable` at most, as the text reads it (issue 173, decision record 0157).
       */
      readonly ofText?: true;
      /**
       * Where the relationship it was reached through can lead to records of several objects: what is read of it is at
       * most `probable`, where `object` is the one the short lists take (`Relationship.guessed`, decision record 0187),
       * or `possible`, where each object that has the name is read (`ofEachEnd`, decision record 0260).
       */
      readonly guessed?: 'probable' | 'possible';
      /** The objects of the records that relationship can lead to, where they are known (decision record 0260). */
      readonly among?: readonly string[];
      /**
       * Beside `among`: those of them that have a field `Type`, where they have one. After any other it is the name of the
       * object of the record: `Owner.Type` of a case, and not `Who.Account.Type` of a task, since a lookup of a contact
       * leads to an account alone.
       */
      readonly typed?: readonly string[];
      /** Beside `among`: the names after a relationship that were not followed on each, which the next name joins. */
      readonly beyond?: { readonly through: Through; readonly names: readonly string[] };
      /**
       * What else the record can be, where one way of the code gives this one and another a record that a relationship to
       * several objects leads to: a name after it is read of each (decision record 0260).
       */
      readonly or?: readonly Type[];
      /** While a name is read of one of them (`Resolver.waysToRead`): the others, of which one can be meant. */
      readonly beside?: readonly RecordWay[];
    } & NamedObject)
  /** A list, a set or an iterable. `coll` says which of a list and a set it is, where the code says so. */
  | { readonly k: 'list'; readonly of: Type; readonly coll?: 'list' | 'set' }
  | { readonly k: 'map'; readonly key: Type; readonly value: Type }
  /** A value of a primitive type of Apex, by its folded name: `integer`, `string`, `object`. */
  | { readonly k: 'prim'; readonly name: string }
  /** A value of a class of the snapshot. */
  | { readonly k: 'instance'; readonly cls: ClassInfo }
  /** The class itself, as in `InvoiceConstants.AMOUNT`. */
  | { readonly k: 'static'; readonly cls: ClassInfo }
  /**
   * A class of the snapshot whose code is not read, such as a class of a managed package whose code is hidden, or a
   * value of one. A call refers to the class, and names the method it calls.
   */
  | { readonly k: 'opaque'; readonly target: Target }
  /** The name of an object in an expression, as in `Invoice__c.Amount__c` and `Billing_Settings__c.getInstance()`. */
  | { readonly k: 'object'; readonly name: Name }
  | { readonly k: 'ns'; readonly name: Namespace }
  /** The token of an object. `ofText` where only a text names the object, as in `getGlobalDescribe().get(name)`. */
  | ({ readonly k: 'objectToken'; readonly object: string | undefined; readonly ofText?: true } & NamedObject)
  /**
   * The token of a field (`described` false), or its describe (`described` true), which a method of Apex can take
   * apart from the token. `fields.Amount__c` of a describe of an object is either, as the code uses it, and says
   * neither.
   */
  | {
      readonly k: 'fieldToken';
      readonly object: string | undefined;
      readonly field: string | undefined;
      readonly described?: boolean;
      /** The name of the field in a text, where a text named it (`fields.getMap().get('Amount__c')`). */
      readonly text?: Name;
    }
  /** The describe of an object. `ofText` where only a text names the object. */
  | ({ readonly k: 'describe'; readonly object: string | undefined; readonly ofText?: true } & NamedObject)
  /** `fields` of a describe: the next name is a field of the object. */
  | ({ readonly k: 'fields'; readonly object: string | undefined } & NamedObject)
  /** The map of the fields of an object, by their names, which `getMap()` of `fields` gives. */
  | ({ readonly k: 'fieldMap'; readonly object: string | undefined } & NamedObject)
  /**
   * The map of the objects of the org, by their names, which `Schema.getGlobalDescribe()` gives, and one that a class
   * keeps of the tokens, the describes or the fields of objects by their names (decision record 0259).
   */
  | { readonly k: 'describes'; readonly gives: GivenByName }
  /** The map of the records of a custom metadata type by their names, which `getAll()` of the type gives. */
  | { readonly k: 'records'; readonly object: string }
  /** `fieldSets` of a describe: the next name is a field set of the object. */
  | { readonly k: 'fieldSets'; readonly object: string | undefined }
  /** The map of the field sets of an object, by their names, which `getMap()` of `fieldSets` gives. */
  | { readonly k: 'fieldSetMap'; readonly object: string | undefined }
  /**
   * A type of Salesforce or of a package that is no class of the snapshot, no object the analysis knows and no
   * primitive type (`Id`, `String`). Only an object can be written by DML or made with the values of its fields, so
   * what DML writes or such a `new` makes is an object of this name, as `PermissionSet`. Anything else of it gives
   * nothing, as any type of Salesforce.
   */
  | { readonly k: 'named'; readonly name: string }
  /**
   * What stands after a relationship that leads to no known object, as `Owner.Name` of `task.What.Owner.Name`: each
   * name joins the warning that the path was not followed, at the place of the relationship.
   */
  | { readonly k: 'beyond'; readonly through: Through; readonly names: readonly string[] }
  | { readonly k: 'other' };

/**
 * A condition of a query of a custom metadata type that compares a field with a parameter of the method that is read
 * (decision record 0230).
 */
interface Asked {
  readonly field: string;
  /** Whether the field is to hold the value (`=`) or not (`!=`, `<>`). */
  readonly holds: boolean;
  /** Whether the parameter is a `Boolean`, and no `String`. */
  readonly ofBoolean: boolean;
  /** The place of the parameter in the list of parameters. */
  readonly param: number;
  /** The parameter holds a list of which the record is one (`Condition.ofItem`). */
  readonly ofItem?: true;
}

/**
 * What an expression gives, where that is known (decision record 0230): the texts it can be, or `true` and `false` in
 * small letters where `ofBoolean`, or a parameter of the method that is read, as it is handed in.
 */
type Bound = { readonly ofBoolean: boolean } &
  /** With texts known in part as well (`Asking.shapes`), of a value that the field is to hold (decision record 0259). */
  (
    | { readonly values: readonly string[]; readonly shapes?: readonly Shape[] }
    /** The parameter is a list of the values, where `ofItem`. */
    | { readonly param: number; readonly ofItem?: true }
    /** The number of a variable of a class that keeps one text while its object is there (`isKeptAsMade`). */
    | { readonly variable: number }
  );

/** What the calls of a member give a parameter of a method (`Resolver.valuesGiven`, decision record 0230). */
interface GivenTo {
  /** The texts, or `true` and `false`, that the calls write or name by a constant. */
  readonly values: Set<string>;
  /** The parameters of the member that calls which it hands on as they are. */
  readonly params: Set<number>;
  /**
   * The records that such a parameter can hold where the call stands, as in a way of `if (rule.Is_Active__c)`, of one
   * that the member hands on only there (decision record 0266).
   */
  readonly among: Map<number, ReadonlySet<string>>;
  /** The variables of classes whose records of custom metadata the calls give (`HeldVar.id`, decision record 0259). */
  readonly variables: Set<number>;
  /** The forms of the texts of which a call gives a part that is known (`Shown`), by their keys. */
  readonly likes: Map<string, Like>;
  /** Whether a call gives something else. */
  unknown: boolean;
}

interface Through {
  readonly name: Name;
  readonly object: string;
  /** Where a text names the relationship: a path from it that is not followed is of a text (decision record 0093). */
  readonly ofText?: true;
  /** The objects it leads to are known, and what is not known is whether each has the name after it (record 0260). */
  readonly isKnown?: true;
}

/**
 * What gives the names of the text that is read their step of record 0012 (decision record 0093): `written` where the
 * text is one literal of the member, `built` where the member builds it or is handed it, and the characters of it that
 * metadata holds, by their place, whose names are `metadata`.
 */
interface TextRead {
  readonly step: 'written' | 'built';
  readonly held: ReadonlyMap<string, readonly string[]>;
}

const NO_TEXT_READ: TextRead = { step: 'built', held: new Map() };

type Namespace =
  'schema' | 'sobjecttype' | 'trigger' | 'database' | 'eventbus' | 'label' | 'page' | 'system' | 'search' | 'type';
const NAMESPACES: ReadonlySet<string> = new Set<Namespace>([
  'schema',
  // `SObjectType.Invoice__c` is `Schema.SObjectType.Invoice__c`: Apex finds a name of `Schema` without it.
  'sobjecttype',
  'trigger',
  'database',
  'eventbus',
  'label',
  'page',
  'system',
  'search',
  'type',
]);

interface Value {
  readonly type: Type;
  /** An object of a class of the snapshot that the member makes with `new` (decision record 0259). */
  readonly object?: ObjectReached;
  /**
   * The type the code declares, where `type` is the more exact type of the value it was given (`SObject one = new
   * Account()`, or a cast): an overload is chosen by it, as Apex chooses one.
   */
  readonly declared?: Type;
  /** The references a field token made, which `get` and `put` replace with a read and a write. */
  readonly made?: readonly string[];
  /**
   * A name of Salesforce that nothing checks, read as a field. Where the code uses it as a list, it is a child
   * relationship, whose object is not known.
   */
  readonly maybeChild?: { readonly object: string; readonly name: Name; readonly made: readonly string[] };
  /** The value is the names of the fields of an object, `fields.getMap().keySet()` (decision record 0266). */
  readonly namesOf?: Extract<Type, { k: 'fieldMap' }>;
  /** The texts the value can be, where it is a text and the code shows what of it (decision record 0090). */
  readonly texts?: Texts;
  /**
   * The value is a field of custom metadata that no file of the snapshot defines, whose texts the files of its records
   * give (decision record 0224): a text or an id, of no type known here.
   */
  readonly byRecords?: true;
  /**
   * The texts that name the object of an id, or of the records that `JSON.serialize` makes a text of (decision record
   * 0257).
   */
  readonly objects?: Texts;
  /** The texts of the items of a list that the code writes out, as `new List<String>{ 'Invoice__c' }`. */
  readonly items?: readonly (Texts | undefined)[];
  /**
   * The items of a list or a set of texts, where the resolver follows them (decision record 0180): one text for each
   * way the list can be, with its items one after the other (`appended` of `apex-texts.ts`).
   */
  readonly list?: Texts;
  /**
   * Of a map of texts to lists of texts that the code writes out, or makes with `new` and nothing: the items of the
   * list of each key (decision record 0217).
   */
  readonly pairs?: ReadonlyMap<string, Texts>;
  /** Of a map that is a parameter of the method that is read: the list of each key as the call gives it (record 0231). */
  readonly start?: (key: string) => Text;
  /** A map whose lists the member follows (decision record 0217). */
  readonly map?: FollowedMap;
  /**
   * What `get` of a map whose lists are followed gives: the list of each key the key can be, under the conditions under
   * which it is that key, or `null` where a key is not known (decision record 0217).
   */
  readonly inMap?: {
    readonly of: FollowedMap;
    readonly lists: readonly InMap[] | null;
  };
  /** The variable of a class this is, where only the code of its class fills it (decision record 0235). */
  readonly held?: HeldVar;
  /** The variable of a class, of the object the code is of or of the class, that the value is read from or written to. */
  readonly kept?: VarInfo;
  /** Of a variable of another object, what the code reaches that object through. */
  readonly reached?: ObjectReached;
  /** The number of the variable that holds this one record of custom metadata (`Local.subject`). */
  readonly subject?: number;
  /** What `get` of a map that such a variable holds gives: the list of the key, of which the texts are given. */
  readonly inHeld?: { readonly of: HeldVar; readonly key: Texts };
  /**
   * Where the value comes from `Security.stripInaccessible`, as a decision or as the records `getRecords()` of it
   * gives: where the call stands, and the type of access it strips for, folded (decision record 0130).
   */
  readonly stripped?: Stripped;
}

/** A key that a text can be, and the conditions under which it is that key. */
interface KeyWay {
  readonly key: string;
  /** The text that is the key, where the code makes it. */
  readonly text?: Text;
  readonly under: readonly Condition[];
  /** The key of one round of a loop (`isOfRound`), so what the map holds of it is of that round. */
  readonly round?: true;
}

/** The list of one key of a map whose lists are followed, and the conditions under which `get` gives it. */
interface InMap {
  readonly local: Local;
  readonly under: readonly Condition[];
}

interface Stripped {
  readonly at: Pos;
  readonly access: string;
  /** The type of the records the call was handed, which `getRecords()` gives back stripped. */
  readonly records: Type;
}

/** A check of the access of the user to an object, by its folded name, and the mode it gives what follows it. */
interface CheckOf {
  readonly object: string;
  readonly mode: StatementMode;
}

/**
 * How a query, a search or a DML statement runs, where the code says so (decision record 0130): with the access of
 * the user, after a check of it on the object, or in system mode as the code asks. `mark` is where that is said, in
 * `file`.
 */
interface StatementMode {
  readonly runs: 'user' | 'checked' | 'system';
  readonly how:
    'user-mode' | 'access-level' | 'security-enforced' | 'strip-inaccessible' | 'as-user' | 'check' | 'system-mode';
  readonly mark: Pos;
  readonly file: string;
}

/** The modes a query, a DML statement or `AccessLevel` names, by the folded word. */
const MODE_WORDS: ReadonlyMap<string, Pick<StatementMode, 'runs' | 'how'>> = new Map([
  ['user_mode', { runs: 'user', how: 'user-mode' }],
  ['security_enforced', { runs: 'user', how: 'security-enforced' }],
  ['system_mode', { runs: 'system', how: 'system-mode' }],
  ['user', { runs: 'user', how: 'as-user' }],
  ['system', { runs: 'system', how: 'system-mode' }],
]);

/** The methods of the describe of an object that check the access of the user to it (decision record 0130). */
const CHECKS: ReadonlySet<string> = new Set(['isaccessible', 'iscreateable', 'isupdateable', 'isdeletable']);

/** The type of access `stripInaccessible` must strip for, for the records a DML operation writes to count. */
const STRIPPED_FOR: ReadonlyMap<string, string> = new Map([
  ['insert', 'creatable'],
  ['update', 'updatable'],
  ['upsert', 'upsertable'],
]);

/** The kinds of name of a query, a search and a DML statement, whose references take its mode. */
const OF_STATEMENTS: ReadonlySet<string> = new Set(['soql', 'sosl', 'dml', 'text']);

/**
 * The texts that name the object of a token, a describe or a record, where they are not one name that is known, as a
 * parameter of a method, or where the code can give it more than one object: a field that a text names of it is one of
 * each object that can go with that text (decision records 0238 and 0257). Everything but a field, a relationship and
 * DML asks for `object`.
 */
interface NamedObject {
  readonly named?: Texts;
}

/** The maps of what Salesforce knows by name, which a variable of a type `Map` holds as they are. */
const MAPS_OF_NAMES: ReadonlySet<Type['k']> = new Set(['fieldMap', 'describes', 'records', 'fieldSetMap']);

const OTHER: Type = { k: 'other' };
const VALUE: Value = { type: OTHER };
const prim = (name: string): Type => ({ k: 'prim', name });
const BOOLEAN = prim('boolean');
const isBoolean = (type: Type): boolean => type.k === 'prim' && type.name === 'boolean';

/** `null`, which fits every type. */
const NULL = prim('null');
const isNull = (type: Type): boolean => type.k === 'prim' && type.name === 'null';
/** A type that says something of a value: neither `null` nor what is not known. */
const says = (type: Type): boolean => type.k !== 'other' && !isNull(type);

/** `ofText` of a type that only a text names the object of, to give on to a type made from it (decision record 0157). */
const byText = (type: { readonly ofText?: true }): { readonly ofText?: true } =>
  type.ofText === true ? { ofText: true } : {};

/** What names the object of a token or a describe, to give on to what is made from it (decision record 0238). */
const byName = ({ named }: NamedObject): NamedObject => (named === undefined ? {} : { named });

/** The types of what the describe of an object leads to, of which a text can name the object. */
type OfObject = Extract<Type, NamedObject & { readonly k: 'objectToken' | 'describe' | 'fields' | 'fieldMap' }>;
const isOfObject = (type: Type): type is OfObject =>
  type.k === 'objectToken' || type.k === 'describe' || type.k === 'fields' || type.k === 'fieldMap';

/** Each text that names the object of a token, a describe or a record: also one name that is known, and what is not. */
const namesOfObject = ({
  object,
  named,
  ofText,
}: NamedObject & { readonly object: string | undefined; readonly ofText?: true }): Texts => {
  if (named !== undefined) return named;
  if (object === undefined) return [holeText(undefined, 'text')];
  // Metadata can hold the names of many objects, of which a query is made for each: they are of one form.
  return [ofText === true ? [{ k: 'chars', text: object, at: undefined, held: true }] : typeName(object)];
};

/** The text of the name of an object that the code writes as a type. */
const typeName = (text: string): Text => [{ k: 'chars', text, at: undefined, ofType: true }];

/** A row of a query with an aggregate function, or that groups its rows. */
const ROW_OF_AGGREGATES: Type = { k: 'named', name: 'AggregateResult' };
const isRowOfAggregates = (type: Type): boolean =>
  type.k === 'named' && foldName(unsystem(type.name)) === 'aggregateresult';

/** What `clone` and `deepClone` of a value give: another of its type, which chooses an overload as the value does. */
const copyOf = ({ type, declared }: Value): Value => ({ type, ...(declared === undefined ? {} : { declared }) });

/** Whether a text holds `null`, which names nothing. */
const isNone = (text: Text): boolean => {
  const one = nameIn(text);
  return 'unknown' in one && one.none === true;
};

/** What a type says the object of: a record, a token or a describe, also in a list or as the value of a map. */
type HoldsObject = RecordType | OfObject | Extract<Type, { k: 'named' }>;
function holderIn(type: Type): HoldsObject | undefined {
  if (type.k === 'list') return holderIn(type.of);
  if (type.k === 'map') return holderIn(type.value);
  return type.k === 'record' || type.k === 'named' || isOfObject(type) ? type : undefined;
}

/**
 * Whether a type is of records, tokens or describes, also in a list or a map, of an object that it does not say, as
 * `List<SObject>` and `Schema.SObjectType` (decision record 0257).
 */
function isOfAnyObject(type: Type): boolean {
  const of = holderIn(type);
  if (of?.k === 'record') return of.object === undefined && of.through === undefined;
  return (of?.k === 'objectToken' || of?.k === 'describe') && of.object === undefined;
}

/** A type of any object (`isOfAnyObject`), of the objects that the texts name: of one that is known, that object. */
function ofObjects(type: Type, named: Texts): Type {
  switch (type.k) {
    case 'list':
      return { ...type, of: ofObjects(type.of, named) };
    case 'map':
      return { ...type, value: ofObjects(type.value, named) };
    case 'record':
    case 'objectToken':
    case 'describe':
    case 'fieldMap': {
      const [only] = named;
      const name = only !== undefined && named.length === 1 ? nameIn(only) : undefined;
      const object =
        name !== undefined && 'name' in name && conditionsOf(only ?? []).length === 0 ? name.name.text : undefined;
      // What else the type says of a record of that object, as that only a text names it, stays.
      if (object !== undefined && type.object !== undefined && foldName(object) === foldName(type.object)) return type;
      if (object === undefined)
        return type.k === 'record' ? { k: 'record', object, named } : { k: type.k, object, named };
      // A name that no code writes as a type is one that only a text names (decision record 0157).
      const written = only?.every((piece) => piece.k === 'chars' && piece.ofType === true) === true;
      const marks = written ? {} : { ofText: true as const };
      return type.k === 'record' ? { k: 'record', object, ...marks } : { k: type.k, object, ...marks };
    }
    default:
      return type;
  }
}

/** A type whose object is known only under `conditions`, as what one way of a conditional gives (`NamedObject`). */
const namedUnder = (type: Type, conditions: readonly Condition[]): Type =>
  isOfObject(type) && conditions.length > 0 ? { ...type, named: under(namesOfObject(type), conditions) } : type;

/** Whether two records are of objects that the code says, and not of the same one (decision record 0257). */
const differInObject = (a: RecordType, b: RecordType): boolean => {
  if (a.names !== undefined || b.names !== undefined) return false;
  const say = (one: RecordType): boolean => one.object !== undefined || one.named !== undefined;
  if (!say(a) || !say(b)) return false;
  return a.named !== undefined || b.named !== undefined || foldName(a.object ?? '') !== foldName(b.object ?? '');
};

/** Whether only a text names the object of a record, a list of records, a token or a describe (decision record 0157). */
const textOnly = (type: Type): boolean =>
  type.k === 'list'
    ? textOnly(type.of)
    : (type.k === 'record' || type.k === 'objectToken' || type.k === 'describe') && type.ofText === true;

/** A type with the mark `ofText` given to, or taken from, a record of a known object, its list, its token or describe. */
function textMarked(type: Type, on: boolean): Type {
  if (type.k === 'list') return { ...type, of: textMarked(type.of, on) };
  if (type.k !== 'record' && type.k !== 'objectToken' && type.k !== 'describe') return type;
  if (type.object === undefined) return type;
  if (on) return { ...type, ofText: true };
  const { ofText, ...rest } = type;
  return ofText === undefined ? type : rest;
}

/** The type of a literal: a number, `true` and `false`, `null`, and a text of several lines. */
function literalType(text: string): Type {
  const folded = foldName(text);
  if (folded === 'null') return NULL;
  if (folded === 'true' || folded === 'false') return BOOLEAN;
  if (/^\d+$/.test(folded)) return prim('integer');
  if (/^\d+l$/.test(folded)) return prim('long');
  if (/^(?:\d+\.?\d*|\.\d+)(?:e[+-]?\d+)?d$/.test(folded)) return prim('double');
  if (/^(?:\d+\.\d*|\.\d+)(?:e[+-]?\d+)?$/.test(folded)) return prim('decimal');
  return text.startsWith("'") ? prim('string') : OTHER;
}

/** The uses of a text at one place that keep the conditions that say whether a parameter is `null` (`Resolver.keep`). */
const MOST_USES = 16;
/**
 * To how many objects a relationship can lead for a name after it to be read on each (decision record 0260). `Owner` leads
 * to 2, `Folder` to 3, and `What` of a task to every object with activities: a field `Name` of each says nothing.
 */
const MOST_AMONG = 10;

/** The numbers of Apex, from the narrowest: an operation on two numbers gives the wider of them. */
const NUMBERS: readonly string[] = ['integer', 'long', 'double', 'decimal'];

/**
 * The primitive types a value of one is given to without a cast, as an argument. An `Id` is a text. A text is
 * turned into an `Id` where it is one, which only the run can tell, so whether it fits is not known.
 */
const WIDER: ReadonlyMap<string, ReadonlySet<string>> = new Map([
  ['integer', new Set(['long', 'double', 'decimal'])],
  ['long', new Set(['double', 'decimal'])],
  ['double', new Set(['decimal'])],
  ['decimal', new Set(['double'])],
  ['id', new Set(['string'])],
  ['date', new Set(['datetime'])],
]);

/** The constructors every exception has, by the types of their parameters. */
const EXCEPTION_CONSTRUCTORS: readonly (readonly string[])[] = [[], ['String'], ['Exception'], ['String', 'Exception']];

/**
 * The methods of Salesforce that every value has, and those of every exception, folded: a call of one of them on a
 * value of a class of the snapshot that does not declare it runs it (decision record 0152).
 */
const OF_EVERY_VALUE: ReadonlySet<string> = new Set(['clone', 'equals', 'hashcode', 'tostring']);
const OF_EVERY_EXCEPTION: ReadonlySet<string> = new Set([
  'getcause',
  'getdmlfieldnames',
  'getdmlfields',
  'getdmlid',
  'getdmlindex',
  'getdmlmessage',
  'getdmlstatuscode',
  'getdmltype',
  'getlinenumber',
  'getmessage',
  'getnumdml',
  'getstacktracestring',
  'gettypename',
  'initcause',
  'setmessage',
]);

/** The type of the first parameter of the methods of a batch job, folded. */
const BATCH_CONTEXT = 'database.batchablecontext';
/** The types of what Salesforce gives a method of a job or of an installation that it runs. */
const CONTEXT_OF_SALESFORCE =
  /^(?:(?:database|system)\.)?(?:batchable|queueable|schedulable|finalizer|(?:un)?install)context$/i;

/** The type of what Salesforce gives the constructor of an extension of a page. */
const CONTROLLER_OF_A_PAGE = /^(?:apexpages\.)?standard(?:set)?controller$/i;

/** The type of a request whose address can go through a named credential, by its folded name, without `System`. */
const REQUEST = 'httprequest';

/** The methods of `String` that give a text, beside `valueOf`, which every primitive type has. */
const TEXT_METHODS: ReadonlySet<string> = new Set(['escapesinglequotes', 'format', 'join']);
/** The methods of `URL` that give a `URL`, folded. */
const URLS: ReadonlySet<string> = new Set(['getcurrentrequesturl', 'getorgdomainurl', 'getsalesforcebaseurl']);
/** Whether an expression is the class `URL` of Salesforce, `URL` or `System.URL`, where no other class hides it. */
const isUrlClass = (expr: Expr): boolean =>
  (expr.kind === 'name' ||
    (expr.kind === 'dot' && expr.target.kind === 'name' && foldName(expr.target.name.text) === 'system')) &&
  foldName(expr.name.text) === 'url';

/**
 * The methods of a text that give the text changed in a way that keeps its names (`Resolver.ofText`). Of the types of
 * Salesforce only a text has a method of one of these names.
 */
const KEEPS_NAMES: ReadonlySet<string> = new Set(['tolowercase', 'touppercase', 'trim', 'removeend', 'removestart']);

/** The most texts of a query or a search that are kept as they were read, and how many characters they have at most. */
const MOST_PARSED = 4096;
const MOST_PARSED_CHARS = 33_554_432;
/** The most texts that are known to be no query, each by what `shortOf` makes of it. */
const MOST_NO_QUERIES = 262_144;
/** What tells a text of thousands of characters from every other one, in few. */
const shortOf = (chars: string): string => createHash('sha1').update(chars).digest('base64');

/** The kinds of type that hold no list and no map, but for `Object` (`isObjectType`). */
const TAKES_NO_LIST: ReadonlySet<Type['k']> = new Set([
  ...(['prim', 'record', 'instance', 'named', 'fieldToken', 'objectToken', 'describe'] as const),
]);

/** Whether a type is `Object`, which every value is of. */
function isObjectType(type: Type): boolean {
  return type.k === 'prim' && type.name === 'object';
}

/** The operators that give a Boolean. */
const COMPARISONS: ReadonlySet<string> = new Set(['==', '!=', '===', '!==', '<', '>', '<=', '>=', '&&', '||']);

/** Whether a statement holds a `return` or a `break` or `continue` of a loop around it, and a `throw` it does not take. */
interface WaysOut {
  readonly jumps: boolean;
  readonly throws: boolean;
}

/** How a statement can leave the code around it. A loop keeps its own `break` and `continue`, a `catch` a `throw`. */
function leavesBy(stmt: Stmt | undefined): WaysOut {
  if (stmt === undefined) return { jumps: false, throws: false };
  const either = (inner: readonly (Stmt | undefined)[]): WaysOut => {
    const all = inner.map(leavesBy);
    return { jumps: all.some((one) => one.jumps), throws: all.some((one) => one.throws) };
  };
  switch (stmt.kind) {
    case 'return':
    case 'break':
    case 'continue':
      return { jumps: true, throws: false };
    case 'throw':
      return { jumps: false, throws: true };
    case 'block':
      return either(stmt.stmts);
    case 'if':
      return either([stmt.then, stmt.else]);
    case 'for':
    case 'foreach':
    case 'while': {
      // Only a `return` leaves the loop and the code around it.
      let returns = false;
      eachStmt(stmt.body, ({ kind }) => {
        if (kind === 'return') returns = true;
      });
      return { jumps: returns, throws: leavesBy(stmt.body).throws };
    }
    case 'try': {
      const block = leavesBy(stmt.block);
      const after = either([...stmt.catches.map((clause) => clause.block), stmt.finally]);
      return {
        jumps: block.jumps || after.jumps,
        throws: (block.throws && stmt.catches.length === 0) || after.throws,
      };
    }
    case 'switch':
      return either(stmt.whens.map((when) => when.block));
    case 'runas':
      return leavesBy(stmt.block);
    default:
      return { jumps: false, throws: false };
  }
}

/** The arm of a condition that runs nothing, as the one beside what stands after `&&` (`Resolver.eitherArm`). */
const NOTHING_RUNS = (): undefined => undefined;

/**
 * How the value of an argument fits a parameter: as it is, as a wider type, not at all, or not known, where the type
 * of either is not known here.
 */
type Fit = 'exact' | 'wider' | 'unknown' | 'no';
const FITS: readonly Fit[] = ['exact', 'wider', 'unknown', 'no'];
const worst = (fits: readonly Fit[]): Fit =>
  fits.reduce<Fit>((one, other) => (FITS.indexOf(other) > FITS.indexOf(one) ? other : one), 'exact');

type Access = 'read' | 'write' | 'both';

/**
 * The methods of a list that show that a value is a list: the child relationship of a record is one. A value of a
 * field has none of them, also a text, which has `contains`, `indexOf` and `remove` and so is told by these alone.
 * A record has `clear` and `get` too: `get` with a text or a token is the method of a record (`Resolver.invoke`).
 */
const LIST_METHODS: ReadonlySet<string> = new Set([
  'add',
  'addall',
  'deepclone',
  'get',
  'isempty',
  'iterator',
  'set',
  'size',
  'sort',
]);

/**
 * The primitive types of Apex, which are never objects: `Database.delete(ids)` with a list of `Id` deletes records of
 * an object that nothing says.
 */
const PRIMITIVES: ReadonlySet<string> = new Set([
  'blob',
  'boolean',
  'date',
  'datetime',
  'decimal',
  'double',
  'id',
  'integer',
  'long',
  'object',
  'string',
  'time',
]);

/** The methods of a list, a set or a map whose first argument is a list, a set or a map as well. */
const OF_LISTS: ReadonlySet<string> = new Set(['addall', 'containsall', 'putall', 'removeall', 'retainall']);

/** The methods of `Database` that write records, with what they do. */
const DATABASE_DML: ReadonlyMap<string, string> = new Map(
  ['insert', 'update', 'upsert', 'delete', 'undelete', 'merge'].flatMap((op) => [
    [op, op],
    [`${op}immediate`, op],
    [`${op}async`, op],
  ]),
);

/** The methods of `Database` that run a query, whose records are of no object known here. */
const DATABASE_QUERIES: ReadonlySet<string> = new Set(['query', 'querywithbinds', 'getcursor', 'getcursorwithbinds']);

/**
 * The methods of `Database` that are given the text of a query, with whether what the query binds is a variable of
 * the code (`true`), or a key of the map the method is given beside it.
 */
const TEXT_QUERIES: ReadonlyMap<string, boolean> = new Map(
  ['query', 'countquery', 'getquerylocator', 'getcursor', 'getpaginationcursor'].flatMap((method) => [
    [method, true],
    [`${method}withbinds`, false],
  ]),
);

/** The methods of a record that name a relationship in a text. */
const RELATIONSHIP_METHODS: ReadonlySet<string> = new Set(['getsobject', 'getsobjects', 'putsobject']);

/** The methods of a custom setting and of a custom metadata type that give a record, and one that gives a map. */
const RECORD_METHODS: ReadonlySet<string> = new Set(['getinstance', 'getorgdefaults', 'getvalues']);

const wordsOf = (name: string): string[] => name.replace(/\s+/g, '').split('.');

/** The namespace of the package of the class or trigger a class is part of, folded, or `undefined` for the org's own. */
function namespaceOfUnit(cls: ClassInfo): string | undefined {
  const prefix = plainNamespaceOf(nameOfKey(cls.unit.key));
  return prefix === null ? undefined : foldName(prefix);
}

/** A dotted name without the namespace `System` in front. */
function unsystem(name: string): string {
  const words = wordsOf(name);
  return (foldName(words[0] ?? '') === 'system' && words.length > 1 ? words.slice(1) : words).join('.');
}

const pathOf = (subs: ApexPart['subs']): string => subs.map((sub) => `${sub.kind}:${foldName(sub.name)}`).join('/');

/** The methods of a text, a list or a map that look at it, or change it, and give nothing of what it holds. */
const LOOKS: ReadonlySet<string> = new Set([
  'add',
  'addall',
  'clear',
  'contains',
  'containskey',
  'endswith',
  'equals',
  'equalsignorecase',
  'isempty',
  'length',
  'put',
  'size',
  'startswith',
]);

/** The methods of `String` that do so with the text they are handed. */
const LOOKS_AT: ReadonlySet<string> = new Set(['isblank', 'isempty', 'isnotblank', 'isnotempty']);

/** What the code of a loop does with the variables whose texts and lists are followed (decision record 0232). */
interface InLoop {
  /**
   * The variables whose value it uses, by folded name: not those it only compares, looks at, adds to or gives a value.
   */
  readonly used: ReadonlySet<string>;
  /** Those it gives a value and adds to: a round adds to what an earlier one gave. */
  readonly regiven: ReadonlySet<string>;
  /** Those it uses, adds to or gives a value. */
  readonly followed: ReadonlySet<string>;
  /** The assignments that put something to the text the variable holds, also through other variables. */
  readonly adds: ReadonlySet<Expr>;
  /**
   * The names that stand for that text. Where the assignment puts it as it is beside others, by `+` or as an item of
   * `String.format`, as `text = text + part` does, and the name is the one of its variable, `OWN` can stand for it
   * (`true`). It cannot where the text is changed too, by `trim` or as the pattern of `String.format`. A text that comes
   * round only changed is none of them: a round gives the variable another text then (decision record 0237).
   */
  readonly own: ReadonlyMap<Expr, boolean>;
}

const folded = (expr: Expr | undefined): string | undefined =>
  expr?.kind === 'name' ? foldName(expr.name.text) : undefined;

/** A name of which an expression makes a text. */
interface PartOfText {
  readonly name: Expr;
  /** The text stands there as it is, beside others or alone (`InLoop.own`). */
  readonly plain: boolean;
  /** Something is put to the text, and it is not only changed, as by `trim`. */
  readonly puts: boolean;
}

/** The names of which an expression makes a text without a method of the snapshot. */
function partsOfText(expr: Expr | undefined, plain = true, puts = false): PartOfText[] {
  switch (expr?.kind) {
    case 'name':
      return [{ name: expr, plain, puts }];
    case 'ternary':
      return [...partsOfText(expr.then, plain, puts), ...partsOfText(expr.else, plain, puts)];
    case 'binary':
      if (expr.op.trim() !== '+') return [];
      return [...partsOfText(expr.left, plain, true), ...partsOfText(expr.right, plain, true)];
    case 'cast':
      return partsOfText(expr.expr, plain, puts);
    case 'collection':
      return expr.elements.flatMap((element) => partsOfText(element, plain, puts));
    case 'call': {
      const method = foldName(expr.name.text);
      if (folded(expr.target) !== 'string') return partsOfText(expr.target, false, puts);
      // `String.escapeSingleQuotes(text)` only changes the text it is handed.
      const more = puts || expr.args.length > 1;
      return expr.args.flatMap((arg, index) => partsOfText(arg, plain && method === 'format' && index > 0, more));
    }
    default:
      return [];
  }
}

/** Whether an expression puts nothing to the value of a variable: it is one as it stands, or holds none. */
function isCopy(expr: Expr): boolean {
  if (expr.kind === 'ternary') return isCopy(expr.then) && isCopy(expr.else);
  if (expr.kind === 'cast') return isCopy(expr.expr);
  return expr.kind === 'name' || partsOfText(expr).length === 0;
}

/** Whether an expression can be a text that none of the names in `own` stands in, on some way of a condition. */
function canBeAnew(expr: Expr, own: { has(name: Expr): boolean }): boolean {
  if (expr.kind === 'ternary') return canBeAnew(expr.then, own) || canBeAnew(expr.else, own);
  if (expr.kind === 'binary') return canBeAnew(expr.left, own) && canBeAnew(expr.right, own);
  if (expr.kind === 'cast') return canBeAnew(expr.expr, own);
  return !partsOfText(expr).some(({ name }) => own.has(name));
}

const IN_LOOPS = new WeakMap<object, InLoop>();

/** What the code of a loop does. `bodies` are its parts, which are of no other loop. */
function inLoop(bodies: readonly (Stmt | Expr | undefined)[]): InLoop {
  const key = bodies.find((body) => body !== undefined);
  const known = key === undefined ? undefined : IN_LOOPS.get(key);
  if (known !== undefined) return known;
  /** What each assignment makes its variable of, and what a variable that the loop declares starts with. */
  const makes: {
    readonly to: string;
    readonly by: Expr;
    readonly of: ReturnType<typeof partsOfText>;
    readonly copy: boolean;
    readonly adds: boolean;
  }[] = [];
  /** The variables that the loop declares. */
  const declared = new Set<string>();
  const into = new Map<string, Set<string>>();
  const make = (to: string, by: Expr, right: Expr, adds: boolean): void => {
    const of = partsOfText(right);
    makes.push({ to, by, of, copy: !adds && isCopy(right), adds });
    if (adds) into.set(to, (into.get(to) ?? new Set()).add(to));
    for (const { name } of of) {
      const from = folded(name) ?? '';
      into.set(from, (into.get(from) ?? new Set()).add(to));
    }
  };
  for (const body of bodies) {
    eachStmt(body, (stmt) => {
      if (stmt.kind !== 'local') return;
      for (const { name, init } of stmt.vars) {
        declared.add(foldName(name.text));
        if (init !== undefined) make(foldName(name.text), init, init, false);
      }
    });
    eachExprAndBind(body, (expr) => {
      const left = expr.kind === 'assign' ? folded(expr.left) : undefined;
      if (expr.kind === 'assign' && left !== undefined) make(left, expr, expr.right, expr.op.trim() !== '=');
    });
  }
  /** The variables whose text a variable goes into, however many statements are between them. */
  const reached = new Map<string, ReadonlySet<string>>();
  const from = (name: string): ReadonlySet<string> => {
    const known = reached.get(name);
    if (known !== undefined) return known;
    const all = new Set(into.get(name));
    // A set gives what is added to it while it is read.
    for (const one of all) for (const to of into.get(one) ?? []) all.add(to);
    reached.set(name, all);
    return all;
  };
  /**
   * Whether nothing is put to the text of a variable on any way on which it comes round to the variable again. Then a
   * round gives the variable another text, which the next one changes again (decision record 0237).
   */
  const isOnlyChanged = (to: string, source: string): boolean => {
    // Every variable that the text of `to` comes to, and whose own text comes to `source`, is on a way round.
    const isRound = (one: string): boolean => from(to).has(one) && from(one).has(source);
    // What `+=` puts something to is what the variable holds, which no name in what is put stands for.
    return !makes.some(
      (one) => isRound(one.to) && (one.adds || one.of.some(({ name, puts }) => puts && isRound(folded(name) ?? ''))),
    );
  };
  const own = new Map<Expr, boolean>();
  const adds = new Set<Expr>();
  for (const { to, by, of } of makes) {
    if (by.kind === 'assign' && by.op.trim() !== '=') adds.add(by);
    for (const { name, plain } of of) {
      const source = folded(name) ?? '';
      // The text of the variable goes round to this name again.
      if (!from(to).has(source) || isOnlyChanged(to, source)) continue;
      own.set(name, plain && source === to);
      if (by.kind === 'assign') adds.add(by);
    }
  }
  const used = new Set<string>();
  const added = new Set<string>();
  const given = new Set<string>();
  const aside = new Set<Expr>(own.keys());
  for (const body of bodies) {
    eachExprAndBind(body, (expr) => {
      const name = folded(expr);
      if (name !== undefined) {
        if (!aside.has(expr)) used.add(name);
        return;
      }
      if (expr.kind === 'binary' && /^(?:[<>]=?|[=!]==?|<>)$/.test(expr.op.trim()))
        aside.add(expr.left).add(expr.right);
      // A number that the loop counts, and the place of an item, are in no text.
      if (expr.kind === 'unary') aside.add(expr.operand);
      if (expr.kind === 'index') aside.add(expr.index);
      if (expr.kind === 'assign') {
        aside.add(expr.left);
        const left = folded(expr.left);
        if (left !== undefined) given.add(left);
      }
      if (expr.kind !== 'call' || expr.target === undefined) return;
      const method = foldName(expr.name.text);
      if (LOOKS.has(method)) {
        // `lists.get(key).add(name)` only adds to a list of the map.
        const { target } = expr;
        const ofMap = target.kind === 'call' && foldName(target.name.text) === 'get' ? target.target : undefined;
        aside.add(target);
        if (ofMap !== undefined) aside.add(ofMap);
        const on = folded(ofMap ?? target);
        if (on !== undefined && method.startsWith('add')) added.add(on);
        if (on !== undefined && method === 'put') given.add(on);
      }
      if (folded(expr.target) === 'string' && LOOKS_AT.has(method)) for (const arg of expr.args) aside.add(arg);
    });
  }
  /** The variables that the code after the loop can use and that a variable goes into in the round that declares it. */
  const outer = (name: string): ReadonlySet<string> => {
    const all = new Set([name]);
    // A set gives what is added to it while it is read.
    for (const one of all) if (declared.has(one)) for (const to of into.get(one) ?? []) all.add(to);
    return new Set([...all].filter((one) => !declared.has(one)));
  };
  // A variable that the loop uses, or that the code after the loop can use, is given what earlier rounds added to the
  // variable whose text it is given: so the loop uses that one, unless each round makes it anew.
  for (let changed = true; changed;) {
    changed = false;
    for (const { to, by, of, copy } of makes) {
      for (const { name } of of) {
        const source = folded(name) ?? '';
        const goesOn = used.has(to) || (!declared.has(source) && [...outer(to)].some((one) => one !== source));
        if (source === to || !goesOn || !own.delete(name)) continue;
        used.add(source);
        changed = true;
      }
      if (copy && !of.some(({ name }) => own.has(name))) adds.delete(by);
    }
  }
  const regiven = new Set([...given].filter((name) => added.has(name)));
  const gives = new Set(
    makes.flatMap(({ to, by }) =>
      by.kind === 'assign' && by.op.trim() === '=' && canBeAnew(by.right, own) ? [to] : [],
    ),
  );
  for (const { to, by } of makes) if (by.kind === 'assign' && adds.has(by) && gives.has(to)) regiven.add(to);
  const does = { used, regiven, followed: new Set([...used, ...given, ...added]), own, adds };
  if (key !== undefined) IN_LOOPS.set(key, does);
  return does;
}

/**
 * The variables, by folded name, whose value the code of a loop makes of the value of one of `names`, however many
 * statements are between them.
 */
function madeOf(bodies: readonly (Stmt | Expr | undefined)[], names: ReadonlySet<string>): Set<string> {
  const into = new Map<string, Set<string>>();
  const flows = (from: readonly (Expr | undefined)[], to: string | undefined): void => {
    if (to === undefined) return;
    for (const one of from) {
      eachExprAndBind(one, (part) => {
        const name = folded(part);
        if (name !== undefined) into.set(name, (into.get(name) ?? new Set()).add(to));
      });
    }
  };
  /** The variable that a call is made on, also on what another call on it gives. */
  const root = (expr: Expr | undefined): string | undefined =>
    expr?.kind === 'call' ? root(expr.target) : folded(expr);
  const walk = (stmt: Stmt | undefined): void => {
    if (stmt?.kind === 'local') for (const one of stmt.vars) flows([one.init], foldName(one.name.text));
    if (stmt?.kind === 'foreach') flows([stmt.iterable], foldName(stmt.name.text));
  };
  for (const body of bodies) {
    eachStmt(body, walk);
    eachExprAndBind(body, (expr) => {
      if (expr.kind === 'assign') flows([expr.right], folded(expr.left));
      if (expr.kind !== 'call') return;
      flows(expr.args, root(expr.target));
      // A method can add to a list or a map that it is handed what another argument holds.
      for (const arg of expr.args) flows(expr.args, folded(arg));
    });
  }
  const all = new Set(names);
  // A set gives what is added to it while it is read.
  for (const name of all) for (const to of into.get(name) ?? []) all.add(to);
  return all;
}

/** The methods of a map that change it. */
const CHANGES_A_MAP: ReadonlySet<string> = new Set(['clear', 'put', 'putall', 'remove']);

/**
 * The maps a body changes, by folded name: with a method of the map, with `add` on one of its lists, or by a call that
 * adds to a map it is handed (decision record 0231).
 */
function mapsChanged(bodies: readonly (Stmt | Expr | undefined)[], handed: HandedOn | undefined): Set<string> {
  const changed = new Set<string>();
  const holder = (expr: Expr | undefined): string | undefined =>
    expr?.kind === 'name' || expr?.kind === 'dot' ? foldName(expr.name.text) : undefined;
  for (const body of bodies) {
    eachExpr(body, (expr) => {
      if (expr.kind !== 'call') return;
      const method = foldName(expr.name.text);
      const map = holder(expr.target);
      if (map !== undefined && CHANGES_A_MAP.has(method)) changed.add(map);
      expr.args.forEach((arg, index) => {
        if (arg.kind === 'name' && handed?.(expr, index, () => undefined) === 'fills')
          changed.add(foldName(arg.name.text));
      });
      const { target } = expr;
      if (target?.kind !== 'call' || foldName(target.name.text) !== 'get' || READS_A_LIST.has(method)) return;
      const ofMap = holder(target.target);
      if (ofMap !== undefined) changed.add(ofMap);
    });
  }
  return changed;
}

/** The words of a text that can name something, outside quotes, each with its place (decision record 0232). */
function namesIn(put: Composed): { readonly word: string; readonly at: Pos | undefined }[] {
  const names: { readonly word: string; readonly at: Pos | undefined }[] = [];
  const bare = put.source.replace(/'(?:[^'\\]|\\.)*'?/g, (quoted) => ' '.repeat(quoted.length));
  for (const match of bare.matchAll(/[A-Za-z_]\w*/g)) {
    const [word] = match;
    const end = match.index + word.length;
    if (QUERY_WORDS.has(word.toLowerCase())) continue;
    if (put.filled.some((one) => match.index < one.end && end > one.start)) continue;
    if (isLeftOut(put, match.index, word.length)) continue;
    const at = put.places[match.index];
    names.push({ word: word.toLowerCase(), at });
  }
  return names;
}

/** An expression where it is a literal, as the value of a constant. */
const writtenFlag = (expr: Expr | undefined): Expr | undefined => (expr?.kind === 'literal' ? expr : undefined);

/** Whether an expression is `null`, also cast: `(List<String>) null`, and also on both ways of a condition. */
function isNullLiteral(expr: Expr): boolean {
  if (expr.kind === 'cast') return isNullLiteral(expr.expr);
  if (expr.kind === 'ternary') return isNullLiteral(expr.then) && isNullLiteral(expr.else);
  return expr.kind === 'literal' && foldName(expr.text) === 'null';
}

/** What the code of a member holds against `null` (`heldAgainstNull`), by its bodies. */
const HELD_AGAINST_NULL = new WeakMap<readonly (Stmt | Expr | undefined)[], ReadonlySet<Expr>>();

/** The expressions that some code holds against `null`, and those it declares a variable with that it holds against it. */
function heldAgainstNull(bodies: readonly (Stmt | Expr | undefined)[]): ReadonlySet<Expr> {
  const held = new Set<Expr>();
  const names = new Set<string>();
  for (const body of bodies) {
    eachExpr(body, (expr) => {
      if (expr.kind !== 'binary' || !/^[!=]==?$/.test(expr.op)) return;
      const [one, other] = [expr.left, expr.right];
      const side = isNullLiteral(one) ? other : isNullLiteral(other) ? one : undefined;
      if (side?.kind === 'name') names.add(foldName(side.name.text));
      else if (side !== undefined) held.add(side);
    });
  }
  for (const body of bodies) {
    eachStmt(body, (stmt) => {
      if (stmt.kind !== 'local') return;
      for (const { name, init } of stmt.vars) if (init !== undefined && names.has(foldName(name.text))) held.add(init);
    });
  }
  return held;
}

/** Whether an expression is a name, or a condition with a name on both ways. */
const isOneOfNames = (expr: Expr | undefined): boolean =>
  expr?.kind === 'name' || (expr?.kind === 'ternary' && isOneOfNames(expr.then) && isOneOfNames(expr.else));

/** The condition that a variable holds the record of a name, by the number of the variable (`Local.subject`). */
const isRecord = (subject: number, name: string): Condition => ({
  param: subject,
  record: true,
  is: true,
  values: [name],
  folded: true,
});

const COMPARES: ReadonlySet<string> = new Set(['==', '!=', '===', '!==', '<', '>', '<=', '>=', '<>']);

/** The methods of `String` that ask whether a text is empty. */
const ASKS_IF_EMPTY: ReadonlySet<string> = new Set(['isblank', 'isnotblank', 'isempty', 'isnotempty']);

/** The parts of an expression that it gives a value, or only asks what they hold. */
function onlyAsked(expr: Expr): readonly Expr[] {
  if (expr.kind === 'assign') return [expr.left];
  if (expr.kind === 'binary') return COMPARES.has(expr.op) ? [expr.left, expr.right] : [];
  return expr.kind === 'call' && ASKS_IF_EMPTY.has(foldName(expr.name.text)) ? expr.args : [];
}

/** Whether an expression names a variable of a folded name anywhere in it. */
function mentions(expr: Expr | undefined, name: string): boolean {
  let found = false;
  eachExpr(expr, (one) => {
    if (one.kind === 'name' && foldName(one.name.text) === name) found = true;
  });
  return found;
}

/** Whether code can change what an object holds, or which object a variable holds: a call, a `new` or an assignment. */
function changesWhatIsHeld(body: Stmt | Expr | undefined): boolean {
  let changes = false;
  eachExpr(body, (expr) => {
    if (expr.kind === 'call' || expr.kind === 'new' || expr.kind === 'assign') changes = true;
  });
  return changes;
}

/** The word that stands for an expression, if one does: the last name of `InvoiceConstants.EXTERNAL_ID`. */
function anchor(expr: Expr | undefined): Name | undefined {
  if (expr === undefined) return undefined;
  if (expr.kind === 'name') return expr.name;
  if (expr.kind === 'dot' || expr.kind === 'call') return expr.name;
  if (expr.kind === 'cast') return anchor(expr.expr);
  return undefined;
}

/** Whether a body asks a variable for the kind of its record, with `instanceof` or with a `switch` on it. */
function asksForItsKind(body: Stmt | undefined, variable: string): boolean {
  const isIt = (expr: Expr): boolean => expr.kind === 'name' && foldName(expr.name.text) === foldName(variable);
  let asks = false;
  eachExpr(body, (expr) => {
    if (expr.kind === 'instanceof' && isIt(expr.expr)) asks = true;
  });
  eachStmt(body, (stmt) => {
    if (stmt.kind === 'switch' && isIt(stmt.on)) asks = true;
  });
  return asks;
}

/**
 * Whether a body asks a record, or anything else, for its object: with `instanceof`, `getSObjectType()` or a token of an
 * object, or with a `switch` on the type of a record (decision record 0257). Code that does so is written for records of
 * several objects, so a field that it reads can be one that only some of them have.
 */
function asksForObjects(body: Stmt | undefined): boolean {
  let asks = false;
  eachExpr(body, (expr) => {
    const name = expr.kind === 'dot' || expr.kind === 'call' ? foldName(expr.name.text) : '';
    if (expr.kind === 'instanceof' || name === 'getsobjecttype' || name === 'sobjecttype') asks = true;
  });
  eachStmt(body, (stmt) => {
    if (stmt.kind === 'switch' && stmt.whens.some((when) => when.binding !== undefined)) asks = true;
  });
  return asks;
}

/** Whether a type is `Type`, the type of `Invoice__c.class` and of what `Type.forName` gives. */
const isTypeOfClass = (type: Type): boolean =>
  type.k === 'named' && (foldName(type.name) === 'type' || foldName(type.name) === 'system.type');

/** What a method can ask a variable for whose object a call gives (`usesVariable`). */
type AsksOfVariable = 'object of an id' | 'records of a text' | 'records of a type';

/** The one argument of `Id.valueOf(text)`, `String.valueOf(id)` and the like, for the type `of` that is named in front. */
function valueOfArg(expr: Expr, of: string): Expr | undefined {
  if (expr.kind !== 'call' || foldName(expr.name.text) !== 'valueof' || folded(expr.target) !== of) return undefined;
  return expr.args.length === 1 ? expr.args[0] : undefined;
}

/** The ways of a condition of `a != null ? b : a`, whose second way gives no more than `null`, as `a == null ? a : b`. */
function waysOf(expr: Extract<Expr, { kind: 'ternary' }>): readonly [Expr, Expr] {
  const { cond, then, else: otherwise } = expr;
  const isEmpty = cond.kind === 'binary' && cond.op === '==';
  const sides = cond.kind === 'binary' && (isEmpty || cond.op === '!=') ? [cond.left, cond.right] : [];
  const name = sides.some((side) => isNullLiteral(side)) ? sides.find((side) => side.kind === 'name') : undefined;
  const way = isEmpty ? then : otherwise;
  if (name?.kind !== 'name' || way.kind !== 'name' || foldName(name.name.text) !== foldName(way.name.text))
    return [then, otherwise];
  const none: Expr = { kind: 'literal', at: way.name.at, text: 'null' };
  return isEmpty ? [none, otherwise] : [then, none];
}

/**
 * Whether a body calls a method on a variable, or `JSON.deserialize` with it as an argument, which `asks` says, and the
 * methods that it hands the variable to as it is, by name, number of parameters and place among them. A text is an id
 * where the body makes one of it, as `(Id) text`, `Id.valueOf(text)` or `Id id = text` (decision record 0263).
 */
function usesVariable(
  body: Stmt | undefined,
  variable: string,
  asks: AsksOfVariable,
): { uses: boolean; handed: { readonly name: string; readonly arity: number; readonly index: number }[] } {
  const names = new Set([foldName(variable)]);
  const isIt = (expr: Expr | undefined): boolean => {
    if (expr?.kind === 'name') return names.has(foldName(expr.name.text));
    if (asks !== 'object of an id' || expr === undefined) return false;
    return isIt(expr.kind === 'cast' ? expr.expr : (valueOfArg(expr, 'id') ?? valueOfArg(expr, 'string')));
  };
  if (asks === 'object of an id')
    eachStmt(body, (stmt) => {
      if (stmt.kind !== 'local') return;
      for (const { name, init } of stmt.vars) if (isIt(init)) names.add(foldName(name.text));
    });
  let uses = false;
  const handed: { name: string; arity: number; index: number }[] = [];
  eachExpr(body, (expr) => {
    if (expr.kind !== 'call') return;
    const method = foldName(expr.name.text);
    expr.args.forEach((arg, index) => {
      if (isIt(arg)) handed.push({ name: method, arity: expr.args.length, index });
    });
    if (expr.target === undefined) return;
    if (asks === 'object of an id') uses ||= method === 'getsobjecttype' && isIt(expr.target);
    else if (asks === 'records of a type')
      uses ||= method === 'newinstance' ? isIt(expr.target) : DESERIALIZES.has(method) && isIt(expr.args[1]);
    else uses ||= DESERIALIZES.has(method) && isIt(expr.args[0]);
  });
  return { uses, handed };
}

/** The methods of a describe that give the name of its object. */
const NAMES_OF_OBJECTS: ReadonlySet<string> = new Set(['getname', 'getlocalname']);

/**
 * Whether an expression gives the name of the object of a token or a describe: `describe.getName()`, `token.toString()`
 * and `String.valueOf(token)`.
 */
function isNameOfObject(expr: Expr): expr is Extract<Expr, { kind: 'call' }> {
  if (expr.kind !== 'call' || expr.target === undefined) return false;
  const method = foldName(expr.name.text);
  if (method === 'valueof') return expr.args.length === 1 && folded(expr.target) === 'string';
  return expr.args.length === 0 && (NAMES_OF_OBJECTS.has(method) || method === 'tostring');
}

/** The methods of `JSON` that make records of a text, and those that make a text of records (decision record 0257). */
const DESERIALIZES: ReadonlySet<string> = new Set(['deserialize', 'deserializestrict']);
const SERIALIZES: ReadonlySet<string> = new Set(['serialize', 'serializepretty']);

/** The methods of a list, a set or a map that only read the one that they are handed. */
const READS_ANOTHER: ReadonlySet<string> = new Set([
  'addall',
  'putall',
  'containsall',
  'removeall',
  'retainall',
  'equals',
]);

/** The classes of Salesforce whose methods only read a list or a map that they are handed. */
const ONLY_READ: ReadonlySet<string> = new Set(['database', 'eventbus', 'json', 'security', 'string', 'system']);

/** What a body does with the lists, sets and maps it names, by folded name (`recordsUsed`). */
interface RecordsUsed {
  /** Those it gives more items, or another list: with `add`, `put` and the like, an assignment, or a call. */
  readonly changed: ReadonlySet<string>;
  /** Those that it keeps under another name or hands on where the resolver does not see what becomes of them. */
  readonly letGo: ReadonlySet<string>;
  /**
   * Those among them that something is likely to give more items: a variable that the body does so with, a variable of a
   * class that the code gives more, or an object that is made with the list. A cast or a call that the list is handed to
   * seldom does.
   */
  readonly kept: ReadonlySet<string>;
}

/**
 * Which names a body uses as a list, a set or a map of records in a way that can give it other records (decision record
 * 0257): in ways that the resolver sees (`changed`), and in any other (`letGo`). The use of a name that holds no list
 * says nothing. `types` are the types of the parameters of the body, by folded name. `adds` says whether the code can
 * give the variable of a class more that an expression names, and `isFollowed` whether the variable is one that the
 * resolver knows of that no code does (decision record 0264): a list that it is given is not let go.
 */
function recordsUsed(
  bodies: readonly (Stmt | Expr | undefined)[],
  types: ReadonlyMap<string, TypeRef>,
  handed: HandedOn,
  adds: (to: Expr) => boolean = () => true,
  isFollowed: (to: Expr) => boolean = () => false,
): RecordsUsed {
  const changed = new Set<string>();
  const letGo = new Set<string>();
  const kept = new Set<string>();
  const declared = new Set(types.keys());
  /** How deep the lists and maps of a name go: 1 for a list of records, 2 for a list of lists of records. */
  const depths = new Map([...types].map(([name, type]) => [name, depthOf(type)]));
  /** A variable that holds the list or the map of another one: `other` of `List<SObject> other = records`. */
  const alias: { readonly name: string; readonly of: string }[] = [];
  const nameOf = (expr: Expr | undefined): string | undefined =>
    expr?.kind === 'cast' ? nameOf(expr.expr) : expr?.kind === 'name' ? foldName(expr.name.text) : undefined;
  /** A list or a map that a name holds of another one: `inner` of `List<SObject> inner = lists.get(key)`. */
  const inside: { readonly name: string; readonly of: string }[] = [];
  const changes = (expr: Expr | undefined, by?: 'call'): void => {
    if (expr?.kind === 'ternary') {
      changes(expr.then, by);
      changes(expr.else, by);
      return;
    }
    const name = rootOf(expr);
    // `records[0].put(field, value)` sets a field of a record, and gives the list no other one, as `records[0] = other` does.
    if (name === undefined || (by === 'call' && (depths.get(name) ?? Infinity) <= stepsTo(expr))) return;
    changed.add(name);
  };
  const call = (expr: Extract<Expr, { kind: 'call' }>): void => {
    const method = foldName(expr.name.text);
    const { target, args } = expr;
    use(target, 'read');
    if (target !== undefined && GIVES_A_LIST.has(method)) changes(target, 'call');
    const on = target?.kind === 'name' ? foldName(target.name.text) : undefined;
    const reads = (on !== undefined && ONLY_READ.has(on) && !declared.has(on)) || READS_ANOTHER.has(method);
    args.forEach((arg, index) => {
      const name = arg.kind === 'name' ? foldName(arg.name.text) : undefined;
      const as = (one: string): DeclaredAs => (declared.has(one) ? (types.get(one) ?? true) : undefined);
      const how = reads || name === undefined ? undefined : handed(expr, index, as);
      if (how === 'adds' && name !== undefined) changed.add(name);
      use(arg, reads || how !== undefined ? 'read' : 'kept');
    });
  };
  /** Notes that an assignment gives a list to another variable, or to a variable of a class. */
  const keeps = (to: Expr, of: string | undefined): void => {
    const name = to.kind === 'name' ? foldName(to.name.text) : undefined;
    if (of === undefined || name === of) return;
    if (name !== undefined && declared.has(name)) alias.push({ name, of });
    else if (adds(to)) kept.add(of);
  };
  const use = (expr: Expr | undefined, how: 'read' | 'kept'): void => {
    if (expr === undefined) return;
    switch (expr.kind) {
      case 'name':
        if (how === 'kept') letGo.add(foldName(expr.name.text));
        return;
      case 'dot':
        use(expr.target, 'read');
        return;
      case 'call':
        call(expr);
        return;
      case 'new':
        for (const arg of expr.args) {
          const copies = isList(expr.type) || isMap(expr.type);
          const name = copies ? undefined : nameOf(arg);
          if (name !== undefined) kept.add(name);
          use(arg, copies ? 'read' : 'kept');
        }
        return;
      case 'collection':
        for (const element of expr.elements) use(element, 'kept');
        for (const size of expr.sizes ?? []) use(size, 'read');
        for (const { key, value } of expr.pairs) {
          use(key, 'read');
          use(value, 'kept');
        }
        return;
      case 'cast':
        use(expr.expr, how);
        return;
      case 'ternary':
        use(expr.cond, 'read');
        use(expr.then, how);
        use(expr.else, how);
        return;
      case 'assign':
        changes(expr.left);
        if (expr.left.kind !== 'name') use(expr.left, 'read');
        use(expr.right, nameOf(expr.right) !== undefined && isFollowed(expr.left) ? 'read' : 'kept');
        keeps(expr.left, nameOf(expr.right));
        return;
      case 'binary':
        use(expr.left, expr.op === '??' ? how : 'read');
        use(expr.right, expr.op === '??' ? how : 'read');
        return;
      case 'unary':
        use(expr.operand, 'read');
        return;
      case 'index':
        use(expr.target, 'read');
        use(expr.index, 'read');
        return;
      case 'instanceof':
        use(expr.expr, 'read');
        return;
      case 'soql':
        for (const bind of bindsOf(expr.query)) use(bind, 'read');
        return;
      case 'sosl':
        for (const bind of expr.search.binds) use(bind, 'read');
        return;
      case 'unknown':
        for (const part of expr.parts) use(part, 'kept');
        return;
      default:
    }
  };
  const declares = (name: Name, type: TypeRef, of: Expr | undefined): void => {
    const root = isList(type) || isMap(type) ? rootOf(of) : undefined;
    declared.add(foldName(name.text));
    depths.set(foldName(name.text), Math.max(depths.get(foldName(name.text)) ?? 0, depthOf(type)));
    if (root !== undefined && of?.kind !== 'name') inside.push({ name: foldName(name.text), of: root });
    const same = isList(type) || isMap(type) ? nameOf(of) : undefined;
    if (same !== undefined) alias.push({ name: foldName(name.text), of: same });
  };
  for (const body of bodies) {
    if (body === undefined) continue;
    if (isExpr(body)) {
      use(body, 'kept');
      continue;
    }
    eachStmt(body, (stmt) => {
      if (stmt.kind === 'local') for (const one of stmt.vars) declares(one.name, stmt.type, one.init);
      else if (stmt.kind === 'foreach')
        declares(stmt.name, stmt.type, stmt.iterable.kind === 'name' ? undefined : stmt.iterable);
    });
    eachStmt(body, (stmt) => {
      switch (stmt.kind) {
        case 'local':
          for (const one of stmt.vars) use(one.init, 'kept');
          return;
        case 'expr':
          use(stmt.expr, 'read');
          return;
        case 'if':
          use(stmt.cond, 'read');
          return;
        case 'for':
          use(stmt.cond, 'read');
          for (const update of stmt.update) use(update, 'read');
          return;
        case 'foreach':
          use(stmt.iterable, 'read');
          return;
        case 'while':
          use(stmt.cond, 'read');
          return;
        case 'return':
        case 'throw':
          use(stmt.expr, 'read');
          return;
        case 'switch':
          use(stmt.on, 'read');
          return;
        case 'dml':
          for (const target of stmt.targets) use(target, 'read');
          return;
        case 'runas':
          for (const arg of stmt.args) use(arg, 'read');
          return;
        default:
      }
    });
  }
  // What is done with a list that another one holds is done with what that one holds.
  for (let grown = true; grown;) {
    grown = false;
    for (const { name, of } of inside) {
      if ((!changed.has(name) && !letGo.has(name)) || letGo.has(of)) continue;
      letGo.add(of);
      grown = true;
    }
    for (const { name, of } of alias) {
      if ((!changed.has(name) && !kept.has(name)) || kept.has(of)) continue;
      kept.add(of);
      grown = true;
    }
  }
  return { changed, letGo, kept };
}

/**
 * The names that some bodies hand to other code, by folded name: as an argument, as an item of a list or a map, or as the
 * value of a variable or of a field. What a name is given back with `return` leaves no more code of the member.
 */
function namesHandedOn(bodies: readonly (Stmt | Expr | undefined)[]): ReadonlySet<string> {
  const names = new Set<string>();
  const hands = (expr: Expr | undefined): void => {
    if (expr?.kind === 'name') names.add(foldName(expr.name.text));
    else if (expr?.kind === 'cast') hands(expr.expr);
    else if (expr?.kind === 'ternary') [expr.then, expr.else].forEach(hands);
  };
  for (const body of bodies) {
    eachExpr(body, (expr) => {
      if (expr.kind === 'call' || expr.kind === 'new') expr.args.forEach(hands);
      else if (expr.kind === 'assign') hands(expr.right);
      else if (expr.kind === 'collection') {
        expr.elements.forEach(hands);
        for (const pair of expr.pairs) hands(pair.value);
      }
    });
    eachStmt(body, (stmt) => {
      if (stmt.kind === 'local') for (const one of stmt.vars) hands(one.init);
    });
  }
  return names;
}

/** The methods of a text that make another name of the one it holds. */
const MAKES_ANOTHER: ReadonlySet<string> = new Set([
  ...[
    'abbreviate',
    'left',
    'mid',
    'remove',
    'removeend',
    'removeendignorecase',
    'removestart',
    'removestartignorecase',
  ],
  ...['repeat', 'replace', 'replaceall', 'replacefirst', 'reverse', 'right', 'split', 'substring', 'substringafter'],
  ...['substringafterlast', 'substringbefore', 'substringbeforelast', 'substringbetween'],
]);

/** What `+` puts together, one after the other. */
const summandsOf = (expr: Expr): readonly Expr[] =>
  expr.kind === 'binary' && expr.op.trim() === '+' ? [...summandsOf(expr.left), ...summandsOf(expr.right)] : [expr];

/** Whether the code of an accessor of a property gives something back, as that of a getter does. */
function givesBack(accessor: Stmt): boolean {
  let gives = false;
  eachStmt(accessor, (stmt) => {
    if (stmt.kind === 'return' && stmt.expr !== undefined) gives = true;
  });
  return gives;
}

/** How often a body assigns to each name, by folded name. A local variable that is never assigned keeps its value. */
function assignments(bodies: readonly (Stmt | Expr | undefined)[]): Map<string, number> {
  const counts = new Map<string, number>();
  const visit = (expr: Expr): void => {
    const target =
      expr.kind === 'assign'
        ? expr.left
        : expr.kind === 'unary' && (expr.op.includes('++') || expr.op.includes('--'))
          ? expr.operand
          : undefined;
    if (target?.kind === 'name') {
      const name = foldName(target.name.text);
      counts.set(name, (counts.get(name) ?? 0) + 1);
    }
  };
  for (const body of bodies) eachExpr(body, visit);
  return counts;
}

/** The most numbers that the variable of a loop that counts is followed through (`countedBy`). */
const MOST_COUNTED = 16;

/**
 * The condition that the variable of a loop that counts holds the number at `index` of its numbers, in the round that
 * has the number `round`. It is one of a variable that the loop declares, which a text kept for the next round drops
 * (`ofEveryRound`).
 */
const inRound = (round: number, index: number): Condition => ({
  param: round,
  record: true,
  is: true,
  values: [String(index)],
  folded: true,
});

/**
 * The numbers that the variable of a loop goes through where the loop counts (decision record 0261), each as a text:
 * `for (Integer i = 1; i <= 3; i++)`, with both ends written as numbers, one added after each round, and a body that
 * gives the variable nothing. So a name that the code builds with the number, as `'Line_' + i + '__c'`, is each of
 * the names. `undefined` for any other loop, and for one of more than `MOST_COUNTED` rounds or of none.
 */
function countedBy(stmt: Extract<Stmt, { kind: 'for' }>): { readonly name: string; readonly texts: Texts } | undefined {
  const [first, ...others] = stmt.init;
  const [declared, ...more] = first?.kind === 'local' ? first.vars : [];
  const [update, ...updates] = stmt.update;
  const { cond } = stmt;
  if (declared?.init?.kind !== 'literal' || others.length > 0 || more.length > 0 || updates.length > 0)
    return undefined;
  if (first?.kind !== 'local' || first.type.array > 0 || cond?.kind !== 'binary') return undefined;
  const name = foldName(declared.name.text);
  const isIt = (expr: Expr): boolean => expr.kind === 'name' && foldName(expr.name.text) === name;
  const ends = ['<', '<='].includes(cond.op.trim()) && isIt(cond.left) && cond.right.kind === 'literal';
  const isWhole = (text: string): boolean => /^\d{1,6}$/.test(text);
  const from = declared.init.text;
  const to = cond.right.kind === 'literal' ? cond.right.text : '';
  if (!ends || !isWhole(from) || !isWhole(to) || !['integer', 'long'].includes(foldName(first.type.name))) {
    return undefined;
  }
  const addsOne =
    update?.kind === 'unary'
      ? update.op.includes('++') && isIt(update.operand)
      : update?.kind === 'assign' &&
        update.op.trim() === '+=' &&
        isIt(update.left) &&
        update.right.kind === 'literal' &&
        update.right.text === '1';
  if (!addsOne || assignments([stmt.body]).has(name)) return undefined;
  const last = Number(to) - (cond.op.trim() === '<' ? 1 : 0);
  const count = last - Number(from) + 1;
  if (count < 1 || count > MOST_COUNTED) return undefined;
  const { at } = declared.init;
  return { name, texts: Array.from({ length: count }, (_, index) => wordText(at, String(Number(from) + index))) };
}

/** The methods of a list, a set and a map after which each item stands where it did. */
const KEEPS_PLACES: ReadonlySet<string> = new Set([
  ...['clone', 'contains', 'containsall', 'containskey', 'deepclone', 'equals', 'get', 'getsobjecttype', 'hashcode'],
  ...['indexof', 'isempty', 'iterator', 'keyset', 'size', 'tostring', 'values'],
]);

/**
 * The folded names of what a body gives something else, the variables it assigns and the lists and maps it changes, and
 * the arguments of the calls it makes, which can change a list.
 */
function changedIn(bodies: readonly (Stmt | Expr | undefined)[]): { changed: Set<string>; handed: Expr[] } {
  const changed = new Set(assignments(bodies).keys());
  const handed: Expr[] = [];
  for (const body of bodies) {
    eachExpr(body, (expr) => {
      if (expr.kind === 'call' || expr.kind === 'new') handed.push(...expr.args);
      const target =
        expr.kind === 'call' && !KEEPS_PLACES.has(foldName(expr.name.text))
          ? expr.target
          : expr.kind === 'assign' && expr.left.kind === 'index'
            ? expr.left.target
            : undefined;
      const name = folded(target);
      if (name !== undefined) changed.add(name);
    });
  }
  return { changed, handed };
}

/** Whether two variables of these types can hold one list or one map, so that a change of the one is one of the other. */
function canBeSame(one: Type, other: Type): boolean {
  const itemOf = (type: Type): Type | undefined =>
    type.k === 'list' ? type.of : type.k === 'map' ? type.value : undefined;
  const [first, second] = [itemOf(one), itemOf(other)];
  if (first === undefined || second === undefined || one.k !== other.k) return false;
  if (first.k === 'prim' && second.k === 'prim') return first.name === second.name;
  return first.k === second.k || first.k === 'other' || second.k === 'other';
}

/**
 * The folded names of the lists and the maps that a body only ever gives a new one: nothing outside the body holds the
 * same one, unless the body hands it on. Another name can be another name of a list that something else changes.
 */
function namesOfNew(bodies: readonly (Stmt | Expr | undefined)[]): ReadonlySet<string> {
  const names = new Set<string>();
  const others = new Set<string>();
  const holds = (name: string, value: Expr | undefined): void => {
    const isNew = value === undefined || ['collection', 'literal', 'new', 'soql'].includes(value.kind);
    (isNew ? names : others).add(foldName(name));
  };
  for (const body of bodies) {
    eachExpr(body, (expr) => {
      if (expr.kind === 'assign' && expr.left.kind === 'name') holds(expr.left.name.text, expr.right);
    });
    eachStmt(body, (stmt) => {
      if (stmt.kind === 'local') for (const one of stmt.vars) holds(one.name.text, one.init);
      if (stmt.kind === 'foreach') others.add(foldName(stmt.name.text));
    });
  }
  return new Set([...names].filter((name) => !others.has(name)));
}

/**
 * The variables of a body whose record it changes, by folded name: a field it sets on the variable, also through a
 * relationship, and `put` or `putSObject` on it. A field of such a variable need not hold what a record of the snapshot
 * holds (decision record 0171).
 */
function recordsChanged(bodies: readonly (Stmt | Expr | undefined)[]): Set<string> {
  const names = new Set<string>();
  /** The variable a chain of names starts at: `rule` of `rule.Field_Name__c`. */
  const root = (expr: Expr): Expr => (expr.kind === 'dot' ? root(expr.target) : expr);
  const visit = (expr: Expr): void => {
    const target =
      expr.kind === 'assign' && expr.left.kind === 'dot'
        ? root(expr.left)
        : expr.kind === 'unary' && (expr.op.includes('++') || expr.op.includes('--')) && expr.operand.kind === 'dot'
          ? root(expr.operand)
          : expr.kind === 'call' &&
              expr.target !== undefined &&
              ['put', 'putsobject'].includes(foldName(expr.name.text))
            ? root(expr.target)
            : undefined;
    if (target?.kind === 'name') names.add(foldName(target.name.text));
  };
  for (const body of bodies) eachExpr(body, visit);
  return names;
}

/**
 * The methods of a list or a set, and of a map, that take items out of it or put them in another order. What a variable
 * of a class holds is every item that any member puts in it, so they change nothing of it (decision record 0235).
 */
const TAKES_OUT: ReadonlySet<string> = new Set(['clear', 'remove', 'removeall', 'retainall', 'sort']);

/**
 * The methods of a map that only read its keys, with the number of their arguments: they hand none of its lists on
 * (decision record 0217).
 */
const READS_A_MAP: ReadonlyMap<string, number> = new Map([
  ['containskey', 1],
  ['isempty', 0],
  ['keyset', 0],
  ['size', 0],
]);

/** The methods of a map of texts to texts that read it, or take entries out of it, and hand on nothing of it. */
const READS_ENTRIES: ReadonlySet<string> = new Set([
  ...['clear', 'clone', 'containskey', 'deepclone', 'keyset', 'remove', 'values'],
]);

/**
 * `new List<String>()`, `new Set<String>()`, one of them as a copy of another list, or a list the code writes out, which
 * no other name holds.
 */
const isNewList = (expr: Expr | undefined): boolean =>
  expr !== undefined &&
  ((expr.kind === 'new' && expr.args.length <= 1 && isList(expr.type)) ||
    (expr.kind === 'collection' && expr.pairs.length === 0));

/** `new List<Rule__mdt>()` and `new Rule__mdt[]{}`: a new list or set without an item. */
const isNewAndEmpty = (expr: Expr): boolean =>
  (expr.kind === 'new' && expr.args.length === 0 && isList(expr.type)) ||
  (expr.kind === 'collection' && expr.elements.length === 0 && expr.pairs.length === 0);

/** Whether a list is known to have no item. */
const isEmptyList = (list: Texts | undefined): boolean => list?.length === 1 && list[0]?.length === 0;

/**
 * The names of a body that it uses as a list or a set in a way that can change its items unseen (decision record 0180),
 * by folded name: any use but by a method that only reads it, as the list `String.join` is given, the list a loop goes
 * through, the list a `new` list or set copies, a bind of a query and an operand of an operator, and, where `adds` is
 * true, `add` and `addAll` with one argument, an assignment to the name, and a call, as a statement of its own, that only
 * adds to the list it is handed by its name alone (decision record 0231). A list that such a name holds can be changed,
 * or handed on and changed, where the resolver does not see it, so its items are not followed. The use of a name that
 * holds no list says nothing, so this is only ever too careful. Where `gives` is true, `return` of a list only reads it
 * (decision record 0230). `params` are the types of the parameters of the body, by folded name. `own` are the types of
 * the variables of the classes of the file that are asked about, and the names of those classes (decision record 0235):
 * `this.names` and `Pricing.names` are of them too. Where `entries` is true, the names are asked about as maps of texts
 * to texts, which are followed as lists of their entries (decision record 0259): `put` and `putAll` add to one.
 */
function listsLetGo(
  bodies: readonly (Stmt | Expr | undefined)[],
  adds: boolean,
  maps = false,
  handed?: HandedOn,
  gives = false,
  params: ReadonlyMap<string, TypeRef> = new Map(),
  own?: { readonly types: ReadonlyMap<string, TypeRef>; readonly classes: ReadonlySet<string> },
  entries = false,
): Set<string> {
  const names = new Set<string>();
  /** The lists, sets and arrays the body that is walked declares (`declaredAs`), with those among the parameters. */
  let lists = new Set<string>();
  /**
   * The call that is the statement that is walked. Any other call can be one that does not run, as in
   * `m.isEmpty() || load(m)`, or run after its list was read, as in `show(names, load(names))`.
   */
  let whole: Expr | undefined;
  /**
   * The variables the body declares around the statement that is walked, by folded name, from the outermost block:
   * the type of each. A name that no block declares is of a variable of the class or a class, or of a parameter
   * that `params` does not name.
   */
  let scopes: ReadonlyMap<string, TypeRef>[] = [];
  const declared = (folded: string): boolean => scopes.some((scope) => scope.has(folded));
  /** How many blocks stood around the innermost loop that is walked: what one of them declares goes through its rounds. */
  let aroundLoop = 0;
  /** `this.names` and `Pricing.names` as `names`, where the variables of the classes of the file are asked about. */
  const plain = <T extends Expr | undefined>(expr: T): T | Extract<Expr, { kind: 'name' }> => {
    if (own === undefined || expr?.kind !== 'dot') return expr;
    const { target, name } = expr;
    const of = target.kind === 'name' ? foldName(target.name.text) : undefined;
    const isOwn = target.kind === 'this' || (of !== undefined && own.classes.has(of) && !declared(of));
    return isOwn ? { kind: 'name', name } : expr;
  };
  const declare = (name: Name, type: TypeRef): void => {
    const scope = new Map(scopes.at(-1)).set(foldName(name.text), type);
    scopes.splice(-1, 1, scope);
  };
  /** Reads `run` in a block of its own. */
  const block = (run: () => void): void => {
    scopes.push(new Map());
    try {
      run();
    } finally {
      scopes.pop();
    }
  };
  /** Reads `run`, what each round of a loop runs, in a block of its own. */
  const rounds = (run: () => void): void => {
    const before = aroundLoop;
    aroundLoop = scopes.length;
    block(run);
    aroundLoop = before;
  };
  /** The type of the variable that the body declares and `expr` names alone where it stands, or `undefined`. */
  const typeNamed = (written: Expr | undefined): TypeRef | undefined => {
    const expr = plain(written);
    if (expr?.kind !== 'name') return undefined;
    const folded = foldName(expr.name.text);
    return scopes.findLast((scope) => scope.has(folded))?.get(folded);
  };
  /** The folded name of a map that the body declares and `expr` names alone where it stands, or `undefined`. */
  const mapNamed = (written: Expr | undefined): string | undefined => {
    const expr = plain(written);
    const type = typeNamed(expr);
    return expr?.kind === 'name' && type !== undefined && isMap(type) ? foldName(expr.name.text) : undefined;
  };
  /**
   * Where `maps` is set, the uses of a map of texts to lists that change no list unseen (decision record 0217), of a
   * map the body declares, by its name alone: `get` of a key whose list is only read, or is the target of `add` or
   * `addAll` with one argument, and a method that only reads the keys. `put` is read as a statement of its own
   * (`statement`). The list that `get` gives of anything else can be kept, so what it is called on is used as the list
   * is. Says whether it read the call.
   */
  const mapUse = (expr: Extract<Expr, { kind: 'call' }>, method: string, how: 'read' | 'kept'): boolean => {
    const inner = expr.target?.kind === 'call' ? expr.target : undefined;
    if (
      inner !== undefined &&
      mapNamed(inner.target) !== undefined &&
      foldName(inner.name.text) === 'get' &&
      inner.args.length === 1 &&
      (method === 'add' || method === 'addall') &&
      expr.args.length === 1
    ) {
      use(inner.args[0], 'read');
      // `addAll` of a list copies the items of the list it is given.
      const value = typeNamed(inner.target)?.args[1];
      use(expr.args[0], method === 'addall' && value !== undefined && isList(value) ? 'read' : 'kept');
      return true;
    }
    const named = mapNamed(expr.target);
    if (method === 'get' && expr.args.length === 1) {
      if (named === undefined) {
        // `(flag ? fields : other).get(key)`, `((Map<String, List<String>>) fields).get(key)`, or a `get` of anything
        // else, which can keep its argument.
        use(expr.target, how);
        use(expr.args[0], 'kept');
        return true;
      }
      if (how === 'kept') names.add(named);
      use(expr.args[0], 'read');
      return true;
    }
    if (named === undefined || READS_A_MAP.get(method) !== expr.args.length) return false;
    for (const arg of expr.args) use(arg, 'read');
    return true;
  };
  /** `read`: the use only reads what it is given. `kept`: what it is given can be kept, changed or handed on. */
  const use = (written: Expr | undefined, how: 'read' | 'kept'): void => {
    const expr = plain(written);
    if (expr === undefined) return;
    switch (expr.kind) {
      case 'name':
        if (how === 'kept') names.add(foldName(expr.name.text));
        return;
      case 'dot':
        // `InvoiceConstants.SUMMARY_FIELDS`: the name in front only says where the list is. `this.names` is no parameter
        // of that name.
        if (how === 'kept' && !(expr.target.kind === 'this' && params.has(foldName(expr.name.text))))
          names.add(foldName(expr.name.text));
        use(expr.target, 'read');
        return;
      case 'call': {
        const method = foldName(expr.name.text);
        const target = plain(expr.target);
        const named = target?.kind === 'name' ? foldName(target.name.text) : undefined;
        const onString = named === 'string';
        if (maps && mapUse(expr, method, how)) return;
        // `names.add(item)` on a name alone, or on one of two names that a condition chooses: a cast around the list
        // hides which list it adds to.
        const follows =
          adds &&
          isOneOfNames(target) &&
          (entries
            ? (method === 'put' && expr.args.length === 2) || (method === 'putall' && expr.args.length === 1)
            : (method === 'add' || method === 'addall') && expr.args.length === 1);
        // `names.remove(item)` of a set, and `names.removeAll(others)`, on a name alone (decision record 0266).
        const of = adds && !entries && expr.args.length === 1 ? typeNamed(target) : undefined;
        const takes =
          of !== undefined &&
          ((method === 'remove' && /^set$/i.test(of.name)) || (method === 'removeall' && isList(of))) &&
          named !== undefined &&
          scopes.findLastIndex((scope) => scope.has(named)) >= aroundLoop;
        const reads =
          takes ||
          READS_A_LIST.has(method) ||
          (entries && READS_ENTRIES.has(method)) ||
          (own !== undefined && named !== undefined && TAKES_OUT.has(method)) ||
          // `describe.fields.getMap()`: no list and no map has a method `getMap`, so this `fields` is none
          // (decision record 0238).
          method === 'getmap';
        use(expr.target, reads || follows || onString ? 'read' : 'kept');
        // `addAll` of a list or a set the body declares or is handed copies the items of the list it is given, and
        // `String.join` reads those of its first argument. `addAll` of anything else can keep what it is given.
        const copies =
          expr.args.length === 1 &&
          (takes || (entries ? method === 'putall' : method === 'addall' && named !== undefined && lists.has(named)));
        // A method of the snapshot that only reads a list it is handed (decision record 0219), or only adds to it: that
        // is followed of a list, or a map, that a statement hands on by its name alone, and once (decision record 0231).
        expr.args.forEach((written, index) => {
          const arg = plain(written);
          if (copies || (onString && method === 'join' && index === 0)) {
            use(arg, 'read');
            return;
          }
          const how = handed?.(expr, index, (one) => scopes.findLast((scope) => scope.has(one))?.get(one));
          const name = arg.kind === 'name' ? foldName(arg.name.text) : undefined;
          const fills =
            how === 'fills' &&
            expr === whole &&
            (adds || maps) &&
            name !== undefined &&
            expr.args.every((other) => other === written || !mentions(other, name));
          use(arg, how === 'reads' || fills ? 'read' : 'kept');
        });
        return;
      }
      case 'new': {
        const copied = entries ? /^map$/i : /^(?:list|set)$/i;
        const copies = copied.test(expr.type.name.replace(/\s+/g, '')) && expr.args.length === 1;
        // A constructor of the snapshot that only reads the list (decision record 0259).
        const typeOf = (one: string): DeclaredAs => scopes.findLast((scope) => scope.has(one))?.get(one);
        expr.args.forEach((arg, index) => {
          use(arg, copies || handed?.(expr, index, typeOf) === 'reads' ? 'read' : 'kept');
        });
        return;
      }
      case 'collection':
        for (const element of expr.elements) use(element, 'kept');
        for (const size of expr.sizes ?? []) use(size, 'read');
        for (const pair of expr.pairs) {
          use(pair.key, 'kept');
          use(pair.value, 'kept');
        }
        return;
      case 'cast':
        use(expr.expr, how);
        return;
      case 'assign': {
        // `a = b = names`, `keep(b = names)`: what the assignment gives is the list the name now holds.
        if (how === 'kept') use(expr.left, 'kept');
        const left = plain(expr.left);
        if (left.kind === 'name') {
          if (!adds) names.add(foldName(left.name.text));
        } else if (own !== undefined && left.kind === 'dot' && left.target.kind !== 'name') {
          // `rulesOf(kind).names = other`: the variable of an object that no name holds.
          names.add(foldName(left.name.text));
          use(left.target, 'read');
        } else if (left.kind === 'index') {
          // `names[0] = 'Region__c'` changes an item.
          use(left.target, 'kept');
          use(left.index, 'read');
        } else use(left, 'read');
        use(expr.right, 'kept');
        return;
      }
      case 'binary':
        use(expr.left, expr.op.trim() === '??' ? how : 'read');
        use(expr.right, expr.op.trim() === '??' ? how : 'read');
        return;
      case 'unary':
        use(expr.operand, 'read');
        return;
      case 'ternary':
        use(expr.cond, 'read');
        use(expr.then, how);
        use(expr.else, how);
        return;
      case 'index':
        use(expr.target, 'read');
        use(expr.index, 'read');
        return;
      case 'instanceof':
        use(expr.expr, 'read');
        return;
      case 'soql':
        for (const bind of bindsOf(expr.query)) use(bind, 'read');
        return;
      case 'sosl':
        for (const bind of expr.search.binds) use(bind, 'read');
        return;
      case 'unknown':
        for (const part of expr.parts) use(part, 'kept');
        return;
      case 'string':
      case 'literal':
      case 'this':
      case 'super':
      case 'class':
        return;
    }
  };
  const statement = (stmt: Stmt | undefined): void => {
    if (stmt === undefined) return;
    switch (stmt.kind) {
      case 'block':
        block(() => {
          stmt.stmts.forEach(statement);
        });
        return;
      case 'local':
        for (const one of stmt.vars) {
          use(one.init, 'kept');
          declare(one.name, stmt.type);
        }
        return;
      case 'expr': {
        const { expr } = stmt;
        // `fields.put('Account', new List<String>())` as a statement of its own: what it gives is not used, and the new
        // list is the map's alone (decision record 0217).
        if (
          maps &&
          expr.kind === 'call' &&
          mapNamed(expr.target) !== undefined &&
          foldName(expr.name.text) === 'put' &&
          expr.args.length === 2 &&
          isNewList(expr.args[1]) &&
          // No text finds the list under the key `null` of a map that a variable of a class holds.
          !(own !== undefined && isNullLiteral(expr.args[0] ?? expr))
        ) {
          // A key of a map of objects is kept.
          use(expr.args[0], 'kept');
          use(expr.args[1], 'read');
          return;
        }
        whole = expr;
        use(expr, 'read');
        return;
      }
      case 'if':
        use(stmt.cond, 'read');
        block(() => {
          statement(stmt.then);
        });
        block(() => {
          statement(stmt.else);
        });
        return;
      case 'for':
        block(() => {
          stmt.init.forEach(statement);
          rounds(() => {
            use(stmt.cond, 'read');
            for (const update of stmt.update) use(update, 'read');
            statement(stmt.body);
          });
        });
        return;
      case 'foreach':
        use(stmt.iterable, 'read');
        rounds(() => {
          declare(stmt.name, stmt.type);
          statement(stmt.body);
        });
        return;
      case 'while':
        rounds(() => {
          use(stmt.cond, 'read');
          statement(stmt.body);
        });
        return;
      case 'return':
        use(stmt.expr, gives ? 'read' : 'kept');
        return;
      case 'throw':
        use(stmt.expr, 'kept');
        return;
      case 'try':
        statement(stmt.block);
        for (const clause of stmt.catches) {
          block(() => {
            declare(clause.name, clause.type);
            statement(clause.block);
          });
        }
        statement(stmt.finally);
        return;
      case 'switch':
        use(stmt.on, 'read');
        for (const when of stmt.whens) {
          for (const value of when.values) use(value, 'read');
          block(() => {
            if (when.binding !== undefined) declare(when.binding.name, when.binding.type);
            statement(when.block);
          });
        }
        return;
      case 'dml':
        for (const target of stmt.targets) use(target, 'read');
        return;
      case 'runas':
        for (const arg of stmt.args) use(arg, 'kept');
        statement(stmt.block);
        return;
      case 'break':
      case 'continue':
      case 'other':
        return;
    }
  };
  for (const body of bodies) {
    if (body === undefined) continue;
    lists = isExpr(body) ? new Set() : declaredAs(body, isList);
    for (const [name, type] of [...(own?.types ?? []), ...params]) if (isList(type)) lists.add(name);
    scopes = [...(own === undefined ? [] : [own.types]), params];
    if (isExpr(body)) use(body, 'kept');
    else statement(body);
  }
  return names;
}

/**
 * Whether a body keeps the set that `keySet()` of the map `name` gives, under a name or by handing it on, and can give
 * the map a key after it (decision record 0239): by `put` on the map, or by a call that is handed the map. Whether the
 * set then holds that key too is not documented, so its keys are not followed. A copy of the set, a loop through it and
 * a method on it only read it. A set that a declaration keeps is taken where the declaration stands, and any other can be
 * taken before what stands in front of it runs again.
 */
function keysKept(bodies: readonly (Stmt | Expr | undefined)[], name: string): boolean {
  const only = new Set<Expr>();
  const declared = new Set<Expr>();
  const taken: Extract<Expr, { kind: 'call' }>[] = [];
  const changed: Pos[] = [];
  for (const body of bodies) {
    eachStmt(body, (stmt) => {
      if (stmt.kind === 'foreach') only.add(stmt.iterable);
      else if (stmt.kind === 'local') for (const { init } of stmt.vars) if (init !== undefined) declared.add(init);
    });
    eachExpr(body, (expr) => {
      if (expr.kind === 'new') for (const arg of expr.args) only.add(arg);
      if (expr.kind !== 'call') return;
      const method = foldName(expr.name.text);
      if (expr.target !== undefined) only.add(expr.target);
      if (method === 'addall') for (const arg of expr.args) only.add(arg);
      if (folded(expr.target) === name && method === 'keyset') taken.push(expr);
      if ((folded(expr.target) === name && method === 'put') || expr.args.some((arg) => folded(arg) === name)) {
        changed.push(expr.name.at);
      }
    });
  }
  return taken.some((one) => !only.has(one) && changed.some((at) => !declared.has(one) || before(one.name.at, at)));
}

/**
 * A question of `handlingOf` that is open (decision record 0219): the method, its number of arguments and the place of
 * the list, the place of the question in the order they were asked, the first place of an open question it reaches, the
 * answer so far, and whether it asked itself.
 */
interface OpenList {
  readonly name: string;
  readonly arity: number;
  readonly index: number;
  /** The methods or constructors of the name and the number of arguments. */
  readonly among: readonly MethodInfo[];
  readonly at: number;
  low: number;
  how: Handling;
  self?: boolean;
}

/**
 * What the method of a parameter does with a list, or a map of lists, that a call hands it: it only reads it (decision
 * record 0219), or it also adds to it, in ways the resolver follows (decision record 0231). `undefined`: anything else.
 */
type Handling = 'reads' | 'fills' | 'adds' | undefined;

/** What a condition asks of the text of an expression, in words that `isSo` takes, and whether it holds where that is so. */
interface AskedOfText {
  readonly on: Expr;
  readonly words: readonly string[];
  readonly is: boolean;
}

/** A whole number that the code writes, as `1` and `-1`. */
function integerOf(expr: Expr): number | undefined {
  if (expr.kind === 'unary' && expr.op.trim() === '-') {
    const number = integerOf(expr.operand);
    return number === undefined ? undefined : -number;
  }
  return expr.kind === 'literal' && /^\d+$/.test(expr.text) ? Number(expr.text) : undefined;
}

/** The sign of a comparison whose sides are turned round. */
const turned = (op: string): string =>
  op.startsWith('<') ? `>${op.slice(1)}` : op.startsWith('>') ? `<${op.slice(1)}` : op;

/** Whether a text of a variable meets a condition, or `undefined` where that is not known (`Resolver.testsOf`). */
type TextTest = (text: Text) => boolean | undefined;
/** What a condition says of the texts of a local variable (`Resolver.testsOf`). */
interface LocalTest {
  readonly local: Local;
  readonly test: TextTest;
  readonly without?: Without | undefined;
  /** The texts that it is one of where the condition holds. */
  readonly oneOf?: Texts;
}
const negated = (is: boolean | undefined): boolean | undefined => (is === undefined ? undefined : !is);
/** Whether a text is one in small letters, in any case of its own: `==` of two texts does not count the case. */
const sameText: (text: Text, to: string) => boolean | undefined = (text, to) => {
  const whole = known(text);
  if (whole !== undefined) return whole.toLowerCase() === to;
  return to === '' && text.some((piece) => piece.k === 'chars' && piece.text !== '') ? false : undefined;
};
const isBlankText: TextTest = (text) => {
  const whole = known(text);
  if (whole !== undefined) return whole.trim() === '';
  return text.some((piece) => piece.k === 'chars' && piece.text.trim() !== '') ? false : undefined;
};
/** Whether a way of a list holds no item. */
const hasNoItem: TextTest = (text) => (text.length === 0 ? true : text.some(isItem) ? false : undefined);

/** The one of several answers that says the least of what is done with a list. */
const leastOf = (answers: readonly Handling[]): Handling => {
  if (answers.length === 0 || answers.includes(undefined)) return undefined;
  return (['adds', 'fills'] as const).find((how) => answers.includes(how)) ?? 'reads';
};

/**
 * What a call does with the list or the map it is given as its argument `index`, as the method of the snapshot it calls
 * says (decision records 0219 and 0231), or what the constructor does with it. `declared` says which type the body declares a variable of a folded name with
 * where the call stands, `true` where it declares one of a type that is not known here, and nothing where it declares
 * none.
 */
type HandedOn = (
  call: Extract<Expr, { kind: 'call' | 'new' }>,
  index: number,
  declared: (folded: string) => DeclaredAs,
) => Handling;
type DeclaredAs = TypeRef | Type | true | undefined;

/**
 * What a method leaves in a list or a map it is handed and fills (decision record 0231): the list, or the list of each
 * key it can change, with the list the call gives where the parameter stands. `null` where that is not known.
 */
type Filled =
  | { readonly list: Texts }
  /** `made` has each key that the method gives a list, once for the conditions of each way in which it does. */
  | { readonly lists: ReadonlyMap<string, Texts>; readonly made: ReadonlyMap<string, Texts> }
  | null;

/**
 * What a method leaves in such a list or map where it ends, and where an exception leaves it, `undefined` where it did
 * nothing to it by then: a `catch` around the call goes on with that.
 */
interface Left {
  readonly ended: Filled;
  readonly stopped: Filled | undefined;
}

/** The texts of the variables where the code can leave what is read, and the conditions on parameters there. */
interface Way {
  readonly texts: Map<Local, Texts | undefined>;
  readonly under: readonly Condition[];
  /** The statement that leaves it, where it is no exception. No `catch` takes that, and a `finally` runs after it. */
  readonly by?: 'return' | 'break' | 'continue' | undefined;
}

/**
 * The most pieces of a list, as a call leaves it, that is followed. Methods that each call the one before twice double
 * the items at each call.
 */
const MOST_ADDED = MOST_PIECES_OF_A_LIST;

/** How often the body of a loop is read at most, where a later round starts with more than the ones before (`loop`). */
const MOST_ROUNDS = 4;
const isLong = (list: Texts): boolean => list.some((text) => text.length > MOST_ADDED);

/** What a call gives the parameters of a method (`Resolver.givenTo`). */
interface GivenArgs {
  readonly given: readonly (Given | undefined)[];
  /** What each argument shows of the conditions of the method (`Shown`). */
  readonly shown: readonly Shown[];
  /** Whether each parameter stands in a text of the method. */
  readonly stands: readonly boolean[];
  /** The place of each argument. */
  readonly places: readonly (Pos | undefined)[];
}

/** An object that a method makes anew for each of its calls: its class, and the place of the `new` (`Resolver.forCallsOf`). */
interface MadeForCalls {
  readonly cls: ClassInfo;
  readonly place: string;
}

/** How many calls that ask each other for an object its place names at most, beside the `new` (`madeFor`). */
const MOST_FOR_CALLS = 3;

/** The object whose variables another one was given something of (`Resolver.makerOf`). */
interface Maker {
  /** The numbers that it has among what the other one holds (`Resolver.handedTo`). */
  readonly of: ReadonlySet<number>;
  /** The object, `undefined` where it is the one that the member is of. */
  readonly maker: ObjectReached['on'];
  /** What holds of where the code makes it, as far as that is known (`madeAt`). */
  readonly made: Condition | undefined;
  /** Only the member that makes it gives it something. */
  readonly isKept?: boolean;
}

/** An object that a member puts into a map of a static variable (`Resolver.objectsKept`, decision record 0263). */
interface KeptObject {
  readonly key: Texts;
  /** The number of the object in the member that puts it there. */
  readonly of: number;
  /** The place where the code makes it (`ObjectReached.made`). */
  readonly made: string;
  /** What its variables hold that hold a text, by their numbers, as far as the member follows them. */
  readonly holds: ReadonlyMap<number, Texts>;
  readonly under: readonly Condition[];
}

/** An object that a member puts into such a map, with what it holds after each way on which the member ends. */
interface KeptThere extends Omit<KeptObject, 'holds'> {
  readonly ends: { readonly of: ReadonlyMap<number, Texts>; readonly under: readonly Condition[] }[];
}

/** What is noted while a member is read for the objects that it puts into such a map. */
interface Keeping {
  readonly map: VarInfo;
  readonly from: ComponentKey;
  readonly found: KeptThere[];
  /** Whether it puts something there that is not known. */
  open: boolean;
  readonly outer: Keeping | undefined;
  /** What is known of other maps while this one is worked out, as far as it hangs on that (`Resolver.objectsKept`). */
  readonly meanwhile: Map<VarInfo, readonly KeptObject[] | null>;
}

/** The methods of a map that ask for something, or put something under a key, and hand the map to nothing. */
const ASKS_OF_A_MAP: ReadonlySet<string> = new Set([
  'get',
  'put',
  'containskey',
  'isempty',
  'size',
  'keyset',
  'clear',
  'remove',
]);

/** What a method leaves in a list or a map it fills, with what the call gives it. */
interface Leaves extends GivenArgs {
  readonly what: NonNullable<Filled>;
  /** The parameter that the list or the map is, by its place in the list of parameters. */
  readonly index: number;
}

/** A list or a map of a member that a call hands to methods that fill it, as their parameter `index`. */
interface Handed {
  readonly name: string;
  readonly local: Local;
  readonly index: number;
  readonly fillers: readonly MethodInfo[];
}

/** Whether a type, as the code writes it, is of a list, a set or an array. */
const isList = (type: TypeRef): boolean => type.array > 0 || /^(?:list|set)$/i.test(type.name);

/** Whether a type, as the code writes it, is of a map. */
const isMap = (type: TypeRef): boolean => type.array === 0 && /^map$/i.test(type.name);

/** How many lists, sets and maps stand in each other in a type: 2 for `Map<Id, List<Account>>`, and 0 for a record. */
function depthOf({ name, args, array }: TypeRef): number {
  const of = args.at(-1);
  return array + (/^(?:list|set|map)$/i.test(name) ? 1 + (of === undefined ? 0 : depthOf(of)) : 0);
}

/** The local variables a body declares with a type that `which` takes, by folded name. */
function declaredAs(body: Stmt, which: (type: TypeRef) => boolean): Set<string> {
  const names = new Set<string>();
  const walk = (stmt: Stmt | undefined): void => {
    if (stmt === undefined) return;
    switch (stmt.kind) {
      case 'local':
        if (which(stmt.type)) {
          for (const one of stmt.vars) names.add(foldName(one.name.text));
        }
        return;
      case 'block':
        stmt.stmts.forEach(walk);
        return;
      case 'if':
        walk(stmt.then);
        walk(stmt.else);
        return;
      case 'for':
        stmt.init.forEach(walk);
        walk(stmt.body);
        return;
      case 'foreach':
      case 'while':
        walk(stmt.body);
        return;
      case 'try':
        walk(stmt.block);
        for (const clause of stmt.catches) walk(clause.block);
        walk(stmt.finally);
        return;
      case 'switch':
        for (const when of stmt.whens) walk(when.block);
        return;
      case 'runas':
        walk(stmt.block);
        return;
      case 'expr':
      case 'return':
      case 'throw':
      case 'dml':
      case 'break':
      case 'continue':
      case 'other':
        return;
    }
  };
  walk(body);
  return names;
}

// ---------------------------------------------------------------- reading a member

/**
 * The texts that name the objects of the records, the tokens or the describes that the variables of a member can hold
 * which it gives others than those they start with, by the place where a variable is declared (decision record 0257):
 * what is known of them, and what is found while the member is read to learn it.
 */
interface ObjectsHeld {
  readonly known: ReadonlyMap<string, Texts>;
  readonly found?: Map<string, Texts>;
}

interface Local {
  readonly type: Type;
  /** Never assigned again and declared with an object that the member makes with `new` (`Value.object`). */
  readonly object?: ObjectReached;
  readonly declared?: Type;
  /** The place where it is declared, where the member gives it others than the records it starts with (`ObjectsHeld`). */
  readonly holds?: string;
  /** Where the variable is never assigned again and starts with what `stripInaccessible` gives. */
  readonly stripped?: Stripped;
  /**
   * Where the variable is never assigned again and the member changes no field of its record: its number, which a
   * condition on the record it holds names, so that the fields of one record it holds go together (decision record 0171).
   */
  readonly subject?: number;
  /** Where the code declares a variable that has such a number: the same place each time the member is read. */
  readonly declaredAt?: Pos;
  /**
   * Where the variable is never assigned again and is declared with a field of a record that such a number names: it
   * holds that text of the record, and is `null` only where the record gives the field none (decision record 0255).
   */
  readonly ofField?: true;
  /** How many loops the variable is declared in, where it is declared in one. */
  readonly depth?: number;
  /**
   * A list or a set whose items the resolver follows, as nothing the member does with it can change them unseen
   * (decision record 0180). It keeps them as texts of its own (`Value.list`).
   */
  readonly followed?: true;
  /**
   * Beside `followed`: the items are records of this custom metadata type, and the texts are their names (decision
   * record 0255).
   */
  readonly ofRecords?: string;
  /** A map of texts to lists of texts whose lists the resolver follows (decision record 0217). */
  readonly map?: FollowedMap;
  /** Never assigned again and declared with an id, or a text of records, whose object is named (`Value.objects`). */
  readonly objects?: Texts;
  /** Never assigned again and declared with a value that `Resolver.literal` takes: it holds that value. */
  readonly literal?: true;
  /** Assigned again, and only ever given such values (`Resolver.isGivenLiterals`). */
  readonly literals?: true;
  /** Never assigned again and declared with a text that is put together of parts (`Resolver.likeOf`). */
  readonly like?: Like;
  /** Of the type `Boolean`, never assigned again and declared with a condition: what that says (decision record 0264). */
  readonly says?: Holding;
  /** Never assigned again, and the parts of a text that `split` made, which text and by which sign (`askedOfText`). */
  readonly cut?: Pick<AskedOfText, 'on' | 'words'> | undefined;
  /** Never assigned again and declared with the name of an object (`namesObject`): the texts are every one it can be. */
  readonly ofObject?: true;
  /**
   * Of the list of a key of a map that is a parameter (`FollowedMap.start`): the list the call gives, which the variable
   * holds until the method gives the key another (decision record 0231).
   */
  readonly given?: Texts;
  /** Never assigned again and declared with a parameter that the method never assigns: the place of the parameter. */
  readonly handed?: number;
  /** Never assigned again and declared with a variable of the class: the number of that (`Resolver.heldNumber`). */
  readonly number?: number;
  /** It is a variable of a class whose text the member gives (`Resolver.withOwnTexts`, decision record 0259). */
  readonly ofClass?: HeldVar;
  /**
   * It stands for a variable of an object that the member makes, or that a call hands it which made it, by the number
   * of the object, the number of the variable and the place where the code makes the object (decision record 0261): the
   * member follows what the variable holds as it follows a variable of its own.
   */
  readonly inObject?: {
    readonly of: number;
    readonly variable: number;
    readonly made: string;
    /** The mark of the object (`Resolver.begins`), which a way holds on which it is made. */
    readonly since?: Local | undefined;
  };
  /** It stands for the object that a variable of a class holds since the member gave it one (decision record 0261). */
  readonly keeps?: VarInfo;
  /**
   * It stands for the object that a local variable holds which the member assigns again (decision record 0263), as
   * `keeps` does for a variable of a class.
   */
  readonly isOfLocal?: true;
  /** Of a variable that the member assigns again: what stands for the object that it holds (`isOfLocal`). */
  readonly holdsObject?: Local;
}

/** What a variable of a class holds where a member calls a method that uses it, at the name of the method. */
interface SeenText {
  readonly texts: Texts | undefined;
  readonly under: readonly Condition[];
  readonly at: Name;
}

/**
 * The lists of a map of texts to lists of texts that a member follows (decision record 0217): a variable of its own for
 * the list of each key, which is followed as a list is, and one whose texts say whether every key is known.
 */
interface FollowedMap {
  /**
   * By the key, as the code writes it: a key of a map of texts counts the case. A key that is a parameter of the method
   * that is read is named by the parameter (`keyOfParam`), and is then the only one (decision record 0231).
   */
  readonly lists: Map<string, Local>;
  /**
   * Every key the code was found to use, also one that holds no list, with a text that is the key: one that metadata
   * holds counts as such among the texts of a value (decision record 0239).
   */
  readonly keys: Map<string, Text>;
  /** Each key that `put` gives a list, once for the conditions of each way in which it does (decision record 0259). */
  readonly made: Map<string, Texts>;
  /** Its texts are `WHOLE` while the code adds only to lists of keys it knows, and nothing once it does not. */
  readonly whole: Local;
  /** The type of a list of the map. */
  readonly list: Type;
  readonly depth?: number;
  /** Of a map that is a parameter of the method that is read: the list of each key as the call gives it (record 0231). */
  readonly start?: (key: string) => Text;
  /** Whether the code can use the set `keySet()` gave once the map holds another key (`keysKept`). */
  readonly keysKept: boolean;
}

/** What `FollowedMap.whole` holds while every key the code uses is known. */
const WHOLE: Texts = [[]];

/** No text at all. */
const NOTHING: Texts = [];

/** A text, or a list, of which nothing is known. */
const NOT_KNOWN: Texts = [holeText(undefined, 'text')];

/** What a member runs and gives (`Resolver.runBelow`). */
interface Below {
  readonly members: ReadonlySet<ComponentKey>;
  readonly gives: ReadonlySet<number>;
}

/**
 * What the variables of an object hold that each of several ways gives back (`Worked.holds`): of a variable that every
 * way follows, what it holds after any of them, under the conditions of that way.
 */
function heldByEach(
  ways: readonly { readonly of: ReadonlyMap<number, Texts>; readonly under: readonly Condition[] }[],
): ReadonlyMap<number, Texts> {
  const held = new Map<number, Texts>();
  const [first, ...rest] = ways;
  for (const variable of first?.of.keys() ?? []) {
    if (!rest.every((way) => way.of.has(variable))) continue;
    const texts = eitherUnder(ways.map((way) => ({ texts: way.of.get(variable) ?? [], under: way.under })));
    if (isFollowed(texts)) held.set(variable, texts);
  }
  return held;
}

/** Whether what a method leaves a variable of its object, by its number, is what the variable holds before the call. */
const isAsBefore = (text: Text, variable: number): boolean => {
  const alone = variableAlone(text);
  return alone?.variable === variable && [alone.key, alone.changed, alone.through].every((one) => one === undefined);
};

/** Whether a map whose lists are followed knows every key the code used (`FollowedMap.whole`). */
const isWhole = (texts: Texts | undefined): boolean => texts?.every((text) => text.length === 0) === true;

/** A loop that is read (decision record 0232). */
interface Loop extends InLoop {
  /** What its rounds make of a variable, or of the list of a key of a map. */
  readonly of: (local: Local) => InRounds;
  readonly rounds: ReadonlyMap<Local, InRounds>;
  /** Whether a round after the first is read. */
  later: boolean;
}

interface InRounds {
  readonly rounds: Rounds;
  /**
   * Stands for the variable in `Context.texts` while a later round is read: what the rounds before made by adding to it,
   * which the round adds nothing to. A statement that gives the variable another text or list takes it away.
   */
  readonly kept: Local;
}

interface Scope {
  readonly vars: Map<string, Local>;
  readonly parent: Scope | undefined;
}

interface Context {
  /** The member the references start from. */
  readonly from: ComponentKey;
  readonly unit: UnitInfo;
  readonly cls: ClassInfo;
  /** How often the body assigns to a name. */
  readonly assigned: ReadonlyMap<string, number>;
  /** The variables whose record the body changes (`recordsChanged`). */
  readonly changed?: ReadonlySet<string>;
  /** Whether a call of the body only reads a list it is handed (decision record 0219). */
  readonly handed?: HandedOn;
  /** The names the body uses as a list in a way that can change its items unseen (`listsLetGo`). */
  readonly letGo?: ReadonlySet<string>;
  /** The bodies of the member, where it has some, which `Resolver.heldBy` asks about. */
  readonly bodies?: readonly (Stmt | Expr | undefined)[];
  /** The names the body uses as a map in a way that can change one of its lists unseen (decision record 0217). */
  readonly mapsLetGo?: ReadonlySet<string>;
  /** The names that the body only ever gives a new list or map (`namesOfNew`). */
  readonly ofNew?: ReadonlySet<string>;
  /** Those of maps of texts to texts, worked out where the member declares one (decision record 0259). */
  readonly textMapsLetGo?: () => ReadonlySet<string>;
  /** What the body does with the lists of records it names, and whether it asks for the object of a record (0257). */
  readonly records?: RecordsUsed;
  readonly asksForObjects?: boolean;
  /** The objects of the records that the variables hold which the member gives others (`Resolver.objectsHeld`). */
  readonly objects?: ObjectsHeld;
  /**
   * How many parameters the method that is read has. The object of the records, or of the token, that a call gives its
   * parameter `n` is a parameter of its own, with the number `arity + n` (decision record 0257).
   */
  readonly arity?: number;
  /** The parameters of that kind whose object is known of what Salesforce gives them (`Resolver.givenBySalesforce`). */
  readonly bySalesforce?: Set<number>;
  /**
   * The loops around the statements that are read, from the outermost: for each, the number the first variable declared
   * in it gets (`Resolver.subjects`), so that a variable of a loop is told from one declared before it.
   */
  loops?: readonly number[] | undefined;
  /** What the loops around the statements that are read do to the variables, from the outermost (`Loop`). */
  building?: readonly Loop[] | undefined;
  /** Nothing is reported: the value of a constant is worked out for a use somewhere else. */
  readonly quiet: boolean;
  /** What the member is read to learn is for the member itself, or for what its calls need of it (`objectsHeld`). */
  readonly learnsFor?: 'itself' | 'calls';
  /** The type of what the body gives back: of a method, of the getter of a property, of a variable it sets. */
  readonly returns: Type;
  scope: Scope;
  /**
   * The texts each local variable can be at the place that is read, where the code shows them. A branch reads its
   * statements with a copy, and the copies are put together after it.
   */
  texts: Map<Local, Texts | undefined>;
  /**
   * The variables that stand for those of the objects that the member follows, and for the objects that variables of
   * classes hold (`Local.inObject`, `Local.keeps`), by what they stand for.
   */
  followed?: Map<string, Local>;
  /** Whether the member marks where it makes each object (`Resolver.begins`). */
  marks?: boolean;
  /** Whether the statements that are read cannot go on after the place that is read: after `return` or `throw`. */
  ended?: boolean;
  /**
   * The line in which the statement stands that is read (`Resolver.lineAt`): statements that run one after another
   * wherever the first of them runs.
   */
  line?: number | undefined;
  /** How many blocks of a `try` with a `catch` stand around what is read: a clause takes what is thrown there. */
  tries?: number | undefined;
  /** The parameters of the method that is read, by their variables, with their places in the list of parameters. */
  readonly params?: ReadonlyMap<Local, number>;
  /**
   * The conditions on parameters under which the statements that are read run, as far as the branches around them
   * say (decision record 0170). What the method gives back and what it does with a text are made under them.
   */
  under?: readonly Condition[];
  /**
   * What the body gives back is gathered here, where the texts a method gives back are worked out: the texts, and the
   * type of the records of a custom metadata type (`Worked.records`).
   */
  readonly gives?: {
    readonly ways: { readonly texts: Texts; readonly under: readonly Condition[] }[];
    unknown: boolean;
    /** Whether every `return` gives back `null`, so that the method gives no text. */
    isNull?: boolean;
    records: Type | undefined;
    /** The objects of the records it gives back, or of those that a query locator it gives back finds. */
    readonly objects: Texts[];
    /** What the map gives that it gives back, where every way gives one kept by the names of objects, else `null`. */
    byName: GivenByName | null | undefined;
    /** Where the code makes the object that every `return` gives back (`ObjectReached.made`), `null` where that differs. */
    made?: string | null;
    /** Whether the object is one that the member makes for its own in every `return` (`ObjectReached.from`). */
    isOwn?: boolean;
    /** What the variables of the object hold that each `return` gives back, as far as the member follows them. */
    readonly holds: { readonly of: ReadonlyMap<number, Texts>; readonly under: readonly Condition[] }[];
  };
  /** Where a member is worked out for its callers (`Resolver.work`): what it does with a text that holds a parameter. */
  readonly uses?: Use[];
  /**
   * Where a member is worked out for its callers: the methods its calls can run, each with what its calls give the
   * parameters, and its calls of no known class.
   */
  readonly calls?: Map<MethodInfo, GivenTo[]>;
  /** Where a member is worked out for its callers: the objects that it calls each method on (`Worked.reached`). */
  readonly reached?: Map<MethodInfo, Set<string | undefined>>;
  /** Where a member is worked out for its callers: the methods it calls on an object it did not make (`Worked.onOld`). */
  readonly onOld?: Set<MethodInfo>;
  /** Where a member is worked out for its callers: the objects that it hands each method (`Worked.hands`). */
  readonly hands?: Map<MethodInfo, Map<number, Set<string | undefined>>>;
  /** Where a member is worked out for its callers: the variables it gives other objects a text (`Worked.givesOthers`). */
  readonly givesOthers?: Map<number, boolean>;
  readonly unknownCalls?: Set<string>;
  /** Where a member is worked out for its callers: the places in `uses` of those of one text (`Resolver.keep`). */
  readonly kept?: Map<string, readonly number[]>;
  /** Where a member is worked out for its callers: what it puts into variables of classes (`Worked.puts`). */
  readonly puts?: Put[];
  /**
   * The variables of classes whose text the member gives, itself or through a method it calls, each as a variable of its
   * own, with what it holds where the member starts (decision record 0259).
   */
  readonly own?: ReadonlyMap<Local, Texts | undefined>;
  /** Where a member is worked out for its callers: what those variables hold where it ends (`Worked.leaves`). */
  readonly ends?: Map<HeldVar, { readonly texts: Texts; readonly under: readonly Condition[] }[]>;
  /** What those variables hold where the member calls a method that uses them, until it gives them another text. */
  readonly seen?: Map<Local, SeenText[]>;
  /**
   * The uses of texts of which some are left out (`Resolver.leftOut`), and where the member is reported those of which
   * none is.
   */
  readonly cut: Set<string>;
  readonly whole?: Map<string, Omit<Use, 'id'>>;
  /** Where a member is worked out for its callers: what its uses of texts leave to them (`Worked.left`). */
  readonly left?: Map<string, LeftToCalls>;
  /** The arguments whose list or map a call filled, until the call was read (`Resolver.fill`). */
  readonly filled: Set<Expr>;
  /** Where a member is worked out for its callers: what it leaves in each parameter that it fills (`Worked.fills`). */
  readonly fills?: Map<number, Left>;
  /** Where the member is worked out for its callers: `Worked.added`. */
  readonly added?: Map<number, Texts>;
  /**
   * Where the code that is read can be left before its end, in a `try` or in a method that fills a parameter (decision
   * record 0231): at a `return`, and by an exception at a `throw`, at a call that can end so, and before a statement that
   * gives a variable, or a key of a map, another value. What any other statement does is in what the variables hold
   * after it.
   */
  stops?: Way[] | undefined;
  /** Only what a `return`, a `break` or a `continue` leaves is noted there: a loop asks for that, and nothing else. */
  leavesOnly?: boolean | undefined;
  /** The method that is read and reported, whose parameters of the type `String` its calls give. */
  readonly method?: MethodInfo;
  /** The places where such a parameter enters a text. */
  readonly args?: Set<string>;
  /** The places where a variable of its object does that its calls read (`Resolver.readByCalls`). */
  readonly ofObject?: Set<string>;
  /**
   * The places where something else that is not known enters a text too, and those of a parameter in a name that
   * holds something else that is not known: what the method says there is its own (`Resolver.silent`).
   */
  readonly blocked?: Set<string>;
  /**
   * While a use of a text of a method that is called is read again at the call, at `at`: the names that stand there
   * are of the method, which reports them, unless `all` says that what the caller gives makes them its own. `cut` is
   * where the part stands that stands for the texts that are left out (decision record 0233), which no call of the
   * caller gives, also where a parameter of the caller stands there. `said` is what the method says of the query or the
   * search that is read again: what else stands at the call is the caller's too (decision record 0234). `unread` is set
   * while a text of it is not read as one: who gives characters of it says so, since what it gives is lost with it.
   * `ofCaller` is set while a text of it is read whose object the caller names and of which the method knows more, but
   * not beside that object (decision record 0239).
   */
  replay?:
    | {
        readonly at: Pos;
        all: boolean;
        readonly cut?: string | undefined;
        readonly said?: Said | undefined;
        unread?: boolean;
        ofCaller?: boolean;
      }
    | undefined;
  /** The checks of the access of the user to an object the member makes, by the folded name of the object. */
  checks?: { readonly object: string; readonly at: Pos }[];
}

/** A field that the code asks an object for, or any object where the object is not known, as `Resolver.askedFor` has it. */
const askedName = (object: string, field: string): string => foldName(`${object}.${field}`);

/**
 * What a member does with a text, where the text holds a parameter of the member, so that each call can read it again
 * with what it gives the parameter (decision record 0091): a field, a relationship or an object it names, a class, or
 * a query or a search.
 */
type Sink =
  | { readonly k: 'field'; readonly kind: 'reads' | 'writes'; readonly record: RecordType }
  | { readonly k: 'relationship'; readonly method: string; readonly record: RecordType }
  | { readonly k: 'fieldMap'; readonly object: string | undefined }
  /**
   * A field of an object that a text names too: each text is a pair of the two (decision record 0238). With `kind`, a
   * field that is read or written on a record of the object, or a relationship of it where `step` says so, which leads
   * to a list where `children` does (decision record 0257).
   */
  | ({ readonly k: 'fieldOf' } & ReadOfObject)
  /**
   * A field that the code asks an object for before it uses it, of `object`, or of the object that a text names too
   * where it is a pair of the two (decision record 0266).
   */
  | { readonly k: 'asks'; readonly object: string | undefined; readonly isPair: boolean }
  /** What DML writes of records whose object a text names (decision record 0257). */
  | { readonly k: 'dml'; readonly op: string; readonly mode?: StatementMode }
  | { readonly k: 'object' }
  /** A record of a custom metadata type, and a field set of an object (decision record 0092). */
  | { readonly k: 'record'; readonly object: string }
  | { readonly k: 'fieldSet'; readonly object: string | undefined }
  /** `Type.forName`, with the namespace in front of the name where `space` says so. */
  | { readonly k: 'class'; readonly space: boolean }
  /** The address of a request, which names a named credential after `callout:` (decision record 0097). */
  | { readonly k: 'credential' }
  /** What the member puts into a variable of a class, by its number, under the key `of` of a map (record 0235). */
  | { readonly k: 'put'; readonly variable: number; readonly of?: string }
  /**
   * A query or a search, with the mode the method's call of `Database` or `Search` gives it, and the nearest check of
   * each object the method makes before it, by the folded name of the object (decision record 0130).
   */
  | {
      readonly k: 'text';
      readonly kind: 'soql' | 'sosl';
      readonly mode?: StatementMode;
      readonly checks?: readonly CheckOf[];
    };

/**
 * What says that an object lacks a field: the description of the org, or its name, which no custom object can have
 * (`sure`), or the files, of which none defines it.
 */
type Lacks = 'no' | 'sure' | 'files';

/** How the code uses a field of an object that a text names: `Sink`. None for the token of the field. */
interface ReadOfObject {
  readonly kind?: 'reads' | 'writes';
  readonly step?: true;
  readonly children?: true;
  /**
   * The use can be one that is never made on a record of the object, so that a field can be one that only some of the
   * objects have: the member asks for the object of a record, or a call that hands one on can run several methods.
   */
  readonly asks?: true;
  /** The object is that of what a call gives the method: the method says itself where one gives none that is known. */
  readonly given?: true;
}

type RecordType = Extract<Type, { k: 'record' }>;

/** One of what a record can be (`or`): a record, or one behind a name that was not followed. */
type RecordWay = RecordType | Extract<Type, { k: 'beyond' }>;

/**
 * Where a query has no field after `SELECT` or no condition after `WHERE`, or a search orders an object without a field:
 * a text without its optional parts can be so. Salesforce refuses all three, and the parser takes the next word for a
 * field.
 */
const WITHOUT_ITS_PART = /\b(?:select|where)\s+(?:and|or)\b|\(\s*order\s+by\b/i;
const isWithoutItsPart = (source: string): boolean =>
  WITHOUT_ITS_PART.test(source) && WITHOUT_ITS_PART.test(source.replace(/'(?:[^'\\]|\\.)*'/g, "''"));

/**
 * Where a query reads no field of related records, as `(SELECT  FROM Lines__r)` of a list that holds no name: Salesforce
 * refuses the query. Code that leaves the brackets out of such a query makes another text (decision record 0263).
 */
const OF_NO_FIELD = /\(\s*select\s+from\b/i;

/** The first number of what a member gives another object than its own (`Resolver.handedTo`, `ObjectReached.of`). */
const HANDED = 500_000;

/** The objects of Salesforce whose records are the objects of an org, and their fields. */
const DEFINITIONS: ReadonlySet<string> = new Set(['entitydefinition', 'fielddefinition', 'entityparticle']);

/** The fields that hold the name of a record of a custom metadata type, or of the object or the field it looks up. */
const NAMES_OF_DEFINITIONS: ReadonlySet<string> = new Set(['developername', 'qualifiedapiname']);

/** What a member keeps for its callers while it is worked out (`Resolver.workOut`). */
type Working = Required<
  Pick<
    Context,
    'gives' | 'uses' | 'calls' | 'unknownCalls' | 'kept' | 'fills' | 'added' | 'puts' | 'cut' | 'left' | 'ends'
  >
>;

/** What tells apart the conditions of queries that compare a field with a parameter (decision record 0230). */
const askedKey = (one: Asked): string =>
  JSON.stringify([foldName(one.field), one.holds, one.ofBoolean, one.param, one.ofItem === true]);

interface Use {
  /** What the use is, the same wherever its member is worked out or reported (`Resolver.useOf`). */
  readonly id: number;
  readonly sink: Sink;
  /** The name of the method that takes the text, as `get`, which stands for it where nothing else says where. */
  readonly name: Name;
  readonly slots: readonly (Texts | undefined)[];
  /**
   * What the member says of a query or a search, and the methods it hands the text to (`Resolver.saying`), asked for
   * where a call reads it again.
   */
  readonly said?: () => Said;
}

/** What a member says of a query or a search of which a part that no call gives it cannot be read (`Said`). */
const NOT_READ = 'not read';

/** What a member says of a query or a search that a call of it reads again (`Resolver.saidOf`). */
interface Said {
  readonly what: ReadonlySet<string>;
  /**
   * Whether the member can know more of the query than the texts that a call reads again: the list of a key that a
   * variable of a class gives is known only where the member is reported (`Resolver.keysLater`).
   */
  readonly more: boolean;
}

/** Whether the texts of a use hold every text that those of another one hold, each in its place. */
const holdsSlots = (slots: Use['slots'], others: Use['slots']): boolean =>
  slots.length === others.length &&
  others.every((other, index) => {
    const slot = slots[index];
    if (slot === undefined || other === undefined) return slot === other;
    const known = new Set(slot.map(itemKey));
    return other.every((text) => known.has(itemKey(text)));
  });

/** What a member does, worked out once without reporting anything, as its callers need it (decision record 0091). */
interface Worked {
  /** The texts a method gives back, with a part for each parameter. `null`: no text known. */
  readonly gives: Texts | null;
  readonly uses: readonly Use[];
  /**
   * The type of the records of a custom metadata type a method gives back, one or a list of them, with those that its
   * queries chose, where they chose each (decision record 0230). The parameters that `asked` of the type names are those
   * of the method.
   */
  readonly records: Type | undefined;
  /**
   * The texts that name the objects of the records a method gives back, or of those that a query locator it gives back
   * finds (decision record 0257).
   */
  readonly objects: Texts;
  /** What a map gives that a method gives back and that is kept by the names of objects, as that of a global describe. */
  readonly byName?: GivenByName;
  /** Of a method that gives back an object it makes, the place of the `new` (`ObjectReached.made`). */
  readonly made?: string;
  /** Beside `made`: the method makes it, or a method that it calls on its own object (`ObjectReached.from`). */
  readonly isOwn?: boolean;
  /**
   * Beside `made`: what the variables of that object that hold a text hold where the method gives it back, by the number
   * of the variable, with a part for each parameter (decision record 0261). A variable that the method does not follow
   * on every way is not in it.
   */
  readonly holds?: ReadonlyMap<number, Texts>;
  /**
   * The texts that name the objects of the records that a method can leave in each list or map it is given to which it
   * adds, by the place in the list of parameters (decision record 0257).
   */
  readonly added: ReadonlyMap<number, Texts>;
  /** The methods and constructors of the snapshot that its calls can run, with what the calls give each parameter. */
  readonly calls: ReadonlyMap<MethodInfo, readonly GivenTo[]>;
  /**
   * The objects that its calls run each method on (decision record 0259): the place where the code makes one
   * (`ObjectReached.made`), `this` for its own, `handedAs` of a parameter for one that the member is handed (decision
   * record 0263), and `undefined` for one that is not known.
   */
  readonly reached: ReadonlyMap<MethodInfo, ReadonlySet<string | undefined>>;
  /** The objects that its calls hand each method, by the place of the parameter, as `reached` names them. */
  readonly hands: ReadonlyMap<MethodInfo, ReadonlyMap<number, ReadonlySet<string | undefined>>>;
  /** Those of its `calls` that can run on an object that was there before the member ran: on any but one it makes. */
  readonly onOld: ReadonlySet<MethodInfo>;
  /**
   * The variables of objects, by their numbers, that it gives a text of another object than its own, and whether one of
   * those objects was there before the member ran.
   */
  readonly givesOthers: ReadonlyMap<number, boolean>;
  /**
   * The name and the number of arguments of each call it makes of no class known here (`name/2`), and with a dot in
   * front (`.name/2`) where the call is made on a value, which can run no static method (`unknownCall`).
   */
  readonly unknownCalls: ReadonlySet<string>;
  /** What the method leaves in each list or map it is handed and fills, by the place of the parameter (record 0231). */
  readonly fills: ReadonlyMap<number, Left>;
  /** What the member puts into variables of classes, where its calls have no say in it (decision record 0235). */
  readonly puts: readonly Put[];
  /**
   * What the texts of variables of classes that the member gives are where it ends, by the number of the variable
   * (decision record 0259). The variable itself stands in them for what it holds where the member starts.
   */
  readonly leaves: ReadonlyMap<number, Texts>;
  /** The uses of texts of which some are left out, by what the use does and where (decision record 0233). */
  readonly cut: ReadonlySet<string>;
  /** What each use of a text leaves to the calls of the member, by what the use is and where (`Resolver.handsOn`). */
  readonly left: ReadonlyMap<string, LeftToCalls>;
}

/**
 * What a use of a text leaves to the calls of a member, where the member is worked out for them: the parameters that
 * stand in it, and the places of what is not known there, whatever a call gives (decision record 0239).
 */
interface LeftToCalls {
  readonly params: Set<number>;
  readonly unknown: Set<string>;
  /** Whether some of its texts are left out, which can hold any parameter, and which `sayLeftOut` says. */
  cut: boolean;
}

/** The modifiers of access of a member, folded. One without any is private. */
const ACCESS_MODIFIERS: ReadonlySet<string> = new Set(['private', 'protected', 'public', 'global', 'webservice']);

/**
 * What makes a method callable from outside the snapshot: an annotation of Lightning, of a flow, of Visualforce
 * remoting, of REST or of a namespace, beside the modifiers `global` and `webservice`.
 */
const CALLED_FROM_OUTSIDE: ReadonlySet<string> = new Set([
  'auraenabled',
  'invocablemethod',
  'remoteaction',
  'httpget',
  'httppost',
  'httpput',
  'httppatch',
  'httpdelete',
  'namespaceaccessible',
]);

/** The annotations of a method whose parameters Salesforce makes of the JSON of a request, objects of a class too. */
const TAKES_JSON: ReadonlySet<string> = new Set([
  ...['remoteaction', 'httpget', 'httppost', 'httpput', 'httppatch', 'httpdelete'],
]);

/** The place of what has none in the code. */
const NOWHERE: Pos = { line: 0, column: 0 };
/** Whether `a` stands before `b` in a file. */
const before = (a: Pos, b: Pos): boolean => a.line < b.line || (a.line === b.line && a.column < b.column);

/** Whether a word of a text that was put together stands for a part of it that is not known. */
const isFilled = (put: Composed, word: Name | undefined): boolean =>
  word !== undefined && put.filled.some((one) => word.at.column > one.start && word.at.column <= one.end);

/** What a text of a query reads: an object, with the fields it names of it. */
interface ReadOfText {
  readonly object: Name;
  readonly fields: readonly FieldPath[];
}

/** A text of a query or a search, put together to be read, and what was read of it. */
interface ParsedText {
  readonly text: Text;
  readonly put: Composed;
  /** Whether nothing of the text is known. */
  readonly whole: boolean;
  readonly read: Query | Search | undefined;
  /** Where the names of fields start that the object is not taken to have: those of another one (`heldTogether`). */
  readonly ofOthers?: ReadonlySet<number>;
}

/**
 * The texts of one query or search, without the word after `WITH` that says how it runs, such as `USER_MODE`, where a
 * method gives the word back, and only some of the texts that read one object hold it, or a part that can be left out
 * does (decision record 0259): a builder adds the word only when it is asked to, and whether it was asked is not known.
 * A word that the member writes itself, on some of its ways, is told of those ways.
 */
function inOneMode(texts: readonly ParsedText[]): readonly ParsedText[] {
  const modes = texts.map(({ text, put, read }) => {
    if (read === undefined) return undefined;
    const { mode } = read;
    const word = mode === undefined ? '' : foldName(mode.text);
    // Every character of a text that a method gives back stands at its call. Read again at a call, so does every
    // character of the method that is called, and the mark of the word says where it stood.
    const start = mode === undefined ? 0 : mode.at.column - 1;
    const [first, second] = mode === undefined ? [] : put.places.slice(start, start + 2);
    const isAtOne = first !== undefined && second !== undefined && samePlace(first, second);
    const mark = mode === undefined ? undefined : put.marks.get(start);
    const isGiven = mark === undefined ? isAtOne : mark.given === true;
    const isLeft = word !== '' && piecesWith(text, word).some((piece) => piece.only !== undefined);
    return { object: 'from' in read ? foldName(read.from[0]?.text ?? '') : '', word, isLeft, isGiven };
  });
  return texts.map((one, index) => {
    const own = modes[index];
    if (own?.isGiven !== true || one.read === undefined) return one;
    const isKnown = !own.isLeft && modes.every((other) => other?.object !== own.object || other.word === own.word);
    return isKnown ? one : { ...one, read: { ...one.read, mode: undefined } };
  });
}

/** What the resolver needs of a reader of Apex: to read a query or a search that is a text. */
type TextReader = Pick<ApexReader, 'parseQuery' | 'parseSearch'>;

/** What the Visualforce pages and components of a snapshot say of Apex: their controllers, folded, and `words`. */
interface PagesInput extends PageWords {
  /** The classes that are a controller or an extension, by the last name of each, folded. */
  readonly classes: ReadonlySet<string>;
}

interface ResolverOptions {
  readonly reader?: TextReader | undefined;
  readonly pages?: PagesInput | undefined;
}

/**
 * The uses of a method that were read at one call: uses that differ in the method can be the same there. A key is written
 * only of those that do the same with texts of one name, since it holds every condition of them.
 */
class ReadOnce {
  private readonly alone = new Map<string, readonly [Sink, Name, Use['slots']]>();
  private readonly keys = new Map<string, Set<string>>();

  /** Whether the same use was read before, or from now on is. */
  had(sink: Sink, name: Name, slots: Use['slots']): boolean {
    const kind = `${sink.k} ${name.text}`;
    const one = this.alone.get(kind);
    if (one === undefined) {
      this.alone.set(kind, [sink, name, slots]);
      return false;
    }
    const keys = this.keys.get(kind) ?? new Set([JSON.stringify(one)]);
    this.keys.set(kind, keys);
    const key = JSON.stringify([sink, name, slots]);
    if (keys.has(key)) return true;
    keys.add(key);
    return false;
  }
}

class Resolver implements ApexResolver {
  private readonly members = new Map<ComponentKey, MemberInfo>();
  /** Which parameters of a method are of an object that a call gives (`takesObject`). */
  private readonly takeObjects = new Map<MethodInfo, readonly boolean[]>();
  /** The methods and the constructors, by their keys. */
  private readonly methods = new Map<ComponentKey, MethodInfo>();
  private readonly classes = new Map<string, ClassInfo>();
  private readonly pages: PagesInput | undefined;
  /** The classes that a Visualforce page has as its controller, and those that they extend (`isOnPage`). */
  private ofPages: ReadonlySet<ClassInfo> | undefined;
  /** Every class, interface, enum and trigger, also an inner one. */
  private readonly all: ClassInfo[] = [];
  /** The classes and interfaces that extend or implement each, worked out at the first call that needs them. */
  private subtypes: Map<ClassInfo, ClassInfo[]> | undefined;
  /**
   * The events that Salesforce gives the conditions of transaction security policies, by the class of the condition and
   * the classes that it extends, each with the class of the condition (`eventsFor`).
   */
  private events: Map<ClassInfo, { readonly of: ClassInfo; readonly event: string }[]> | undefined;
  /**
   * The names, folded, of the types that classes of the snapshot extend or implement, whole and by their last word, and
   * of every class of the snapshot, also an inner one, worked out at the first call that needs them.
   */
  private heldNames: Set<string> | undefined;
  /** The variables of classes that code of their class fills with the map of every object of the org. */
  private keptDescribes: Set<ComponentKey> | undefined;
  /** What the variables of the classes of each file keep by the names of objects (`keptByName`). */
  private readonly keptNames = new Map<UnitInfo, ReadonlyMap<VarInfo, GivenByName>>();
  /** Whether a method gives back the object it is called on (`givesThis`). */
  private readonly givingThis = new Map<ComponentKey, boolean>();
  /** For the bodies of a member: the names it hands to other code (`namesHandedOn`). */
  private readonly handedNames = new WeakMap<object, ReadonlySet<string>>();
  /** Whether only its constructors give a variable of a class a text (`isKeptAsMade`). */
  private readonly keptAsMade = new Map<ComponentKey, boolean>();
  /** Where the code makes the one object that a variable of a class holds (`madeOnce`), `null` where that is not known. */
  private readonly madeOf = new Map<ComponentKey, string | null>();
  /** The number of what a variable holds now, which is another one once the code gives it something else (`numberNow`). */
  private readonly values = new WeakMap<Local | VarInfo, number>();
  /** The variables among them that hold what something else can change, with their types (`isOwn`). */
  private readonly shared = new Map<Local | VarInfo, Type>();
  /** The number of what a list or a map holds at a place, by what tells the two apart (`numberAt`). */
  private readonly recordsAt = new Map<string, number>();
  /** The variables of classes among those whose records have a number, with what tells each of them (`recordOf`). */
  private readonly recordsRead = new Map<HeldVar, Set<string>>();
  /** The members whose code holds a name (`usersOf`). */
  private users: Map<string, readonly ComponentKey[]> | undefined;
  /** Whether nothing but a test gives a variable of a class records of a custom metadata type (`isLeftEmpty`). */
  private readonly leftEmpty = new Map<ComponentKey, boolean>();
  /** The variables that a loop adds to what it gave them (`InLoop.adds`). */
  private readonly builtInLoops = new WeakSet<Local>();
  /** The records of custom metadata that code makes, once they were asked for (`madeRecords`). */
  private recordsMade: ReturnType<Resolver['madeRecords']> | undefined;
  /** The methods by name, once one was asked for (`methodsByName`). */
  private methodNames: Map<string, MethodInfo[]> | undefined;
  private readonly schema: ApexSchema;
  private readonly types: ApexTypes;
  private ctx: Context | undefined;
  private found = new Map<string, Reference>();
  private issues: AnalysisIssue[] = [];
  private issueIds = new Set<string>();
  /**
   * How the code names the fields and the variables it reads and writes: `field` in code, `soql` in a query and
   * `sosl` in a search, also in an expression that one binds.
   */
  private named: 'field' | 'soql' | 'sosl' | 'text' = 'field';
  /** While the texts of one use name fields: those of which nothing says the object, and the first (`asOneUse`). */
  private used: { first: Name | undefined; readonly names: Set<string> } | undefined;
  private readonly reader: TextReader | undefined;
  /**
   * While a text of a query or a search is read: the places of the names that stand for parts of the text that are
   * not known, and those of them that were met as names.
   */
  private holes: ReadonlySet<Pos> = new Set();
  /** The places among them of values that are `null`, of which nothing is said (decision record 0242). */
  private nones: ReadonlySet<Pos> = new Set();
  /**
   * For the bodies of a member: the names it uses as a list in a way that can change its items, to which `add` and
   * `addAll` belong (`listsLetGo`). Worked out where a list of records that a query chose is declared (`heldBy`).
   */
  private readonly listsChanged = new WeakMap<object, ReadonlySet<string>>();
  /** The texts that each member gives `Database.getQueryLocator`, where it is worked out for its callers. */
  private readonly located = new Map<ComponentKey, Texts>();
  /** The maps of texts to texts that a body lets go, by the body (`textMapsLetGo`). */
  private readonly entriesLetGo = new WeakMap<object, ReadonlySet<string>>();
  private met = new Set<Pos>();
  /** The parts of the text of a query that make up the name of its object, where they are not all known, at its place. */
  private objectPart: { readonly at: Pos; readonly text: Text } | undefined;
  /** Whether what a call gives a list of records is read again (`givesRecords`). */
  private givingRecords = false;
  /** While a text of a query is read: whether what it binds is read as code, which a map gives otherwise. */
  private textBinds = true;
  /** What gives the names of the text that is read their step (decision record 0093). */
  private textRead: TextRead = NO_TEXT_READ;
  /**
   * While the names of a query in brackets that gives rows of `AggregateResult` are read: the place of its object,
   * `line:column`, which each reference of the query holds as `attrs.aggregate` (decision record 0201).
   */
  private aggregateQuery: string | undefined;
  /** How many variables were numbered, so that a condition on the record a variable holds names it (`Local.subject`). */
  private subjects = 0;
  /** While the fields a field set shows are read: they are names that metadata holds. */
  private ofMetadata = false;
  /**
   * What the methods of the snapshot of a folded name and a number of arguments do with a list they are given at a place,
   * by `name/arity/index` (`handlingOf`, decision record 0219).
   */
  private readonly handlings = new Map<string, Handling>();
  /**
   * The questions of `handlingOf` that are open: the place of each in the order they were asked, the first place of an
   * open question that it or a question it asked reaches, and the answer so far (Tarjan's algorithm).
   */
  private readonly openLists = new Map<string, OpenList>();
  /** The open questions of `handlingOf`, in the order they were asked. */
  private readonly openOrder: string[] = [];
  /** The questions of `handlingOf` that are being worked out, the last asked last. */
  private readonly asking: string[] = [];
  /** What each method does with a list or a map it is handed, by the place of the parameter (`handling`). */
  private readonly handled = new Map<MethodInfo, Map<number, Handling>>();
  /** What the texts that are no query look like (`looksOf`), by their kind, and no more than `MOST_NO_QUERIES`. */
  private readonly noQueries = new Set<string>();
  /** The texts that were read as a query or a search, by what `shortOf` makes of each, and no more than `MOST_PARSED`. */
  private readonly parsed = new Map<string, Query | Search>();
  private parsedChars = 0;
  /** Those that could not be read as one, and no more than `MOST_NO_QUERIES`. */
  private readonly unparsed = new Set<string>();
  /** How many questions of `handlingOf` were asked. */
  private asked = 0;
  /**
   * What a member says of a query or a search, where that is asked instead of reported: each reference and warning,
   * without its place (decision record 0234).
   */
  private saying: Set<string> | undefined;
  /**
   * Of the texts that `saying` is asked of, what no call gives: the places of the parts that the member does not know,
   * and the texts that are known whole. It is worked out where a text is not read as a query.
   */
  private ofMember: (() => { readonly parts: ReadonlySet<string>; readonly whole: ReadonlySet<string> }) | undefined;
  /** What each member does, as its callers need it, once it was worked out (`work`). */
  private readonly works = new Map<ComponentKey, Worked | 'working'>();
  /**
   * The members that call each other, or themselves, as `work` finds them (decision record 0091): what they do with a
   * text they are handed is not read at their calls, and they say what they do not know of it. Found by the algorithm
   * of Tarjan: the members being worked out, the order `work` met each in and the earliest one it reaches, and those
   * whose group is still open.
   */
  private readonly looping = new Set<ComponentKey>();
  /**
   * The members that asked, while they were worked out for their callers, for the list of a key that a variable of a
   * class gives, as in a loop over the keys of a map it holds (decision record 0239). Which keys those are is known
   * where the member is reported: until then the list is a part that is not known, and what the member says of a query
   * can be more precise than what its texts say (`Said`).
   */
  private readonly keysLater = new Set<ComponentKey>();
  private readonly workPath: ComponentKey[] = [];
  private readonly workOrder = new Map<ComponentKey, { readonly index: number; low: number }>();
  private readonly workOpen: ComponentKey[] = [];
  private readonly workOpenSet = new Set<ComponentKey>();
  private readonly callsItself = new Set<ComponentKey>();
  /** The members that each member asked `work` about, by the key of the member (`workAgain`). */
  private readonly asksAbout = new Map<ComponentKey, Set<ComponentKey>>();
  /** Of those, the members of which it takes over what they do, and does not only look something up (`aside`). */
  private readonly restsOn = new Map<ComponentKey, Set<ComponentKey>>();
  private asksAside = false;
  /** The members whose code makes a call of a name, by the folded name: `<init>` for a constructor. */
  private callers: Map<string, ComponentKey[]> | undefined;
  /**
   * The names that code of the snapshot uses as a list in a way that can change its items, or that it can hand on, by
   * folded name (`listsLetGo`, decision record 0180): a constant list of such a name is not followed.
   */
  private listsLetGo: Set<string> | undefined;
  /** The variables of the classes of each file that only its code fills (`heldVar`), and each of them by its number. */
  private readonly heldVars = new Map<UnitInfo, ReadonlyMap<VarInfo, HeldVar>>();
  private readonly heldById: HeldVar[] = [];
  /** The classes whose objects hold something that is followed (`objectsHold`). */
  private readonly holders = new Map<ClassInfo, boolean>();
  /** The code of each member in which the texts of variables of classes that it gives are followed (`withOwnTexts`). */
  private readonly ownTexts = new Map<ComponentKey, ReturnType<Resolver['withOwnTexts']>>();
  /** What each member gives a text, and which methods it calls on its own object (`givenAlone`). */
  private readonly textsGiven = new Map<ComponentKey, ReturnType<Resolver['givenAlone']>>();
  /** The classes of which a member hands its object to other code (`handsThis`). */
  private handing: { readonly itself: ReadonlySet<ClassInfo>; readonly reached: ReadonlySet<ClassInfo> } | undefined;
  /** What `givenBelow` gave of each member, once every method that it calls was worked out. */
  private readonly belowOf = new Map<ComponentKey, ReturnType<Resolver['givenBelow']>>();
  private readonly runsBelow = new Map<ComponentKey, Below>();
  /**
   * The variables that the calls of a member can give an object that it makes at a place and hands to nothing
   * (`madeBy`), or `null` where a method that a call runs is not worked out.
   */
  private readonly givenOn = new Map<string, Set<number> | null>();
  /** What `canChangeLater` said of each variable of a class. */
  private readonly changingLater = new Map<VarInfo, boolean>();
  /** How often code gave a variable something else since the resolver started, of those read of an object (`numberHeld`). */
  private readonly turnsOf = new Map<HeldVar, number>();
  /** The variables of classes by the numbers of the conditions on what they hold of the object itself (`numberHeld`). */
  private readonly heldOfNumber = new Map<number, HeldVar>();
  /** Of a variable that holds a text, whether the code gives it one made of what it held before (`isAddedTo`). */
  private readonly addedTo = new Map<HeldVar, boolean>();
  private readonly namesOfLists = new Map<MemberInfo, SecondNames>();
  private resultsGiven: ReadonlyMap<string, number> | undefined;
  /** What the code of a file does with the lists and maps of records of its classes (`recordsOfClass`). */
  private readonly recordsHeldIn = new Map<UnitInfo, ReturnType<Resolver['recordsOfClass']>>();
  /** What the code puts into the variables of each file that hold a text (`textsInto`). */
  private readonly textPuts = new Map<UnitInfo, ReadonlyMap<number, { readonly puts: Put[]; open: boolean }>>();
  /** Whether that is being worked out. */
  private gathering = false;
  /** What the code puts into each of them, by its number, once it was asked for (`putsInto`). */
  private readonly puts = new Map<UnitInfo, ReadonlyMap<number, { readonly puts: Put[]; open: boolean }>>();
  private readonly classLists = new HeldVariables(
    (variable) => this.putsInto(variable),
    (variable) => this.variablesBeside(variable),
  );
  /** The numbers that tie together what one call of a constructor gives (`tieOf`). */
  private readonly ties = new Map<string, number>();
  /** What each method without parameters gave back (`asBefore`), and at which place. */
  private readonly givenBefore = new Map<ComponentKey, { readonly texts: Texts; readonly at: Pos }>();
  /** The numbers of the objects that members give what their own object holds, by the member and the object. */
  private readonly handed = new Map<string, number>();
  /** Of those, by the place where the code makes the object: the ones given by the member it is made for (`from`). */
  private readonly handedAt = new Map<string, Set<number>>();
  /** The members that give a variable a value, by its name (`giversOf`). */
  private givers: Map<string, readonly ComponentKey[]> | undefined;
  /** The members of each file. */
  private unitMembers: Map<UnitInfo, ComponentKey[]> | undefined;
  /**
   * By file: the names its code uses as a list, and as a map of lists, in a way that can change its items, of those that
   * it names after a dot, and the names that it names alone or after `this`, which are its own (`usedOutside`).
   */
  private usesOutside:
    Map<UnitInfo, Readonly<Record<'lists' | 'maps' | 'entries' | 'own', ReadonlySet<string>>>> | undefined;
  /** The classes that JSON can fill the variables of (`isOfJson`). */
  private ofJson: Set<ClassInfo> | undefined;
  /** The aliases of the select lists of the queries of the code, by the folded object they read, folded (`isAlias`). */
  private aliases: Map<string, Set<string>> | undefined;
  /**
   * Those of the queries that the code writes in texts, by the class around every other, and under `undefined` those of
   * every class that the text puts together (`isAliasOfText`).
   */
  private aliasesOfTexts: ReadonlyMap<ClassInfo | undefined, ReadonlyMap<string, Set<string | undefined>>> | undefined;
  /** The numbers of the uses of texts (`useOf`). */
  private readonly useNumbers = new Map<string, number>();
  /** Whether the calls of the snapshot give each method all it is given (`covered`). */
  private readonly coverage = new Map<MethodInfo, boolean>();
  /** The objects that methods make for each of their calls, `null` of a method that makes none (`madeForCalls`). */
  private readonly forCalls = new Map<ComponentKey, MadeForCalls | null>();
  /** The class of the objects that the code makes at a place (`ObjectReached.made`). */
  private readonly classAt = new Map<string, ClassInfo>();
  /** The member that makes the object at a place (`ObjectReached.made`). */
  private readonly makerAt = new Map<string, ComponentKey>();
  /** Where the code makes the objects that a member can run on (`placesOf`). */
  private readonly places = new Map<ComponentKey, ReadonlySet<string> | undefined>();
  /** What the calls of a method read of what its object holds (`readByCalls`). */
  private readonly readAtCalls = new Map<ComponentKey, 'known' | 'none'>();
  /** Of a method of which the calls read a part (`readByCalls`): where the code makes the objects of the other calls. */
  private readonly restAtCalls = new Map<ComponentKey, ReadonlySet<string> | undefined>();
  /** The members that code calls, and only on objects that it makes at known places (`readByCalls`). */
  private readonly onlyKnown = new Set<ComponentKey>();
  /** The objects that the code keeps in maps of static variables (`objectsKept`), `null` where that is not known. */
  private readonly keptBy = new Map<VarInfo, readonly KeptObject[] | null>();
  private keeping: Keeping | undefined;
  /** Where the code makes the objects that a variable of a class or a static map keeps, as far as it was read. */
  private readonly sharedAt = new Set<string>();
  /**
   * Of the place of an object that a static map keeps, the one member that puts it there, and the parameter of it that is
   * the key, `null` where that is not so (`keptForCall`).
   */
  private readonly keyAt = new Map<string, { readonly keeper: ComponentKey; readonly param: number } | null>();
  /** How many times a map was asked for while a member that fills it was read for another one (`objectsKept`). */
  private askedAgain = 0;
  /** How many times a member that is being worked out was asked about while a map was (`objectsKept`). */
  private askedEarly = 0;
  /** The members whose code names such a map, by its name (`membersNaming`). */
  private mapNames: Map<string, ComponentKey[]> | undefined;
  /** Where members make the objects that they keep to themselves (`placesKept`). */
  private kept: ReadonlySet<string> | undefined;
  /** The names of custom fields that are texts of the code, and those that are fields of a type (`fieldsWritten`). */
  private literals: readonly string[] | undefined;
  private readonly writtenFields = new Map<string, readonly string[]>();
  /**
   * The values the calls of a method give a parameter, by the key of the method and its place (`valuesGiven`), with
   * whether every call gives one, and the parameters that were asked about for them.
   */
  private readonly givenValues = new Map<
    string,
    {
      readonly given: GivenValues;
      readonly likes: ReadonlyMap<string, Like>;
      readonly sure: boolean;
      readonly asked: ReadonlySet<string>;
    }
  >();
  /** The parameters whose values are being asked about (`valuesGiven`). */
  private readonly valuesAsked = new Set<string>();
  /**
   * While the references of a query, a search or a DML statement are read: how it runs, where the code says so, and
   * `undefined` outside one (decision record 0130).
   */
  private statement: { readonly mode: StatementMode | undefined } | undefined;
  /** The mode the call that a query or a search is given to gives it: `AccessLevel` or `stripInaccessible`. */
  private givenMode: StatementMode | undefined;
  /**
   * Where a query of a method is read again at a call of it, in the member that calls: the checks the method makes
   * before the query, which count in the place of those of the member (decision record 0130).
   */
  private replaying: { readonly checks: readonly CheckOf[] } | undefined;
  /**
   * While a query or a search of a text is read, the place of the call of `Database` or `Search` that runs it, which a
   * check must stand before.
   */
  private textAt: Pos | undefined;
  /**
   * While a query or a search is read that a method runs, at a call of the method: where the method writes the word of
   * its mode, which stands at the call as all it writes (decision record 0234).
   */
  private modeMark: Mark | undefined;

  constructor(
    units: readonly ApexUnitInput[],
    schema: ApexSchema,
    types: ApexTypes,
    { reader, pages }: ResolverOptions = {},
  ) {
    this.schema = schema;
    this.types = types;
    this.reader = reader;
    this.pages = pages;
    for (const unit of units) this.index(unit);
  }

  private index(input: ApexUnitInput): void {
    const [first] = input.parts;
    if (first === undefined) return;
    const object = first.part.syntax.kind === 'trigger' ? first.part.syntax.trigger.object.text : undefined;
    const unit: UnitInfo = { key: input.key, type: input.type, file: input.file, object };
    const byPath = new Map<string, ClassInfo>();
    for (const { key, part } of input.parts) {
      const { syntax } = part;
      if (syntax.kind === 'type' || syntax.kind === 'trigger') {
        const outer = part.subs.length === 0 ? undefined : byPath.get(pathOf(part.subs.slice(0, -1)));
        if (part.subs.length > 0 && outer === undefined) continue;
        const decl = syntax.kind === 'type' ? syntax.decl : undefined;
        const info: ClassInfo = {
          key,
          kind: decl === undefined ? 'trigger' : decl.kind,
          unit,
          outer,
          extends: decl?.kind === 'class' ? decl.extends[0] : undefined,
          supertypes: decl === undefined ? [] : [...decl.extends, ...decl.implements],
          values: new Set(decl?.values.map((value) => foldName(value.text))),
          vars: new Map(),
          methods: new Map(),
          inner: new Map(),
          global: decl?.modifiers.includes('global') ?? false,
          abstract: decl?.modifiers.includes('abstract') ?? false,
        };
        byPath.set(pathOf(part.subs), info);
        this.all.push(info);
        if (syntax.kind === 'type') {
          if (outer === undefined) {
            // A class is named as its code declares it, and as the snapshot holds it: `ns__Name` of a package.
            const names = [syntax.decl.name.text, nameOfKey(input.key)].map((one) => foldName(one));
            for (const name of input.type === 'ApexClass' ? names : []) {
              if (!this.classes.has(name)) this.classes.set(name, info);
            }
          } else outer.inner.set(foldName(syntax.decl.name.text), info);
        }
        this.members.set(key, { part, holder: info });
        continue;
      }
      const holder = byPath.get(pathOf(part.subs.slice(0, -1)));
      if (holder === undefined) continue;
      this.members.set(key, { part: { ...part, syntax: withEachWay(syntax) }, holder });
      if (syntax.kind === 'var') {
        const { member, declarator } = syntax;
        holder.vars.set(foldName(declarator.name.text), {
          key,
          owner: holder,
          type: member.type,
          constant: member.static && member.final,
          field: member,
          init: declarator.init,
          value: undefined,
          texts: undefined,
        });
      } else if (syntax.kind === 'property') {
        const { member } = syntax;
        holder.vars.set(foldName(member.name.text), {
          key,
          owner: holder,
          type: member.type,
          constant: false,
          property: member,
          init: undefined,
          value: undefined,
          texts: undefined,
        });
      } else if (syntax.kind === 'method') {
        const { member } = syntax;
        const name = member.ctor ? '<init>' : foldName(member.name.text);
        const open =
          holder.kind === 'interface' ||
          member.modifiers.some((one) => one === 'virtual' || one === 'abstract' || one === 'override');
        const method: MethodInfo = {
          key,
          owner: holder,
          name,
          sub: nameOfKey(key),
          params: member.params,
          returns: member.returns,
          static: member.static,
          open: open && !member.static && !member.ctor,
          modifiers: member.modifiers,
          annotations: member.annotations,
        };
        holder.methods.set(name, [...(holder.methods.get(name) ?? []), method]);
        this.methods.set(key, method);
      }
    }
  }

  /** The fields that the member which is read asks an object for before it uses them (`askedName`). */
  private askedFor = new Set<string>();

  resolve(key: ComponentKey): { references: Reference[]; issues: AnalysisIssue[] } {
    const member = this.members.get(key);
    if (member === undefined) return { references: [], issues: [] };
    this.found = new Map();
    this.issues = [];
    this.issueIds = new Set();
    this.textRead = NO_TEXT_READ;
    this.askedFor = new Set();
    this.read(key, member, undefined);
    this.sayLeftOut(key);
    this.ctx = undefined;
    // Of a field that the member asks the object for first, the code says itself that the object can lack it.
    const isAskedFor = ({ code, details }: AnalysisIssue): boolean => {
      const { object, name } = details ?? {};
      if (code !== 'FIELD_NOT_DESCRIBED' || typeof object !== 'string' || typeof name !== 'string') return false;
      return this.askedFor.has(askedName(object, name)) || this.askedFor.has(askedName('', name));
    };
    const issues = this.issues.filter((one) => !isAskedFor(one));
    // A part of a text that is not known is kept beside a reference to its object, not beside another such part.
    for (const [id, one] of this.found) {
      const twin = one.confidence === 'possible' ? id.replace('\ntrue\n', '\nfalse\n') : id;
      if (twin !== id && this.found.get(twin)?.confidence === 'possible') this.found.delete(id);
    }
    const references = [...this.found.values()].sort(
      (a, b) =>
        (a.location?.line ?? 0) - (b.location?.line ?? 0) ||
        (a.location?.column ?? 0) - (b.location?.column ?? 0) ||
        (a.kind < b.kind ? -1 : a.kind > b.kind ? 1 : 0) ||
        (String(a.to) < String(b.to) ? -1 : String(a.to) > String(b.to) ? 1 : 0),
    );
    return { references, issues };
  }

  /**
   * Reads a member: to report what it refers to, or, with `work`, to work out without reporting anything what its
   * callers need of it. A parameter of a method is a part of a text that is not known: one its calls give where the
   * member is worked out (`holeText` with the parameter), and one its calls may give where it is reported, for a
   * parameter of the type `String` (`argText`).
   */
  private read(key: ComponentKey, member: MemberInfo, work: Working | undefined): void {
    this.readWith(key, member, work, this.objectsHeld(key, member, work));
  }

  /**
   * The objects of the records that the variables of a member hold which it gives others than those they start with, as
   * a list it adds records to (decision record 0257). The member is read for it without reporting anything, again until
   * nothing more is found: what one variable holds can be given to another. None are asked for where it has none such.
   */
  private objectsHeld(key: ComponentKey, member: MemberInfo, work: Working | undefined): ObjectsHeld | undefined {
    if (!this.changesRecords(member)) return undefined;
    let known: ReadonlyMap<string, Texts> = new Map();
    for (let round = 1; ; round += 1) {
      const found = new Map<string, Texts>();
      this.apart(() => {
        this.readWith(key, member, work, { known, found });
      });
      if (sameTexts(known, found)) return { known };
      // Methods that hand on to each other what a list holds can make more each time.
      if (round === MOST_ROUNDS) {
        return { known: new Map([...found].map(([name, texts]) => [name, eitherText([texts, NOT_KNOWN])])) };
      }
      known = found;
    }
  }

  /** Whether a member gives a variable of its own of records, a token or a describe of any object another value. */
  private changesRecords({ part: { syntax }, holder }: MemberInfo): boolean {
    const bodies = bodiesOf(syntax);
    const params = syntax.kind === 'method' ? syntax.member.params : [];
    const isOne = (type: TypeRef): boolean => isOfAnyObject(this.resolveType(type, holder));
    const names = new Set(params.filter((one) => isOne(one.type)).map((one) => foldName(one.name.text)));
    const handedOn = this.handedOn(holder, paramTypes(syntax));
    for (const body of bodies) {
      eachStmt(body, (stmt) => {
        if (stmt.kind === 'local' && isOne(stmt.type)) for (const one of stmt.vars) names.add(foldName(one.name.text));
      });
    }
    if (names.size === 0) return false;
    const assigned = assignments(bodies);
    const { changed } = recordsUsed(bodies, paramTypes(syntax), handedOn);
    return [...names].some((name) => assigned.has(name) || changed.has(name));
  }

  /** Reads a member, with what is known of the records that its variables hold (`objectsHeld`). */
  private readWith(
    key: ComponentKey,
    member: MemberInfo,
    work: Working | undefined,
    objects: ObjectsHeld | undefined,
  ): void {
    const { holder } = member;
    const { syntax, own } = this.withOwnTexts(key, member);
    const method = this.methods.get(key);
    const params = paramTypes(syntax);
    const handed = this.handedOn(holder, params);
    const heldBy = (to: Expr): HeldVar | undefined => {
      const ofClass = to.kind === 'name' ? to.name.text.split(OF_CLASS)[1] : undefined;
      if (ofClass !== undefined) return this.heldById[Number(ofClass)];
      const variable = this.varNamed(to, holder, () => false);
      return variable === undefined ? undefined : this.heldVar(variable);
    };
    const isKeptOnly = (held: HeldVar | undefined): boolean => held?.objects === true && held.adds !== true;
    // Where the member is read to learn what its variables hold, nothing is reported or kept.
    const only = objects?.found !== undefined;
    const enter = (bodies: readonly (Stmt | Expr | undefined)[], returns?: TypeRef): void => {
      this.ctx = {
        from: key,
        unit: holder.unit,
        cls: holder,
        assigned: assignments(bodies),
        changed: recordsChanged(bodies),
        handed,
        // A list that `return` gives back is the caller's from there on: the member does nothing with it any more.
        letGo: listsLetGo(bodies, true, false, handed, true, params),
        mapsLetGo: listsLetGo(bodies, false, true, handed, false, params),
        ofNew: namesOfNew(bodies),
        textMapsLetGo: () => listsLetGo(bodies, true, false, handed, true, params, undefined, true),
        records: recordsUsed(
          bodies,
          params,
          handed,
          // A list that the class only keeps is what the member gives it (decision record 0259).
          (to) => !(to.kind === 'name' && to.name.text.includes(OF_CLASS)) && !isKeptOnly(heldBy(to)),
          (to) => isKeptOnly(heldBy(to)),
        ),
        ...(objects === undefined ? {} : { objects }),
        bodies,
        quiet: work !== undefined || only,
        ...(only ? { learnsFor: work === undefined ? ('itself' as const) : ('calls' as const) } : {}),
        returns: this.resolveType(returns, holder),
        scope: { vars: new Map(), parent: undefined },
        texts: new Map(),
        filled: new Set(),
        cut: new Set(),
        ...(only
          ? {}
          : (work ??
            (method === undefined
              ? {}
              : { method, args: new Set(), ofObject: new Set(), blocked: new Set(), whole: new Map() }))),
      };
      if (own.length > 0) this.startsWithTexts(member, own);
    };
    switch (syntax.kind) {
      case 'type':
        break;
      case 'trigger':
        enter(syntax.trigger.body);
        for (const stmt of syntax.trigger.body) this.stmt(stmt);
        break;
      case 'method': {
        const { member: declared } = syntax;
        enter([declared.body], declared.returns);
        const indexes = new Map<Local, number>();
        const arity = declared.params.length;
        this.ctx = {
          ...this.context,
          params: indexes,
          arity,
          asksForObjects: asksForObjects(declared.body),
          bySalesforce: new Set(),
        };
        declared.params.forEach((param, index) => {
          const type = this.resolveType(param.type, holder);
          // A list of texts that the method only reads or fills starts as the list each call gives (decision records
          // 0219 and 0231), and so does the list of each key of a map of such lists.
          const list = method !== undefined && this.followsList(method, index);
          const start = (key?: string): Text => (work === undefined ? argList(index, key) : paramList(index, key));
          const given =
            type.k === 'map' && !this.isMapOfTexts(type)
              ? { type, pairs: new Map<string, Texts>(), start }
              : { type, list: [start()] };
          // The object of the records, or of the token, that it is given: what Salesforce gives it, or what each call
          // does (decision record 0257).
          const byCall = method !== undefined && this.takesObject(method, index);
          const object = arity + index;
          const bySalesforce = isOfAnyObject(type) ? this.givenBySalesforce(member, index) : undefined;
          // Code of the snapshot, such as a test, can call a method that Salesforce calls, with other records.
          const called = bySalesforce === undefined || (method !== undefined && this.isCalledAs(method));
          const ofCalls =
            byCall && called
              ? [work === undefined ? argText('text', object) : holeText(undefined, 'text', object)]
              : [];
          const objects =
            bySalesforce === undefined && ofCalls.length === 0 ? undefined : [...(bySalesforce ?? []), ...ofCalls];
          if (bySalesforce !== undefined) this.context.bySalesforce?.add(object);
          const isOfRecords = byCall && this.recordsOf(type).length > 0;
          const record: Value | undefined = isOfRecords
            ? { type: this.recordsHanded(type, object, work === undefined ? this.valuesOfParam(object) : undefined) }
            : objects === undefined
              ? undefined
              : isOfAnyObject(type)
                ? { type: ofObjects(type, objects) }
                : { type, objects };
          const local = this.bind(param.name, type, list ? given : record);
          indexes.set(local, index);
          if (list) return;
          if (work !== undefined) this.context.texts.set(local, [holeText(undefined, Resolver.holeOf(type), index)]);
          else if (type.k === 'prim' && type.name === 'string') this.context.texts.set(local, [argText('text', index)]);
        });
        const fills =
          method === undefined
            ? []
            : [...indexes].filter(
                ([, index]) => this.followsList(method, index) && this.handling(method, index) === 'fills',
              );
        if (work !== undefined && fills.length > 0) this.ctx = { ...this.context, stops: [] };
        this.stmt(declared.body);
        this.leavesTexts();
        if (work !== undefined && fills.length > 0) this.leftIn(fills, work.fills);
        for (const [{ holds }, index] of indexes) {
          const objects = holds === undefined ? undefined : this.context.objects?.known.get(holds);
          if (objects !== undefined) this.context.added?.set(index, objects);
        }
        break;
      }
      case 'property': {
        const { member: property } = syntax;
        enter(property.accessors, property.type);
        // The setter of a property is given the new value under this name.
        this.bind({ text: 'value', at: property.name.at }, this.resolveType(property.type, holder));
        const start = new Map(this.context.texts);
        // Each accessor is a body of its own, which starts with nothing known of what the other did.
        for (const accessor of property.accessors) {
          this.context.texts = new Map(start);
          this.context.ended = false;
          this.stmt(accessor);
          this.leavesTexts();
        }
        break;
      }
      case 'var': {
        const { name, init } = syntax.declarator;
        enter([init], syntax.member.type);
        if (init === undefined) break;
        const value = this.given(this.ev(init), this.context.returns);
        const variable = holder.vars.get(foldName(name.text));
        const held = variable === undefined ? undefined : this.heldVar(variable);
        if (held !== undefined) this.giveHeld(held, value, name);
        break;
      }
      case 'init':
        enter(syntax.bodies);
        for (const body of syntax.bodies) this.stmt(body);
        this.leavesTexts();
        break;
    }
  }

  /**
   * What a member does, as its callers need it: the texts it gives back, what it does with a text that holds a
   * parameter, and the methods it calls. Worked out once, without reporting anything. `undefined` while it is worked
   * out, for a member that calls itself on the way. Members that call each other are worked out again once `work`
   * found them all, without what the others do with a text they are handed (`looping`), so that what they do does not
   * depend on which of them was worked out first (`workAgain`).
   */
  private work(key: ComponentKey): Worked | undefined {
    const known = this.works.get(key);
    const caller = this.workPath.at(-1);
    if (caller !== undefined) {
      this.asksAbout.set(caller, (this.asksAbout.get(caller) ?? new Set()).add(key));
      if (!this.asksAside) this.restsOn.set(caller, (this.restsOn.get(caller) ?? new Set()).add(key));
    }
    if (known !== undefined) {
      // A call of a member whose group is still open: the caller is in that group.
      const order = this.workOrder.get(key);
      if (caller !== undefined && order !== undefined && this.workOpenSet.has(key)) this.lower(caller, order.index);
      if (known !== 'working') return known;
      if (caller === key && !this.asksAside) this.callsItself.add(key);
      // What is found of a map of objects without what the member does is not all that there is to find.
      if (this.keeping !== undefined) this.askedEarly += 1;
      return undefined;
    }
    const member = this.members.get(key);
    if (member === undefined) return undefined;
    this.works.set(key, 'working');
    const index = this.workOrder.size;
    const order = { index, low: index };
    this.workOrder.set(key, order);
    this.workOpen.push(key);
    this.workOpenSet.add(key);
    try {
      this.workOnce(key, member);
    } catch (error) {
      // A fault of the resolver: the member and its open group are taken as calling each other.
      this.close(key, true);
      throw error;
    }
    if (order.low === order.index) {
      const group = this.close(key, this.callsItself.has(key));
      if (group.length > 1) this.workAgain(group);
    }
    if (caller !== undefined) this.lower(caller, order.low);
    return this.works.get(key) as Worked;
  }

  /**
   * Works the members of a group that calls each other out again, now that `looping` holds them all, so that nothing
   * hangs on which of them was asked about first. Each is worked out three times, in an order that hangs on their keys
   * and calls alone (`inOrder`): first without what those after it do, and then with what each did the time before, so
   * that one that comes before the others finds what they give back, and what they give back of it.
   */
  private workAgain(group: readonly ComponentKey[]): void {
    const members = new Set(group);
    const before = new Map(group.map((one) => [one, this.works.get(one)]));
    const open = this.workOpen.length;
    const met = this.workOrder.size;
    try {
      for (let grown = true; grown;) {
        for (const one of members) this.works.set(one, 'working');
        const order = this.inOrder(members);
        for (const one of [...order, ...order, ...order]) {
          const member = this.members.get(one);
          if (member !== undefined) this.workOnce(one, member);
        }
        grown = this.takeIn(members, [...this.workOrder.keys()].slice(met));
      }
    } catch (error) {
      // A fault of the resolver costs the member that is read, and no other: the group stays as it was.
      for (const [one, worked] of before) if (worked !== undefined) this.works.set(one, worked);
      throw error;
    }
    // A member that was met now can reach one that is still being worked out: then the whole group is of that one's.
    const reaching = this.workOpen.slice(open).map((one) => this.workOrder.get(one)?.low ?? 0);
    if (reaching.length === 0) return;
    for (const one of members) {
      this.lower(one, Math.min(...reaching));
      if (this.workOpenSet.has(one)) continue;
      this.workOpen.push(one);
      this.workOpenSet.add(one);
    }
  }

  /**
   * Takes into a group those of the members `met` that call back into it, also through others of them, and says whether
   * there is one. What a member of the group gives back can choose a method that no call was known to run before.
   */
  private takeIn(group: Set<ComponentKey>, met: readonly ComponentKey[]): boolean {
    const size = group.size;
    for (let before = -1; before !== group.size;) {
      before = group.size;
      for (const one of met) if ([...(this.asksAbout.get(one) ?? [])].some((key) => group.has(key))) group.add(one);
    }
    for (const one of this.inCircles([...group])) this.looping.add(one);
    return group.size > size;
  }

  /**
   * Looks something up of members without taking over what they do: whether they give a variable something, or on which
   * object they call a method. A member that only looks another up does not call itself through it, so what it hands the
   * others of its group is read there as anywhere else (decision record 0263).
   */
  private aside<T>(ask: () => T): T {
    const before = this.asksAside;
    this.asksAside = true;
    try {
      return ask();
    } finally {
      this.asksAside = before;
    }
  }

  /** Those of a group that take over what they do themselves, also through others of it (`restsOn`). */
  private inCircles(group: readonly ComponentKey[]): ComponentKey[] {
    const all = new Set(group);
    const restsOnThese = new Map<ComponentKey, ComponentKey[]>(group.map((one) => [one, []]));
    for (const one of group) for (const other of this.restsOn.get(one) ?? []) restsOnThese.get(other)?.push(one);
    // Each member with those that rest on it, of which none was met before: a circle (by the order of `inOrder`).
    const met = new Set<ComponentKey>();
    const found: ComponentKey[] = [];
    for (const start of this.inOrder(all).reverse()) {
      if (met.has(start)) continue;
      met.add(start);
      const circle = [start];
      for (const one of circle) {
        for (const other of restsOnThese.get(one) ?? []) {
          if (met.has(other)) continue;
          met.add(other);
          circle.push(other);
        }
      }
      if (circle.length > 1 || this.restsOn.get(start)?.has(start) === true) found.push(...circle);
    }
    return found;
  }

  /**
   * The members of a group in the order in which they are done where each is worked out after those it rests on, from the
   * first of them by its key on. Not by one member calling the next: a group can be longer than the stack is deep.
   */
  private inOrder(group: ReadonlySet<ComponentKey>): ComponentKey[] {
    const callsOf = (key: ComponentKey): ComponentKey[] =>
      [...(this.restsOn.get(key) ?? [])].filter((one) => group.has(one));
    const done: ComponentKey[] = [];
    const met = new Set<ComponentKey>();
    for (const start of [...group].sort()) {
      const path = met.has(start) ? [] : [{ key: start, calls: callsOf(start).values() }];
      met.add(start);
      for (let at = path.at(-1); at !== undefined; at = path.at(-1)) {
        const next = at.calls.next();
        if (next.done === true) {
          done.push(at.key);
          path.pop();
        } else if (!met.has(next.value)) {
          met.add(next.value);
          path.push({ key: next.value, calls: callsOf(next.value).values() });
        }
      }
    }
    return done;
  }

  /**
   * Works a member out as the caller of what it calls, so that a call is put down to the member that makes it. Methods
   * that put what each other gives back together make many more texts each time: where they are more than are followed,
   * those of the time before stay, since the names that the code writes could be among those left out.
   */
  private workOnce(key: ComponentKey, member: MemberInfo): void {
    const before = this.works.get(key);
    const aside = this.asksAside;
    this.asksAside = false;
    this.workPath.push(key);
    try {
      const worked = this.workOut(key, member);
      const earlier = before === undefined || before === 'working' ? null : before.gives;
      const cut = worked.gives !== null && isCutShort(worked.gives) && earlier !== null && !isCutShort(earlier);
      this.works.set(key, cut ? { ...worked, gives: earlier } : worked);
    } finally {
      this.workPath.pop();
      this.asksAside = aside;
    }
  }

  /** Reads a member to work out what its callers need of it. */
  private workOut(key: ComponentKey, member: MemberInfo): Worked {
    const working = {
      gives: { ways: [], unknown: false, records: undefined, objects: [], byName: undefined, holds: [] } as NonNullable<
        Context['gives']
      >,
      uses: [] as Use[],
      calls: new Map<MethodInfo, GivenTo[]>(),
      reached: new Map<MethodInfo, Set<string | undefined>>(),
      onOld: new Set<MethodInfo>(),
      hands: new Map<MethodInfo, Map<number, Set<string | undefined>>>(),
      givesOthers: new Map<number, boolean>(),
      unknownCalls: new Set<string>(),
      kept: new Map<string, readonly number[]>(),
      fills: new Map<number, Left>(),
      added: new Map<number, Texts>(),
      puts: [] as Put[],
      cut: new Set<string>(),
      left: new Map<string, LeftToCalls>(),
      ends: new Map<HeldVar, { readonly texts: Texts; readonly under: readonly Condition[] }[]>(),
      seen: new Map<Local, SeenText[]>(),
    };
    this.apart(() => {
      this.read(key, member, working);
    });
    const { gives } = working;
    return {
      gives:
        gives.unknown || (gives.isNull !== true && gives.ways.every((way) => way.texts.length === 0))
          ? null
          : eitherUnder(gives.ways),
      records: gives.records,
      objects: eitherText(gives.objects),
      ...(gives.byName === undefined || gives.byName === null ? {} : { byName: gives.byName }),
      ...(gives.made === undefined || gives.made === null
        ? {}
        : { made: gives.made, isOwn: gives.isOwn === true, holds: heldByEach(gives.holds) }),
      added: working.added,
      uses: working.uses,
      calls: working.calls,
      reached: working.reached,
      onOld: working.onOld,
      hands: working.hands,
      givesOthers: working.givesOthers,
      unknownCalls: working.unknownCalls,
      fills: working.fills,
      puts: working.puts,
      cut: working.cut,
      left: working.left,
      leaves: new Map([...working.ends].map(([held, ways]) => [held.id, eitherUnder(ways)])),
    };
  }

  /** Reads a member apart from the code that is read: what is kept of that code stays as it is. */
  private apart(read: () => void): void {
    const outer = {
      ...{ ctx: this.ctx, named: this.named, holes: this.holes, nones: this.nones, met: this.met },
      ...{ binds: this.textBinds, textRead: this.textRead, aggregate: this.aggregateQuery, saying: this.saying },
    };
    this.saying = undefined;
    this.named = 'field';
    this.holes = new Set();
    this.met = new Set();
    this.textBinds = true;
    this.aggregateQuery = undefined;
    try {
      // It can be asked for in the middle of a statement, whose mode is none of the member's.
      this.outsideStatement(read);
    } finally {
      this.ctx = outer.ctx;
      this.named = outer.named;
      this.holes = outer.holes;
      this.nones = outer.nones;
      this.met = outer.met;
      this.textBinds = outer.binds;
      this.textRead = outer.textRead;
      this.aggregateQuery = outer.aggregate;
      this.saying = outer.saying;
    }
  }

  /**
   * Notes what the method that was read leaves in each parameter it fills (decision record 0231): what the parameter
   * holds where the method ends, and where an exception leaves it.
   */
  private leftIn(fills: readonly (readonly [Local, number])[], into: Map<number, Left>): void {
    const ways = this.context.stops ?? [];
    const stops = ways.filter((way) => way.by === undefined);
    const ends = [...ways.filter((way) => way.by === 'return'), ...(this.context.ended === true ? [] : [this.here()])];
    const untouched = (filled: Filled | undefined, param: number): boolean => {
      if (filled === undefined || filled === null) return false;
      const isGiven = (list: Texts, key?: string): boolean =>
        list.every((text) => text.length === 1 && startsAsGiven(text, param, key));
      return 'list' in filled ? isGiven(filled.list) : [...filled.lists].every(([key, list]) => isGiven(list, key));
    };
    const stopped = stops.length === 0 ? [] : fills.map(([local]) => Resolver.filledIn(local, stops));
    // What an exception leaves is noted of all the parameters or of none: they go together.
    const known = !stopped.every((filled, at) => untouched(filled, fills[at]?.[1] ?? -1));
    fills.forEach(([local, index], at) => {
      into.set(index, {
        // A method that never ends otherwise ends by an exception.
        ended: Resolver.filledIn(local, ends.length === 0 ? stops : ends),
        stopped: known ? stopped[at] : undefined,
      });
    });
  }

  /** What a parameter that a method fills holds after any of several ways. */
  private static filledIn(local: Local, ways: readonly Way[]): Filled {
    const after = Resolver.merged(
      ways.map((way) => way.texts),
      ways.map((way) => way.under),
    );
    const { map } = local;
    if (map === undefined) {
      const list = after.get(local);
      return list === undefined ? null : { list };
    }
    if (!isWhole(after.get(map.whole))) return null;
    const lists = new Map<string, Texts>();
    for (const [key, one] of map.lists) {
      if (!after.has(one)) continue;
      const list = after.get(one);
      if (list === undefined) return null;
      lists.set(key, list);
    }
    return { lists, made: map.made };
  }

  /** Notes that an exception can leave the code where it stands (`Context.stops`). */
  private stopsHere(): void {
    if (this.context.leavesOnly !== true) this.context.stops?.push(this.here());
  }

  /** Notes that a statement leaves the code where it stands (`Context.stops`). */
  private leavesHere(by: Exclude<Way['by'], undefined>): void {
    if (by === 'return') this.leavesTexts();
    if (this.context.ended !== true) this.context.stops?.push({ ...this.here(), by });
    this.context.ended = true;
  }

  /** What the variables hold where the code stands. */
  private here(): Way {
    const { texts, under: conditions = [] } = this.context;
    return { texts: new Map(texts), under: conditions };
  }

  /** The earliest member of an open group that a member being worked out reaches. */
  private lower(key: ComponentKey, index: number): void {
    const order = this.workOrder.get(key);
    if (order !== undefined && index < order.low) order.low = index;
  }

  /**
   * Closes the group of members that `key` starts, and gives it: they call each other where there are several, or
   * `alone` says so.
   */
  private close(key: ComponentKey, alone: boolean): readonly ComponentKey[] {
    const at = this.workOpen.lastIndexOf(key);
    if (at < 0) return [];
    const group = this.workOpen.splice(at);
    for (const one of group) this.workOpenSet.delete(one);
    if (alone) for (const one of group) this.looping.add(one);
    else if (group.length > 1) for (const one of this.inCircles(group)) this.looping.add(one);
    return group;
  }

  /**
   * The texts a method gives back, with a part for each parameter that stands where the method puts the parameter.
   * `undefined` where the method gives back a text that is not known, or calls itself on the way.
   */
  private template(method: MethodInfo): Texts | undefined {
    const syntax = method.builtin === true ? undefined : this.members.get(method.key)?.part.syntax;
    if (syntax?.kind !== 'method' || syntax.member.body === undefined) return undefined;
    return this.work(method.key)?.gives ?? undefined;
  }

  /**
   * What a call does with a list it is given (decision records 0219 and 0231), as every method of the snapshot of its
   * name and number of arguments does it (`handling`): of a call of a method by its name alone or on `this`, where the
   * class, or for a name alone a class around it, has a method of that name and number of arguments, or on a class of
   * the snapshot that has one, or on a value of such a class, where the code says its class (`classOfValue`, decision
   * record 0259). A class has the methods of the classes it extends too. A call on anything else can run a method that
   * the snapshot does not hold, and a name that a variable, a parameter or a variable of the class holds is no class.
   * `addAll` of a list or a set that a variable of the class is copies the items of the list it is given (decision
   * record 0235). `params` are the types of the parameters of the member that makes the call, by folded name.
   */
  private handedOn(holder: ClassInfo, params: ReadonlyMap<string, TypeRef>): HandedOn {
    return (call, index, declared) => {
      const arity = call.args.length;
      const typeOf = (folded: string): DeclaredAs => declared(folded) ?? params.get(folded);
      if (call.kind === 'new') {
        const of = this.classOfValue(call, holder, typeOf);
        return of === undefined ? undefined : this.handlingOf(`new ${of.key}`, arity, index, this.constructorsOf(of));
      }
      const name = foldName(call.name.text);
      if (name === 'addall' && arity === 1 && call.target !== undefined) {
        const variable = this.varNamed(call.target, holder, (one) => typeOf(one) !== undefined);
        if (variable !== undefined && isList(variable.type)) return 'reads';
      }
      const declares = (cls: ClassInfo): boolean => this.methodsBy(cls, name, arity).length > 0;
      const { target } = call;
      let near = false;
      if (target === undefined) {
        for (let at: ClassInfo | undefined = holder; at !== undefined && !near; at = at.outer) near = declares(at);
      } else if (target.kind === 'name') {
        const folded = foldName(target.name.text);
        if (typeOf(folded) !== undefined || this.findVar(holder, folded) !== undefined) {
          const of = this.classOfValue(target, holder, typeOf);
          return of !== undefined && declares(of) ? this.handlingOf(name, arity, index) : undefined;
        }
        const found = this.findClass([target.name.text], holder);
        // `Database.insert(records)`, `EventBus.publish(events)`, `JSON.serialize(records)` and `System.debug(level,
        // names)` only read the list.
        const reads =
          (folded === 'database' && DATABASE_DML.has(name)) ||
          (folded === 'eventbus' && name === 'publish') ||
          (folded === 'json' && SERIALIZES.has(name));
        const shows = folded === 'system' && name === 'debug';
        if (found === undefined && ((reads && index === 0) || shows)) return 'reads';
        near = found !== undefined && !isOpaque(found) && declares(found);
      } else {
        const of = this.classOfValue(target, holder, typeOf);
        near = of !== undefined && declares(of);
      }
      return near ? this.handlingOf(name, arity, index) : undefined;
    };
  }

  /** The methods of a folded name and a number of parameters that a class or one it extends declares. */
  private methodsBy(cls: ClassInfo, name: string, arity: number): readonly MethodInfo[] {
    return [...this.supers(cls)].flatMap((one) =>
      (one.methods.get(name) ?? []).filter((method) => method.params.length === arity),
    );
  }

  /**
   * The class of the snapshot that the code says a value is of (decision record 0259): of `this`, of an object it makes,
   * of a value it casts, of a variable or a parameter it declares so, and of what a method of such a class gives back.
   */
  private classOfValue(expr: Expr, holder: ClassInfo, declared: (folded: string) => DeclaredAs): ClassInfo | undefined {
    const ofType = (type: DeclaredAs, cls: ClassInfo): ClassInfo | undefined => {
      if (type === undefined || type === true) return undefined;
      const known = 'k' in type ? type : this.resolveType(type, cls);
      return known.k === 'instance' ? known.cls : undefined;
    };
    if (expr.kind === 'this') return holder;
    if (expr.kind === 'new' || expr.kind === 'cast') return ofType(expr.type, holder);
    if (expr.kind === 'name' || expr.kind === 'dot') {
      const type = expr.kind === 'name' ? declared(foldName(expr.name.text)) : undefined;
      if (type !== undefined) return ofType(type, holder);
      const variable = this.varNamed(expr, holder, (one) => declared(one) !== undefined);
      return variable === undefined ? undefined : ofType(variable.type, variable.owner);
    }
    if (expr.kind !== 'call') return undefined;
    const name = foldName(expr.name.text);
    let on: ClassInfo | undefined;
    if (expr.target === undefined) {
      on = holder;
      while (on.outer !== undefined && this.methodsBy(on, name, expr.args.length).length === 0) on = on.outer;
    } else if (expr.target.kind === 'name' && declared(foldName(expr.target.name.text)) === undefined) {
      const variable = this.findVar(holder, foldName(expr.target.name.text));
      const found = variable === undefined ? this.findClass([expr.target.name.text], holder) : undefined;
      if (found !== undefined && isOpaque(found)) return undefined;
      on = found ?? this.classOfValue(expr.target, holder, declared);
    } else on = this.classOfValue(expr.target, holder, declared);
    if (on === undefined) return undefined;
    const given = new Set(this.methodsBy(on, name, expr.args.length).map((one) => ofType(one.returns, one.owner)));
    return given.size === 1 ? [...given][0] : undefined;
  }

  /**
   * What the methods of the snapshot of a folded name and a number of arguments do with the list they are given as their
   * argument `index` (decision records 0219 and 0231), or those of `methods`, the constructors of a class, whose `name`
   * says which class it is: the least that one of them says, of those whose parameter can hold a list. Questions that ask
   * each other,
   * also through others, are answered together: each is taken to say nothing until what the others answer shows what it
   * does, so that methods that hand the list on to each other let it go, and the answers are the same whichever question
   * was asked first.
   */
  private handlingOf(name: string, arity: number, index: number, methods?: readonly MethodInfo[]): Handling {
    const key = `${name}/${String(arity)}/${String(index)}`;
    if (this.handlings.has(key)) return this.handlings.get(key);
    const open = this.openLists.get(key);
    if (open !== undefined) {
      if (this.asking.at(-1) === key) open.self = true;
      this.reaches(open.at);
      return open.how;
    }
    const named = methods ?? this.all.flatMap((cls) => cls.methods.get(name) ?? []);
    const ofArity = named.filter((one) => one.params.length === arity);
    // A method of the name whose parameter can hold no list and no map is not the one that is given one.
    const taking = ofArity.filter((one) => !TAKES_NO_LIST.has(this.paramType(one, index).k) || this.isAny(one, index));
    const among = taking.length === 0 ? ofArity : taking;
    const question: OpenList = { name, arity, index, among, at: this.asked, low: this.asked, how: undefined };
    this.asked += 1;
    this.openLists.set(key, question);
    this.openOrder.push(key);
    this.asking.push(key);
    try {
      question.how = this.everyHandling(question);
    } finally {
      this.asking.pop();
    }
    this.reaches(question.low);
    if (question.low < question.at) return question.how;
    // The first question of a group that asks each other: its answers rise until none changes.
    const group = this.openOrder.splice(this.openOrder.indexOf(key)).map((one) => this.openLists.get(one));
    for (let changed = group.length > 1 || question.self === true; changed;) {
      changed = false;
      for (const one of group) {
        if (one === undefined) continue;
        this.asking.push(`${one.name}/${String(one.arity)}/${String(one.index)}`);
        let how: Handling;
        try {
          how = this.everyHandling(one);
        } finally {
          this.asking.pop();
        }
        changed ||= how !== one.how;
        one.how = how;
      }
    }
    for (const one of group) {
      if (one === undefined) continue;
      const done = `${one.name}/${String(one.arity)}/${String(one.index)}`;
      this.handlings.set(done, one.how);
      this.openLists.delete(done);
    }
    return question.how;
  }

  /** Whether a parameter of a method is an `Object`, which takes any value. */
  private isAny(method: MethodInfo, index: number): boolean {
    return isObjectType(this.paramType(method, index));
  }

  /** Notes that the question of `handlingOf` being worked out reaches the open question at a place. */
  private reaches(at: number): void {
    const asking = this.asking.at(-1);
    const open = asking === undefined ? undefined : this.openLists.get(asking);
    if (open !== undefined) open.low = Math.min(open.low, at);
  }

  /** What the methods of a question of `handlingOf` do. Each is asked, so that the questions asked do not hang on it. */
  private everyHandling(question: OpenList): Handling {
    return leastOf(question.among.map((one) => this.handling(one, question.index)));
  }

  /**
   * The events that Salesforce gives a method, where it is `evaluate(SObject event)` of the condition of transaction
   * security policies, or of a class that such a condition extends (decision record 0256): of several conditions, the
   * event of each where the object is one of it (decision record 0259). A condition whose policies are of several events
   * can be given any of them. A method that asks its parameter for its kind, with `instanceof` or a `switch`, is written
   * for several events: it says itself which record it reads.
   */
  private eventsFor({ part: { syntax }, holder }: MemberInfo): Texts | undefined {
    if (syntax.kind !== 'method' || foldName(syntax.member.name.text) !== 'evaluate') return undefined;
    const [param, ...more] = syntax.member.params;
    if (param === undefined || more.length > 0) return undefined;
    if (this.events === undefined) {
      this.events = new Map();
      for (const [name, events] of this.schema.policyEvents()) {
        const condition = this.classes.get(name);
        for (const cls of condition === undefined ? [] : this.ancestors(condition)) {
          const all = this.events.get(cls) ?? [];
          // An empty name is that of an event that is not known.
          const [event = '', other] = [...new Map(events.map((one) => [foldName(one), one])).values()];
          if (condition !== undefined) all.push({ of: condition, event: other === undefined ? event : '' });
          this.events.set(cls, all);
        }
      }
    }
    const all = this.events.get(holder) ?? [];
    if (all.every(({ event }) => event === '') || asksForItsKind(syntax.member.body, param.name.text)) return undefined;
    const names = new Set(all.map(({ event }) => foldName(event)));
    if (names.size === 1) return [typeName(all[0]?.event ?? '')];
    return all.flatMap(({ of, event }) => under(event === '' ? NOT_KNOWN : [typeName(event)], [this.isOfClass([of])]));
  }

  /** The condition that the object that a member is of is one of the class of `all` (decision record 0259). */
  private isOfClass(all: readonly ClassInfo[]): Condition {
    const values = all.map((one) => one.key as string);
    return { param: this.tieNumber('class'), record: true, is: true, values, folded: false };
  }

  /**
   * The condition that an object is one of the class `cls` or of one that extends it, where a variable of `owner` can be
   * of an object of another class. `undefined` where every object that has the variable is one.
   */
  private isBelow(cls: ClassInfo, owner: ClassInfo): Condition | undefined {
    return cls === owner ? undefined : this.isOfClass([cls, ...this.classesBelow(cls)]);
  }

  /**
   * The object of the records that Salesforce gives a method as its parameter `index`: of the event of a transaction
   * security policy (`eventsFor`), or of the records that the query of `start` finds, which `execute` of a batch job is
   * given (decision record 0257): of each `start` that a job of the class, or of a class that extends it, runs with the
   * method. `undefined` where the method is none of the two, or where nothing says it.
   */
  private givenBySalesforce(member: MemberInfo, index: number): Texts | undefined {
    const { syntax } = member.part;
    if (syntax.kind !== 'method') return undefined;
    const events = index === 0 ? this.eventsFor(member) : undefined;
    if (events !== undefined) return events;
    const { name, params } = syntax.member;
    const [context, scope] = params;
    const isJob = scope !== undefined && params.length === 2 && foldName(context?.type.name ?? '') === BATCH_CONTEXT;
    if (foldName(name.text) !== 'execute' || !isJob || index !== 1) return undefined;
    const found: Texts[] = [];
    const starts = new Set<MethodInfo>();
    const isIt = (method: MethodInfo | undefined): boolean =>
      method !== undefined && this.members.get(method.key)?.part === member.part;
    for (const cls of [member.holder, ...this.classesBelow(member.holder)]) {
      const runs = (method: string, arity: number): MethodInfo | undefined =>
        this.methodsOf(cls, method).find((one) => one.params.length === arity);
      const start = runs('start', 1);
      if (start === undefined || starts.has(start) || !isIt(runs('execute', 2))) continue;
      starts.add(start);
      const syntax = this.members.get(start.key)?.part.syntax;
      // An abstract one is not run.
      if (syntax?.kind !== 'method' || syntax.member.body === undefined) continue;
      const objects = this.looping.has(start.key) ? undefined : this.work(start.key)?.objects;
      found.push(
        objects === undefined || objects.every((one) => known(one) === undefined)
          ? this.objectsLocated(start, scope.name.at)
          : usedAt(objects, scope.name.at),
      );
    }
    return found.every((one) => one === NOT_KNOWN) ? undefined : eitherText(found);
  }

  /**
   * The objects of the records that `Database.getQueryLocator` finds in `start` of a batch job, where the text it is
   * given holds what a variable of a class holds (decision record 0259). What such a variable holds is known where a
   * member is reported, so the objects are kept as what a variable of the class holds that no code names.
   */
  private objectsLocated(start: MethodInfo, at: Pos): Texts {
    const texts = this.located.get(start.key) ?? [];
    if (this.looping.has(start.key) || !texts.some(holdsVariable)) return NOT_KNOWN;
    let held = this.heldById.find((one) => one.locatedBy === start);
    if (held === undefined) {
      const member: VarInfo = {
        key: start.key,
        owner: start.owner,
        type: { name: 'SObject', args: [], array: 0, at },
        constant: false,
        field: { static: true, modifiers: ['private'], annotations: [], span: { start: at, end: at } },
        init: undefined,
        value: undefined,
        texts: undefined,
      };
      held = { id: this.heldById.length, member, map: false, text: true, objects: true, locatedBy: start };
      this.heldById.push(held);
    }
    const objects = this.heldText(held, at) ?? NOT_KNOWN;
    const isKnown = this.context.uses !== undefined || objects.some((one) => known(one) !== undefined);
    return isKnown ? objects : NOT_KNOWN;
  }

  /** What such a variable holds: the object of each text of `Database.getQueryLocator`. */
  private putsLocated(variable: number, start: MethodInfo): PutsInto {
    const texts = usedAt(this.located.get(start.key) ?? [], NOWHERE, [], [], undefined, this.heldLists);
    const objects = texts.flatMap((text): Texts => {
      const { put, read } = this.parsedText(text, 'soql');
      const [from] = read !== undefined && 'from' in read ? read.from : [];
      const object = from?.text ?? Resolver.objectAfterFrom(put)?.name;
      return object === undefined || isFilled(put, from)
        ? NOT_KNOWN
        : under([[{ k: 'chars', text: object, at: undefined }]], conditionsOf(text));
    });
    return { puts: [{ variable, key: undefined, list: asLists(objects) }], open: false, text: true };
  }

  /** The classes that extend a class, at any depth. */
  private classesBelow(cls: ClassInfo): ReadonlySet<ClassInfo> {
    const found = new Set<ClassInfo>();
    const add = (at: ClassInfo): void => {
      for (const one of this.subtypesOf(at)) {
        if (found.has(one) || one === cls) continue;
        found.add(one);
        add(one);
      }
    };
    add(cls);
    return found;
  }

  /** Whether a method follows the list of texts, or the map of texts to such lists, that it is given (`handling`). */
  private followsList(method: MethodInfo, index: number): boolean {
    const type = this.paramType(method, index);
    if (!this.isFollowedAsList(type) && !Resolver.isMapOfLists(type)) return false;
    return this.handling(method, index) !== undefined;
  }

  /** The records of the custom metadata type that a value of a type is or holds, and none for any other type. */
  private recordsOf(type: Type): readonly string[] {
    const of = type.k === 'list' ? type.of : type;
    return Resolver.ofMetadata(type) && of.k === 'record' ? this.schema.recordNames(of.object ?? '') : [];
  }

  /**
   * The type of a parameter that holds a record of custom metadata, or a list of them, which `param` stands for the name
   * of (`Context.arity`, decision record 0259): any of them, as the call says, and where `given` says what every call
   * gives, one of those.
   */
  private recordsHanded(type: Type, param: number, given?: GivenValues): Type {
    const asked = { field: 'DeveloperName', holds: true, ofBoolean: false, param };
    const every = this.recordsOf(type);
    const among = given?.all === true ? new Set(given.values.map((one) => foldName(one))) : undefined;
    const names = among === undefined ? every : every.filter((name) => among.has(foldName(name)));
    if (type.k === 'record') return { ...type, names, asked: [asked] };
    if (type.k !== 'list' || type.of.k !== 'record') return type;
    return { ...type, of: { ...type.of, names, asked: [{ ...asked, ofItem: true }] } };
  }

  /**
   * Whether what a method does with its parameter `index` hangs on the object that a call gives it (decision record
   * 0257): records, a token or a describe of any object, an id of which it asks the object, and a text of which it makes
   * records with `JSON.deserialize`.
   */
  private takesObject(method: MethodInfo, index: number): boolean {
    let known = this.takeObjects.get(method);
    if (known === undefined) {
      const syntax = method.builtin === true ? undefined : this.members.get(method.key)?.part.syntax;
      const member = syntax?.kind === 'method' ? syntax.member : undefined;
      known = method.params.map((_, at) => {
        const type = this.paramType(method, at);
        const name = member?.params[at]?.name.text;
        if (member?.body === undefined || name === undefined) return false;
        // Which records of custom metadata it is given (decision record 0259).
        if (this.recordsOf(type).length > 0) return true;
        if (isTypeOfClass(type)) return this.asksOf(method, at, 'records of a type');
        if (type.k !== 'prim') return isOfAnyObject(type);
        if (type.name === 'id') return this.asksOf(method, at, 'object of an id');
        return (
          type.name === 'string' &&
          (this.asksOf(method, at, 'records of a text') || this.asksOf(method, at, 'object of an id'))
        );
      });
      this.takeObjects.set(method, known);
    }
    return known[index] === true;
  }

  /**
   * Whether a method asks its parameter `index` for what `asks` says, itself or by a method of the snapshot that it hands
   * the parameter to as it is, also through others.
   */
  private asksOf(method: MethodInfo, index: number, asks: AsksOfVariable): boolean {
    const open = [{ method, index }];
    const seen = new Set<string>();
    for (const one of open) {
      const syntax = one.method.builtin === true ? undefined : this.members.get(one.method.key)?.part.syntax;
      const member = syntax?.kind === 'method' ? syntax.member : undefined;
      const name = member?.params[one.index]?.name.text;
      if (member?.body === undefined || name === undefined) continue;
      const { uses, handed } = usesVariable(member.body, name, asks);
      if (uses) return true;
      for (const to of handed) {
        const id = `${to.name}/${String(to.arity)}/${String(to.index)}`;
        if (seen.has(id)) continue;
        seen.add(id);
        const methods = this.all
          .flatMap((cls) => cls.methods.get(to.name) ?? [])
          .filter(({ params }) => params.length === to.arity);
        open.push(...methods.map((each) => ({ method: each, index: to.index })));
      }
    }
    return false;
  }

  /**
   * What a method does with the list of texts, or the map of texts to such lists, that it is given as its parameter
   * `index`. It only reads a list (decision record 0219) where its body uses the parameter only in ways that read one,
   * as `String.join`, a loop through it, a method that only reads a list or a call that only reads it, and it only reads
   * a map where it does so with each list that `get` gives. It fills the list or the map (decision record 0231) where it
   * also adds to it, in the ways that are followed of a list or a map that a member declares (records 0180 and 0217):
   * `add` and `addAll`, `put` of a new list, and a call that fills it. An assignment to the parameter leaves what the
   * call gives as it is, and what the parameter then holds is not followed. It `adds` to a list or a map of records where
   * it gives it more in ways that are seen (`recordsUsed`, decision record 0257).
   */
  private handling(method: MethodInfo, index: number): Handling {
    const known = this.handled.get(method);
    if (known?.has(index) === true) return known.get(index);
    const how = this.handles(method, index);
    // While questions are open, their answers can still rise.
    if (this.asking.length === 0) {
      this.handled.set(method, (known ?? new Map<number, Handling>()).set(index, how));
    }
    return how;
  }

  /** Works out `handling`. */
  private handles(method: MethodInfo, index: number): Handling {
    if (method.builtin === true) return undefined;
    // Code outside the snapshot can override a virtual or an overriding method of a global class, and the override can
    // keep the list.
    if (method.open && Resolver.globalAround(method.owner)) return undefined;
    const member = this.members.get(method.key);
    const syntax = member?.part.syntax;
    if (member === undefined || syntax?.kind !== 'method' || syntax.member.body === undefined) return undefined;
    const param = syntax.member.params[index];
    const type = this.paramType(method, index);
    const isMapOfTexts = this.isMapOfTexts(type);
    const ofRecords = !isMapOfTexts && (type.k === 'list' || type.k === 'map') && holderIn(type)?.k === 'record';
    if (param === undefined || !(this.isFollowedAsList(type) || Resolver.isMapOfLists(type) || ofRecords))
      return undefined;
    const params = paramTypes(syntax);
    const name = foldName(param.name.text);
    const handed = this.handedOn(member.holder, params);
    // Only a call that can be handed the list bears on it: the others are not asked about.
    const asked: HandedOn = (call, at, declared) =>
      mentions(call.args[at], name) ? handed(call, at, declared) : undefined;
    const { body } = syntax.member;
    if (ofRecords) {
      const { changed, letGo } = recordsUsed([body], params, asked);
      if (assignments([body]).has(name) || letGo.has(name)) return undefined;
      return changed.has(name) ? 'adds' : 'reads';
    }
    const ofMap = type.k === 'map' && !isMapOfTexts;
    const letsGo = (stmt: Stmt, adds: boolean): boolean =>
      listsLetGo([stmt], adds, ofMap, asked, false, params, undefined, isMapOfTexts).has(name);
    const changes = (stmt: Stmt): boolean => (ofMap ? mapsChanged([stmt], asked).has(name) : letsGo(stmt, false));
    if (assignments([body]).has(name) || letsGo(body, !ofMap)) return undefined;
    return changes(body) ? 'fills' : 'reads';
  }

  /**
   * Whether every call of a method gives it what it is given where it uses a text: no code outside the snapshot can
   * call it, code of the snapshot does, and no call of its name and number of arguments that can reach it is made on
   * something of no class known here. Its calls then read what it does with a parameter of the type `String`, and it
   * says nothing of the parameter itself (decision records 0091 and 0156).
   */
  private covered(method: MethodInfo): boolean {
    const known = this.coverage.get(method);
    if (known !== undefined) return known;
    this.work(method.key);
    const covered = !this.looping.has(method.key) && !this.outside(method) && this.called(method);
    this.coverage.set(method, covered);
    return covered;
  }

  /**
   * Whether code outside the snapshot can call a method: one that is `global` or `webservice`, that an annotation
   * offers to Lightning, a flow, Visualforce, REST or another namespace, or a public one of a class that is `global`.
   * Never a private or protected one. Of a public method of an object: one of a class that extends or implements a
   * type the snapshot does not hold, through which Salesforce or another class can call it, or of a class that a
   * class extends which does so and leaves the method as it is; one that a `global` class or interface it extends or
   * implements declares; one that sets something (`setName(value)`), which a page of Visualforce calls; and one that every
   * value has, as `toString()`, which `'' + value` runs too.
   */
  private outside(method: MethodInfo): boolean {
    if (method.modifiers.some((one) => one === 'global' || one === 'webservice')) return true;
    if (method.annotations.some((one) => CALLED_FROM_OUTSIDE.has(one))) return true;
    // A method that is private, as one without a modifier of access is, or protected, only its class can call.
    if (method.owner.kind !== 'interface' && !method.modifiers.includes('public')) return false;
    for (let at: ClassInfo | undefined = method.owner; at !== undefined; at = at.outer) if (at.global) return true;
    if (method.static || method.name === '<init>') return false;
    if (OF_EVERY_VALUE.has(method.name)) return true;
    if (/^set./.test(method.name) && method.params.length === 1 && method.modifiers.includes('public')) return true;
    for (const at of this.ancestors(method.owner)) {
      if (this.offers(at) || (at.global && Resolver.declares(at, method))) return true;
    }
    return this.offeredBelow(method, method.owner, new Set());
  }

  /** Whether a class, or a class around it, is global. */
  private static globalAround(cls: ClassInfo): boolean {
    for (let at: ClassInfo | undefined = cls; at !== undefined; at = at.outer) if (at.global) return true;
    return false;
  }

  /**
   * Whether code outside can hold an object of the class of a method as a type that the snapshot does not hold, or the
   * method takes what Salesforce gives a method that it runs, as the context of a batch job.
   */
  private isOffered(method: MethodInfo): boolean {
    return (
      method.params.some(({ type }) => CONTEXT_OF_SALESFORCE.test(type.name)) ||
      [...this.ancestors(method.owner)].some((at) => this.offers(at))
    );
  }

  /**
   * Whether an expression of a Visualforce page or component can run a method of an object: the page makes an object of
   * its controller, and runs a method without parameters that it names, as `{!save}`, or a getter by what it gives, as
   * `{!rows}`. After a dot it can be one of any class (decision record 0263).
   */
  private isOnPage({ name, owner, params, static: isStatic }: MethodInfo): boolean {
    if (isStatic || params.length > 0) return false;
    return this.isNamedOnPage(name.startsWith('get') ? [name, name.slice('get'.length)] : [name], owner);
  }

  /**
   * Whether a page can give a property another value, as an input with `value="{!rim}"` does (decision record 0264): of a
   * public one, where an expression names it as `isOnPage` says of a method.
   */
  private isSetOnPage(member: VarInfo): boolean {
    if (member.property?.modifiers.includes('public') !== true) return false;
    return this.isNamedOnPage([foldName(this.shortName(member))], member.owner);
  }

  /** Whether an expression of a page or a component names one of `names` of an object of a class (`isOnPage`). */
  private isNamedOnPage(names: readonly string[], owner: ClassInfo): boolean {
    if (this.pages === undefined) return false;
    const { first, below, classes } = this.pages;
    if (names.some((one) => below.has(one))) return true;
    if (!names.some((one) => first.has(one))) return false;
    this.ofPages ??= new Set(
      this.all.flatMap((cls) => (classes.has(lastNameOf(cls.key)) ? [...this.supers(cls)] : [])),
    );
    return this.ofPages.has(owner);
  }

  /** Whether a constructor is one that a page calls of its controller or an extension, or `newInstance()` of a type. */
  private static isForOutside({ name, params, modifiers }: MethodInfo): boolean {
    if (name !== '<init>' || modifiers.includes('private')) return false;
    return params.every(({ type }) => CONTROLLER_OF_A_PAGE.test(type.name)) && params.length < 2;
  }

  /** Whether a class extends or implements a type the snapshot does not hold, which code outside can hold it as. */
  private offers(cls: ClassInfo): boolean {
    return cls.supertypes.some((ref) => this.supertypeOf(ref, cls) === undefined);
  }

  /** Whether a class declares a method of an object of the name and the number of parameters of `method`. */
  private static declares(cls: ClassInfo, method: MethodInfo): boolean {
    return (cls.methods.get(method.name) ?? []).some(
      (one) => !one.static && one.params.length === method.params.length,
    );
  }

  /** Whether a class that extends `cls`, and does not declare the method again, offers it to code outside. */
  private offeredBelow(method: MethodInfo, cls: ClassInfo, seen: Set<ClassInfo>): boolean {
    for (const sub of this.subtypesOf(cls)) {
      if (seen.has(sub) || Resolver.declares(sub, method)) continue;
      seen.add(sub);
      if (this.offers(sub) || this.offeredBelow(method, sub, seen)) return true;
    }
    return false;
  }

  /**
   * Whether code of the snapshot other than the method calls it, and no code calls a method of its name and number of
   * arguments on a value whose class is not known here, which could be a call of it (decision record 0156): a call on a
   * value runs no static method, and a private method only code of its own class can call.
   */
  private called(method: MethodInfo): boolean {
    return this.calledAs(method) === true;
  }

  /** Whether code of the snapshot calls a method, and `undefined` where a call of no class known here can reach it. */
  private calledAs(method: MethodInfo): boolean | undefined {
    const call = `${method.name}/${String(method.params.length)}`;
    let called = false;
    for (const key of this.callersOf(method.name)) {
      const worked = this.work(key);
      if (worked === undefined) return undefined;
      const unknown = worked.unknownCalls.has(call) || (!method.static && worked.unknownCalls.has(`.${call}`));
      if (unknown && this.canCall(key, method)) return undefined;
      if (key !== method.key && worked.calls.has(method)) called = true;
    }
    return called;
  }

  /**
   * Whether code of a member can call a method: any can, but a private method only code of the class it is declared in,
   * of a class around that or inside it, and a test where the method is `@TestVisible`. A method without a modifier of
   * access is private, unless it is of an interface.
   */
  private canCall(key: ComponentKey, method: MethodInfo): boolean {
    if (method.owner.kind === 'interface') return true;
    if (method.modifiers.some((one) => one !== 'private' && ACCESS_MODIFIERS.has(one))) return true;
    // Salesforce lets only a test call such a method from another class, and what is a test is not read here.
    if (method.annotations.includes('testvisible')) return true;
    const holder = this.members.get(key)?.holder;
    return holder !== undefined && Resolver.outermost(holder) === Resolver.outermost(method.owner);
  }

  /** The class that is around a class and inside no other, or the class itself. */
  private static outermost(cls: ClassInfo): ClassInfo {
    let at = cls;
    while (at.outer !== undefined) at = at.outer;
    return at;
  }

  /**
   * Whether a value of a type that names no class the resolver finds can be of a class of the snapshot (decision record
   * 0156): a class of the snapshot extends or implements a type of its name, as one that implements `Comparable` or
   * `Database.Batchable` does, or the name is that of a class of the snapshot, which the resolver did not find where it
   * stands, as an inner class of a class that the class extends, or a class behind the prefix of the namespace of the
   * project. A name is compared whole and by its last word, so `System.Comparable` and `Comparable` are one.
   */
  private holdsClassesOfTheSnapshot(name: string): boolean {
    if (this.heldNames === undefined) {
      const names = new Set<string>(this.classes.keys());
      for (const one of this.all) {
        for (const inner of one.inner.keys()) names.add(inner);
        for (const ref of one.supertypes) {
          const folded = foldName(ref.name);
          names.add(folded);
          names.add(folded.slice(folded.lastIndexOf('.') + 1));
        }
      }
      this.heldNames = names;
    }
    const folded = foldName(name);
    return this.heldNames.has(folded) || this.heldNames.has(folded.slice(folded.lastIndexOf('.') + 1));
  }

  /**
   * Whether the target of a call is a value, and no name that may be of a class not known here, as `Outer.Inner` of a
   * class the snapshot does not hold is: a name or a path of names counts as a value only where its first name is a
   * local, a parameter or a variable of a class.
   */
  private isValue(expr: Expr): boolean {
    let root = expr;
    while (root.kind === 'dot') root = root.target;
    if (root.kind !== 'name') return true;
    const folded = foldName(root.name.text);
    return this.lookup(folded) !== undefined || this.findVar(this.context.cls, folded) !== undefined;
  }

  /**
   * Whether a name that `get` of a record of `object` reads is an alias of the select list of a query of that object
   * in the code of the snapshot, such as `StatusLabel` of `toLabel(Status__c) StatusLabel`, and no field of the object
   * that the files, the description or the short lists know (decision record 0140). Such a name is a key of the row,
   * not a field. A query in brackets that gives records counts, also one that a query or a search binds, and a
   * subquery of its select list, at any level, counts for the object its child relationship leads to. The queries are
   * found at the first question. A query that gives rows of `AggregateResult` does not count: its rows are no records
   * of its object, and the alias in the list of a search that `RETURNING` names does not count either.
   */
  private isAlias(object: string, name: string): boolean {
    if (this.aliases === undefined) {
      const aliases = new Map<string, Set<string>>();
      const keep = (of: string, query: Query): void => {
        if (query.aliases.length === 0) return;
        const folded = foldName(of);
        const known = aliases.get(folded) ?? new Set<string>();
        for (const alias of query.aliases) known.add(foldName(alias.text));
        aliases.set(folded, known);
      };
      const ofRecords = (object: string, query: Query): void => {
        keep(object, query);
        for (const child of query.children) {
          const path = Resolver.unprefixed(child.from, [query.alias, foldName(object)]);
          const [relationship] = path;
          const found =
            relationship === undefined || path.length > 1 ? null : this.schema.child(object, relationship.text);
          if (found !== null) ofRecords(found.object, child);
        }
      };
      const ofQuery = (query: Query): void => {
        const [from] = query.from;
        if (from !== undefined && query.from.length === 1 && query.gives === 'records') ofRecords(from.text, query);
      };
      const visit = (expr: Expr): void => {
        if (expr.kind === 'soql') {
          ofQuery(expr.query);
          for (const bind of bindsOf(expr.query)) eachExpr(bind, visit);
        } else if (expr.kind === 'sosl') for (const bind of expr.search.binds) eachExpr(bind, visit);
      };
      for (const member of this.members.values())
        for (const body of bodiesOf(member.part.syntax)) eachExpr(body, visit);
      this.aliases = aliases;
    }
    return this.aliases.get(foldName(object))?.has(foldName(name)) === true && !this.schema.field(object, name).known;
  }

  /**
   * Whether a name that `get` of a record of `object` reads is an alias that a text of the same class gives a value in
   * a list of a query, as `'SELECT toLabel(Status__c) StatusLabel FROM Invoice__c'` does, and no field of the object
   * (decision record 0255). A query that gives records takes an alias after `toLabel`, `FORMAT` and `convertCurrency`
   * only. The texts are found at the first question, each as the code writes it, with what `+` puts beside it, and one
   * that names another object after `FROM` says nothing of `object`.
   *
   * An alias that a text puts together, as `'toLabel(' + field + ') ' + title + 'Label'` does, is each name that begins
   * and ends with what is written of it (decision record 0257). Where the code puts the name that it reads together too
   * (`isPutTogether`), it is one also where another class holds the text, such as one that makes queries for others.
   */
  private isAliasOfText(object: string, name: string, isPutTogether: boolean): boolean {
    if (this.aliasesOfTexts === undefined) {
      const everywhere = new Map<string, Set<string | undefined>>();
      const aliases = new Map<ClassInfo | undefined, Map<string, Set<string | undefined>>>([[undefined, everywhere]]);
      for (const member of this.members.values()) {
        const cls = Resolver.outermost(member.holder);
        const known = aliases.get(cls) ?? new Map<string, Set<string | undefined>>();
        for (const body of bodiesOf(member.part.syntax)) {
          // What `+` joins is an expression of its own, which shows less of the text than the whole does.
          const parts = new Set<Expr>();
          eachExpr(body, (expr) => {
            if (expr.kind === 'binary') parts.add(expr.left).add(expr.right);
            if (parts.has(expr)) return;
            for (const { alias, object: of } of aliasesIn(writtenText(expr))) {
              for (const all of alias.includes(ANY_WORD) ? [known, everywhere] : [known]) {
                const objects = all.get(foldName(alias)) ?? new Set();
                all.set(foldName(alias), objects.add(of === undefined ? undefined : foldName(of)));
              }
            }
          });
        }
        aliases.set(cls, known);
      }
      this.aliasesOfTexts = aliases;
    }
    const read = foldName(name);
    const isOne = (from: ClassInfo | undefined): boolean =>
      [...(this.aliasesOfTexts?.get(from) ?? [])].some(
        ([alias, objects]) => (objects.has(undefined) || objects.has(foldName(object))) && isWrittenAs(read, alias),
      );
    const isAlias = isOne(Resolver.outermost(this.context.cls)) || (isPutTogether && isOne(undefined));
    return isAlias && !this.schema.field(object, name).known;
  }

  /** Whether code of the snapshot makes a call of the name of a method, with its number of arguments. */
  private isCalledAs({ name, params }: MethodInfo): boolean {
    return this.callersOf(`${name}/${String(params.length)}`).length > 0;
  }

  /**
   * The members whose code makes a call of a name, or of a name with a number of arguments (`name/2`), also in what a
   * query binds.
   */
  private callersOf(name: string): readonly ComponentKey[] {
    if (this.callers === undefined) {
      const callers = new Map<string, ComponentKey[]>();
      for (const [key, member] of this.members) {
        const names = new Set<string>();
        const visit = (expr: Expr): void => {
          if (expr.kind === 'call') {
            const folded = foldName(expr.name.text);
            const ofConstructor = expr.target === undefined && (folded === 'this' || folded === 'super');
            names.add(ofConstructor ? '<init>' : folded);
            if (ofConstructor) names.add('<init>/this');
            names.add(`${folded}/${String(expr.args.length)}`);
          } else if (expr.kind === 'new') {
            names.add('<init>');
            names.add(`new ${foldName(wordsOf(expr.type.name).at(-1) ?? '')}`);
          } else if (expr.kind === 'soql') for (const bind of bindsOf(expr.query)) eachExpr(bind, visit);
          else if (expr.kind === 'sosl') for (const bind of expr.search.binds) eachExpr(bind, visit);
        };
        for (const body of bodiesOf(member.part.syntax)) eachExpr(body, visit);
        for (const one of names) {
          const list = callers.get(one);
          if (list === undefined) callers.set(one, [key]);
          else list.push(key);
        }
      }
      this.callers = callers;
    }
    return this.callers.get(name) ?? [];
  }

  /**
   * Whether a place is where a parameter of the method that is reported enters a text, or a variable of its object, and
   * every call of the method reads what it is given there: the calls report what the text names, and the method nothing.
   */
  private silent(at: Pos): boolean {
    // What a member says of a text it does not say of a part that its calls read (`sayingOf`).
    if (this.saying !== undefined && at.ofCalls === true) return true;
    const { args, ofObject, blocked, method, replay } = this.context;
    const place = placeKey(at);
    if (method === undefined || blocked?.has(place) === true || replay?.cut === place) return false;
    return ofObject?.has(place) === true || (args?.has(place) === true && this.covered(method));
  }

  private get context(): Context {
    if (this.ctx === undefined) throw new Error('A member of Apex is read outside of a context.');
    return this.ctx;
  }

  // -------------------------------------------------------------- classes and types

  /**
   * The class a dotted name stands for, seen from `from`: an inner class, a class around it, or a class. A class of the
   * snapshot whose code is not read is a class of which nothing is known but its key: by its name, or as code names
   * a class of a managed package, by the prefix of its namespace and its name, `ns.Name` for the class `ns__Name`.
   */
  private findClass(words: readonly string[], from: ClassInfo | undefined): ClassInfo | Opaque | undefined {
    const [first, ...rest] = words.map(foldName);
    if (first === undefined) return undefined;
    let start: ClassInfo | undefined;
    for (let at = from; at !== undefined && start === undefined; at = at.outer) {
      start = at.inner.get(first) ?? (at.kind !== 'trigger' && foldName(nameOfKey(at.key)) === first ? at : undefined);
    }
    start ??= this.classes.get(first);
    if (start === undefined) {
      const [second] = rest;
      const prefixed = rest.length === 1 && second !== undefined ? `${first}__${second}` : undefined;
      const named = prefixed === undefined ? undefined : this.classes.get(prefixed);
      if (named !== undefined) return named;
      const unit = from?.unit.key;
      const name = words.length === 1 ? first : prefixed;
      const target = unit === undefined || name === undefined ? undefined : this.types.find(name, unit);
      return target === undefined ? undefined : { opaque: target };
    }
    for (const part of rest) {
      start = start.inner.get(part);
      if (start === undefined) return undefined;
    }
    return start;
  }

  /** Whether `cls` is the class the code being read is of, or a class around it. */
  private isAround(cls: ClassInfo): boolean {
    for (let at: ClassInfo | undefined = this.context.cls; at !== undefined; at = at.outer) if (at === cls) return true;
    return false;
  }

  /**
   * Whether code that names a member the class `cls` does not declare, by the name of the class as `written` names it,
   * is code that no longer compiles with the class (decision records 0143 and 0200): the class is not the one the code
   * is of or one around it, the code can name it so, and a name alone is no variable that the class of the code, a
   * class around it or a class one of them extends can have from a class the snapshot does not hold or whose code is
   * not read, but `Exception`, as Apex reads a variable before a class.
   */
  private namesStale(written: Expr | undefined, cls: ClassInfo): boolean {
    if (this.isAround(cls) || !this.canName(written, cls)) return false;
    if (written?.kind !== 'name') return true;
    for (let at: ClassInfo | undefined = this.context.cls; at !== undefined; at = at.outer) {
      for (const one of this.supers(at)) {
        const ref = one.extends;
        if (ref === undefined || this.supertypeOf(ref, one) !== undefined) continue;
        if (foldName(unsystem(ref.name)) !== 'exception') return false;
      }
    }
    return true;
  }

  /**
   * Whether the code being read can name the class `cls` as `written` names it. Code of the org's own names a class of
   * a package only with the prefix of its namespace, `ns.Name` or `ns__Name`, and code of a package names no class of
   * the org's own. The resolver also knows a class of a package by the name its code declares, which code of the same
   * package can write, so a name without the prefix can stand for it where Apex means another class or a class of
   * Salesforce.
   */
  private canName(written: Expr | undefined, cls: ClassInfo): boolean {
    const of = namespaceOfUnit(cls);
    if (of === namespaceOfUnit(this.context.cls)) return true;
    if (of === undefined) return false;
    let first = written;
    while (first?.kind === 'dot') first = first.target;
    const word = first?.kind === 'name' ? foldName(first.name.text) : undefined;
    return word === of || word?.startsWith(`${of}__`) === true;
  }

  /** The class or interface of the snapshot that `cls` names as a supertype, as `extends` and `implements` do. */
  private supertypeOf(ref: TypeRef, cls: ClassInfo): ClassInfo | undefined {
    const found = this.findClass(wordsOf(ref.name), cls.outer ?? cls);
    return found === undefined || isOpaque(found) || found === cls ? undefined : found;
  }

  private superOf(cls: ClassInfo): ClassInfo | undefined {
    return cls.extends === undefined ? undefined : this.supertypeOf(cls.extends, cls);
  }

  /**
   * A class or an interface, then the classes it extends, then the interfaces any of them implements or extends:
   * the types whose methods a value of it has.
   */
  private *ancestors(cls: ClassInfo): Generator<ClassInfo> {
    const queue: ClassInfo[] = [...this.supers(cls)];
    const seen = new Set<ClassInfo>();
    for (const at of queue) {
      if (seen.has(at)) continue;
      seen.add(at);
      yield at;
      for (const ref of at.supertypes) {
        const found = this.supertypeOf(ref, at);
        if (found !== undefined && !seen.has(found)) queue.push(found);
      }
    }
  }

  /** The classes and interfaces that extend or implement `cls` themselves. */
  private subtypesOf(cls: ClassInfo): readonly ClassInfo[] {
    if (this.subtypes === undefined) {
      const subtypes = new Map<ClassInfo, ClassInfo[]>();
      for (const one of this.all) {
        for (const ref of one.supertypes) {
          const base = this.supertypeOf(ref, one);
          if (base !== undefined) subtypes.set(base, [...(subtypes.get(base) ?? []), one]);
        }
      }
      this.subtypes = subtypes;
    }
    return this.subtypes.get(cls) ?? [];
  }

  /** A class, the classes it extends, then the classes around it and the classes they extend. */
  private *chain(cls: ClassInfo): Generator<ClassInfo> {
    const seen = new Set<ClassInfo>();
    for (let outer: ClassInfo | undefined = cls; outer !== undefined; outer = outer.outer) {
      for (let at: ClassInfo | undefined = outer; at !== undefined && !seen.has(at); at = this.superOf(at)) {
        seen.add(at);
        yield at;
      }
    }
  }

  /** A variable or a property of a class, of a class it extends, or of a class around it. */
  private findVar(cls: ClassInfo, name: string, around = true): VarInfo | undefined {
    for (const at of around ? this.chain(cls) : this.supers(cls)) {
      const found = at.vars.get(name);
      if (found !== undefined) return found;
    }
    return undefined;
  }

  /**
   * The variable of a class that `names`, `this.names` or `Pricing.names` is in the code of `cls`. `hidden` says whether
   * a variable of the member or a parameter has a name.
   */
  private varNamed(expr: Expr, cls: ClassInfo, hidden: (folded: string) => boolean): VarInfo | undefined {
    if (expr.kind !== 'name' && expr.kind !== 'dot') return undefined;
    const name = foldName(expr.name.text);
    if (expr.kind === 'name') return hidden(name) ? undefined : this.findVar(cls, name);
    if (expr.target.kind === 'this') return this.findVar(cls, name, false);
    if (expr.target.kind !== 'name') return undefined;
    const of = foldName(expr.target.name.text);
    if (hidden(of) || this.findVar(cls, of) !== undefined) return undefined;
    const named = this.findClass([of], cls);
    return named === undefined || isOpaque(named) ? undefined : this.findVar(named, name, false);
  }

  /** Whether a class is another, or extends it, also through others. */
  private isKindOf(cls: ClassInfo, other: ClassInfo): boolean {
    for (const one of this.supers(cls)) if (one === other) return true;
    return false;
  }

  private *supers(cls: ClassInfo): Generator<ClassInfo> {
    const seen = new Set<ClassInfo>();
    for (let at: ClassInfo | undefined = cls; at !== undefined && !seen.has(at); at = this.superOf(at)) {
      seen.add(at);
      yield at;
    }
  }

  private resolveType(ref: TypeRef | undefined, cls: ClassInfo): Type {
    if (ref === undefined || ref.name === '') return OTHER;
    if (ref.array > 0) return { k: 'list', of: this.resolveType({ ...ref, array: ref.array - 1 }, cls), coll: 'list' };
    let words = wordsOf(ref.name);
    // A type written with `System.` in front is of Salesforce, and never a class of the snapshot (decision record 0152).
    const ofSystem = words.length > 1 && foldName(words[0] ?? '') === 'system';
    if (ofSystem) words = words.slice(1);
    const arg = (index: number): Type => this.resolveType(ref.args[index], cls);
    switch (words.map(foldName).join('.')) {
      case 'list':
        return { k: 'list', of: arg(0), coll: 'list' };
      case 'set':
        return { k: 'list', of: arg(0), coll: 'set' };
      case 'iterable':
        return { k: 'list', of: arg(0) };
      case 'map':
        return { k: 'map', key: arg(0), value: arg(1) };
      case 'sobject':
        return { k: 'record', object: undefined };
      case 'sobjecttype':
      case 'schema.sobjecttype':
        return { k: 'objectToken', object: undefined };
      case 'sobjectfield':
      case 'schema.sobjectfield':
        return { k: 'fieldToken', object: undefined, field: undefined, described: false };
      case 'describefieldresult':
      case 'schema.describefieldresult':
        return { k: 'fieldToken', object: undefined, field: undefined, described: true };
      case 'describesobjectresult':
      case 'schema.describesobjectresult':
        return { k: 'describe', object: undefined };
      default:
    }
    const [only = ''] = words;
    if (words.length === 1 && PRIMITIVES.has(foldName(only))) return prim(foldName(only));
    const found = ofSystem ? undefined : this.findClass(words, cls);
    if (isOpaque(found)) return { k: 'opaque', target: found.opaque };
    if (found !== undefined) return { k: 'instance', cls: found };
    const [first = '', second = ''] = words;
    // A name of two words that is no class, and does not start with one, is a type of a namespace of Salesforce, such
    // as `Database.SaveResult`, or of a package, and never an object.
    if (words.length === 2 && foldName(first) !== 'schema') {
      return this.findClass([first], cls) === undefined ? { k: 'named', name: `${first}.${second}` } : OTHER;
    }
    const object = words.length === 1 ? first : words.length === 2 ? second : undefined;
    if (object === undefined) return OTHER;
    return this.schema.isObject(object) ? { k: 'record', object } : { k: 'named', name: object };
  }

  /** The more exact of the declared type of a variable and the type of the value it is given. */
  private refine(declared: Type, actual: Type): Type {
    if (declared.k === 'record' && actual.k === 'record') {
      // A record of a custom metadata type that the code names keeps its names.
      const isNamed = actual.names !== undefined || actual.ofHeld !== undefined;
      return declared.object === undefined || isNamed ? actual : declared;
    }
    // A row of a query with an aggregate function is an `SObject` too.
    if (declared.k === 'record' && declared.object === undefined && isRowOfAggregates(actual)) return actual;
    // Only a query gives a list where one record is declared (`SObject one = [SELECT ...]`), and only the loop over
    // a query gives one record where a list is declared, a list for each batch (`for (List<SObject> batch : ...)`).
    if (declared.k === 'record' && actual.k === 'list' && (actual.of.k === 'record' || isRowOfAggregates(actual.of))) {
      return this.refine(declared, actual.of);
    }
    if (declared.k === 'list' && actual.k === 'record') return { ...declared, of: this.refine(declared.of, actual) };
    if (declared.k === 'list' && actual.k === 'list') return { ...declared, of: this.refine(declared.of, actual.of) };
    if (declared.k === 'map' && actual.k === 'map') {
      return { k: 'map', key: declared.key, value: this.refine(declared.value, actual.value) };
    }
    if (declared.k === 'map' && MAPS_OF_NAMES.has(actual.k)) return actual;
    if ((declared.k === 'objectToken' || declared.k === 'describe') && actual.k === declared.k) {
      return declared.object === undefined ? actual : declared;
    }
    // An object of a class is of that class at run time, or of one that extends it, whatever the variable declares:
    // its methods are those of the class, and of a class that extends it.
    if (actual.k === 'instance' && declared.k === 'instance') {
      return declared.cls !== actual.cls && [...this.ancestors(actual.cls)].includes(declared.cls) ? actual : declared;
    }
    if (actual.k === 'instance' && (declared.k === 'named' || declared.k === 'other' || isObjectType(declared))) {
      return actual;
    }
    if (declared.k === 'fieldToken' && actual.k === 'fieldToken') {
      if (declared.field !== undefined) return declared;
      return declared.described === undefined ? actual : { ...actual, described: declared.described };
    }
    return declared;
  }

  /**
   * The primitive type an operator gives, as far as the types of its operands say: a comparison a Boolean, `+` with a
   * text a text, a number with a number the wider of them, and a date or a time with a number a date or a time.
   */
  private static operation(op: string, left: Type, right: Type): Type {
    const operator = op.replace(/\s+/g, '');
    if (COMPARISONS.has(operator)) return BOOLEAN;
    const a = left.k === 'prim' ? left.name : undefined;
    const b = right.k === 'prim' ? right.name : undefined;
    if (operator === '+' && (a === 'string' || b === 'string')) return prim('string');
    if (a === undefined || b === undefined) return OTHER;
    if (a === 'boolean' && b === 'boolean' && ['&', '|', '^'].includes(operator)) return BOOLEAN;
    const rank = Math.max(NUMBERS.indexOf(a), NUMBERS.indexOf(b));
    if (NUMBERS.includes(a) && NUMBERS.includes(b)) return prim(NUMBERS[rank] ?? a);
    if (['date', 'datetime', 'time'].includes(a) && NUMBERS.includes(b) && ['+', '-'].includes(operator)) return left;
    return OTHER;
  }

  /** What the methods every enum has give: `name()`, `ordinal()`, `values()` and `valueOf(text)`. */
  private static ofEnum(type: Extract<Type, { k: 'instance' | 'static' }>, method: string): Value {
    const value: Type = { k: 'instance', cls: type.cls };
    if (type.k === 'instance')
      return method === 'name' ? { type: prim('string') } : method === 'ordinal' ? { type: prim('integer') } : VALUE;
    return method === 'values'
      ? { type: { k: 'list', of: value, coll: 'list' } }
      : method === 'valueof'
        ? { type: value }
        : VALUE;
  }

  /** The object of the records that DML writes: of a record, or of a list of them. */
  private static objectOf(type: Type): string | undefined {
    if (type.k === 'record') return type.object;
    if (type.k === 'named') return type.name.includes('.') ? undefined : type.name;
    if (type.k === 'list') return Resolver.objectOf(type.of);
    return undefined;
  }

  /**
   * What DML writes of records of this type: their object, `probable` at most where only a text names it (issue 173,
   * decision record 0157), as the text reads it.
   */
  private static writtenBy(type: Type): { readonly object: string; readonly tier?: 'probable' } | undefined {
    if (type.k === 'list') return Resolver.writtenBy(type.of);
    const object = Resolver.objectOf(type);
    if (object === undefined) return undefined;
    return type.k === 'record' && type.ofText === true ? { object, tier: 'probable' } : { object };
  }

  // -------------------------------------------------------------- scopes

  private lookup(name: string): Local | undefined {
    for (let scope: Scope | undefined = this.context.scope; scope !== undefined; scope = scope.parent) {
      const found = scope.vars.get(name);
      if (found !== undefined) return found;
    }
    return undefined;
  }

  /**
   * The type of a local variable that is never assigned again and starts with a value of the type `type`. A list of
   * the records of a custom metadata type that a query chose (decision record 0223) stays one only where the member
   * uses the name in no way that can change the items of a list, to which `add`, `addAll` and handing it on belong
   * (`listsLetGo`): otherwise it can hold any record. So can a map, and a list of lists.
   */
  private heldBy(folded: string, type: Type): Type {
    if (type.k !== 'list' && type.k !== 'map') return type;
    if (type.k !== 'list' || !Resolver.ofNamed(type.of)) return Resolver.unnamed(type);
    return this.isListChanged(folded) ? Resolver.unnamed(type) : type;
  }

  /** Whether the member uses a name in a way that can change the items of a list. */
  private isListChanged(folded: string): boolean {
    const { bodies } = this.context;
    if (bodies === undefined) return true;
    let changed = this.listsChanged.get(bodies);
    if (changed === undefined) {
      // A list that `return` gives back is the caller's from there on: the member does nothing with it any more.
      changed = listsLetGo(bodies, false, false, undefined, true);
      this.listsChanged.set(bodies, changed);
    }
    return changed.has(folded);
  }

  /**
   * Declares a local variable. One that is never assigned again keeps the type of the value it starts with, and the
   * variable of a loop (`loop`) that its body does not assign that of the items it goes through.
   */
  private bind(name: Name, declared: Type, init?: Value, loop = false, start?: Expr, isKept = false): Local {
    const folded = foldName(name.text);
    const once = loop || (this.context.assigned.get(folded) ?? 0) === 0;
    const stripped = init?.stripped !== undefined && once ? { stripped: init.stripped } : {};
    // A variable that holds one record: the code assigns it no other and changes no field of it (decision record 0171).
    const numbered = once && this.context.changed?.has(folded) !== true;
    this.subjects += numbered ? 1 : 0;
    const depth = this.context.loops?.length ?? 0;
    // A list or a set that the member declares with a value and does nothing with that can change its items unseen
    // (decision record 0180).
    // So is a list of records of custom metadata that starts with none: which of them the code adds is known by their
    // names (decision record 0255).
    const isFixed = loop || (once && init !== undefined && !isEmptyList(init.list));
    const records = isFixed ? undefined : Resolver.metadataIn(declared);
    const starting = records === undefined ? undefined : init === undefined ? [[]] : this.listOfRecords(records, init);
    const ofRecords = starting === undefined ? undefined : records;
    const followed =
      (init !== undefined || starting !== undefined) &&
      !loop &&
      (ofRecords !== undefined || Resolver.isListOfTexts(declared)
        ? this.context.letGo?.has(folded) === false
        : this.isMapOfTexts(declared) && init?.list !== undefined && !this.textMapsLetGo().has(folded));
    // A map of texts to lists of texts that the member declares with a value and uses only in ways that change no list
    // unseen (decision record 0217): a variable of its own for the list of each key.
    const pairs =
      init?.pairs !== undefined &&
      !loop &&
      Resolver.isMapOfLists(declared) &&
      this.context.mapsLetGo?.has(folded) === false
        ? init.pairs
        : undefined;
    const map: FollowedMap | undefined =
      pairs === undefined || declared.k !== 'map'
        ? undefined
        : {
            lists: new Map(),
            keys: new Map(),
            made: new Map(),
            whole: { type: OTHER, ...(depth > 0 ? { depth } : {}) },
            list: declared.value,
            keysKept: keysKept(this.context.bodies ?? [], folded),
            ...(depth > 0 ? { depth } : {}),
            ...(init?.start === undefined ? {} : { start: init.start }),
          };
    const isText = declared.k === 'prim' && declared.name === 'string';
    const placed = {
      ...(numbered ? { subject: this.subjects, declaredAt: name.at } : {}),
      ...(depth > 0 ? { depth } : {}),
      ...(followed ? { followed } : {}),
      ...(followed && ofRecords !== undefined ? { ofRecords } : {}),
      ...(map === undefined ? {} : { map }),
      ...(start !== undefined && once ? this.startsAs(start, declared, init?.texts, folded) : {}),
      ...(isText && start !== undefined && !once && this.literal(start) && this.isGivenLiterals(folded)
        ? { literals: true as const }
        : {}),
      ...(isKept ? { holdsObject: { type: OTHER, given: NOT_FOLLOWED, isOfLocal: true as const } } : {}),
    };
    const holding = loop ? undefined : this.holding(name, declared, init, once);
    const object = init === undefined || !once ? undefined : this.objectOfLocal(folded, init);
    const local: Local =
      holding !== undefined
        ? { ...holding, declared, ...placed }
        : init !== undefined && once
          ? {
              type: this.heldBy(folded, this.refine(declared, init.type)),
              declared,
              ...(init.objects === undefined ? {} : { objects: init.objects }),
              ...(object === undefined ? {} : { object }),
              ...stripped,
              ...placed,
            }
          : { type: declared, ...placed };
    this.context.scope.vars.set(folded, local);
    this.context.texts.set(local, followed ? (starting ?? init?.list) : init?.texts);
    if (map !== undefined && pairs !== undefined) {
      this.context.texts.set(map.whole, WHOLE);
      for (const [key, list] of pairs) {
        map.keys.set(key, keyText(key));
        this.context.texts.set(Resolver.listOf(map, key), list);
      }
    }
    return local;
  }

  /**
   * What a variable of records, of a token or of a describe of any object holds which the member gives others than those
   * it starts with (decision record 0257): those of every object that the member gives it anywhere, and any object where
   * the member lets a list go that it fills, or where something else is likely to give it more (`RecordsUsed.kept`).
   * `undefined` for any other variable.
   */
  private holding(name: Name, declared: Type, init: Value | undefined, once: boolean): Local | undefined {
    const { records, objects } = this.context;
    if (!isOfAnyObject(declared)) return undefined;
    const folded = foldName(name.text);
    const ofMany = declared.k === 'list' || declared.k === 'map';
    const starts = init === undefined ? [] : Resolver.objectsOf(init);
    const letGo = ofMany && records?.letGo.has(folded) === true;
    // A list that is made as one of the records of one object takes no others, whatever the variable is declared as.
    const takesAny = init === undefined || isOfAnyObject(init.declared ?? init.type);
    const kept = ofMany && takesAny && records?.kept.has(folded) === true;
    if (once && !kept && !(ofMany && records?.changed.has(folded) === true)) {
      // An empty list that a call fills where the resolver does not see it.
      return letGo && init !== undefined && starts.length === 0 ? { type: declared } : undefined;
    }
    const key = placeKey(name.at);
    this.holdsToo({ type: declared, holds: key }, starts);
    const known = objects?.known.get(key) ?? starts;
    const type = init === undefined ? declared : this.refine(declared, init.type);
    return { type: ofObjects(type, letGo ? eitherText([known, NOT_KNOWN]) : known), holds: key };
  }

  /** The maps of texts to texts that the member uses in a way that can change them unseen. */
  private textMapsLetGo(): ReadonlySet<string> {
    const { bodies, textMapsLetGo } = this.context;
    if (bodies === undefined || textMapsLetGo === undefined) return new Set();
    const known = this.entriesLetGo.get(bodies) ?? textMapsLetGo();
    this.entriesLetGo.set(bodies, known);
    return known;
  }

  /** Notes the objects of records that the member gives a variable, where it is read to learn them (`ObjectsHeld`). */
  private holdsToo({ holds }: Local, texts: Texts): void {
    const found = this.context.objects?.found;
    if (found === undefined || holds === undefined) return;
    // A round of a loop is none of the variable, which holds what every round gives it.
    const conditions = (this.context.under ?? []).filter((one) => one.record !== true);
    // What the uses give a variable of the class, each of them says (decision record 0263).
    const given = texts.filter((one) => !isGivenByNone(one));
    found.set(holds, eitherText([found.get(holds) ?? [], under(given, conditions)]));
  }

  /** Notes what a call gives the lists and maps of records that it is made on, as `records.add(record)` does. */
  private givesRecords({ target, name, args }: Extract<Expr, { kind: 'call' }>): void {
    const item = args.at(-1);
    if (this.context.objects?.found === undefined || target === undefined || item === undefined) return;
    // What is given is read again here. A call in it was read, and noted, with the call itself.
    if (this.givingRecords || !GIVES_A_LIST.has(foldName(name.text))) return;
    const to = (expr: Expr): void => {
      if (expr.kind === 'ternary') {
        to(expr.then);
        to(expr.else);
        return;
      }
      const root = rootOf(expr);
      const local = root === undefined ? undefined : this.lookup(root);
      if (local?.holds === undefined || !takesItems(local.type, expr)) return;
      const value = isNullLiteral(item) ? undefined : this.again(() => this.asList(this.ev(item)));
      this.holdsToo(local, value === undefined ? [] : [...Resolver.objectsOf(value), ...this.withOthers(value)]);
    };
    this.givingRecords = true;
    to(target);
    this.givingRecords = false;
  }

  /** Notes what the methods that a call can run add to the lists and maps of records that it gives them. */
  private filledWithRecords(
    at: Name,
    run: ReadonlySet<MethodInfo>,
    values: readonly Value[],
    args: readonly Expr[],
  ): void {
    if (this.context.objects?.found === undefined) return;
    args.forEach((arg, index) => {
      const root = rootOf(arg);
      const local = root === undefined ? undefined : this.lookup(root);
      if (local?.holds === undefined || (local.type.k !== 'list' && local.type.k !== 'map')) return;
      for (const one of run) {
        if (this.handling(one, index) !== 'adds') continue;
        const added = this.looping.has(one.key) ? undefined : this.work(one.key)?.added.get(index);
        if (added === undefined) this.holdsToo(local, NOT_KNOWN);
        else {
          const { given, shown, stands } = this.givenTo(one, values, args, at.at);
          this.holdsToo(local, usedAt(added, at.at, given, shown, stands, this.heldLists));
        }
      }
    });
  }

  /**
   * What a variable that is never assigned again and holds the parts of a text was made of, `path.split(':')`, where the
   * code changes neither the list nor the text (`askedOfText`).
   */
  private cutHere(start: Expr, folded: string): Local['cut'] {
    if (start.kind !== 'call' || foldName(start.name.text) !== 'split' || start.target === undefined) return undefined;
    const [arg, more] = start.args;
    if (arg === undefined || more !== undefined || !this.exact(arg) || this.isListChanged(folded)) return undefined;
    const { target: on } = start;
    const root = on.kind === 'dot' ? on.target : on;
    if (root.kind !== 'name') return undefined;
    const name = foldName(root.name.text);
    const isKept = on.kind === 'dot' ? this.lookup(name)?.subject !== undefined : !this.context.assigned.has(name);
    const [only, other] = isKept ? (this.textsAgain(arg) ?? []) : [];
    const sign = only === undefined || other !== undefined ? undefined : known(only);
    return sign === undefined ? undefined : { on, words: ['split', sign] };
  }

  /** What a variable that is never assigned again holds, of the value `start` it is declared with. */
  private startsAs(
    start: Expr,
    declared: Type,
    texts: Texts | undefined,
    folded: string,
  ): Pick<Local, 'literal' | 'like' | 'handed' | 'ofField' | 'ofObject' | 'cut' | 'says' | 'number'> {
    const cut = this.cutHere(start, folded);
    if (cut !== undefined) return { cut };
    if (this.literal(start)) return { literal: true };
    const isText = declared.k === 'prim' && declared.name === 'string';
    const like = isText ? this.likeOf(start) : undefined;
    if (like !== undefined) return { like };
    const number = isText ? this.heldNumber(start) : undefined;
    if (number !== undefined) return { number };
    if (this.namesObject(start, texts)) return { ofObject: true };
    if (this.isFieldOfRecord(start)) return { ofField: true };
    const type = declared.k === 'prim' && (declared.name === 'string' || declared.name === 'boolean');
    const handed = type && start.kind === 'name' ? this.paramOf(start, declared.name) : undefined;
    if (handed !== undefined) return { handed };
    const says = type && declared.name === 'boolean' ? this.saidBy(start) : undefined;
    return says === undefined ? {} : { says };
  }

  /** What an expression that was read says as a condition, or `undefined` where it says nothing (`condition`). */
  private saidBy(expr: Expr): Holding | undefined {
    const said = this.again(() => this.condition(expr));
    return said.yes.length === 0 && said.no.length === 0 ? undefined : said;
  }

  /**
   * The answer of a condition as the texts of a `Boolean`: `true` under what holds where the condition does, and `false`
   * under what holds where it does not (decision record 0264). So a method that is handed `name == 'Invoice__c'`, or a
   * variable of a class that keeps it, chooses its ways by the name. `undefined` where it says nothing.
   */
  private answerOf(expr: Expr): Texts | undefined {
    const said = this.literal(expr) ? undefined : this.saidBy(expr);
    if (said === undefined) return undefined;
    const answer = (text: string, conditions: readonly Condition[]): Texts =>
      under([[{ k: 'chars', text, at: undefined }]], conditions);
    return [...answer('true', said.yes), ...answer('false', said.no)];
  }

  /** What holds where a variable is `true` and where it is `false`, where the member gave it one answer (`answerOf`). */
  private saidByAnswer(expr: Expr, texts: Texts | undefined): Holding | undefined {
    const [yes, no] = texts ?? [];
    if (texts?.length !== 2 || yes === undefined || no === undefined) return undefined;
    if (known(yes) !== 'true' || known(no) !== 'false') return undefined;
    // What another member gave it is chosen by what the variable holds (`saidOfTexts`).
    const held = this.heldNumber(expr);
    const said = { yes: conditionsOf(yes), no: conditionsOf(no) };
    return [...said.yes, ...said.no].some((one) => one.record === true && one.param === held) ? undefined : said;
  }

  /**
   * Whether an expression is a field of a record that a variable with a number holds (`Local.subject`), also with white
   * space or the case of its letters changed, which gives no `null` of a text.
   */
  private isFieldOfRecord(expr: Expr): boolean {
    if (expr.kind === 'dot')
      return expr.target.kind === 'name' && this.lookup(foldName(expr.target.name.text))?.subject !== undefined;
    return (
      expr.kind === 'call' &&
      expr.target !== undefined &&
      expr.args.length === 0 &&
      ['trim', 'tolowercase', 'touppercase'].includes(foldName(expr.name.text)) &&
      this.isFieldOfRecord(expr.target)
    );
  }

  /** The variable of the list of a key of a map whose lists are followed, made where the map has none yet. */
  private static listOf(map: FollowedMap, key: string): Local {
    const known = map.lists.get(key);
    if (known !== undefined) return known;
    const local: Local = {
      ...{ type: map.list, followed: true },
      ...(map.depth === undefined ? {} : { depth: map.depth }),
      ...(map.start === undefined ? {} : { given: [map.start(key)] }),
    };
    map.lists.set(key, local);
    return local;
  }

  private inScope(run: () => void): void {
    const ctx = this.context;
    const outer = ctx.scope;
    ctx.scope = { vars: new Map(), parent: outer };
    try {
      run();
    } finally {
      ctx.scope = outer;
    }
  }

  // -------------------------------------------------------------- reporting

  /** The tier of a name: that of its syntax where something checks it, and `probable` where nothing does. */
  private static tierOf(checked: Checked, tier: ConfidenceTier): ConfidenceTier {
    return !checked.checked && checked.target.resolution !== 'resolved' && tier === 'confirmed' ? 'probable' : tier;
  }

  /**
   * Reports a reference to an object or a field. Gives its id, to take it back. `more.object` is the object of a
   * field, or the object that DML writes, whose name stands nowhere else where the target has no key: a reference
   * that is not resolved keeps it in its attributes.
   */
  private add(
    at: Name,
    kind: Reference['kind'],
    checked: Checked,
    via: string,
    more: {
      readonly tier?: ConfidenceTier;
      readonly op?: string;
      readonly object?: string;
      readonly raw?: string;
      /**
       * It stands for a part of a text that is not known, and is kept beside a reference to the object at the same place:
       * at a call that reads a text of a method again, what the method writes stands there (decision record 0234).
       */
      readonly part?: boolean;
      /** The method a call names in a class whose code is not read, or that the class does not declare. */
      readonly method?: string;
      /** What a call of a method or a constructor that a class of the snapshot does not declare names of it. */
      readonly missing?: {
        readonly class: ComponentKey;
        readonly method?: string;
        readonly arguments: number;
        readonly outside?: true;
      };
    } = {},
  ): string | undefined {
    const ctx = this.context;
    if (ctx.quiet && this.saying === undefined) return undefined;
    const { target } = checked;
    // A `possible` reference names what the snapshot can hold: one to a name without a key is `probable`.
    const tier = more.tier === 'possible' && target.to === null ? 'probable' : more.tier;
    const named = `${kind}\n${target.to ?? `${more.object ?? ''}.${at.text}`}`;
    // Read again at a call, a name of the method that is called stands at the call, and the method reports it.
    // Two statements that read one text run each as it says, so the mode is part of what the reference is.
    const runs = this.modeOf(kind, via);
    const said = (): string => JSON.stringify([named, tier === 'possible', runs ?? null]);
    if (this.isSaid(at.at, said)) return undefined;
    const mode = this.modeAttrs(runs);
    const id = `${named}\n${more.op ?? ''}\n${String(more.part ?? false)}\n${String(at.at.line)}:${String(at.at.column)}\n${JSON.stringify(mode)}`;
    // A name in a text is `probable` at most (decision record 0012).
    const confidence = Resolver.tierOf(
      checked,
      via === 'text' && (tier ?? 'confirmed') === 'confirmed' ? 'probable' : (tier ?? 'confirmed'),
    );
    // The same reference twice, as from two texts a query can be, keeps the higher tier.
    const before = this.found.get(id);
    if (before !== undefined && CONFIDENCE_TIERS.indexOf(before.confidence) <= CONFIDENCE_TIERS.indexOf(confidence))
      return id;
    this.found.set(
      id,
      validateReference({
        from: ctx.from,
        to: target.to,
        toType: target.toType,
        toNameRaw: more.raw ?? at.text,
        kind,
        origin: 'parser:apex',
        confidence,
        resolution: target.resolution,
        location: { file: ctx.unit.file, line: at.at.line, column: at.at.column },
        attrs: {
          via,
          ...(via === 'text' || via === 'credential' ? { step: this.stepOf(at) } : {}),
          ...(more.op === undefined ? {} : { op: more.op }),
          ...(target.to === null && more.object !== undefined ? { object: more.object } : {}),
          ...(more.method === undefined ? {} : { method: more.method }),
          ...(via === 'soql' && this.aggregateQuery !== undefined ? { aggregate: this.aggregateQuery } : {}),
          ...(more.missing === undefined ? {} : { ...more.missing }),
          ...mode,
        },
      }),
    );
    return id;
  }

  /** How the statement runs that a read or a write of a query, a search or a DML statement is of, where the code says so. */
  private modeOf(kind: Reference['kind'], via: string): StatementMode | undefined {
    return (kind === 'reads' || kind === 'writes') && OF_STATEMENTS.has(via) ? this.statement?.mode : undefined;
  }

  /**
   * What a reference holds of how its statement runs (decision record 0130): `runs`, `how` and `mark`, with the file of
   * the mark where it is in another file.
   */
  private modeAttrs(mode: StatementMode | undefined): Readonly<Record<string, JsonValue>> {
    if (mode === undefined) return {};
    const { line, column } = mode.mark;
    const file = mode.file === this.context.unit.file ? {} : { file: mode.file };
    return { runs: mode.runs, how: mode.how, mark: { line, column, ...file } };
  }

  /** Reads the references of a statement that runs as `mode` says. */
  private running<T>(mode: StatementMode | undefined, run: () => T): T {
    const outer = this.statement;
    this.statement = { mode };
    try {
      return run();
    } finally {
      this.statement = outer;
    }
  }

  /** Reads code that a statement holds, such as what a query binds, which is no part of how the statement runs. */
  private outsideStatement(run: () => void): void {
    const outer = { statement: this.statement, given: this.givenMode, textAt: this.textAt, mark: this.modeMark };
    this.statement = undefined;
    this.givenMode = undefined;
    this.textAt = undefined;
    this.modeMark = undefined;
    try {
      run();
    } finally {
      this.statement = outer.statement;
      this.givenMode = outer.given;
      this.textAt = outer.textAt;
      this.modeMark = outer.mark;
    }
  }

  /** Reads a query or a search that a call of `Database`, `Search` or `Security` makes run as `mode` says. */
  private withGivenMode<T>(mode: StatementMode | undefined, run: () => T): T {
    const outer = this.givenMode;
    this.givenMode = mode;
    try {
      return run();
    } finally {
      this.givenMode = outer;
    }
  }

  /**
   * Reads a query or a search of a method again at a call of it: as the call of `Database` or `Search` in the method
   * makes it run, or its text, without the checks of the member that calls.
   */
  private replayed(sink: Extract<Sink, { k: 'text' }>, run: () => void): void {
    const outer = { statement: this.statement, replaying: this.replaying, textAt: this.textAt };
    this.statement = undefined;
    this.replaying = { checks: sink.checks ?? [] };
    this.textAt = undefined;
    try {
      this.withGivenMode(sink.mode, run);
    } finally {
      this.statement = outer.statement;
      this.replaying = outer.replaying;
      this.textAt = outer.textAt;
    }
  }

  /** A mode the code names, by its word, at `at`. */
  private modeNamed(word: Name | undefined, how?: StatementMode['how']): StatementMode | undefined {
    const named = word === undefined ? undefined : MODE_WORDS.get(word.text.toLowerCase());
    if (word === undefined || named === undefined) return undefined;
    const runs = named.runs;
    return {
      runs,
      how: how !== undefined && runs === 'user' ? how : named.how,
      mark: word.at,
      file: this.context.unit.file,
    };
  }

  /**
   * How a statement of the member on the records of `object` at `at` runs where the code says nothing else: after a
   * check of the access of the user to the object that the member makes before it (decision record 0130).
   */
  private checkedMode(object: string | undefined, at: Pos): StatementMode | undefined {
    if (object === undefined) return undefined;
    const folded = foldName(object);
    if (this.replaying !== undefined) return this.replaying.checks.find((one) => one.object === folded)?.mode;
    const check = this.nearestChecks(this.textAt ?? at).find((one) => one.object === folded);
    return check === undefined ? undefined : this.checkMode(check.at);
  }

  /** Of each object the member checks before `at`, the check nearest to it. */
  private nearestChecks(at: Pos): readonly { readonly object: string; readonly at: Pos }[] {
    const nearest = new Map<string, { readonly object: string; readonly at: Pos }>();
    for (const one of this.context.checks ?? []) {
      const kept = nearest.get(one.object);
      if (before(one.at, at) && (kept === undefined || before(kept.at, one.at))) nearest.set(one.object, one);
    }
    return [...nearest.values()];
  }

  /** The mode a check of the member at `at` gives what follows it. */
  private checkMode(at: Pos): StatementMode {
    return { runs: 'checked', how: 'check', mark: at, file: this.context.unit.file };
  }

  /** The mode `AccessLevel.USER_MODE` or `AccessLevel.SYSTEM_MODE` among the arguments of a call gives. */
  private accessLevel(args: readonly Expr[]): StatementMode | undefined {
    for (const arg of args) {
      if (arg.kind !== 'dot' || !Resolver.namesClass(arg.target, 'accesslevel')) continue;
      const mode = this.modeNamed(arg.name, 'access-level');
      if (mode !== undefined) return mode;
    }
    return undefined;
  }

  /**
   * Whether an expression is the name of a class of Apex, folded, also with `System.` in front. It does not ask whether
   * a variable of the member or a class of the snapshot of that name stands in its place: none is known to.
   */
  private static namesClass(expr: Expr, name: string): boolean {
    if (expr.kind === 'name') return foldName(expr.name.text) === name;
    return (
      expr.kind === 'dot' &&
      expr.target.kind === 'name' &&
      foldName(expr.target.name.text) === 'system' &&
      foldName(expr.name.text) === name
    );
  }

  /** The mode of DML on records that `stripInaccessible` gave, for the access the operation needs. */
  private strippedMode(op: string, values: readonly Value[]): StatementMode | undefined {
    const stripped = values[0]?.stripped;
    if (stripped === undefined || STRIPPED_FOR.get(op) !== stripped.access) return undefined;
    return { runs: 'user', how: 'strip-inaccessible', mark: stripped.at, file: this.context.unit.file };
  }

  /**
   * The step of a name of a text (decision record 0093): `metadata` where a field set holds it, or where characters of
   * the text that a field of a record of custom metadata holds stand at its place and hold it whole, and that of the
   * text otherwise.
   */
  private stepOf(name: Name): 'written' | 'metadata' | 'built' {
    if (this.ofMetadata) return 'metadata';
    const held = this.textRead.held.get(placeKey(name.at));
    return held?.some((chars) => chars.includes(name.text)) === true ? 'metadata' : this.textRead.step;
  }

  /**
   * The step that finds the names of a text that is read: `written` where it is one literal of the member, as the code
   * writes it, and `built` otherwise, also where a call hands it, with the characters of it that metadata holds.
   */
  private reading(text: Text): void {
    const step = this.context.replay === undefined && isLiteral(text) ? 'written' : 'built';
    this.textRead = { step, held: heldPlaces(text) };
  }

  /**
   * Reads code in the middle of a text, as what a query binds: the code can read texts of its own, and the names of
   * the text that come after it keep their step.
   */
  private keepingText(read: () => void): void {
    const outer = this.textRead;
    try {
      read();
    } finally {
      this.textRead = outer;
    }
  }

  /** Reports what metadata holds: the fields of a field set (decision record 0093). */
  private asMetadata(read: () => void): void {
    const outer = this.ofMetadata;
    this.ofMetadata = true;
    try {
      read();
    } finally {
      this.ofMetadata = outer;
    }
  }

  /** Reports a read or a write of a variable or a property of a class. A member that names itself has none. */
  private addMember(at: Name, member: VarInfo, access: Access): void {
    const ctx = this.context;
    if (ctx.quiet || member.key === ctx.from) return;
    const target: Checked = {
      target: { to: member.key, toType: member.owner.unit.type, resolution: 'resolved' },
      checked: true,
      known: true,
      notDescribed: false,
    };
    if (access !== 'write') this.add(at, 'reads', target, this.named);
    if (access !== 'read') this.add(at, 'writes', target, this.named);
  }

  /**
   * Reports a variable, a property, an inner type or a value of an enum of a class whose code is not read, which reads
   * or writes the class.
   */
  private addOpaque(at: Name, to: Target, access: Access): void {
    // The code of the class is not read, so the reference never starts in it.
    if (to.to === null) return;
    const target: Checked = {
      target: { to: to.to, toType: to.toType, resolution: 'resolved' },
      checked: true,
      known: true,
      notDescribed: false,
    };
    if (access !== 'write') this.add(at, 'reads', target, this.named);
    if (access !== 'read') this.add(at, 'writes', target, this.named);
  }

  /**
   * Reports a call of a method or a constructor, of a class that declares no constructor, or of a class whose code is
   * not read or that does not declare the method, with the method it names. A member that calls itself has no reference
   * to itself.
   */
  private addCall(
    at: Name,
    to: { readonly to: ComponentKey | null; readonly toType: string },
    tier: ConfidenceTier,
    via: 'call' | 'new',
    method?: string,
  ): void {
    if (to.to === null || to.to === this.context.from) return;
    const target: Checked = {
      target: { to: to.to, toType: to.toType, resolution: 'resolved' },
      checked: true,
      known: true,
      notDescribed: false,
    };
    this.add(at, 'calls', target, via, { tier, ...(method === undefined ? {} : { method }) });
  }

  /**
   * Reports a call of a method or a constructor that a class of the snapshot does not declare with that number of
   * arguments, as code that no longer compiles makes it: `unresolved`, with the class, the method as written, or none
   * for a constructor, also of `this(...)` and `super(...)`, and the number of arguments (decision record 0152). It is
   * `probable`, since a method of Salesforce that the resolver does not know can run for it. `outside` says that what
   * the class extends or implements and the snapshot does not hold can give it the method (decision record 0153).
   */
  private addMissing(
    at: Name,
    cls: ClassInfo,
    via: 'call' | 'new',
    args: number,
    outside = false,
    constructor: boolean = via === 'new',
  ): void {
    // A class of another namespace than the code is one the resolver may have taken for another of the same name.
    if (namespaceOfUnit(cls) !== namespaceOfUnit(this.context.cls)) return;
    const target: Checked = {
      target: { to: null, toType: cls.unit.type, resolution: 'unresolved' },
      checked: true,
      known: true,
      notDescribed: false,
    };
    this.add(at, 'calls', target, via, {
      tier: 'probable',
      missing: {
        class: cls.key,
        ...(constructor ? {} : { method: at.text }),
        arguments: args,
        ...(outside ? { outside: true } : {}),
      },
    });
  }

  /** Reports a value of an enum of the snapshot, which reads the enum: a value is no component. */
  private addEnum(at: Name, cls: ClassInfo): void {
    const target: Checked = {
      target: { to: cls.key, toType: cls.unit.type, resolution: 'resolved' },
      checked: true,
      known: true,
      notDescribed: false,
    };
    this.add(at, 'reads', target, this.named);
  }

  /**
   * Whether a reference or a warning at `at` is not to be reported, since the method that is called reports it where a
   * use of it is read again at a call. Where it is asked what a member says, `what` is noted, and nothing reported.
   */
  private isSaid(at: Pos, what: () => string): boolean {
    if (this.saying !== undefined) {
      if (!samePlace(at, NOWHERE)) this.saying.add(what());
      return true;
    }
    const { replay } = this.context;
    if (replay === undefined || !samePlace(at, replay.at)) return false;
    if (replay.said === undefined || replay.unread === true) return !replay.all;
    return replay.ofCaller !== true && replay.said.what.has(what());
  }

  /**
   * What `read` says of a query or a search at `sink` whose texts are `texts`, instead of reporting it. What has no place
   * in the code stands at the sink, but not a parameter that a call gives a text, which has none in a member that is
   * worked out for its callers: `read` is given a sink that is nowhere, and what is said there is not the member's, as
   * the field `'SELECT ' + name + …` reads. A text that none of its calls makes counts for nothing (`asCalled`): the
   * member is reported without it where another method gives the text back.
   */
  private sayingOf(texts: Texts, sink: Name, read: (texts: Texts, sink: Name) => void): ReadonlySet<string> {
    const outer = this.saying;
    const said = new Set<string>();
    const method = this.methods.get(this.context.from);
    const stands = method === undefined ? [] : this.kindsOf(method).map((kind) => Resolver.stands(kind));
    // What its calls give it can ask what other members do: nothing of that is said here.
    // What the calls read of a variable of its object is theirs to say (`readByCalls`), as that of each `new`.
    const isNew = (variable: number): boolean => {
      const held = this.heldById[variable];
      return method?.name === '<init>' && held !== undefined && !Resolver.isStatic(held.member);
    };
    const all = texts.flatMap((text) =>
      withHeld(text, (variable, key, argOf, at, through) =>
        through === undefined && (isNew(variable) || this.isLeftToCalls(variable))
          ? this.ownOfObject(variable, this.heldThere(variable, key, argOf, at), key)
          : through === undefined
            ? this.heldThere(variable, key, argOf, at)
            : this.heldOfObject(variable, key, at, through),
      ),
    );
    const made = method === undefined ? all : asCalled(all, (param) => this.valuesGiven(method, param));
    const { ofMember } = this;
    let own: ReturnType<NonNullable<typeof ofMember>> | undefined;
    this.ofMember = () => (own ??= Resolver.ownOf(placed(withParams(all, stands), sink.at)));
    this.saying = said;
    try {
      read(placed(withParams(made, stands), sink.at), { ...sink, at: NOWHERE });
    } finally {
      this.saying = outer;
      this.ofMember = ofMember;
    }
    return said;
  }

  /** What no call gives of the texts of a member: the places of the parts that are not known, and the whole texts. */
  private static ownOf(texts: Texts): { readonly parts: Set<string>; readonly whole: Set<string> } {
    const parts = new Set<string>();
    const whole = new Set<string>();
    for (const text of texts) {
      const one = known(text);
      if (one !== undefined) whole.add(one);
      for (const piece of text) {
        if (piece.k !== 'hole' || piece.at === undefined) continue;
        if ((piece.param ?? piece.arg ?? piece.variable) === undefined) parts.add(placeKey(piece.at));
      }
    }
    return { parts, whole };
  }

  private retract(ids: readonly (string | undefined)[] | undefined): void {
    for (const id of ids ?? []) if (id !== undefined) this.found.delete(id);
  }

  /**
   * Gives a warning once for its code, its place and what it says. Says whether it gave it. `by` is the place of the
   * name it is about, where that is not its place, or nowhere where it was asked before whether the method says it.
   */
  private warn(
    at: Name,
    code: string,
    message: string,
    details: Readonly<Record<string, string | readonly string[]>>,
    by?: Pos,
  ): boolean {
    const ctx = this.context;
    if ((ctx.quiet && this.saying === undefined) || this.nones.has(at.at)) return false;
    // Read again at a call, a name of the method that is called stands at the call: the method warns about it. Where
    // a parameter enters a text, the calls of the method warn, about what they give it.
    if (this.isSaid(by ?? at.at, () => `${code}\n${message}\n${JSON.stringify(details)}`)) return false;
    if (this.silent(at.at)) return false;
    // A path that a name of a text leads to says so (decision record 0093).
    const said = code === 'PATH_NOT_FOLLOWED' && this.named === 'text' ? { ...details, via: 'text' } : details;
    // Where a text is read at a call, every name of it can stand there: what is said of each is told apart by its words.
    // The paths that were not followed at one place are one warning.
    const place = `${code}\n${String(at.at.line)}:${String(at.at.column)}`;
    const id = code === 'PATH_NOT_FOLLOWED' ? place : `${place}\n${message}`;
    if (this.issueIds.has(id)) {
      if (code === 'PATH_NOT_FOLLOWED') this.widen(at, said);
      return false;
    }
    const { file } = ctx.unit;
    const { used } = this;
    const isOfUse = details['endsAt'] === 'field' && details['relationship'] === undefined;
    if (used !== undefined && isOfUse && code === 'PATH_NOT_FOLLOWED') {
      const { first, names } = used;
      names.add(foldName(at.text));
      used.first ??= at;
      if (first !== undefined) {
        this.issueIds.add(id);
        const of = Resolver.ofNoObject(first.text, names.size);
        this.widen(first, said, `${file}, line ${String(first.at.line)}: ${of}`);
        return false;
      }
    }
    this.issueIds.add(id);
    this.issues.push({
      severity: 'warning',
      code,
      message: `${file}, line ${String(at.at.line)}: ${message}`,
      componentKey: ctx.from,
      details: { path: file, line: at.at.line, column: at.at.column, ...said },
    });
    return true;
  }

  /**
   * Two paths that were not followed at one place, as the parts of a text that a method gives back, which all stand at
   * the call: the warning bears where either does, with the names of both, and an end only where both have it.
   */
  private widen(at: Name, details: Readonly<Record<string, string | readonly string[]>>, message?: string): void {
    const { line, column } = at.at;
    const index = this.issues.findIndex(
      (one) => one.code === 'PATH_NOT_FOLLOWED' && one.details?.['line'] === line && one.details['column'] === column,
    );
    const before = this.issues[index];
    if (before?.details === undefined || before.details === null) return;
    const names = (value: unknown): readonly string[] =>
      Array.isArray(value) ? value.filter((one): one is string => typeof one === 'string') : [];
    const had = names(before.details['notFollowed']);
    // A name that the code puts in small letters on one way is the same name (`toLowerCase`).
    const known = new Set(had.map(foldName));
    const more = names(details['notFollowed']).filter((name) => !known.has(foldName(name)));
    const { endsAt, ...rest } = before.details;
    const ends = endsAt !== undefined && endsAt === details['endsAt'];
    // Where either is of a text, the warning is.
    const text = details['via'] === 'text' && before.details['via'] !== 'text';
    if (more.length === 0 && (ends || endsAt === undefined) && !text) return;
    const notFollowed = [...had, ...more].slice(0, MOST_NAMES_SHOWN);
    const widened = { ...(ends ? before.details : rest), notFollowed };
    this.issues[index] = {
      ...before,
      ...(message === undefined ? {} : { message }),
      details: text ? { ...widened, via: 'text' } : widened,
    };
  }

  /**
   * The warning that the names after a relationship that leads to no known object were not followed, as for a flow
   * (decision record 0074): at most `MOST_NAMES_SHOWN` of them, and a warning with that many bears on every answer.
   * The first name gives the warning, and each name after it joins the warning at the place of the relationship.
   */
  private notFollowed(through: Through, names: readonly string[], by: Pos): Type {
    const relationship = `"${cut(through.name.text, 80)}" of "${cut(through.object, 80)}"`;
    const after = cut(names.join('.'), 200);
    const message =
      through.isKnown === true
        ? `not every object that ${relationship} can lead to is known to have "${cut(names[0] ?? '', 80)}", so "${after}" after it was not followed on each.`
        : `it is not known which object ${relationship} leads to, so "${after}" after it was not followed.`;
    const details = {
      ...{ relationship: through.name.text, notFollowed: names, endsAt: 'field', origin: 'parser:apex' },
      ...(through.ofText === true ? { via: 'text' } : {}),
    };
    const ctx = this.context;
    if (ctx.quiet && this.saying === undefined) return OTHER;
    const beyond: Type = { k: 'beyond', through, names };
    // Read again at a call, the method says what it writes of the path, and the call the names after it that it gives.
    if (this.isSaid(by, () => `PATH_NOT_FOLLOWED\n${message}\n${JSON.stringify(details)}`)) return beyond;
    const { line, column } = through.name.at;
    const at = this.issues.findIndex(
      (one) => one.code === 'PATH_NOT_FOLLOWED' && one.details?.['line'] === line && one.details['column'] === column,
    );
    const before = this.issues[at];
    const shorter = JSON.stringify([through.name.text, names.slice(0, -1)]);
    if (
      before?.details === undefined ||
      before.details === null ||
      JSON.stringify([before.details['relationship'], before.details['notFollowed']]) !== shorter
    ) {
      this.warn(through.name, 'PATH_NOT_FOLLOWED', message, details, NOWHERE);
      return beyond;
    }
    this.issues[at] = {
      ...before,
      message: `${ctx.unit.file}, line ${String(line)}: ${message}`,
      details: { ...before.details, notFollowed: names },
    };
    return beyond;
  }

  /** A field or a relationship as the check found it, with the warning where the org did not describe it. */
  private notDescribed(at: Name, checked: Checked, object: string): void {
    if (!checked.notDescribed) return;
    // The name of the field: behind a relationship, the lookup field and not the relationship.
    const name = checked.lacks ?? at.text;
    this.warn(
      at,
      'FIELD_NOT_DESCRIBED',
      `the org described "${cut(object, 80)}" without "${cut(name, 80)}", and no file of the snapshot defines it. It is recorded as unresolved: the org does not know it, or the user who took the snapshot cannot see it.`,
      { object, name },
    );
  }

  /** A name of a relationship whose child object is not known: the code uses it as a list. */
  private childNotKnown(child: NonNullable<Value['maybeChild']>): void {
    // A value worked out for a use somewhere else takes back nothing of the member that is read.
    if (this.context.quiet) return;
    this.retract(child.made);
    // It is no lookup, so it was not guessed as one.
    const guessed = `RELATIONSHIP_GUESSED\n${String(child.name.at.line)}:${String(child.name.at.column)}\n`;
    const ids = [...this.issueIds].filter((id) => id.startsWith(guessed));
    if (ids.length > 0) {
      for (const id of ids) this.issueIds.delete(id);
      this.issues = this.issues.filter(
        (one) =>
          one.code !== 'RELATIONSHIP_GUESSED' ||
          one.details?.['line'] !== child.name.at.line ||
          one.details['column'] !== child.name.at.column,
      );
    }
    this.warn(
      child.name,
      'PATH_NOT_FOLLOWED',
      `it is not known which object the child relationship "${cut(child.name.text, 80)}" of "${cut(child.object, 80)}" leads to, so it was not followed.`,
      { relationship: child.name.text, notFollowed: [], origin: 'parser:apex' },
    );
  }

  /** A value that is given to something of a type: to a list, it is a list. */
  private given(value: Value, to: Type): Value {
    return to.k === 'list' || to.k === 'map' ? this.asList(value) : value;
  }

  /** A value that the code uses as a list. A name that may be a child relationship is one. */
  private asList(value: Value): Value {
    if (value.maybeChild === undefined) return value;
    this.childNotKnown(value.maybeChild);
    return { type: { k: 'list', of: { k: 'record', object: undefined } } };
  }

  /**
   * A part of a value, as an item of a list or a value of a map, with the part of the type the code declares:
   * `recs[0]` of `List<SObject> recs = [SELECT Id FROM Account]` is an `Account`, which Apex takes for an `SObject`.
   */
  private static part(value: Value, of: (type: Type) => Type | undefined): Value {
    const type = of(value.type);
    if (type === undefined) return VALUE;
    const declared = value.declared === undefined ? undefined : of(value.declared);
    return declared === undefined ? { type } : { type, declared };
  }

  /** The value of a conditional or of `??`, which is one of two values, with the type the code declares of it. */
  private either(
    a: Value,
    b: Value,
    at?: { readonly a: Expr; readonly b: Expr },
    conditions: readonly [readonly Condition[], readonly Condition[]] = [[], []],
  ): Value {
    const type =
      at === undefined
        ? this.eitherType(a.type, b.type, conditions)
        : this.eitherType(Resolver.emptied(a.type, at.a), Resolver.emptied(b.type, at.b), conditions);
    // A text where either is one: what the other is not known of stands where it is. Each is made under the conditions
    // of its way (decision record 0170).
    const texts =
      at === undefined || (a.texts === undefined && b.texts === undefined)
        ? undefined
        : eitherUnder([
            { texts: this.textsOf(a, at.a), under: conditions[0] },
            { texts: this.textsOf(b, at.b), under: conditions[1] },
          ]);
    // A field that only its records say is a text (decision record 0224) stays one beside `null` and beside a value
    // of no type known here, since the two ways of a conditional are of one type, and it is none beside a value of a
    // known type. Without such a field a value is none: a number beside `null` holds texts too, those of `null`.
    const ways = [a, b].filter((one) => !isNull(one.type));
    const byRecords = ways.some((one) => one.byRecords === true) && ways.every((one) => one.type.k === 'other');
    const withTexts = texts === undefined ? {} : byRecords ? { texts, byRecords } : { texts };
    if (a.declared === undefined && b.declared === undefined) return { type, ...withTexts };
    return { type, declared: this.eitherType(a.declared ?? a.type, b.declared ?? b.type), ...withTexts };
  }

  /**
   * The type of a value of one of two types: where one is `null`, the other. Of two objects of classes, the closest
   * class or interface both are of, as `Shape` of `flag ? new Square() : new Circle()`. Of an object of a class and
   * a value of another type, or of no known type, the class is not known. Of two tokens or describes, the texts that
   * name the object of either, each under the conditions of its way (`NamedObject`), also where what one way gives is of
   * no type that says its object. Otherwise the first type that says something.
   */
  private eitherType(
    a: Type,
    b: Type,
    conditions: readonly [readonly Condition[], readonly Condition[]] = [[], []],
  ): Type {
    if (a.k === 'record' && b.k === 'record') {
      const isSeveral = (one: RecordType): boolean =>
        one.or !== undefined || (one.among !== undefined && one.object === undefined);
      if (isSeveral(a) || isSeveral(b)) return this.eitherRecord(a, b, conditions);
    }
    return this.eitherOf(a, b, conditions);
  }

  /** `eitherType` of what no relationship to several objects gives. */
  private eitherOf(a: Type, b: Type, conditions: readonly [readonly Condition[], readonly Condition[]]): Type {
    if (isNull(a)) return namedUnder(b, conditions[1]);
    if (isNull(b)) return namedUnder(a, conditions[0]);
    if (a.k === 'instance' && b.k === 'instance') {
      const of = new Set(this.ancestors(b.cls));
      for (const at of this.ancestors(a.cls)) if (of.has(at)) return at === a.cls ? a : { k: 'instance', cls: at };
      return OTHER;
    }
    if (a.k === 'instance' || b.k === 'instance') return OTHER;
    // Records of either of two objects that the code says (decision record 0257).
    const [one, other] = [holderIn(a), holderIn(b)];
    if (a.k === b.k && one?.k === 'record' && other?.k === 'record' && differInObject(one, other)) {
      const objects = [under(namesOfObject(one), conditions[0]), under(namesOfObject(other), conditions[1])];
      return ofObjects(a, eitherText(objects));
    }
    // A way that gives no record, as an empty list, adds none to those of the other (decision record 0257).
    if (a.k === 'record' && b.k === 'record' && a.object === b.object) {
      if (a.isOfNone === true) return b;
      if (b.isOfNone === true) return a;
      if (a.ofHeld?.number !== b.ofHeld?.number)
        return this.eitherOf(Resolver.ofAnyHeld(a), Resolver.ofAnyHeld(b), conditions);
    }
    // A record of a custom metadata type that is one of several named records, or any where the other way names none.
    if (a.k === 'record' && a.names !== undefined) {
      if (b.k !== 'record' || b.names === undefined) return { k: 'record', object: a.object };
      const { asked, from, ...rest } = a;
      // A condition that both ways have holds of each record of either (decision record 0230).
      const others = new Set(b.asked?.map(askedKey));
      const both = asked?.filter((one) => others.has(askedKey(one))) ?? [];
      return {
        ...rest,
        names: [...new Set([...a.names, ...b.names])],
        ...(both.length === 0 ? {} : { asked: both }),
        ...(from === undefined || from !== b.from ? {} : { from }),
      };
    }
    if (b.k === 'record' && b.names !== undefined) return a.k === 'record' ? a : { k: 'record', object: b.object };
    // A list of such records, as a query gives it (decision record 0223), holds the records of both ways.
    if (a.k === 'list' && b.k === 'list' && (Resolver.ofNamed(a.of) || Resolver.ofNamed(b.of))) {
      return { ...a, of: this.eitherType(a.of, b.of, conditions) };
    }
    // Where the type of one way says no object, as that of a map that is a parameter, it can be of any other one.
    if (isOfObject(a) && !isOfObject(b)) return this.eitherType(a, { k: a.k, object: undefined }, conditions);
    if (isOfObject(b) && !isOfObject(a)) return this.eitherType({ k: b.k, object: undefined }, b, conditions);
    const chosen = says(a) ? a : b;
    const beside = chosen === a ? b : a;
    // Where the other way names the same object in the code, the code says which object it is (decision record 0157).
    const isWritten = textOnly(chosen) && !textOnly(beside) && Resolver.objectOf(beside) === Resolver.objectOf(chosen);
    // The type of one way says nothing of the records the other way gives.
    const type = Resolver.unnamed(isWritten ? textMarked(chosen, false) : chosen);
    if (!isOfObject(type) || !isOfObject(a) || !isOfObject(b) || a.k !== b.k) return type;
    if (a.named === undefined && b.named === undefined && a.object === b.object) return type;
    return {
      ...type,
      named: eitherText([under(namesOfObject(a), conditions[0]), under(namesOfObject(b), conditions[1])]),
    };
  }

  /**
   * Whether a type is of a record of a custom metadata type that is one of some named records, or of a token or a
   * describe of an object the code names.
   */
  private static ofNamed(type: Type): boolean {
    if (type.k === 'record') return type.names !== undefined;
    return isOfObject(type) && (type.named !== undefined || type.object !== undefined);
  }

  /**
   * A type without the names of the records of a custom metadata type that a list or a map of it holds: what holds the
   * list or the map can be given other records where the resolver does not see it (decision record 0223). A record
   * alone keeps its names. For the same reason a describe in a list can be of another object too (decision record 0238).
   */
  private static unnamed(type: Type, inside = false): Type {
    if (type.k === 'record') {
      if (!inside) return type;
      const { names, asked, from, ...rest } = type;
      return names === undefined && asked === undefined && from === undefined ? type : rest;
    }
    if (isOfObject(type)) {
      return inside ? { ...type, named: eitherText([namesOfObject(type), [holeText(undefined, 'text')]]) } : type;
    }
    if (type.k === 'list') {
      const of = Resolver.unnamed(type.of, true);
      return of === type.of ? type : { ...type, of };
    }
    if (type.k === 'map') {
      const value = Resolver.unnamed(type.value, true);
      return value === type.value ? type : { ...type, value };
    }
    return type;
  }

  // -------------------------------------------------------------- texts

  /** Whether a value can be a text: one the code shows, one of the type `String`, or one of a type not known. */
  private static isText(value: Value): boolean {
    const { type } = value;
    return value.texts !== undefined || type.k === 'other' || (type.k === 'prim' && type.name === 'string');
  }

  /** Whether an item of a list or a key of a map of this type can be a text that names something. */
  private static holdsTexts(type: Type): boolean {
    return type.k === 'prim' && (type.name === 'string' || type.name === 'object');
  }

  /** Whether a type is of a list, a set or an array of texts, whose items are followed (decision record 0180). */
  private static isListOfTexts(type: Type): boolean {
    return type.k === 'list' && type.coll !== undefined && Resolver.holdsTexts(type.of);
  }

  /** The custom metadata type of the records of a list or a set of this type, or `undefined` for any other. */
  private static metadataIn(type: Type): string | undefined {
    if (type.k !== 'list' || type.coll === undefined || type.of.k !== 'record') return undefined;
    const { object } = type.of;
    return object !== undefined && /__mdt$/i.test(object) ? object : undefined;
  }

  /**
   * Whether a type is of a map of texts to texts, or to records of a custom metadata type of which files are read, which
   * is followed as the list of its entries (`entryOf`, decision record 0259): of a record, the text is its name.
   */
  private isMapOfTexts(type: Type): boolean {
    if (type.k !== 'map' || type.key.k !== 'prim' || type.key.name !== 'string') return false;
    const { value } = type;
    return value.k === 'prim' ? value.name === 'string' : value.k === 'record' && this.recordsOf(value).length > 0;
  }

  /** Whether a type is of a list of texts, or of a map that is followed as one. */
  private isFollowedAsList(type: Type): boolean {
    return Resolver.isListOfTexts(type) || this.isMapOfTexts(type);
  }

  /** What a map holds under a key, or an item of its values: a text, or a record of the name that the text is. */
  private ofEntries(type: Type, texts: Texts | undefined): Value {
    if (texts === undefined || texts.length === 0) return { type };
    return type.k === 'record' ? { type: this.ofRecordsHeld(type, texts) } : { type, texts };
  }

  /** The text that a map is given under a key: the value, or the name of the record that it is. */
  private entryText(value: Value, arg: Expr, type: Type): Texts {
    if (isNull(value.type) || isNullLiteral(arg)) return [noneText(undefined)];
    if (type.k === 'record') return this.recordsAsTexts(this.refine(type, value.type), value.subject);
    return Resolver.isText(value) ? this.textsOf(value, arg) : NOT_KNOWN;
  }

  /** What a method gives of a map that is followed as the list of its entries (decision record 0259). */
  private ofMapOfTexts(
    { list, type }: Value & { readonly list: Texts; readonly type: Extract<Type, { k: 'map' }> },
    method: string,
    key: Value | undefined,
  ): Value | undefined {
    if (method === 'get' || method === 'remove') {
      const texts = valuesAt(list, key?.texts ?? NOT_KNOWN, this.numbered());
      return this.ofEntries(type.value, texts);
    }
    if (method === 'keyset') {
      return { type: { k: 'list', of: type.key, coll: 'set' }, list: entriesOf(list, { part: 'key' }) };
    }
    if (method !== 'values') return undefined;
    const values = entriesOf(list, { part: 'value' });
    const of =
      type.value.k === 'record'
        ? Resolver.withoutConditions(this.ofEntries(type.value, itemsOf(values)).type)
        : type.value;
    return { type: { k: 'list', of, coll: 'list' }, ...(type.value.k === 'record' ? {} : { list: values }) };
  }

  /** Whether a type is of a map of texts to lists of texts, whose lists are followed (decision record 0217). */
  private static isMapOfLists(type: Type): type is Extract<Type, { k: 'map' }> {
    return (
      type.k === 'map' && type.key.k === 'prim' && type.key.name === 'string' && Resolver.isListOfTexts(type.value)
    );
  }

  /** What a part of a text that is not known is, by the type of the value. */
  private static holeOf(type: Type): HoleOf {
    if (type.k !== 'prim') return 'text';
    if (NUMBERS.includes(type.name)) return 'number';
    if (type.name === 'boolean' || type.name === 'date' || type.name === 'datetime') return type.name;
    return 'text';
  }

  /**
   * The texts of a value of `expr`: those the code shows, or one that is not known, which stands where the value
   * enters the text: at a name, at what a call gives, at the list that `String.join` is given.
   */
  private textsOf(value: Value, expr: Expr): Texts {
    const at = Resolver.placeOf(expr);
    if (value.texts === undefined) return [holeText(at, Resolver.holeOf(value.type))];
    return this.marked(placed(this.madeHere(value.texts), at));
  }

  /**
   * The texts that a value can be where the statement that is read runs (`madeWhere`, decision record 0255). Where it
   * can be none of them, no record of the snapshot leads here, and what the value is here is not known.
   */
  private madeHere(texts: Texts): Texts {
    const made = madeWhere(texts, this.context.under ?? []);
    return made.length > 0 || texts.length === 0 ? made : texts.every(isOfNoRecord) ? texts : OF_NO_RECORD;
  }

  /**
   * The list a call gives a parameter that is a list of texts, where the caller follows its items (decision record
   * 0219). What of an item has no place stands where the list is given, as where `String.join` is given it.
   */
  private listGiven(value: Value, arg: Expr): Texts {
    const at = Resolver.placeOf(arg);
    // A list the caller does not follow is a part that is not known where the call gives it, which the caller reports,
    // as a text the call does not know, and a list the call gives as `null`, also cast, holds no item.
    const unknown = holeText(at, 'text');
    const list = value.list ?? (isNull(value.type) || isNullLiteral(arg) ? [[]] : undefined);
    const known = list === undefined ? [unknown] : placed(list, at);
    return this.marked(known);
  }

  /**
   * Notes where a parameter that the calls may give enters texts, and where something else that is not known does: the
   * method says nothing there that its calls say (`Context.args`, `Context.blocked`).
   */
  private marked(texts: Texts): Texts {
    const { args, ofObject, blocked } = this.context;
    if (args !== undefined && blocked !== undefined) {
      const places = holePlaces(texts);
      for (const place of places.args) args.add(placeKey(place));
      for (const place of places.held) ofObject?.add(placeKey(place));
      for (const place of places.others) blocked.add(placeKey(place));
    }
    return texts;
  }

  /**
   * The texts of a value that `+` puts together with another: a `null` that the code writes adds the word. What a method
   * gives that gives back nothing else is not known here, and a variable of which only `null` is followed adds nothing.
   */
  private joinable(value: Value, expr: Expr): Texts {
    const texts = this.textsOf(Resolver.isToken(value.type) ? Resolver.nameOf(value) : value, expr);
    if (texts.length > 0) return texts;
    const at = Resolver.placeOf(expr);
    return [isNullLiteral(expr) ? noneText(at) : expr.kind === 'call' ? holeText(at, 'text') : []];
  }

  /** Where an expression stands for what a text is made of. */
  private static placeOf(expr: Expr | undefined): Pos | undefined {
    if (expr === undefined) return undefined;
    switch (expr.kind) {
      case 'name':
        return expr.name.at;
      case 'dot':
        return expr.name.at;
      case 'call': {
        // `String.join(names, ', ')`: what is not known is the list.
        const method = foldName(expr.name.text);
        const onString = expr.target?.kind === 'name' && foldName(expr.target.name.text) === 'string';
        if (onString && ['join', 'escapesinglequotes', 'valueof'].includes(method) && expr.args[0] !== undefined) {
          return Resolver.placeOf(expr.args[0]);
        }
        return expr.name.at;
      }
      case 'string':
      case 'literal':
        return expr.at;
      case 'cast':
        return Resolver.placeOf(expr.expr);
      case 'new':
      case 'collection':
        return expr.type.at;
      case 'index':
        return Resolver.placeOf(expr.target);
      case 'ternary':
        return Resolver.placeOf(expr.then);
      case 'assign':
      case 'binary':
        return Resolver.placeOf(expr.left);
      case 'unary':
        return Resolver.placeOf(expr.operand);
      case 'instanceof':
        return Resolver.placeOf(expr.expr);
      case 'unknown':
        return Resolver.placeOf(expr.parts[0]);
      default:
        return undefined;
    }
  }

  /**
   * What an assignment to a local variable makes of its text: `=` gives it the text of the value, and `+=` adds the
   * text of the value to its own. Gives the new texts of `+=`.
   */
  private assignText(expr: Extract<Expr, { kind: 'assign' }>, left: Value, right: Value): Texts | undefined {
    if (expr.left.kind !== 'name') return undefined;
    const name = foldName(expr.left.name.text);
    const local = this.lookup(name);
    if (local === undefined) return undefined;
    const op = expr.op.replace(/\s+/g, '');
    if (local.ofClass?.objects === true) {
      // The names of the objects of what a variable of a class holds (decision record 0259).
      this.context.texts.set(local, this.madeHere(this.objectsPut(local.ofClass, right)));
      return undefined;
    }
    // `+=` puts texts together only on a text: on a number it adds.
    const onText = local.type.k === 'prim' ? local.type.name === 'string' : Resolver.isText(left);
    const before = this.context.texts.get(local);
    const own: Value = before === undefined ? left : { ...left, texts: before };
    const made =
      local.followed === true
        ? op !== '='
          ? undefined
          : local.ofRecords === undefined
            ? right.list
            : this.listOfRecords(local.ofRecords, right)
        : op === '='
          ? this.withOwn(expr, name, local, own, right.texts)
          : op === '+=' && onText
            ? this.added(name, local, this.joinable(own, expr.left), joined([OWN], this.joinable(right, expr.right)))
            : undefined;
    // A variable declared before a loop keeps a text of one round into the next: what it gets in the loop goes with a
    // text of any record the variables of the loop hold (decision record 0171).
    const from = this.context.loops?.[local.depth ?? 0];
    const here = made === undefined ? undefined : this.madeHere(made);
    const texts = here === undefined || from === undefined ? here : ofEveryRound(here, from);
    // A statement before this one can fail, and then the variable holds what it held.
    if (this.context.texts.get(local) !== texts) this.stopsHere();
    this.givenAnew(local, (loop) => loop.adds.has(expr));
    this.context.texts.set(local, texts);
    return this.held(local);
  }

  /** The texts that `=` gives a variable, with its own text where `OWN` stands for it in them (`ownText`). */
  private withOwn(expr: Expr, name: string, local: Local, own: Value, texts: Texts | undefined): Texts | undefined {
    if (texts === undefined || own.texts === undefined) return texts;
    const at = texts.map(ownIn).find((piece) => piece !== undefined);
    if (at === undefined) {
      const loops = this.loopsOf(name, local).filter((loop) => loop.adds.has(expr));
      const more = loops.some((loop) => loop.later) ? anew(texts, this.keptOf(local), false) : texts;
      for (const loop of loops) loop.of(local).rounds.grew(own.texts, more);
      return more;
    }
    const ways = this.marked(placed(own.texts.length === 0 ? [[]] : own.texts, at.at));
    return this.added(name, local, ways, texts);
  }

  /**
   * `ways`, what a variable holds, with what the code adds to it: any of `parts`, in which `OWN` stands for the
   * variable, or that it is given in its place. In a later round of a loop nothing is added to what an earlier one made
   * so (decision record 0232). `name` is the variable, or the map whose list of a key it is.
   */
  private added(name: string | undefined, local: Local, ways: Texts, parts: Texts): Texts {
    const from = this.context.loops?.[local.depth ?? 0];
    const more = from === undefined ? parts : ofEveryRound(parts, from);
    const loops = this.loopsOf(name, local);
    const kept = loops.some((loop) => loop.later) ? this.keptOf(local) : undefined;
    const texts = grown(ways, more, kept, local.followed === true);
    const given = more.filter((text) => ownIn(text) === undefined);
    for (const loop of loops) loop.of(local).rounds.grew([...ways, ...given], texts, more);
    return texts;
  }

  /**
   * A statement gives a variable another text or list: what the earlier rounds of a loop made by adding to it is gone,
   * but of the loops in which the statement `adds` to it.
   */
  private givenAnew(local: Local, adds: (loop: Loop) => boolean = () => false): void {
    const { texts, building = [] } = this.context;
    for (const loop of building) {
      const kept = loop.rounds.get(local)?.kept;
      if (kept !== undefined && texts.has(kept) && !adds(loop)) texts.set(kept, NOTHING);
    }
  }

  /** What the rounds before the one that is read made of a variable by adding to it (`InRounds.kept`). */
  private keptOf(
    local: Local,
    texts: ReadonlyMap<Local, Texts | undefined> = this.context.texts,
    building: readonly Loop[] = this.context.building ?? [],
  ): Texts {
    const all = building.flatMap((loop) => {
      const kept = loop.rounds.get(local)?.kept;
      const ways = kept === undefined ? undefined : texts.get(kept);
      return ways === undefined || ways.length === 0 ? [] : [ways];
    });
    const [first = NOTHING] = all;
    return all.length > 1 ? eitherText(all) : first;
  }

  /** What a variable holds, also what the rounds before the one that is read made of it. */
  private held(local: Local): Texts | undefined {
    const own = this.context.texts.get(local);
    if (own === undefined) return undefined;
    const kept = this.keptOf(local);
    return kept.length === 0 ? own : eitherText([own, kept]);
  }

  /**
   * Reads statements that run one of several ways, as the branches of an `if`: each from the texts of the variables
   * before them, under the conditions on parameters that `conditions` gives it, if any. After them, a variable can be
   * any text it is after one of them, under the conditions of that way (decision record 0170), and the statements that
   * follow run under the conditions every way that goes on has.
   */
  private branches(
    runs: readonly (() => void)[],
    conditions: readonly (readonly Condition[])[] = [],
    narrowed: readonly ReadonlyMap<Local, Texts>[] = [],
  ): void {
    const ctx = this.context;
    const before = ctx.texts;
    const ended = ctx.ended === true;
    const around = ctx.under ?? [];
    const after: { readonly texts: Map<Local, Texts | undefined>; readonly under: readonly Condition[] }[] = [];
    runs.forEach((run, index) => {
      const own = conditions[index] ?? [];
      ctx.texts = new Map([...before, ...(narrowed[index] ?? [])]);
      ctx.ended = ended;
      ctx.under = [...around, ...own];
      run();
      // A way that returns or throws does not go on after the statement. One that goes on does so under the conditions
      // it was read under, and those that the statements in it add, as the branches of an `else if`.
      if (!ctx.ended) after.push({ texts: ctx.texts, under: (ctx.under ?? []).slice(around.length) });
    });
    // Where every way goes on, a variable that none of them changed holds after them what it held before.
    if (after.length === runs.length) {
      after.forEach(({ texts }, index) => {
        for (const [local, own] of narrowed[index] ?? [])
          if (texts.get(local) === own) texts.set(local, before.get(local));
      });
    }
    ctx.ended = ended || after.length === 0;
    ctx.under = [...around, ...Resolver.common(after.map((way) => way.under))];
    ctx.texts =
      after.length === 0
        ? before
        : this.together(
            after.map((way) => way.texts),
            after.map((way) => way.under),
          );
  }

  /**
   * Reads a loop. A variable the loop declares holds another record at each round, so a text that a variable declared
   * before the loop gets in it drops the conditions on the records of the loop's variables (`assignText`, decision
   * record 0171), and so does what it holds where a round ends, which a condition of the code on such a record tells
   * apart until then (decision record 0255).
   *
   * The body is read again as long as a variable that it uses, or that it adds to what it gave it, starts a round with
   * more than the rounds before found, up to `MOST_ROUNDS` times (decision record 0232).
   */
  private loop(bodies: readonly (Stmt | Expr | undefined)[], run: () => void): void {
    const ctx = this.context;
    const around = { loops: ctx.loops, building: ctx.building };
    // What the loop changes is something else in each round, and nothing says which number.
    const { changed, handed } = changedIn(bodies);
    for (const name of changed) {
      const local = this.lookup(name);
      this.gives({ kind: 'name', name: { text: name, at: NOWHERE } });
      if (local?.type.k === 'prim' && NUMBERS.includes(local.type.name)) ctx.texts.set(local, undefined);
    }
    this.movesIn(handed);
    this.forgets();
    this.letsGo(bodies);
    const own = [...(ctx.own?.keys() ?? [])].flatMap(({ ofClass }) => (ofClass === undefined ? [] : [ofClass]));
    for (const held of [...this.recordsRead.keys(), ...this.turnsOf.keys(), ...own])
      if (this.canChangeLater(held)) this.holdsAnother(held);
    const start: ReadonlyMap<Local, Texts | undefined> = new Map(ctx.texts);
    const rounds = new Map<Local, InRounds>();
    const before = (local: Local): Texts | undefined => (start.has(local) ? start.get(local) : local.given);
    const of = (local: Local): InRounds => {
      const known = rounds.get(local);
      if (known !== undefined) return known;
      const texts = start.has(local) || local.given !== undefined ? before(local) : [];
      const beside = this.keptOf(local, start, around.building);
      const made = { rounds: new Rounds(texts, local.followed === true, beside), kept: { type: OTHER } };
      rounds.set(local, made);
      return made;
    };
    const does = inLoop(bodies);
    for (const expr of does.adds) {
      const local = expr.kind === 'assign' ? this.lookup(folded(expr.left) ?? '') : undefined;
      if (local !== undefined) this.builtInLoops.add(local);
    }
    const from = this.subjects + 1;
    ctx.loops = [...(around.loops ?? []), from];
    const loop: Loop = { ...does, of, rounds, later: false };
    ctx.building = [...(around.building ?? []), loop];
    const noted = ctx.stops?.length ?? 0;
    const left: Map<Local, Texts | undefined>[] = [];
    try {
      for (let round = 1; ; round += 1) {
        const goesOn = this.until('break', run);
        if (goesOn === undefined) break;
        const ended = ctx.texts;
        const more = new Map<string, readonly Local[]>();
        for (const name of does.followed) {
          const locals = this.partsOfVariable(name).filter((local) => {
            if (!goesOn.texts.has(local)) return false;
            const ended = goesOn.texts.get(local);
            const known = start.has(local) || local.given !== undefined;
            if (known && ended === before(local)) return false;
            const texts = ended === undefined ? undefined : ofEveryRound(ended, from);
            const under = goesOn.under.filter((condition) => condition.record !== true || condition.param < from);
            const more = of(local).rounds.after(texts, under);
            return more !== undefined && (does.used.has(name) || (more === 'given' && does.regiven.has(name)));
          });
          if (locals.length > 0) more.set(name, locals);
        }
        if (more.size === 0 || round === MOST_ROUNDS) break;
        // A round that starts with nothing more than a comma in place of an empty text finds the names that the first one
        // did, so the empty text is not read again beside the comma.
        const only = [...more.values()].flat().every((local) => of(local).rounds.isBare());
        loop.later = true;
        const next = new Map(start);
        for (const [local, one] of rounds) {
          const { own, kept } = one.rounds.next(only && one.rounds.isBare());
          next.set(local, own).set(one.kept, kept);
        }
        // What the last round that is read finds can be more than what the rounds before it did, and what is made of it.
        if (round === MOST_ROUNDS - 1) {
          for (const name of madeOf(bodies, new Set(more.keys()))) {
            if (does.used.has(name)) for (const local of this.partsOfVariable(name)) this.widened(local, next);
          }
        }
        ctx.texts = next;
        // What this round left is in what the next one leaves, unless that one starts without the empty text.
        if (!only) ctx.stops?.splice(noted);
        else if (ended !== goesOn.texts) left.push(ended);
      }
      for (const [local, one] of rounds) {
        if (ctx.texts.has(local)) {
          const texts = ctx.texts.get(local);
          ctx.texts.set(local, one.rounds.ends(texts === undefined ? undefined : ofEveryRound(texts, from)));
        }
        for (const texts of [ctx.texts, ...left]) texts.delete(one.kept);
        for (const { texts } of ctx.stops?.slice(noted) ?? []) {
          const [own, kept] = [texts.get(local), texts.get(one.kept)];
          if (own !== undefined && kept !== undefined) texts.set(local, eitherText([own, kept]));
          texts.delete(one.kept);
        }
      }
      if (left.length > 0) ctx.texts = this.together([ctx.texts, ...left]);
      // A `return` in a loop can end a later round, with what the rounds before it did. What an exception leaves in a
      // later round is in what the loop leaves, which stays, or is noted before it is replaced (`stops`).
      const returns = ctx.stops?.slice(noted).filter((way) => way.by === 'return') ?? [];
      if (returns.length > 0) {
        const under = Resolver.common(returns.map((way) => way.under));
        ctx.stops?.push({ texts: new Map(ctx.texts), under, by: 'return' });
      }
    } finally {
      ctx.loops = around.loops;
      ctx.building = around.building;
    }
  }

  /** The variables that hold the texts of a variable: itself, or of a map the lists of its keys. */
  private partsOfVariable(name: string): readonly Local[] {
    const local = this.lookup(name);
    if (local === undefined) return [];
    return local.map === undefined ? [local] : [local.map.whole, ...local.map.lists.values()];
  }

  /** A text can be one that is not known besides, and of a list or a map nothing is known. */
  private widened(local: Local, texts: Map<Local, Texts | undefined>): void {
    if (!texts.has(local)) return;
    const known = texts.get(local);
    const isText = local.followed !== true && !isWhole(known);
    texts.set(local, isText && known !== undefined ? eitherText([known, [holeText(undefined, 'text')]]) : undefined);
  }

  /**
   * The loops around the place that is read that follow a variable, `name` or a list of the map `name`. A loop that
   * declares the variable makes another one in each round, and does not follow it.
   */
  private loopsOf(name: string | undefined, local: Local): Loop[] {
    const loops = this.context.building?.slice(local.depth ?? 0) ?? [];
    return name === undefined ? [] : loops.filter((one) => one.followed.has(name));
  }

  /**
   * Reads `run`, which `break` or `continue` can leave, and goes on after it from each place where one does. Gives what
   * the variables hold where none does, and the conditions of that way, or nothing where `run` never goes on without one.
   */
  private until(by: 'break' | 'continue', run: () => void): Omit<Way, 'by'> | undefined {
    const ctx = this.context;
    const ended = ctx.ended === true;
    const around = ctx.under ?? [];
    const { stops: outer, leavesOnly } = ctx;
    const stops: Way[] = [];
    ctx.stops = stops;
    ctx.leavesOnly = outer === undefined || leavesOnly;
    run();
    ctx.stops = outer;
    ctx.leavesOnly = leavesOnly;
    outer?.push(...stops.filter((way) => way.by !== by));
    const ways = stops.filter((way) => way.by === by);
    const goesOn =
      ctx.ended === true
        ? undefined
        : { texts: ctx.texts, under: ways.length === 0 ? [] : (ctx.under ?? []).slice(around.length) };
    if (ways.length === 0) return goesOn;
    // Where more texts are made of them than are followed, the ones that the whole of `run` made are the first.
    if (goesOn !== undefined) ways.unshift(this.here());
    const own = ways.map((way) => way.under.slice(around.length));
    ctx.texts = this.together(
      ways.map((way) => way.texts),
      own,
    );
    ctx.ended = ended;
    ctx.under = [...around, ...Resolver.common(own)];
    return goesOn;
  }

  /** Reads the body of a loop once. */
  private round(body: Stmt | undefined): void {
    this.until('continue', () => {
      this.stmt(body);
    });
  }

  /**
   * Reads a `try`. Its block can stop at any statement, and a `catch` runs from where it stopped: from what the variables
   * hold before the block, or after any statement of it that does not end it, or where a statement inside those can
   * stop (`Context.stops`). So a clause runs under the conditions on parameters around the statement only, and what
   * follows under those that every way that goes on has (decision record 0170).
   */
  private tried(stmt: Extract<Stmt, { kind: 'try' }>): void {
    const ctx = this.context;
    const ended = ctx.ended === true;
    const around = ctx.under ?? [];
    const { stops: outer, leavesOnly } = ctx;
    const own = (way: Way): readonly Condition[] => way.under.slice(around.length);
    const merged = (ways: readonly Way[]): Map<Local, Texts | undefined> =>
      this.together(
        ways.map((way) => way.texts),
        ways.map(own),
      );
    const stops: Way[] = [];
    ctx.stops = stops;
    ctx.leavesOnly = false;
    // The block stands in the line around the statement. A `throw` in it leaves its line where a clause takes it
    // (`canLeave`): the member goes on then, with what the block gave before.
    const { line, tries = 0 } = ctx;
    ctx.tries = tries + (stmt.catches.length > 0 ? 1 : 0);
    const between: Way[] = [{ texts: new Map(ctx.texts), under: around }];
    this.inScope(() => {
      let part = 0;
      for (const inner of stmt.block.kind === 'block' ? stmt.block.stmts : [stmt.block]) {
        part = this.next(inner, stmt.block, part);
        if (ctx.ended === true) break;
        between.push({ texts: new Map(ctx.texts), under: around });
      }
    });
    const goesOn: Way[] = ctx.ended === true ? [] : [this.here()];
    const caught = merged([...between, ...stops]);
    ctx.tries = tries;
    for (const clause of stmt.catches) {
      ctx.texts = new Map(caught);
      ctx.ended = ended;
      ctx.under = around;
      this.inScope(() => {
        this.bind(clause.name, this.resolveType(clause.type, this.context.cls));
        this.stmt(clause.block);
      });
      if (!ctx.ended) goesOn.push(this.here());
    }
    ctx.stops = outer;
    ctx.leavesOnly = leavesOnly;
    // The block after `finally` runs wherever the statement started, and so does what follows a statement that nothing
    // leaves: both stand in the line that the statement started in.
    ctx.line = line;
    const after = goesOn.length === 0 ? caught : this.together(goesOn.map((way) => way.texts));
    ctx.texts = after;
    ctx.ended = ended;
    ctx.under = around;
    // An exception that no clause takes leaves the statement, and so do one that a clause throws and a `return`.
    if (stmt.finally === undefined) outer?.push(...stops);
    else this.lastly(stmt.finally, merged([...goesOn, ...stops]), stops, after);
    ctx.ended = ctx.ended || goesOn.length === 0;
    ctx.under = [...around, ...Resolver.common(goesOn.map(own)), ...own(this.here())];
  }

  /**
   * Reads the block after `finally`, which runs whichever way the statement ends: from `before`, what the variables hold
   * after any of them. What it does is done also where the code was `left` before. The code that goes on finds `after`,
   * with what the block changed.
   */
  private lastly(
    block: Stmt,
    before: ReadonlyMap<Local, Texts | undefined>,
    left: readonly Way[],
    after: ReadonlyMap<Local, Texts | undefined>,
  ): void {
    const ctx = this.context;
    ctx.texts = new Map(before);
    this.stmt(block, true);
    const { texts } = ctx;
    const changed = [...texts.keys()].filter((local) => texts.get(local) !== before.get(local));
    if (changed.length === 0) ctx.stops?.push(...left);
    else {
      for (const by of new Set(left.map((way) => way.by))) ctx.stops?.push({ ...this.here(), by });
    }
    ctx.texts = new Map(after);
    for (const local of changed) ctx.texts.set(local, texts.get(local));
  }

  /** Reads an expression of one way of a condition, under the conditions of that way. */
  private underWay<T>(conditions: readonly Condition[], run: () => T): T {
    const ctx = this.context;
    const around = ctx.under ?? [];
    if (conditions.length === 0) return run();
    ctx.under = [...around, ...conditions];
    try {
      return run();
    } finally {
      ctx.under = around;
    }
  }

  /** The conditions that each list holds. */
  private static common(lists: readonly (readonly Condition[])[]): Condition[] {
    const [first = [], ...rest] = lists;
    const others = rest.map((list) => new Set(list.map(conditionKey)));
    return first.filter((condition) => others.every((keys) => keys.has(conditionKey(condition))));
  }

  /**
   * The texts of the variables after one of several ways. A variable that a way does not know is a part that is not
   * known after that way, which stands where the variable is used, and a variable that no way knows is not known. A
   * variable that a way changes is, after it, a text made under the conditions of that way (`conditions`). The list of
   * a key of a map that is a parameter is, after a way that gave the key none, the one the call gives (`Local.given`).
   */
  private static merged(
    ways: readonly Map<Local, Texts | undefined>[],
    conditions: readonly (readonly Condition[])[] = [],
  ): Map<Local, Texts | undefined> {
    const out = new Map<Local, Texts | undefined>();
    const locals = new Set(ways.flatMap((way) => [...way.keys()]));
    for (const local of locals) {
      // An object that only some ways make holds after them what it holds after those.
      const since = local.inObject?.since;
      const isMade = since !== undefined && ways.some((way) => way.has(since));
      const known = ways.flatMap((way, index) =>
        way.has(local) || (local.given !== undefined && (!isMade || way.has(since)))
          ? [{ texts: way.has(local) ? way.get(local) : local.given, under: conditions[index] ?? [] }]
          : [],
      );
      const unknown = [holeText(undefined, Resolver.holeOf(local.type))];
      const [first] = known;
      const same = known.every((one) => one.texts === first?.texts);
      const all = known.map((one) => ({ texts: one.texts ?? unknown, under: same ? [] : one.under }));
      const isUnknown = known.every((one) => one.texts === undefined);
      out.set(local, isUnknown ? undefined : eitherUnder(all));
    }
    return out;
  }

  /**
   * What the variables hold after any of several ways (`merged`). Where a local variable holds another object after one
   * way than after another, each made at the same place, it holds after them one object whose variables hold what they
   * hold in either (decision record 0263), as `found` after `if (found == null) found = new Rule();`. A way after which
   * it holds `null` says nothing of the object.
   */
  private together(
    ways: readonly Map<Local, Texts | undefined>[],
    conditions: readonly (readonly Condition[])[] = [],
  ): Map<Local, Texts | undefined> {
    const { followed } = this.context;
    if (followed === undefined || this.context.marks !== true) return Resolver.merged(ways, conditions);
    let all = ways;
    for (const local of new Set(ways.flatMap((way) => [...way.keys()].filter((one) => one.isOfLocal === true)))) {
      const held = ways.map((way) => Resolver.objectIn(way.get(local)));
      if (held.includes(undefined) || new Set(held.map((one) => one?.of)).size === 1) continue;
      const objects = held.filter((one) => one !== undefined && one.made !== '');
      const at = madeAtOne(objects.flatMap((one) => (one === undefined ? [] : [one.made])));
      if (at === undefined) continue;
      const object = { of: this.numbered(), made: at };
      const mark = this.markOf(object);
      const now = Resolver.objectText(object);
      all = all.map((way, index) => {
        const own = held[index];
        const made = new Map(way).set(local, now);
        if (own === undefined || own.made === '') return made;
        made.set(mark, NOTHING);
        for (const one of [...followed.values()]) {
          const texts = way.get(one);
          const variable = one.inObject?.of === own.of ? this.heldById[one.inObject.variable] : undefined;
          const same = variable === undefined || !isFollowed(texts) ? undefined : this.inObject(object, variable, true);
          if (same !== undefined) made.set(same, texts);
        }
        return made;
      });
    }
    return Resolver.merged(all, conditions);
  }

  /** What stands for an object in the texts of a variable that keeps one: its number, and where the code makes it. */
  private static objectText({ of, made }: { readonly of: number; readonly made: string }): Texts {
    return [[{ k: 'chars', text: `${String(of)}\n${made}`, at: undefined }]];
  }

  /** The object that such texts stand for, `made` at no place where it is `null`, and `undefined` where none is known. */
  private static objectIn(texts: Texts | undefined): { readonly of: number; readonly made: string } | undefined {
    if (!isFollowed(texts)) return undefined;
    const [[only, more] = [], other] = texts;
    if (only?.k !== 'chars' || more !== undefined || other !== undefined || only.under !== undefined) return undefined;
    const [of = '', made = ''] = only.text.split('\n');
    return { of: Number(of), made };
  }

  /** What stands for an object on the ways on which the member has it. */
  private markOf({ of }: { readonly of: number }): Local {
    const ctx = this.context;
    const key = `object ${String(of)}`;
    const mark = ctx.followed?.get(key) ?? { type: OTHER };
    ctx.followed = (ctx.followed ?? new Map<string, Local>()).set(key, mark);
    return mark;
  }

  /**
   * Notes that the member has an object from here on: where several ways come together (`merged`), what it holds on one
   * that does not have it does not count.
   */
  private begins(object: { readonly of: number }): void {
    if (this.context.marks === true || this.keeping !== undefined) this.context.texts.set(this.markOf(object), NOTHING);
  }

  /** Notes which object a local variable holds that the member assigns again (`Local.isOfLocal`). */
  private localKeeps(local: Local, { type, object }: Value): void {
    const { of, made } = object ?? {};
    const isNone = isNull(type);
    const now =
      !isNone && (of === undefined || made === undefined)
        ? NOT_FOLLOWED
        : Resolver.objectText({ of: isNone ? 0 : (of ?? 0), made: isNone ? '' : (made ?? '') });
    this.stopsHere();
    this.context.texts.set(local, now);
  }

  /**
   * What local variables hold where a condition holds, or where it does not: of the texts of one, or of the ways of a
   * list, those that the condition does not rule out (decision record 0259), as `query += ' WHERE ' + where` in
   * `if (where != '')` puts no empty text to the query. A variable of which it rules every text out, as one that is
   * `null`, stays as it is, and one of which nothing is known is the text that it is compared with, as `name` in
   * `if (name == 'Invoice__c')`.
   */
  private narrowed(cond: Expr, holds: boolean): ReadonlyMap<Local, Texts> {
    const made = new Map<Local, Texts>();
    for (const { local, test, without, oneOf } of this.testsOf(cond, holds)) {
      const texts = made.get(local) ?? this.context.texts.get(local);
      const left = texts?.filter((text) => test(text) !== false);
      if (texts === undefined || left === undefined || left.length === 0) continue;
      const told =
        oneOf === undefined || !left.some((text) => this.isOpen(text))
          ? left
          : [...left.filter((text) => !this.isOpen(text)), ...oneOf];
      const own = without === undefined ? told : told.map((text) => notEmpty(text, without));
      if (own.length !== texts.length || own.some((text, index) => text !== texts[index])) made.set(local, own);
    }
    return made;
  }

  /**
   * Whether nothing is known of a text: a parameter of the member is what its calls give, but nothing says it of the
   * name of the object of a record or an id that a member is given.
   */
  private isOpen(text: Text): boolean {
    const [piece] = text;
    if (!isGapAlone(text) || piece?.k !== 'hole') return false;
    return piece.arg === undefined || piece.arg >= (this.context.arity ?? 0);
  }

  /** The same of a local variable of which nothing is known in a `when` of a `switch` on it (`narrowed`). */
  private whenNarrowed(on: Expr, { values, binding }: When): ReadonlyMap<Local, Texts> {
    const local = on.kind === 'name' ? this.lookup(foldName(on.name.text)) : undefined;
    const texts = local === undefined ? undefined : this.context.texts.get(local);
    if (local === undefined || texts?.some((text) => this.isOpen(text)) !== true || binding !== undefined)
      return new Map();
    const oneOf = values.flatMap((value) => (value.kind === 'string' ? [literalText(value.at, value.raw)] : []));
    if (oneOf.length === 0 || oneOf.length < values.length) return new Map();
    return new Map([[local, [...texts.filter((text) => !this.isOpen(text)), ...oneOf]]]);
  }

  /** Whether an expression can give a variable something: it calls something, makes an object or assigns. */
  private readonly giving = new WeakMap<Expr, boolean>();

  private givesSomething(expr: Expr): boolean {
    const known = this.giving.get(expr);
    if (known !== undefined) return known;
    let gives = false;
    eachExpr(expr, (one) => {
      if (one.kind === 'call' || one.kind === 'new' || one.kind === 'assign') gives = true;
      else if (one.kind === 'unary' && (one.op.includes('++') || one.op.includes('--'))) gives = true;
    });
    this.giving.set(expr, gives);
    return gives;
  }

  /**
   * Reads two expressions of which the code runs one, as the two that follow `?` in `a ? b : c`, or as nothing and what
   * stands after `&&`, `||` or `??`. What a variable holds after them is what either leaves it, as after the ways of an
   * `if` (`branches`, decision record 0261): a method that one of them calls on an object does not give the object
   * what it holds on the way that does not call it. The variables keep their list, which the code around them reads.
   */
  private eitherArm<A, B>(
    first: () => A,
    second: () => B,
    arms: readonly Expr[],
    conditions: readonly (readonly Condition[])[] = [],
  ): readonly [A, B] {
    if (!arms.some((arm) => this.givesSomething(arm))) return [first(), second()];
    const ctx = this.context;
    const { texts: live, line } = ctx;
    const [last = first] = arms.slice(-1);
    const read = <T>(
      arm: () => T,
      at: number,
    ): { readonly value: T; readonly texts: Map<Local, Texts | undefined> } => {
      // An arm that does nothing leaves the variables as they are.
      if (arm === NOTHING_RUNS) return { value: arm(), texts: live };
      ctx.texts = new Map(live);
      ctx.line = this.lineAt(last, at);
      const value = arm();
      return { value, texts: ctx.texts };
    };
    const [a, b] = [read(first, 0), read(second, 1)];
    ctx.texts = live;
    ctx.line = line;
    const changed = new Set<Local>();
    for (const { texts } of [a, b]) {
      if (texts === live) continue;
      for (const [local, own] of texts) if (!live.has(local) || live.get(local) !== own) changed.add(local);
    }
    if (changed.size > 0) {
      const ofChanged = (texts: Map<Local, Texts | undefined>): Map<Local, Texts | undefined> =>
        new Map([...changed].flatMap((local) => (texts.has(local) ? [[local, texts.get(local)] as const] : [])));
      for (const [local, texts] of Resolver.merged([ofChanged(a.texts), ofChanged(b.texts)], conditions))
        live.set(local, texts);
    }
    return [a.value, b.value];
  }

  /** Reads an expression where local variables hold what a condition leaves of them (`narrowed`). */
  private narrowedTo<T>(narrowed: ReadonlyMap<Local, Texts>, run: () => T): T {
    const ctx = this.context;
    if (narrowed.size === 0) return run();
    const before = ctx.texts;
    ctx.texts = new Map([...before, ...narrowed]);
    try {
      return run();
    } finally {
      const after = ctx.texts;
      for (const [local, own] of narrowed) if (after.get(local) === own) after.set(local, before.get(local));
    }
  }

  /** What a condition says of the texts of local variables where it `holds`, or where it does not (`narrowed`). */
  private testsOf(cond: Expr, holds: boolean): readonly LocalTest[] {
    const localOf = (expr: Expr | undefined): Local | undefined =>
      expr?.kind === 'name' ? this.lookup(foldName(expr.name.text)) : undefined;
    const said = (
      local: Local | undefined,
      test: TextTest,
      is: boolean,
      of?: Without,
      oneOf?: Text,
    ): readonly LocalTest[] => {
      if (local === undefined) return [];
      if (!is) return [{ local, test: (text) => negated(test(text)), without: of }];
      return [{ local, test, ...(oneOf === undefined ? {} : { oneOf: [oneOf] }) }];
    };
    /** `name.endsWith('__c')`, `path.indexOf('.') > 0` (`askedOfText`). */
    const ofAsked = (): readonly LocalTest[] => {
      const asked = this.askedOfText(cond);
      const test: TextTest = (text) => {
        const whole = known(text);
        return whole === undefined || asked === undefined ? undefined : isSo(whole, asked.words);
      };
      return asked === undefined ? [] : said(localOf(asked.on), test, holds === asked.is);
    };
    /** `name == 'Invoice__c'`, `name.equals(NAME)`. */
    const equal = (one: Expr, to: Expr, is: boolean): readonly LocalTest[] | undefined => {
      const local = localOf(one);
      const [only, more] = local !== undefined && this.exact(to) ? (this.textsAgain(to) ?? []) : [];
      const text = only === undefined || more !== undefined ? undefined : known(only)?.toLowerCase();
      if (only === undefined || text === undefined) return undefined;
      return said(local, (own) => sameText(own, text), is, text === '' ? 'empty' : undefined, freed(only));
    };
    if (cond.kind === 'unary' && cond.op.trim() === '!') return this.testsOf(cond.operand, !holds);
    if (cond.kind === 'binary') {
      const op = cond.op.trim();
      // Both sides hold where `&&` holds, and neither where `||` does not.
      if (op === '&&' || op === '||')
        return holds === (op === '&&') ? [...this.testsOf(cond.left, holds), ...this.testsOf(cond.right, holds)] : [];
      for (const [one, to] of [
        [cond.left, cond.right],
        [cond.right, cond.left],
      ] as const) {
        // `where != ''`.
        if (op === '==' || op === '!=') {
          const tests = equal(one, to, holds === (op === '=='));
          if (tests !== undefined) return tests;
        }
        // `names.size() > 0`.
        if (to.kind === 'literal' && to.text === '0' && one.kind === 'call' && one.args.length === 0) {
          const isLess = one === cond.left ? op === '>' : op === '<';
          if (foldName(one.name.text) !== 'size' || !(isLess || op === '==' || op === '!=')) return [];
          return said(localOf(one.target), hasNoItem, holds === (op === '=='));
        }
      }
      return ofAsked();
    }
    if (cond.kind !== 'call') return [];
    const method = foldName(cond.name.text);
    const [arg, ...more] = cond.args;
    if (arg === undefined) return method === 'isempty' ? said(localOf(cond.target), hasNoItem, holds) : [];
    if (cond.target !== undefined && more.length === 0 && (method === 'equals' || method === 'equalsignorecase')) {
      // Where the two texts are not equal, they can be so without the case.
      const tests = equal(cond.target, arg, true) ?? equal(arg, cond.target, true);
      if (tests !== undefined) return holds ? tests : [];
    }
    if (more.length > 0 || cond.target?.kind !== 'name' || foldName(cond.target.name.text) !== 'string')
      return ofAsked();
    const isNot = method === 'isnotempty' || method === 'isnotblank';
    if (!isNot && method !== 'isempty' && method !== 'isblank') return [];
    const blank = method.endsWith('blank');
    const test: TextTest = (text) => (blank ? isBlankText(text) : sameText(text, ''));
    return said(localOf(arg), test, holds !== isNot, blank ? 'blank' : 'empty');
  }

  /**
   * Reads a condition, as `ev` reads it, and gives the conditions on parameters that hold where it is true (`yes`) and
   * where it is false (`no`), as far as they can be written so (decision record 0170): a parameter that the method never
   * assigns compared with a text the code knows by `==` or `!=`, or with a literal by `equals` or `equalsIgnoreCase`,
   * and `!`, `&&` and `||` of such comparisons. Nothing is said where the condition says something else.
   */
  private condition(expr: Expr): Holding {
    const none = { yes: [], no: [] };
    // A parameter of the type `Boolean` is `true` where it holds, and `false` or `null` where it does not (decision
    // record 0173).
    const flag = expr.kind === 'name' ? this.paramOf(expr, 'boolean') : undefined;
    if (flag !== undefined) {
      const yes: Condition = { param: flag, is: true, values: ['true'], folded: true };
      return { yes: [yes], no: [{ ...yes, is: false }] };
    }
    const says = expr.kind === 'name' ? this.lookup(foldName(expr.name.text))?.says : undefined;
    if (says !== undefined) return says;
    // One way of `true` or `false`, or of a constant that is one, never runs (decision record 0266).
    const is = this.constantFlag(expr);
    if (is !== undefined) {
      this.ev(expr);
      return is ? { yes: [], no: [NEVER] } : { yes: [NEVER], no: [] };
    }
    if (expr.kind === 'unary' && expr.op.trim() === '!') {
      const inner = this.condition(expr.operand);
      return { yes: inner.no, no: inner.yes };
    }
    if (expr.kind === 'binary') {
      const op = expr.op.trim();
      if (op === '&&' || op === '||') {
        const a = this.condition(expr.left);
        // What stands after `&&` runs where the left side holds, and after `||` where it does not (`eitherArm`).
        const [skipped, run] = op === '&&' ? [a.no, a.yes] : [a.yes, a.no];
        const [, b] = this.eitherArm(
          NOTHING_RUNS,
          () => this.underWay(run, () => this.condition(expr.right)),
          [expr.right],
          [skipped, run],
        );
        // Both sides hold where `&&` holds. Where it does not, one of them does not, which is a condition only where
        // both say the same of one parameter.
        return op === '&&'
          ? { yes: [...a.yes, ...b.yes], no: Resolver.eitherOf(a.no, b.no) }
          : { yes: Resolver.eitherOf(a.yes, b.yes), no: [...a.no, ...b.no] };
      }
      if (op === '==' || op === '!=') {
        const [left, right] = [this.ev(expr.left), this.ev(expr.right)];
        const said =
          this.saidOfRecord(expr.left, left, expr.right, right) ??
          this.saidOfRecord(expr.right, right, expr.left, left) ??
          (isNullLiteral(expr.right) ? this.saidOfEmpty(expr.left, left) : undefined) ??
          (isNullLiteral(expr.left) ? this.saidOfEmpty(expr.right, right) : undefined);
        if (said !== undefined) return op === '==' ? said : { yes: said.no, no: said.yes };
        const compared =
          this.objectCompared(left, right) ??
          this.objectCompared(right, left) ??
          this.compared(expr.left, expr.right, right) ??
          this.compared(expr.right, expr.left, left) ??
          this.comparedToNull(expr.left, expr.right) ??
          this.comparedToNull(expr.right, expr.left);
        const is = op === '==';
        if (compared === undefined) {
          const written =
            this.saidOfWritten(expr.left, expr.right, right) ?? this.saidOfWritten(expr.right, expr.left, left);
          if (written !== undefined) return is ? written : { yes: written.no, no: written.yes };
          return this.saidOfAsked(expr) ?? none;
        }
        // `==` of two texts does not count the case of the letters.
        return { yes: [{ ...compared, is, folded: true }], no: [{ ...compared, is: !is, folded: true }] };
      }
    }
    if (expr.kind === 'instanceof') {
      // `record instanceof Invoice__c`: the record is of the object (decision record 0257).
      const param = this.objectParam(this.ev(expr.expr).type);
      const object = Resolver.objectOf(this.resolveType(expr.type, this.context.cls));
      if (param === undefined || object === undefined) return none;
      const is: Condition = { param, is: true, values: [object], folded: true };
      return { yes: [is], no: [{ ...is, is: false }] };
    }
    const value = this.ev(expr);
    // A variable of a class that holds the answer of a condition, or one that a use gives its object.
    const ofFlag = isBoolean(value.type) && this.heldNumber(expr) !== undefined;
    if (ofFlag) return this.saidByAnswer(expr, value.texts) ?? this.saidOfTexts(expr, value, ['true'], true) ?? none;
    if (expr.kind === 'dot') return this.saidOfFlag(expr) ?? none;
    const asked = this.saidOfAsked(expr);
    if (asked !== undefined) return asked;
    if (expr.kind !== 'call' || expr.target === undefined || expr.args.length !== 1) return none;
    const method = foldName(expr.name.text);
    const empty = this.emptiness(expr, method);
    if (empty !== undefined) return empty;
    if (method !== 'equals' && method !== 'equalsignorecase') return none;
    const [arg] = expr.args;
    const literal = (one: Expr | undefined): Value | undefined =>
      one?.kind === 'string' ? { type: prim('string'), texts: [literalText(one.at, one.raw)] } : undefined;
    const [on, given] = [literal(expr.target), literal(arg)];
    const folds = method === 'equalsignorecase';
    const said =
      (given === undefined || arg === undefined
        ? undefined
        : this.saidOfRecord(expr.target, undefined, arg, given, folds)) ??
      (on === undefined || arg === undefined ? undefined : this.saidOfRecord(arg, undefined, expr.target, on, folds));
    if (said !== undefined) return said;
    const compared =
      (given === undefined || arg === undefined ? undefined : this.compared(expr.target, arg, given)) ??
      (on === undefined || arg === undefined ? undefined : this.compared(arg, expr.target, on));
    if (compared === undefined) return none;
    const folded = method === 'equalsignorecase';
    return { yes: [{ ...compared, is: true, folded }], no: [{ ...compared, is: false, folded }] };
  }

  /**
   * The number of the parameter that stands for the object of a record, a token or a describe that a call gives the
   * method that is read (`Context.arity`, decision record 0257), where it is of that object and of no other.
   */
  private objectParam(type: Type): number | undefined {
    const named = type.k === 'record' || isOfObject(type) ? type.named : undefined;
    return named === undefined ? undefined : this.objectNamed(named);
  }

  /** The same of texts that are the name of such an object alone. */
  private objectNamed(texts: Texts): number | undefined {
    const { arity } = this.context;
    const param = arity === undefined ? undefined : handedOn(texts);
    return param !== undefined && arity !== undefined && param >= arity && param < 2 * arity ? param : undefined;
  }

  /** `record.getSObjectType() == Invoice__c.SObjectType`: the token of a record that a call gives, and one that is known. */
  private objectCompared({ type }: Value, { type: to }: Value): Pick<Condition, 'param' | 'values'> | undefined {
    if (type.k !== 'objectToken' || to.k !== 'objectToken' || to.object === undefined) return undefined;
    if (to.named !== undefined || to.ofText === true) return undefined;
    const param = this.objectParam(type);
    return param === undefined ? undefined : { param, values: [to.object] };
  }

  /**
   * What a comparison of a field of a record of custom metadata, or of the variable of a loop through texts, with a text
   * the code knows says of the record or of the round (decision record 0255): `rule.Of__c == 'Invoice__c'` holds for the
   * records whose file gives the field that text, and does not for those whose file gives it another. `undefined` where
   * the value is no such one.
   */
  private saidOfRecord(expr: Expr, value: Value | undefined, of: Expr, to: Value, folds = true): Holding | undefined {
    const isFlag = of.kind === 'literal' ? foldName(of.text) : undefined;
    if (expr.kind === 'dot' && (isFlag === 'true' || isFlag === 'false')) {
      const said = this.saidOfFlag(expr);
      return said === undefined || isFlag === 'true' ? said : { yes: said.no, no: said.yes };
    }
    if ((expr.kind !== 'name' && expr.kind !== 'dot') || to.texts?.length !== 1 || !this.exact(of)) return undefined;
    const [text] = to.texts;
    const whole = text === undefined ? undefined : known(text);
    return whole === undefined ? undefined : this.saidOfTexts(expr, value, [whole], folds);
  }

  /** What it says of the record or the round that the text of `expr` is one of `values` (`saidOfRecord`). */
  private saidOfTexts(
    expr: Expr,
    value: Value | undefined,
    values: readonly string[],
    folds: boolean,
  ): Holding | undefined {
    const held = this.openNumber(expr, value);
    if (held !== undefined) return { yes: [holdsOneOf(held, values)], no: [holdsNoneOf(held, values, folds)] };
    const isAny = values.every(isPlain);
    const asked = new Set(folds ? values.map((one) => one.toLowerCase()) : values);
    const loose = new Set(values.map(loosely));
    // Two texts that differ only in white space or, where the case counts, in case, are not told apart.
    const test = (text: string): boolean | undefined => {
      if (asked.has(folds ? text.toLowerCase() : text)) return true;
      return isAny && isPlain(text) && !loose.has(loosely(text)) ? false : undefined;
    };
    return this.saidByTest(expr, value, test);
  }

  /** What it says of the record or the round that the text of `expr` meets a test (`saidOf`). */
  private saidByTest(
    expr: Expr,
    value: Value | undefined,
    test: (text: string) => boolean | undefined,
  ): Holding | undefined {
    const texts = value === undefined ? this.textsAgain(expr) : value.texts;
    if (texts === undefined) return undefined;
    const local = (one: Expr): Local | undefined =>
      one.kind === 'name' ? this.lookup(foldName(one.name.text)) : undefined;
    const held = this.heldNumber(expr);
    const said = saidOf(
      expr.kind === 'dot' ? [...texts, ...this.emptyIn(local(expr.target), expr.name)] : texts,
      test,
      held !== undefined
        ? { item: held }
        : expr.kind === 'dot'
          ? { record: local(expr.target)?.subject }
          : { item: local(expr)?.subject, always: local(expr)?.ofField === true },
    );
    if (said.yes.length === 0 && said.no.length === 0) return undefined;
    if (held === undefined) return said;
    // What else the objects hold whose text meets the test, or does not, goes with it (decision record 0264).
    const answers = texts.map((text) => {
      const whole = known(text);
      return whole === undefined ? undefined : test(whole);
    });
    if (answers.includes(undefined)) return said;
    // Where every text that the objects hold gives one answer, the other way never runs (decision record 0266). One that
    // holds none goes the way of no text.
    if (!answers.includes(true)) return { yes: [NEVER], no: said.no };
    if (!answers.includes(false) && this.isNamedAsMade(held)) return { yes: said.yes, no: [NEVER] };
    const tied = (is: boolean): readonly Condition[] => madeTogether(texts.filter((_, index) => answers[index] === is));
    return { yes: [...said.yes, ...tied(true)], no: [...said.no, ...tied(false)] };
  }

  /**
   * The number of the variable of the class that an expression reads (`heldNumber`), while its texts are not known yet:
   * what the variables of the class hold is still gathered, or the member is worked out for its uses.
   */
  private openNumber(expr: Expr, value?: Value): number | undefined {
    const held = this.heldNumber(expr);
    const texts = held === undefined || value?.texts !== undefined ? value?.texts : this.textsAgain(expr);
    const isOpen = texts?.length === 1 && texts[0]?.every((one) => one.k === 'hole' && one.variable !== undefined);
    return isOpen === true ? held : undefined;
  }

  /** The number of the variable of a class that a name reads, whose texts are each under the condition that it holds it. */
  private heldNumber(expr: Expr): number | undefined {
    const own = expr.kind === 'name' ? this.lookup(foldName(expr.name.text)) : undefined;
    const member =
      own === undefined ? this.varNamed(expr, this.context.cls, (one) => this.lookup(one) !== undefined) : undefined;
    if (own?.number !== undefined) return own.number;
    const held = own?.ofClass ?? (member === undefined ? undefined : this.heldVar(member));
    if (held?.text !== true || held.objects === true || !this.isKeptAsMade(held)) return undefined;
    return this.numberHeld(held, undefined);
  }

  /**
   * What the member that is reported says itself of a variable of its object, by its number (`heldNumber`), where every
   * text is known (decision record 0263): what each object is made with, and not what its calls read. `undefined` where
   * it can be any text, and where the member is not reported.
   */
  private readonly ownHeld = (variable: number): OwnHeld | undefined => {
    const held = this.heldOfNumber.get(variable);
    if (held === undefined || this.gathering || this.context.quiet || this.context.uses !== undefined) return undefined;
    const isOfCalls = (text: Text): boolean => text.some((piece) => piece.k === 'hole' && piece.ofCalls === true);
    const all = this.heldText(held, undefined) ?? NOT_KNOWN;
    const [own, left] = [all.filter((text) => !isOfCalls(text)), all.find(isOfCalls)];
    if (!own.every((text) => known(text) !== undefined)) return undefined;
    return { own, ...(left === undefined ? {} : { left }) };
  };

  /**
   * Whether an object keeps the text that it is made with in a variable, so that what the object did for its text goes
   * with that text whenever the code reads it again: only constructors of the class give the variable one, or only what
   * it is declared with, and a constructor gives it once, before it can have been read (`isGivenFirst`).
   */
  private isKeptAsMade({ member }: HeldVar): boolean {
    const known = this.keptAsMade.get(member.key);
    if (known !== undefined) return known;
    const { owner, init } = member;
    const folded = foldName(this.shortName(member));
    let isKept = !Resolver.isStatic(member) && this.plainOf(member) !== undefined;
    for (const key of isKept ? this.giversOf(folded) : []) {
      const giver = this.members.get(key);
      if (giver === undefined) continue;
      const { syntax } = giver.part;
      const isGiven = (to: Expr, locals: ReadonlySet<string>): boolean => {
        if ((to.kind !== 'name' && to.kind !== 'dot') || foldName(to.name.text) !== folded) return false;
        const given = this.varNamed(to, giver.holder, (name) => locals.has(name));
        return given === member || (given === undefined && to.kind === 'dot');
      };
      if (giver.holder === owner && syntax.kind === 'method' && syntax.member.ctor) {
        const params = new Set(syntax.member.params.map((one) => foldName(one.name.text)));
        const given = isGivenFirst(syntax.member.body, params, isGiven);
        if (given === false || (given === true && init !== undefined && !isNullLiteral(init))) isKept = false;
        continue;
      }
      this.eachOf(giver, (expr, locals) => {
        if (expr.kind === 'assign' && isGiven(expr.left, locals)) isKept = false;
      });
    }
    this.keptAsMade.set(member.key, isKept);
    return isKept;
  }

  /**
   * Whether each object of a class holds the name of an object in the variable of this number from the moment it is made:
   * every constructor gives it `record.getSObjectType().getDescribe().getName()`, which is never `null`.
   */
  private isNamedAsMade(number: number): boolean {
    const held = this.heldOfNumber.get(number);
    if (held === undefined || !this.isKeptAsMade(held)) return false;
    const { member } = held;
    const folded = foldName(this.shortName(member));
    const isNamed = (stmt: Stmt): boolean => {
      if (stmt.kind !== 'expr' || stmt.expr.kind !== 'assign') return false;
      const { left, right } = stmt.expr;
      const isIt = left.kind === 'name' || (left.kind === 'dot' && left.target.kind === 'this');
      const of = isNameOfObject(right) ? right.target : undefined;
      return (
        isIt && foldName(left.name.text) === folded && of?.kind === 'call' && foldName(of.name.text) === 'getdescribe'
      );
    };
    const constructors = this.constructorsOf(member.owner);
    return (
      constructors.length > 0 &&
      !this.isOfJson(member.owner) &&
      constructors.every(({ key }) => {
        const syntax = this.members.get(key)?.part.syntax;
        const body = syntax?.kind === 'method' ? syntax.member.body : undefined;
        let returns = false as boolean;
        eachStmt(body, ({ kind }) => (returns ||= kind === 'return'));
        return !returns && body?.kind === 'block' && body.stmts.some(isNamed);
      })
    );
  }

  /**
   * What a condition asks of a text (decision record 0259), as `isSo` takes it: whether it holds, starts or ends with
   * another, as `path.contains('.')`, how a number that a method gives of it compares with one the code writes, as
   * `path.indexOf('.') > 0` and `path.split(':').size() > 1`, also of the variable that holds the list, and whether it is
   * what stands before a sign in it, as `path == path.substringBefore('.')`: then it does not hold the sign.
   */
  private askedOfText(cond: Expr): AskedOfText | undefined {
    const oneText = (args: readonly Expr[]): string | undefined => {
      const [arg, more] = args;
      if (arg === undefined || more !== undefined || !this.exact(arg)) return undefined;
      const [only, other] = this.textsAgain(arg) ?? [];
      return only === undefined || other !== undefined ? undefined : known(only);
    };
    const of = (
      call: Expr | undefined,
      is: (name: string) => boolean,
    ): Pick<AskedOfText, 'on' | 'words'> | undefined => {
      if (call?.kind !== 'call' || call.target === undefined) return undefined;
      const method = foldName(call.name.text);
      const one = is(method) ? oneText(call.args) : undefined;
      return one === undefined ? undefined : { on: call.target, words: [method, one] };
    };
    if (cond.kind === 'call') {
      const asked = of(cond, saysIsSo);
      return asked === undefined ? undefined : { ...asked, is: true };
    }
    if (cond.kind !== 'binary') return undefined;
    const op = cond.op.trim();
    if (!compares(op)) return undefined;
    for (const [one, to, isTurned] of [
      [cond.left, cond.right, false],
      [cond.right, cond.left, true],
    ] as const) {
      const number = integerOf(to);
      if (number !== undefined) {
        const isSize = one.kind === 'call' && one.args.length === 0 && foldName(one.name.text) === 'size';
        const list = isSize ? one.target : undefined;
        const cut = list?.kind === 'name' ? this.lookup(foldName(list.name.text))?.cut : undefined;
        const asked = isSize
          ? (cut ?? of(list, (name) => name === 'split'))
          : of(one, (name) => name !== 'split' && isCounted(name));
        if (asked === undefined) return undefined;
        return { on: asked.on, words: [...asked.words, isTurned ? turned(op) : op, String(number)], is: true };
      }
      if ((op !== '==' && op !== '!=') || one.kind !== 'name') continue;
      const before = this.beforeSign(one, to, (call) => of(call, (name) => name === 'substringbefore'));
      if (before !== undefined && before !== '') return { on: one, words: ['contains', before], is: op === '!=' };
    }
    return undefined;
  }

  /** The sign of which `to` is what stands before it in the text `one`, by a call or by the text of a variable. */
  private beforeSign(
    one: Extract<Expr, { kind: 'name' }>,
    to: Expr,
    of: (call: Expr) => Pick<AskedOfText, 'on' | 'words'> | undefined,
  ): string | undefined {
    const call = of(to);
    if (call !== undefined)
      return call.on.kind === 'name' && foldName(call.on.name.text) === foldName(one.name.text)
        ? call.words[1]
        : undefined;
    const param = to.kind === 'name' ? this.paramOf(one, 'string') : undefined;
    const [only, more] = param === undefined ? [] : (this.textsAgain(to) ?? []);
    const [piece, other] = only ?? [];
    if (piece?.k !== 'hole' || other !== undefined || more !== undefined || piece.param !== param) return undefined;
    const [change, later] = piece.changed ?? [];
    if (change === undefined || later !== undefined || typeof change.change === 'string') return undefined;
    const { made } = 'made' in change.change ? change.change : {};
    const sign = made?.name === 'substringbefore' ? made.args[0] : undefined;
    return typeof sign === 'string' ? sign : undefined;
  }

  /**
   * What a condition on a text says (`askedOfText`): of a parameter that the method never assigns, that its text is so,
   * and of a text that metadata holds, which records hold such a one.
   */
  private saidOfAsked(cond: Expr): Holding | undefined {
    const asked = this.askedOfText(cond);
    if (asked === undefined) return undefined;
    const { on, words, is } = asked;
    const param = (on.kind === 'name' ? this.paramOf(on, 'string') : undefined) ?? this.objectNamedBy(on);
    const number = param === undefined ? this.openNumber(on) : undefined;
    const condition = { param: param ?? number ?? 0, values: words, folded: false, ofText: true } as const;
    const isOf = number === undefined ? condition : ({ ...condition, record: true } as const);
    const said =
      (param ?? number) !== undefined
        ? { yes: [{ ...isOf, is: true }], no: [{ ...isOf, is: false }] }
        : (this.saidOfName(on, (text) => isSo(text, words)) ??
          (on.kind === 'name' || on.kind === 'dot'
            ? this.saidByTest(on, undefined, (text) => (text === NO_TEXT ? undefined : isSo(text, words)))
            : undefined));
    return said === undefined || is ? said : { yes: said.no, no: said.yes };
  }

  /**
   * What a condition says of an expression that is the name of an object the code writes, as of the records of a
   * `List<Invoice__c>` (decision record 0264): one of its ways never runs. `undefined` where it can be one of several
   * names with other answers, and for any other expression.
   */
  private saidOfName(of: Expr, test: (text: string) => boolean | undefined): Holding | undefined {
    if (of.kind !== 'name' && !isNameOfObject(of)) return undefined;
    const texts = this.textsAgain(of);
    if (!this.namesObject(of, texts)) return undefined;
    const answers = new Set(
      texts?.map((text) => {
        const name = known(text);
        return name === undefined ? undefined : test(name);
      }),
    );
    const [only] = answers;
    if (answers.size !== 1 || only === undefined) return undefined;
    return only ? { yes: [], no: [NEVER] } : { yes: [NEVER], no: [] };
  }

  /** The same where it is compared with a text the code knows, in any case of the letters. */
  private saidOfWritten(of: Expr, to: Expr, { texts = [] }: Value): Holding | undefined {
    const [only, more] = texts;
    const name = only === undefined || more !== undefined || !this.exact(to) ? undefined : known(only);
    return name === undefined ? undefined : this.saidOfName(of, (text) => foldName(text) === foldName(name));
  }

  /** What it says of the record that a field of it is `null` or an empty text, as `rule.Of__c == null`. */
  private saidOfEmpty(expr: Expr, value: Value | undefined): Holding | undefined {
    return expr.kind === 'dot' ? this.saidOfTexts(expr, value, [NO_TEXT, ''], true) : undefined;
  }

  /** `null` for each record a variable can hold whose field its file leaves empty, which no comparison holds of. */
  private emptyIn(of: Local | undefined, { text: field }: Name): Texts {
    const { type, subject } = of ?? {};
    if (subject === undefined || type?.k !== 'record' || type.object === undefined) return [];
    const values = this.schema.empty(type.object, field, type.names);
    const holding: Condition = { param: subject, record: true, is: true, values, folded: true };
    return values.length === 0 ? [] : under([[{ k: 'chars', text: NO_TEXT, at: undefined }]], [holding]);
  }

  /** Reads an expression that was read, which is not reported again. */
  private again<T>(read: () => T): T {
    let made: T | undefined;
    this.keepingText(() => {
      this.outsideStatement(() => {
        this.ofQuery(undefined, () => {
          made = read();
        });
      });
    });
    return made as T;
  }

  /** The texts of an expression that was read. */
  private textsAgain(expr: Expr): Texts | undefined {
    return this.again(() => this.ev(expr).texts);
  }

  /**
   * What a field of the type `Checkbox` of a record of custom metadata says of the record where it is a condition, as
   * `rule.Is_Active__c` (`saidOfRecord`).
   */
  private saidOfFlag(expr: Extract<Expr, { kind: 'dot' }>): Holding | undefined {
    if (expr.target.kind !== 'name') return undefined;
    const local = this.lookup(foldName(expr.target.name.text));
    if (local?.subject === undefined || local.type.k !== 'record' || local.type.object === undefined) return undefined;
    const { object } = local.type;
    const { subject } = local;
    const names = this.schema.recordNames(object);
    const without = (value: string): Condition[] => {
      const field = { text: expr.name.text };
      const met = this.schema.meeting(object, [{ field, holds: true, ofBoolean: true, values: [value] }]);
      const left = met === undefined ? [] : names.filter((name) => !met.includes(name));
      return left.length === 0 ? [] : [{ param: subject, record: true, is: false, values: left, folded: true }];
    };
    return { yes: without('true'), no: without('false') };
  }

  /**
   * The conditions under which each `when` of a `switch` on a parameter runs, and then the way where none does, where
   * every value of every `when` is a literal text (decision record 0170). A `when` runs where the parameter is one of its
   * values, in any case of the letters, and `when else`, or no `when`, where it is none of them as they are written:
   * whether a `switch` counts the case is not taken as known, and each way is given the wider of the two.
   */
  private whenConditions(on: Expr, value: Value, whens: readonly When[]): (readonly Condition[])[] {
    const ofRecord = this.whensOfRecord(on, value, whens) ?? this.whensOfObject(value, whens);
    if (ofRecord !== undefined) return ofRecord;
    let param: number | undefined;
    const values: string[][] = [];
    for (const when of whens) {
      if (when.binding !== undefined) return [];
      const own: string[] = [];
      for (const value of when.values) {
        const text = value.kind === 'string' ? literalText(value.at, value.raw) : undefined;
        const compared =
          text === undefined
            ? this.comparedToNull(on, value)
            : this.compared(on, value, { type: prim('string'), texts: [text] });
        if (compared === undefined) return [];
        param = compared.param;
        own.push(...compared.values);
      }
      values.push(own);
    }
    if (param === undefined) return [];
    const none: Condition = { param, is: false, values: values.flat(), folded: false };
    const at = param;
    return [
      ...values.map((own) => (own.length === 0 ? [none] : [{ param: at, is: true, values: own, folded: true }])),
      [none],
    ];
  }

  /** The same of a `switch` on a record that a call gives, as `when Invoice__c invoice` (decision record 0257). */
  private whensOfObject({ type }: Value, whens: readonly When[]): (readonly Condition[])[] | undefined {
    const param = type.k === 'record' ? this.objectParam(type) : undefined;
    if (param === undefined) return undefined;
    const objects = whens.map(({ binding }) =>
      binding === undefined ? undefined : Resolver.objectOf(this.resolveType(binding.type, this.context.cls)),
    );
    const values = objects.filter((object) => object !== undefined);
    const none: Condition = { param, is: false, values, folded: true };
    const conditions = objects.map((object, index): readonly Condition[] => {
      if (object !== undefined) return [{ ...none, is: true, values: [object] }];
      // `when null` says nothing of the object, and `when else` that it is none of the others.
      return whens[index]?.values.length === 0 && whens[index].binding === undefined && values.length > 0 ? [none] : [];
    });
    return [...conditions, values.length > 0 ? [none] : []];
  }

  /**
   * The same of a `switch` on a field of a record of custom metadata, or on the variable of a loop through texts
   * (`saidOfRecord`, decision record 0255). Whether a `switch` counts the case is not taken as known here either.
   */
  private whensOfRecord(on: Expr, value: Value, whens: readonly When[]): (readonly Condition[])[] | undefined {
    if ((on.kind !== 'name' && on.kind !== 'dot') || whens.some((when) => when.binding !== undefined)) return undefined;
    const own = whens.map((when) =>
      when.values.flatMap((one) => (one.kind === 'string' ? [known(literalText(one.at, one.raw)) ?? ''] : [])),
    );
    // A `when` of a value that is no literal text can run for any record.
    const isText = whens.map((when) => when.values.length > 0 && when.values.every((one) => one.kind === 'string'));
    const said = own.map((values, index) => (isText[index] ? this.saidOfTexts(on, value, values, false) : undefined));
    if (said.every((one) => one === undefined)) return undefined;
    const none = this.saidOfTexts(on, value, own.flat(), false)?.no ?? [];
    return [...whens.map((when, index) => (when.values.length === 0 ? none : (said[index]?.yes ?? []))), none];
  }

  /**
   * One of two conditions on the same parameter, where it can be written as one, or wider: a value of either list, in
   * any case of the letters where one of them does not count it, or none of the values both lists give as they are
   * written, in any case only where neither counts it.
   */
  private static eitherOf(a: readonly Condition[], b: readonly Condition[]): readonly Condition[] {
    const [one] = a;
    const [other] = b;
    if (a.length !== 1 || b.length !== 1 || one === undefined || other === undefined) return [];
    if (one.param !== other.param || one.record !== other.record || one.is !== other.is) return [];
    if (one.ofText === true || other.ofText === true) return conditionKey(one) === conditionKey(other) ? [one] : [];
    if (one.is) {
      return [{ ...one, values: [...new Set([...one.values, ...other.values])], folded: one.folded || other.folded }];
    }
    const values = one.values.filter((value) => other.values.includes(value));
    return values.length === 0 ? [] : [{ ...one, values, folded: one.folded && other.folded }];
  }

  /**
   * A parameter of the type `String` of the method that is read, which the method never assigns, compared with a value
   * that is one text the code knows, a literal or a constant of one (`exact`): the parameter and the text. Of a
   * parameter of the type `Boolean`, the value is `true` or `false`, in small letters (decision record 0173).
   * `undefined` for anything else, also for a parameter of another type, whose value a text does not say as Apex
   * compares it, as `1.0` and `1`, and for a variable, which can be `null` or another text than those that are followed.
   */
  private compared(param: Expr, of: Expr, value: Value): Pick<Condition, 'param' | 'values'> | undefined {
    if (value.texts?.length !== 1 || !this.exact(of)) return undefined;
    const [text] = value.texts;
    const whole = text === undefined ? undefined : known(text);
    if (whole === undefined) return undefined;
    const ofObject = this.objectNamedBy(param);
    if (ofObject !== undefined) return { param: ofObject, values: [whole] };
    if (param.kind !== 'name') return undefined;
    const ofText = this.paramOf(param, 'string');
    if (ofText !== undefined) return { param: ofText, values: [whole] };
    // Of a flag, only `true`, `false` or a constant of one: `equals` of a text is never a flag (decision record 0173).
    const flag = whole.toLowerCase();
    const isFlag = value.type.k === 'prim' && value.type.name === 'boolean' && (flag === 'true' || flag === 'false');
    const ofFlag = isFlag ? this.paramOf(param, 'boolean') : undefined;
    return ofFlag === undefined ? undefined : { param: ofFlag, values: [flag] };
  }

  /**
   * The parameter that stands for the object of a record that a call gives, where an expression is its name (decision
   * record 0257): `record.getSObjectType().getDescribe().getName()`, or a variable that is declared with it and never
   * assigned again.
   */
  private objectNamedBy(expr: Expr): number | undefined {
    if (this.context.asksForObjects !== true) return undefined;
    if (expr.kind === 'name') {
      const folded = foldName(expr.name.text);
      const local = this.lookup(folded);
      const texts =
        local === undefined || this.context.assigned.has(folded) ? undefined : this.context.texts.get(local);
      return texts === undefined ? undefined : this.objectNamed(texts);
    }
    const texts = isNameOfObject(expr) ? this.textsAgain(expr) : undefined;
    return texts === undefined ? undefined : this.objectNamed(texts);
  }

  /** The same for a parameter of either type that is compared with `null`, as `x == null` (decision record 0242). */
  private comparedToNull(param: Expr, to: Expr): Pick<Condition, 'param' | 'values'> | undefined {
    if (param.kind !== 'name' || !isNullLiteral(to)) return undefined;
    const at = this.paramOf(param, 'string') ?? this.paramOf(param, 'boolean');
    return at === undefined ? undefined : { param: at, values: [NO_TEXT] };
  }

  /**
   * What `String.isEmpty(x)`, `String.isBlank(x)` and their opposites say of a parameter `x` (decision record 0242): it
   * is `null` or an empty text, or neither. A text of white space alone is blank too, so where `isBlank` holds, nothing
   * is said. Of the field of a record of custom metadata it says which records leave the field empty. `undefined` for any
   * other call.
   */
  private emptiness(expr: Extract<Expr, { kind: 'call' }>, method: string): Holding | undefined {
    const isNot = method === 'isnotempty' || method === 'isnotblank';
    if (!isNot && method !== 'isempty' && method !== 'isblank') return undefined;
    const { target, args } = expr;
    const [arg] = args;
    if (target?.kind !== 'name' || foldName(target.name.text) !== 'string' || arg === undefined) return undefined;
    if (arg.kind === 'dot') {
      const said = this.saidOfEmpty(arg, undefined);
      return said === undefined || !isNot ? said : { yes: said.no, no: said.yes };
    }
    if (arg.kind !== 'name') return undefined;
    const param = this.paramOf(arg, 'string');
    if (param === undefined) return undefined;
    const one: Condition = { param, is: true, values: [NO_TEXT, ''], folded: true };
    const empty: readonly Condition[] = method.endsWith('blank') ? [] : [one];
    const other: readonly Condition[] = [{ ...one, is: false }];
    return isNot ? { yes: other, no: empty } : { yes: empty, no: other };
  }

  /**
   * The place in the list of parameters of a parameter of a type, of the method that is read, that it never assigns, or
   * of the one a variable is declared with, where the method never assigns that either. A variable of the class holds
   * the parameter that a statement of the member gives it, where no other gives it a text (decision record 0259).
   */
  private paramOf(name: Extract<Expr, { kind: 'name' }>, type: 'string' | 'boolean'): number | undefined {
    const folded = foldName(name.name.text);
    const local = this.lookup(folded);
    if (local?.type.k !== 'prim' || local.type.name !== type) return undefined;
    if (!this.context.assigned.has(folded)) return local.handed ?? this.context.params?.get(local);
    if (local.ofClass === undefined || !this.isGivenOnce(folded)) return undefined;
    const [only, more] = this.context.texts.get(local) ?? [];
    const [piece] = only ?? [];
    const param = piece?.k === 'hole' && more === undefined ? piece.param : undefined;
    const isWhole = only !== undefined && textKey(only) === textKey(holeText(piece?.at, 'text', param));
    return isWhole ? param : undefined;
  }

  /** Whether the member gives a variable a value once, in a statement of its own that every way through it runs. */
  private isGivenOnce(folded: string): boolean {
    const { assigned, bodies = [] } = this.context;
    if (assigned.get(folded) !== 1) return false;
    const stmts = bodies.flatMap((body) => (body?.kind === 'block' ? body.stmts : []));
    return stmts.some(
      (stmt) =>
        stmt.kind === 'expr' &&
        stmt.expr.kind === 'assign' &&
        stmt.expr.left.kind === 'name' &&
        foldName(stmt.expr.left.name.text) === folded,
    );
  }

  /**
   * Whether the texts of an expression are every text it can be, and never one that is not followed (decision record
   * 0170): a literal text, `null`, `true` and `false` (decision record 0173), a constant whose value is built of such
   * literals alone, and `+` and `? :` of such. A variable can be `null` after a branch, or a text a loop builds that is
   * not followed, and a method can give back `null`, so neither is, but a local variable that is declared with such a
   * value and never assigned again (`literal`, decision record 0230).
   */
  private exact(expr: Expr): boolean {
    switch (expr.kind) {
      case 'string':
        return true;
      case 'literal':
        return ['null', 'true', 'false'].includes(foldName(expr.text));
      case 'binary':
        // `'a' + null` is a text of Apex that the texts do not show.
        return expr.op.trim() === '+' && [expr.left, expr.right].every((one) => this.exact(one) && !isNullLiteral(one));
      case 'ternary':
        // `flag ? 'a' : null`: the texts do not say that it can be `null` (decision record 0230).
        return this.exact(expr.then) && this.exact(expr.else) && isNullLiteral(expr.then) === isNullLiteral(expr.else);
      case 'name':
        return this.literal(expr) || this.lookup(foldName(expr.name.text))?.literals === true;
      case 'dot':
        return this.literal(expr);
      case 'call': {
        // `Invoice__c.SObjectType.getDescribe().getName()` (decision record 0257).
        const of = isNameOfObject(expr) ? (expr.target?.kind === 'name' ? expr.args[0] : expr.target) : undefined;
        if (of === undefined || of.kind === 'name') return false;
        const { type } = this.again(() => this.ev(of));
        return isOfObject(type) && type.object !== undefined && type.named === undefined && !textOnly(type);
      }
      default:
        return false;
    }
  }

  /**
   * What the texts of an argument show of it (`Shown`). A parameter counts as handed on only where the argument is the
   * parameter: `flag ? kind : null` has the text of `kind` alone, and can be `null` (decision record 0230).
   */
  private shown(arg: Expr, { type, texts }: Value): Shown {
    if (this.exact(arg)) return 'whole';
    // Its answer is `true` or `false`, and no other.
    if (isBoolean(type) && this.saidBy(arg) !== undefined)
      return arg.kind === 'name' && this.paramOf(arg, 'boolean') !== undefined ? 'handed' : 'whole';
    const like = this.likeOf(arg);
    if (like !== undefined) return { likes: [like] };
    if (this.isFieldOfRecord(arg)) return { isField: true };
    const held = arg.kind === 'name' || arg.kind === 'dot' ? this.heldNumber(arg) : undefined;
    const given = this.heldWhole(texts, held);
    if (given !== undefined || held !== undefined)
      return { ...(given === undefined ? {} : { likes: given }), ...(held === undefined ? {} : { held }) };
    if (this.namesObject(arg, texts)) return Resolver.shownObject(texts);
    if (arg.kind !== 'name') return undefined;
    return (this.paramOf(arg, 'string') ?? this.paramOf(arg, 'boolean')) === undefined ? undefined : 'handed';
  }

  /**
   * The texts that a variable of a class holds, which is all that an expression is, where each is known: it is one of
   * them, or `null` (decision record 0263). Not of a variable that code adds to, as `mode += 'x'`: it holds more. One
   * that an object keeps as it is made, by its number `kept`, is never `null` where it is declared with a text.
   */
  private heldWhole(texts: Texts | undefined, kept: number | undefined): readonly Like[] | undefined {
    if (texts === undefined || texts.length === 0 || !texts.every(isHeldByObject)) return undefined;
    const names = texts.flatMap((text) => known(text) ?? []);
    const isWhole = names.length === texts.length && !texts.some((text) => this.isAddedTo(text));
    const init = kept === undefined ? undefined : this.heldOfNumber.get(kept)?.member.init;
    const isText = init !== undefined && !isNullLiteral(init);
    return isWhole ? [...(isText ? [] : [null]), ...names.map((name) => [name])] : undefined;
  }

  /** Whether the code gives the variable of a class that holds a text (`heldWhole`) one made of what it held before. */
  private isAddedTo(text: Text): boolean {
    return conditionsOf(text).some(({ param, ofHeld }) => {
      const held = ofHeld === true ? this.heldOfNumber.get(param) : undefined;
      if (held === undefined) return false;
      const isOfItself = (one: Text): boolean => one.some((piece) => piece.k === 'hole' && piece.variable === held.id);
      const before = this.addedTo.get(held);
      const isAdded = before ?? this.putsInto(held.id).puts.some(({ list }) => list.some(isOfItself));
      if (before === undefined) this.addedTo.set(held, isAdded);
      return isAdded;
    });
  }

  /**
   * The parts of a text that an expression puts together with `+`, where some of them are every text they can be
   * (`exact`) and others are not known (`Shown`), or those of a local variable that is declared with such a text and never
   * assigned again.
   */
  private likeOf(expr: Expr): Like | undefined {
    if (expr.kind === 'name') return this.lookup(foldName(expr.name.text))?.like;
    const parts: (string | undefined)[] = [];
    const add = (one: Expr): void => {
      if (one.kind === 'binary' && one.op.trim() === '+') {
        add(one.left);
        add(one.right);
        return;
      }
      const [only, more] = this.exact(one) && !isNullLiteral(one) ? (this.textsAgain(one) ?? []) : [];
      parts.push(only === undefined || more !== undefined ? undefined : known(only));
    };
    add(expr);
    return parts.some((one) => one !== undefined && one !== '') && parts.includes(undefined) ? parts : undefined;
  }

  /**
   * Whether the member gives a local variable, which it declares with such a value, only values that `literal` takes: then
   * the texts that it follows are every one the variable can be (decision record 0263).
   */
  private isGivenLiterals(folded: string): boolean {
    const { bodies = [] } = this.context;
    const declared = new Set<Stmt>();
    const open = new Set<Expr>();
    for (const body of bodies) {
      eachStmt(body, (stmt) => {
        if (stmt.kind === 'local' && stmt.vars.some(({ name }) => foldName(name.text) === folded)) declared.add(stmt);
      });
      eachExpr(body, (expr) => {
        const to = expr.kind === 'assign' ? expr.left : expr.kind === 'unary' ? expr.operand : undefined;
        if (to?.kind !== 'name' || foldName(to.name.text) !== folded) return;
        if (expr.kind !== 'assign' || expr.op.trim() !== '=' || !this.literal(expr.right)) open.add(expr);
      });
    }
    return open.size === 0 && declared.size === 1;
  }

  /**
   * Whether an expression gives a value that the code writes, and never `null` (decision record 0230): what
   * `literalOnly` takes, a constant of such a value, a local variable that is declared with one and never assigned
   * again, and `+` and `? :` of such.
   */
  private literal(expr: Expr): boolean {
    if (Resolver.literalOnly(expr)) return true;
    if (expr.kind === 'ternary') return this.literal(expr.then) && this.literal(expr.else);
    if (expr.kind === 'binary') return expr.op.trim() === '+' && this.literal(expr.left) && this.literal(expr.right);
    if (expr.kind !== 'name' && expr.kind !== 'dot') return false;
    if (expr.kind === 'name' && this.lookup(foldName(expr.name.text))?.literal === true) return true;
    const init = this.constantOf(expr)?.init;
    return init !== undefined && Resolver.literalOnly(init);
  }

  /**
   * Whether an expression, which gives `texts`, is the name of the object of a record, a token or a describe, or a
   * variable that is declared with one and never assigned again (decision record 0257). Such a name is never `null`:
   * the texts are every one it can be, or the object of what a call gives a parameter.
   */
  private namesObject(expr: Expr, texts: Texts | undefined): boolean {
    if (expr.kind === 'name') return this.lookup(foldName(expr.name.text))?.ofObject === true;
    if (!isNameOfObject(expr) || texts === undefined || texts.length === 0) return false;
    const isWritten = texts.every((text) => text.every((piece) => piece.k === 'chars' && piece.ofType === true));
    return isWritten || this.objectNamed(texts) !== undefined;
  }

  /**
   * What an expression gives, where that is known (decision record 0230): the texts, or the `true` or `false`, of one
   * that `literal` takes, or a parameter of the type `String` or `Boolean` of the method that is read, which it never
   * assigns. The name of the object of a record that a call gives is such a parameter too (`Context.arity`).
   */
  private bound(expr: Expr): Bound | undefined {
    if (expr.kind === 'name') {
      const text = this.paramOf(expr, 'string');
      if (text !== undefined) return { ofBoolean: false, param: text };
      const flag = this.paramOf(expr, 'boolean');
      if (flag !== undefined) return { ofBoolean: true, param: flag };
    }
    const variable = this.heldNumber(expr);
    if (variable !== undefined) return { ofBoolean: false, variable };
    const isObject = (expr.kind === 'name' || isNameOfObject(expr)) && !this.literal(expr);
    if (!isObject && !this.literal(expr)) return undefined;
    const { type, texts = [] } = this.again(() => this.ev(expr));
    if (isObject && !this.namesObject(expr, texts)) return undefined;
    const param = isObject ? this.objectNamed(texts) : undefined;
    if (param !== undefined) return { ofBoolean: false, param };
    const values = texts.flatMap((text) => known(text) ?? []);
    if (type.k !== 'prim' || values.length === 0 || values.length !== texts.length) return undefined;
    if (type.name === 'string') return { ofBoolean: false, values };
    return type.name === 'boolean' ? { ofBoolean: true, values } : undefined;
  }

  /**
   * What the expression of a condition of a query on a field gives (decision record 0259): what `bound` says of it, or
   * the texts it can be, also where they are known in part, as `'Tint_' + name`. Of a list (`IN`) they are those of its
   * items, or the parameter that the list is. An item can be `null`, for which a query gives the records that leave the
   * field empty. A field that is to hold none of the items is one that holds none of those that are sure to be there
   * (`sureItems`).
   */
  private boundBy(bind: Expr, holds: boolean, by?: BoundCondition['by']): Bound | undefined {
    const to = by === undefined ? this.bound(bind) : undefined;
    if (to !== undefined) return to;
    if (by === undefined && !holds) return undefined;
    const value = this.again(() => this.asList(this.ev(bind)));
    if (by === 'in') {
      const { list } = value;
      if (list === undefined || list.length === 0) return undefined;
      const param = handedOn(list, 'list');
      if (param !== undefined) return holds ? { ofBoolean: false, param, ofItem: true } : undefined;
      // A list of one text that a call gives, as `new List<String>{ name }`, asks for the records of that text.
      const only = itemsOf(list);
      const item = list.length === 1 && only.length === 1 ? handedOn(only) : undefined;
      if (item !== undefined) return { ofBoolean: false, param: item };
      if (holds) {
        const given = Resolver.boundTexts(this.madeHere(itemsOf(list)));
        return given === undefined ? undefined : { ...given, values: [...given.values, ''] };
      }
      const values = this.sureItems(bind, list);
      return values.length === 0 ? undefined : { ofBoolean: false, values };
    }
    if (value.type.k !== 'prim' || value.type.name !== 'string' || value.texts === undefined) return undefined;
    // Of a text that a loop puts together, what one round gives it does not say what it is.
    const isBuilt = partsOfText(bind).some(({ name }) => {
      const local = name.kind === 'name' ? this.lookup(foldName(name.name.text)) : undefined;
      return local !== undefined && this.builtInLoops.has(local);
    });
    if (isBuilt) return undefined;
    const given = Resolver.boundTexts(this.madeHere(value.texts), by === 'like');
    // The text of a variable can be `null` all the same, for which a query gives the records that leave the field empty.
    return given === undefined ? undefined : { ...given, shapes: [...given.shapes, ['']] };
  }

  /**
   * The texts that are sure to be in a list, which an expression of the member gives (decision record 0259): those that
   * the member writes itself, and those that a constant is made with, which the code only reads. What another variable
   * of a class holds, code can have taken out again.
   */
  private sureItems(expr: Expr, list: Texts): readonly string[] {
    const constant = expr.kind === 'name' || expr.kind === 'dot' ? this.constantOf(expr) : undefined;
    if (constant?.init?.kind === 'collection' && this.isOnlyRead(constant)) {
      return this.itemsWritten(constant).filter((item) => item !== undefined);
    }
    const [only, more] = list;
    if (only === undefined || more !== undefined || only.some((piece) => piece.only !== undefined)) return [];
    return itemsOf(list).flatMap((item) => (isWrittenHere(item) ? (known(item) ?? []) : []));
  }

  /** The texts of the list that a variable of a class is made with, `undefined` for an item that is no text known here. */
  private itemsWritten(member: VarInfo): readonly (string | undefined)[] {
    const isHere = member.owner === this.context.cls;
    return (member.init?.kind === 'collection' ? member.init.elements : []).map((one) => {
      const named = isHere && (one.kind === 'name' || one.kind === 'dot') ? this.constantOf(one)?.init : one;
      return named?.kind === 'string' ? known(literalText(named.at, named.raw)) : undefined;
    });
  }

  /**
   * Whether the list of a variable of a class is known with the place of each item: the class writes it out with texts
   * that differ, and the code only reads it. Of any other, what the variable holds is every item that any code adds,
   * each once, and says nothing of where it is.
   */
  private hasPlaces(variable: number): boolean {
    const member = this.heldById[variable]?.member;
    if (member === undefined) return false;
    const items = this.itemsWritten(member);
    const texts = new Set(items.map((item) => (item === undefined ? undefined : foldName(item))));
    return items.length > 0 && !texts.has(undefined) && texts.size === items.length && this.isOnlyRead(member);
  }

  /** Whether no code of the snapshot, and none outside it, does more with a list of a class than read it (`doesWith`). */
  private isOnlyRead(member: VarInfo): boolean {
    const name = foldName(this.shortName(member));
    if (member.field?.modifiers.some((one) => one === 'global' || one === 'webservice') !== false) return false;
    return this.usersOf(name).every((key) => {
      const one = this.members.get(key);
      if (one === undefined) return true;
      const isIt = (expr: Expr, locals: ReadonlySet<string>): boolean => {
        if ((expr.kind !== 'name' && expr.kind !== 'dot') || foldName(expr.name.text) !== name) return false;
        const found = this.assignedVariable(expr, one.holder, locals);
        return found === member || (found === undefined && expr.kind === 'dot');
      };
      const does = this.doesWith(one, isIt, () => false);
      return !does.isChanged && !does.isGivenBack;
    });
  }

  /** Texts that the field of a condition is to hold one of, or `undefined` where one of them can be any text. */
  private static boundTexts(
    texts: Texts,
    like = false,
  ): { readonly ofBoolean: false; readonly values: readonly string[]; readonly shapes: readonly Shape[] } | undefined {
    const values: string[] = [];
    const shapes: Shape[] = [];
    for (const text of texts) {
      const whole = known(text);
      if (whole !== undefined && !like) {
        values.push(whole);
        continue;
      }
      const shape = text.flatMap((piece): Shape => {
        if (piece.k === 'hole' || piece.only !== undefined || piece.off === true) return [null];
        return like ? shapeOfLike(piece.text) : [piece.text];
      });
      if (!shape.some((part) => part !== null && part.trim() !== '')) return undefined;
      shapes.push(shape);
    }
    return texts.length === 0 ? undefined : { ofBoolean: false, values, shapes };
  }

  /** A literal text, `true` or `false`, and `+` and `? :` of such literals. */
  private static literalOnly(expr: Expr): boolean {
    switch (expr.kind) {
      case 'string':
        return true;
      case 'literal':
        return ['true', 'false'].includes(foldName(expr.text));
      case 'binary':
        return expr.op.trim() === '+' && Resolver.literalOnly(expr.left) && Resolver.literalOnly(expr.right);
      case 'ternary':
        return Resolver.literalOnly(expr.then) && Resolver.literalOnly(expr.else);
      default:
        return false;
    }
  }

  /** The constant, `static final`, that a name or `Class.NAME` is, where no variable has the name. */
  private constantOf(expr: Extract<Expr, { kind: 'name' | 'dot' }>): VarInfo | undefined {
    const { cls } = this.context;
    if (expr.kind === 'name') {
      const folded = foldName(expr.name.text);
      const member = this.lookup(folded) === undefined ? this.findVar(cls, folded) : undefined;
      return member?.constant === true ? member : undefined;
    }
    if (expr.target.kind !== 'name') return undefined;
    const first = foldName(expr.target.name.text);
    if (this.lookup(first) !== undefined || this.findVar(cls, first) !== undefined) return undefined;
    const found = this.findClass([expr.target.name.text], cls);
    if (found === undefined || isOpaque(found)) return undefined;
    const member = this.findVar(found, foldName(expr.name.text), false);
    return member?.constant === true ? member : undefined;
  }

  /** Whether an expression is `true` or `false` wherever it is read: one of the two, or a constant that is given one. */
  private constantFlag(expr: Expr | undefined): boolean | undefined {
    if (expr?.kind === 'name' || expr?.kind === 'dot')
      return this.constantFlag(writtenFlag(this.constantOf(expr)?.init));
    const word = expr?.kind === 'literal' ? foldName(expr.text) : '';
    return word === 'true' ? true : word === 'false' ? false : undefined;
  }

  // -------------------------------------------------------------- statements

  /** The numbers of the lines of statements (`Context.line`), by the statement that each is of and its part. */
  private readonly lines = new WeakMap<object, number[]>();
  private lineCount = 0;

  /**
   * The number of a line of statements: those that run, each of them, wherever the first of them runs. A line is of a
   * statement that the code around it can leave out or run again, as a way of an `if`, the body of a loop or a clause
   * of a `try`, and goes through what stands in it in any case, also a block of its own and the block of a `try`. What
   * follows a statement that can leave the line (`canLeave`) is another part of it. It is the same each time the code
   * is read.
   */
  private lineAt(node: object, part: number): number {
    const parts = this.lines.get(node) ?? [];
    this.lines.set(node, parts);
    const known = parts[part];
    if (known !== undefined) return known;
    this.lineCount += 1;
    parts[part] = this.lineCount;
    return this.lineCount;
  }

  /** How a statement can leave the code around it (`leavesBy`). */
  private readonly leaving = new WeakMap<Stmt, WaysOut>();

  /**
   * Whether a statement can leave the line it stands in, so that what follows it does not run each time it does: by a
   * `return`, by a `break` or a `continue` of a loop around it, not of one inside it, or by a `throw` that no `catch`
   * inside it takes, where a `catch` of a `try` around the statement does (`Context.tries`). Without one, a `throw`
   * ends the member, and only a block after `finally` reads what the line gave.
   */
  private canLeave(stmt: Stmt): boolean {
    let known = this.leaving.get(stmt);
    if (known === undefined) {
      known = leavesBy(stmt);
      this.leaving.set(stmt, known);
    }
    return known.jumps || (known.throws && (this.context.tries ?? 0) > 0);
  }

  /**
   * Reads a statement. Where the code around it can leave it out or run it again, it is a line of its own (`lineAt`),
   * and otherwise, `inLine`, it stands in the line that is read.
   */
  private stmt(stmt: Stmt | undefined, inLine = false): void {
    if (stmt === undefined) return;
    if (inLine) {
      this.inLine(stmt);
      return;
    }
    const ctx = this.context;
    const { line } = ctx;
    ctx.line = this.lineAt(stmt, 0);
    this.inLine(stmt);
    ctx.line = line;
  }

  /** Reads a statement of a line, after which another part of the line starts where the statement can leave it. */
  private next(stmt: Stmt, of: Stmt, part: number): number {
    this.stmt(stmt, true);
    if (!this.canLeave(stmt)) return part;
    this.context.line = this.lineAt(of, part + 1);
    return part + 1;
  }

  private inLine(stmt: Stmt): void {
    switch (stmt.kind) {
      case 'block':
        this.inScope(() => {
          let part = 0;
          for (const inner of stmt.stmts) part = this.next(inner, stmt, part);
        });
        return;
      case 'local': {
        const declared = this.resolveType(stmt.type, this.context.cls);
        for (const one of stmt.vars) {
          const isKept = declared.k === 'instance' && (this.context.assigned.get(foldName(one.name.text)) ?? 0) > 0;
          if (isKept) this.context.marks = true;
          const value = one.init === undefined ? undefined : this.given(this.ev(one.init), declared);
          const local = this.bind(one.name, declared, value, false, one.init, isKept);
          if (local.holdsObject !== undefined) this.localKeeps(local.holdsObject, value ?? { type: NULL });
          // A variable of a primitive type that is not given a value is `null`, which names nothing.
          if (one.init === undefined && declared.k === 'prim') this.context.texts.set(local, []);
          // `Integer place = index;` is the same place of a list as long as neither changes.
          const counter = one.init === undefined ? undefined : this.counterOf(one.init);
          if (counter !== undefined) this.values.set(local, counter);
        }
        return;
      }
      case 'expr':
        this.ev(stmt.expr);
        return;
      case 'if': {
        const { yes, no } = this.condition(stmt.cond);
        this.branches(
          [
            () => {
              this.stmt(stmt.then);
            },
            () => {
              this.stmt(stmt.else);
            },
          ],
          [yes, no],
          [this.narrowed(stmt.cond, true), this.narrowed(stmt.cond, false)],
        );
        return;
      }
      case 'for':
        this.inScope(() => {
          // A variable of the first part keeps its value from one round to the next, as one declared before the loop.
          for (const init of stmt.init) this.stmt(init, true);
          const counted = countedBy(stmt);
          const counter = counted === undefined ? undefined : this.lookup(counted.name);
          this.loop([stmt.cond, stmt.body, ...stmt.update], () => {
            // The variable of a loop that counts holds one of its numbers in each round (decision record 0261): the same
            // one wherever the round reads it, so a text that names it twice is one text for each number.
            if (counter !== undefined && counted !== undefined) {
              const round = this.numbered();
              this.context.texts.set(
                counter,
                counted.texts.flatMap((text, index) => under([text], [inRound(round, index)])),
              );
            }
            if (stmt.cond !== undefined) this.ev(stmt.cond);
            // Before each round the loop can end. A round that is read stands for one or none (`loop`).
            this.branches([
              () => {
                this.round(stmt.body);
                // What a loop does after a round, it does not do after one that ends the loop: a line of its own.
                const { line } = this.context;
                if (stmt.update.length > 0) this.context.line = this.lineAt(stmt.update, 0);
                for (const update of stmt.update) this.ev(update);
                this.context.line = line;
              },
              () => undefined,
            ]);
          });
        });
        return;
      case 'foreach': {
        const iterable = this.asList(this.ev(stmt.iterable));
        const items = iterable.type;
        const declared = this.resolveType(stmt.type, this.context.cls);
        this.loop([stmt.body], () => {
          this.inScope(() => {
            // The variable of a loop is given each item, and keeps the type of the items where the loop does not
            // assign it. Of a list of texts that is followed, it is each text of an item, and none of a list that holds
            // none (decision record 0219).
            const again = assignments([stmt.body]).has(foldName(stmt.name.text));
            const list = !again && Resolver.holdsTexts(declared) ? iterable.list : undefined;
            const init = items.k === 'list' ? { type: items.of } : undefined;
            const local = this.bind(stmt.name, declared, init, !again);
            if (init !== undefined && list !== undefined) {
              this.context.texts.set(local, Resolver.asRounds(itemsOf(list), local));
            }
            this.branches([
              () => {
                this.round(stmt.body);
              },
              () => undefined,
            ]);
          });
        });
        return;
      }
      case 'while':
        if (stmt.bodyFirst === true) {
          // `do { ... } while (cond)` runs its body once at least.
          this.loop([stmt.body, stmt.cond], () => {
            this.round(stmt.body);
            this.ev(stmt.cond);
          });
          return;
        }
        this.loop([stmt.cond, stmt.body], () => {
          // The condition runs before each round, as that of a `for` does.
          this.ev(stmt.cond);
          this.branches([
            () => {
              this.round(stmt.body);
            },
            () => undefined,
          ]);
        });
        return;
      case 'return': {
        if (stmt.expr === undefined) {
          this.leavesHere('return');
          return;
        }
        const value = this.given(this.ev(stmt.expr), this.context.returns);
        const { gives } = this.context;
        if (gives !== undefined) {
          this.giveRecords(gives, Resolver.emptied(value.type, stmt.expr));
          const objects = isNullLiteral(stmt.expr) ? [] : [...Resolver.objectsOf(value), ...this.withOthers(value)];
          gives.objects.push(under(objects, this.context.under ?? []));
          gives.isNull = gives.isNull !== false && isNullLiteral(stmt.expr);
          if (!isNullLiteral(stmt.expr)) {
            const byName = value.type.k === 'describes' ? value.type.gives : null;
            gives.byName = gives.byName === undefined || gives.byName === byName ? byName : null;
            const made = value.object?.made ?? null;
            const before = gives.made;
            if (before === undefined) gives.made = made;
            else if (before !== null) gives.made = made === null ? null : (madeAtOne([before, made]) ?? null);
            gives.isOwn = gives.isOwn !== false && value.object?.from === this.context.from;
            gives.holds.push({ of: this.allHeldNow(value.object), under: this.context.under ?? [] });
          }
          const ofList = this.isFollowedAsList(this.context.returns);
          const list = value.list ?? (isNullLiteral(stmt.expr) ? [[]] : undefined);
          const texts = ofList ? list : Resolver.isText(value) ? this.textsOf(value, stmt.expr) : undefined;
          // A text is given back under the conditions the statement runs under (decision record 0170).
          if (texts === undefined) gives.unknown = true;
          else gives.ways.push({ texts, under: this.context.under ?? [] });
        }
        this.leavesHere('return');
        return;
      }
      case 'throw':
        this.ev(stmt.expr);
        this.stopsHere();
        this.context.ended = true;
        return;
      case 'try':
        this.tried(stmt);
        return;
      case 'switch': {
        // A value of a `when` is a literal, which names nothing, also where it is a value of a picklist, or a value
        // of the enum that the switch is on, which is written alone.
        const value = this.ev(stmt.on);
        const on = value.type;
        const enumeration = on.k === 'instance' && on.cls.kind === 'enum' ? on.cls : undefined;
        const runs = stmt.whens.map((when) => (): void => {
          for (const value of when.values) {
            if (value.kind !== 'name') this.ev(value);
            else if (enumeration?.values.has(foldName(value.name.text)) === true) this.addEnum(value.name, enumeration);
          }
          this.inScope(() => {
            if (when.binding !== undefined) {
              this.bind(when.binding.name, this.resolveType(when.binding.type, this.context.cls));
            }
            this.stmt(when.block);
          });
        });
        // Without `when else`, none of them can run.
        const otherwise = stmt.whens.some((when) => when.binding === undefined && when.values.length === 0);
        const narrowed = stmt.whens.map((when) => this.whenNarrowed(stmt.on, when));
        this.branches(
          otherwise ? runs : [...runs, () => undefined],
          this.whenConditions(stmt.on, value, stmt.whens),
          narrowed,
        );
        return;
      }
      case 'dml': {
        const values = stmt.targets.map((target) => this.ev(target));
        const at: Name = { text: stmt.op, at: stmt.at };
        const object = this.dml(at, stmt.op, values, this.modeNamed(stmt.as));
        if (object !== undefined) this.upsertKey(object, stmt.key);
        return;
      }
      case 'runas':
        for (const arg of stmt.args) this.ev(arg);
        this.stmt(stmt.block, true);
        return;
      case 'break':
      case 'continue':
        this.leavesHere(stmt.kind);
        return;
      case 'other':
        return;
    }
  }

  /**
   * What DML writes of `values`, in the mode that the code names for it: their object, which it gives back where it is
   * known, or each object that texts name, as those a call gives a method (decision record 0257).
   */
  private dml(at: Name, op: string, values: readonly Value[], given: StatementMode | undefined): string | undefined {
    // Salesforce writes no rows of a query with an aggregate function.
    if (values.some(({ type }) => isRowOfAggregates(type.k === 'list' ? type.of : type))) return undefined;
    const mode = given ?? this.strippedMode(op, values);
    const written = values.map((value) => Resolver.writtenBy(value.type)).find((one) => one !== undefined);
    if (written !== undefined) {
      const { object } = written;
      this.running(mode ?? this.checkedMode(object, at.at), () => {
        this.add(at, 'writes', this.schema.object(object), 'dml', { ...written, op, raw: object });
      });
      return object;
    }
    const value = values.find((one) => Resolver.isNamed(one.type));
    const of = value === undefined ? undefined : holderIn(value.type);
    if (value === undefined || of?.k !== 'record' || of.named === undefined) this.objectNotKnown(at, op);
    else {
      const texts = placed(this.saidHere(of.named), at.at);
      // Of the records that the object holds, the calls of the member say what they are (decision record 0263).
      for (const place of holePlaces(texts).held) this.context.ofObject?.add(placeKey(place));
      const sink: Sink = { k: 'dml', op, ...(mode === undefined ? {} : { mode }) };
      this.atSink(sink, at, [[...texts, ...placed(this.withOthers(value), at.at)]]);
      this.dmlOnNamed(texts, sink, at);
    }
    return undefined;
  }

  /**
   * The texts that name the object of records where the statement that is read runs only for records of an object the
   * code says, as after `record instanceof Invoice__c` (decision record 0257): that object, which the method says then.
   */
  private saidHere(named: Texts): Texts {
    return named.flatMap((text): Texts => {
      const all = this.saidOfObject(this.objectNamed([text]));
      const [is, ...more] = all.filter((one) => one.is);
      if (is === undefined) return [text];
      const among = (one: Condition, value: string): boolean =>
        one.values.some((other) => foldName(other) === foldName(value));
      const values = is.values.filter(
        (value) => more.every((one) => among(one, value)) && !all.some((one) => !one.is && among(one, value)),
      );
      return values.map((value): Text => [{ k: 'chars', text: value, at: undefined }]);
    });
  }

  /** The conditions on the object of what a call gives a parameter (`Context.arity`) that the statement runs under. */
  private saidOfObject(param: number | undefined): readonly Condition[] {
    if (param === undefined) return [];
    const { under: conditions = [] } = this.context;
    return conditions.filter((one) => one.param === param && one.record !== true && one.ofText !== true);
  }

  /**
   * The texts that name the objects of a list or a map as a whole where the statement that is read runs under a condition
   * on one item of it, as in `if (record instanceof Invoice__c)` in a loop through the list (decision record 0257): the
   * other items can be of other objects. They are a parameter of their own, with the number `2 * arity + n`, to which a
   * call gives what the list holds only where that is of several objects (`givenTo`). None for anything else.
   */
  private withOthers({ type }: Value): Texts {
    const { arity, from } = this.context;
    const method = this.methods.get(from);
    const of = type.k === 'list' || type.k === 'map' ? holderIn(type) : undefined;
    const named = of?.k === 'record' ? of.named : undefined;
    if (arity === undefined || method === undefined || named === undefined) return [];
    return named.flatMap((text): Texts => {
      const param = this.objectNamed([text]);
      const isOfMany = param !== undefined && ['list', 'map'].includes(this.paramType(method, param - arity).k);
      return isOfMany && this.saidOfObject(param).length > 0 ? this.ofSeveral(text) : [];
    });
  }

  /** The parameter of the objects of a list that holds several (`withOthers`), of the one of the objects of any. */
  private ofSeveral(text: Text): Texts {
    const { arity = 0 } = this.context;
    return [
      text.map((piece): Text[number] => {
        if (piece.k !== 'hole') return piece;
        if (piece.param !== undefined) return { ...piece, param: piece.param + arity };
        return piece.arg === undefined ? piece : { ...piece, arg: piece.arg + arity };
      }),
    ];
  }

  /** What DML writes of records of each object that `texts` name. */
  private dmlOnNamed(texts: Texts, { op, mode }: Extract<Sink, { k: 'dml' }>, sink: Name): void {
    for (const text of texts) {
      // A call that gives a method the records reports what it writes.
      this.own(text, true);
      this.reading(text);
      const one = nameIn(text);
      if ('name' in one) {
        const object = one.name.text;
        const checked = this.context.replay === undefined ? this.checkedMode(object, sink.at) : undefined;
        this.running(mode ?? checked, () => {
          this.add(sink, 'writes', this.schema.object(object), 'dml', { object, op, raw: object, tier: 'probable' });
        });
      } else if (one.none !== true && this.saysOfObject(text)) this.objectNotKnown(sink, op);
    }
  }

  /**
   * DML on records of an object nothing says, such as a list of `SObject`. It is a path that ends at the object of
   * the records, as for an element of a flow that writes a record of an object nothing says (record 0074): no name
   * of it is followed, and it bears on an answer that holds an object.
   */
  private objectNotKnown(at: Name, op: string): void {
    this.warn(
      at,
      'PATH_NOT_FOLLOWED',
      `nothing says which object the records that "${op}" writes are of, so the write was not followed.`,
      { op, notFollowed: [], endsAt: 'object', origin: 'parser:apex' },
    );
  }

  // -------------------------------------------------------------- expressions

  /**
   * Works out what an expression is, and reports what it refers to. `access` says what happens to the field or the
   * variable the expression ends in: an assignment writes it. `step` says that a name follows, so that a name of
   * Salesforce is a relationship and not a field, and `followed` that a name or a call follows.
   */
  private ev(expr: Expr, access: Access = 'read', step = false, followed = step): Value {
    switch (expr.kind) {
      case 'name':
        return this.ownText(expr) ?? this.name(expr.name, access);
      case 'string':
        return { type: prim('string'), texts: [literalText(expr.at, expr.raw)] };
      case 'literal': {
        // A number, `true` or `false` is a text too where it is added to one, `true` and `false` in small letters as
        // Apex writes them, whatever the code writes. `null` is no text: it names nothing.
        const type = literalType(expr.text);
        const text = type === BOOLEAN ? expr.text.toLowerCase() : expr.text;
        return { type, texts: isNull(type) ? [] : [wordText(expr.at, text)] };
      }
      case 'class':
        // `Invoice__c.class` is a `Type`, and so is `List<Invoice__c>.class`.
        return this.ofClassLiteral(expr.type);
      case 'this':
        return this.context.cls.kind === 'trigger' ? VALUE : { type: { k: 'instance', cls: this.context.cls } };
      case 'super': {
        const base = this.superOf(this.context.cls);
        if (base !== undefined) return { type: { k: 'instance', cls: base } };
        // `super.run()` of a class whose code is not read refers to the class.
        const hidden = this.hiddenSuperOf(this.context.cls);
        return hidden === undefined ? VALUE : { type: { k: 'opaque', target: hidden } };
      }
      case 'dot': {
        const label = this.packagedLabel(expr);
        if (label !== undefined) return label;
        const named = this.namespaced(expr);
        if (named !== undefined) return named;
        const target = this.ev(expr.target, 'read', true);
        // `[SELECT Name FROM Account].Name` reads the field of the one record the query gives.
        const value = expr.target.kind === 'soql' && target.type.k === 'list' ? { type: target.type.of } : target;
        // `rule.Field_Name__c` of a variable that is never assigned again: a field of the one record it holds.
        return this.dot(value, expr.name, access, step, this.subjectOf(target, expr.target), expr.target, followed);
      }
      case 'call': {
        const value = this.invoke(expr);
        this.notFilled(expr);
        this.givesRecords(expr);
        this.givesHeld(expr);
        return value;
      }
      case 'new':
        return this.construct(expr);
      case 'collection': {
        // `new List<List<SObject>>{ account.Things__r }`: a value given to a list of lists is a list.
        const type = this.resolveType(expr.type, this.context.cls);
        const item = type.k === 'list' ? type.of : OTHER;
        const values = expr.elements.map((element) => this.given(this.ev(element), item));
        // `new String[3]` holds no text until the code gives it one by its place, which lets the array go.
        for (const size of expr.sizes ?? []) this.ev(size);
        const items = values.map((value, index) => {
          const element = expr.elements[index];
          return Resolver.isText(value) && element !== undefined ? this.textsOf(value, element) : undefined;
        });
        // A map of texts to lists the code writes out, whose keys it writes as literals (decision record 0217).
        const pairs = new Map<string, Texts>();
        const mapped: Value[] = [];
        const keysOf: Value[] = [];
        let written = true;
        for (const pair of expr.pairs) {
          const key = this.given(this.ev(pair.key), type.k === 'map' ? type.key : OTHER);
          const value = this.given(this.ev(pair.value), type.k === 'map' ? type.value : OTHER);
          mapped.push(value);
          keysOf.push(key);
          const [only, other] = key.texts ?? [];
          const text = only === undefined || other !== undefined ? undefined : known(only);
          if (text === undefined || value.list === undefined) written = false;
          else pairs.set(text, value.list);
        }
        if (isOfAnyObject(type)) {
          const given = type.k === 'map' ? expr.pairs.map((pair) => pair.value) : expr.elements;
          const objects = given.map((one, index) =>
            isNullLiteral(one)
              ? []
              : Resolver.objectsOf(type.k === 'map' ? (mapped[index] ?? VALUE) : (values[index] ?? VALUE)),
          );
          return { type: ofObjects(type, eitherText(objects)), declared: type };
        }
        if (type.k === 'map' && this.isMapOfTexts(type)) {
          const entries = expr.pairs.map(({ key, value }, index) => {
            const [name, held] = [keysOf[index] ?? VALUE, mapped[index] ?? VALUE];
            const at = Resolver.isText(name) ? this.textsOf(name, key) : NOT_KNOWN;
            return entryOf(at, this.entryText(held, value, type.value));
          });
          return { type, list: entries.reduce<Texts>((all, one) => appended(all, loosened(one)), [[]]) };
        }
        if (type.k === 'map') return written ? { type, pairs } : { type };
        if (type.k !== 'list') return { type };
        // Records of custom metadata: those that its items are (decision record 0259).
        if (values.length > 0 && this.holdsRecords(type)) {
          const all = values.map((value) => (isNull(value.type) ? value.type : this.refine(type.of, value.type)));
          return { type: { ...type, of: all.reduce((a, b) => this.eitherType(a, b)) } };
        }
        // As a list a member follows holds them (decision record 0180).
        let list: Texts = [[]];
        items.forEach((one, index) => {
          const kind = Resolver.holeOf(values[index]?.type ?? OTHER);
          list = appended(list, loosened(one ?? [holeText(undefined, kind)]));
        });
        return items.length > 0 ? { type, items, list } : { type, list };
      }
      case 'cast': {
        const declared = this.resolveType(expr.type, this.context.cls);
        const inner = this.ev(expr.expr);
        const refined = this.refine(declared, inner.type);
        const type =
          inner.objects !== undefined && isOfAnyObject(refined) ? ofObjects(refined, inner.objects) : refined;
        const stripped = inner.stripped === undefined ? {} : { stripped: inner.stripped };
        const ofId = type.k === 'prim' && inner.objects !== undefined ? { objects: inner.objects } : {};
        return inner.texts === undefined
          ? { type, declared, ...ofId, ...stripped }
          : { type, declared, ...ofId, texts: inner.texts, ...stripped };
      }
      case 'assign': {
        const given = this.ev(expr.right);
        const left = this.ev(expr.left, expr.op === '=' ? 'write' : 'both');
        const root = expr.left.kind === 'name' || expr.left.kind === 'index' ? rootOf(expr.left) : undefined;
        const holds = root === undefined ? undefined : this.lookup(root);
        // A variable of a class keeps the answer of a condition (decision record 0264).
        const isKept = isBoolean(left.type) && (left.held?.text === true || holds?.ofClass !== undefined);
        const answer = isKept && expr.op === '=' ? this.answerOf(expr.right) : undefined;
        const right = answer === undefined ? given : { ...given, texts: answer };
        if (holds !== undefined) this.holdsToo(holds, Resolver.objectsOf(this.given(right, left.type)));
        this.gives(expr.left);
        const texts = this.assignText(expr, left, right);
        if (expr.op !== '=') {
          if (left.held?.text === true) {
            this.putNotKnown(left.held, anchor(expr.left));
            if (left.reached !== undefined) this.holdsNow(left.reached, left.held, undefined);
          }
          return texts === undefined ? right : { type: prim('string'), texts };
        }
        // What an assignment gives is the list the variable now holds, which a second name would share: what is done with
        // it by one name is not seen by the other (decision records 0180 and 0230).
        const own = expr.left.kind === 'name' && right.texts !== undefined && texts !== undefined;
        const value = this.given(own ? { ...right, texts } : right, left.type);
        if (left.held !== undefined) {
          this.giveHeld(left.held, value, anchor(expr.left), left.reached);
          if (left.reached !== undefined) this.holdsNow(left.reached, left.held, value.texts);
        }
        this.keepsNow(expr.left, left, right);
        this.givesHeld(expr);
        const { list, pairs, ...rest } = value;
        const made = list === undefined && pairs === undefined ? value : rest;
        return { ...made, type: Resolver.unnamed(made.type) };
      }
      case 'binary': {
        // `&&` and `||` are read as a condition is, which says where the right side runs.
        if (expr.op.trim() === '&&' || expr.op.trim() === '||') {
          this.condition(expr);
          return { type: BOOLEAN };
        }
        const left = this.ev(expr.left);
        // What stands after `??` runs or does not.
        const right =
          expr.op.trim() === '??'
            ? this.eitherArm(NOTHING_RUNS, () => this.ev(expr.right), [expr.right])[1]
            : this.ev(expr.right);
        if (expr.op === '??') return this.either(left, right, { a: expr.left, b: expr.right });
        const type = Resolver.operation(expr.op, left.type, right.type);
        // A field of custom metadata that only its records say is a text (decision record 0224) is a text or an id:
        // `+` with it gives a text, as `+` with a text does.
        const text = left.byRecords === true || right.byRecords === true ? prim('string') : type;
        // `'SELECT ' + fields + ' FROM Invoice__c'` puts texts together.
        if (expr.op.trim() !== '+' || text.k !== 'prim' || text.name !== 'string') return { type };
        const textsOf = (value: Value, of: Expr): Texts =>
          of.kind === 'binary' && value.texts?.length === 0 ? [] : this.joinable(value, of);
        return { type: text, texts: plus(textsOf(left, expr.left), textsOf(right, expr.right)) };
      }
      case 'unary': {
        const steps = expr.op.includes('++') || expr.op.includes('--');
        const operand = this.ev(expr.operand, steps ? 'both' : 'read');
        // `-1` and `count++` are numbers that the code works out: no text the code shows. `+` changes nothing.
        if (steps && expr.operand.kind === 'name') {
          const local = this.lookup(foldName(expr.operand.name.text));
          if (local !== undefined) this.context.texts.set(local, undefined);
        }
        if (steps) this.gives(expr.operand);
        const op = expr.op.trim();
        return op === '!' ? { type: BOOLEAN } : op === '+' ? operand : { type: operand.type };
      }
      case 'ternary': {
        const { yes, no } = this.condition(expr.cond);
        const [holds, not] = [this.narrowed(expr.cond, true), this.narrowed(expr.cond, false)];
        const [a, b] = waysOf(expr);
        const [then, otherwise] = this.eitherArm(
          () => this.narrowedTo(holds, () => this.underWay(yes, () => this.ev(a))),
          () => this.narrowedTo(not, () => this.underWay(no, () => this.ev(b))),
          [a, b],
          [yes, no],
        );
        return this.either(then, otherwise, { a, b }, [yes, no]);
      }
      case 'index': {
        const target = this.asList(this.ev(expr.target));
        return this.recordAt(
          this.itemOf(target, this.ev(expr.index), expr.target, expr.index),
          expr.target,
          expr.index,
        );
      }
      case 'instanceof':
        this.ev(expr.expr);
        return VALUE;
      case 'soql':
        return { type: this.naming('soql', () => this.soql(expr.query)) };
      case 'sosl':
        return { type: this.naming('sosl', () => this.sosl(expr.search)) };
      case 'unknown':
        for (const part of expr.parts) this.ev(part);
        return VALUE;
    }
  }

  /**
   * The text of a variable where an assignment in a loop makes a text of it again, as `text = text + part` does: what it
   * held before the loop or was given in it, for which `OWN` stands where the assignment is one of the variable (`added`,
   * decision record 0232).
   */
  private ownText(expr: Extract<Expr, { kind: 'name' }>): Value | undefined {
    const name = foldName(expr.name.text);
    const local = this.context.building === undefined ? undefined : this.lookup(name);
    if (local?.type.k !== 'prim' || local.type.name !== 'string') return undefined;
    const plain = this.loopsOf(name, local)
      .find((loop) => loop.own.has(expr))
      ?.own.get(expr);
    const texts = this.context.texts.get(local);
    if (plain === undefined || texts === undefined) return undefined;
    return { ...local, texts: plain ? [OWN] : texts };
  }

  /**
   * A variable that holds a record of custom metadata, as one of the records that lead to the statement that is read: a
   * condition of the code can say which (`saidOfRecord`, decision record 0255).
   */
  private recordHere(local: Local): Value {
    const names = this.namesHere(local);
    if (names === undefined || local.type.k !== 'record') return local;
    return { ...local, type: { ...local.type, ...Resolver.leading(names) } };
  }

  /** The records that lead to the statement that is read. Where none does, it is one that the snapshot does not hold. */
  private static leading(names: readonly (string | null)[]): Pick<RecordType, 'names' | 'isOfNone'> {
    return names.length === 0 ? { names: [null], isOfNone: true } : { names };
  }

  /** The names of the records with which a variable leads here, or `undefined` where no condition says which. */
  private namesHere({ type, subject }: Local): readonly (string | null)[] | undefined {
    const conditions = (this.context.under ?? []).filter((one) => one.record === true && one.param === subject);
    if (type.k !== 'record' || type.object === undefined || subject === undefined || conditions.length === 0)
      return undefined;
    const names = type.names ?? this.schema.recordNames(type.object);
    const here = names.filter((name) => name === null || canHold([...conditions, isRecord(subject, name)]));
    return here.length === names.length ? undefined : here;
  }

  /** A list of records of custom metadata that is followed, with the records it can hold where it is read. */
  private recordsIn(local: Local, object: string, list: Texts): Value {
    const items = madeWhere(itemsOf(list), this.context.under ?? []);
    const names = items.map(known);
    const isKnown = names.every((name) => name !== undefined);
    // What a query asks for, its call says: a record goes with the call that names it (decision record 0259).
    const from = new Map<string, (readonly Condition[])[]>();
    items.forEach((item, index) => {
      const name = foldName(names[index] ?? '');
      const conditions = conditionsOf(item).filter((one) => one.record !== true || isOfOneObject(one));
      from.set(name, [...(from.get(name) ?? []), conditions]);
    });
    const asks = isKnown && [...from.values()].some((ways) => ways.every((one) => one.length > 0));
    const one = isKnown ? { ...Resolver.leading([...new Set(names)]), ...(asks ? { from } : {}) } : {};
    return { ...local, type: { ...local.type, k: 'list', of: { k: 'record', object, ...one } } };
  }

  /**
   * The list of the records of the custom metadata type `object` that a value gives, by their names: those a query
   * chose, each under what it asks for. `undefined` where it can be any, or one that the code makes.
   */
  private listOfRecords(object: string, { type, list }: Value): Texts | undefined {
    if (list !== undefined) return list;
    if (isNull(type)) return [[]];
    const of = type.k === 'list' ? type.of : undefined;
    if (of?.k !== 'record' || of.object === undefined || foldName(of.object) !== foldName(object)) return undefined;
    if (of.isOfNone === true) return [[]];
    if (of.names?.every((name) => name !== null) !== true) return undefined;
    return [listOf(this.recordsAsTexts(of, undefined))];
  }

  /** The names of the records that an item of such a list can be, each under the condition that it is that record. */
  private recordsAsTexts(type: Type, subject: number | undefined): Texts {
    if (type.k !== 'record' || type.object === undefined) return NOT_KNOWN;
    if (type.isOfNone === true) return OF_NO_RECORD;
    const ofCalls = Resolver.leftOfRecords(type);
    if (type.ofHeld?.isAll === true) return ofCalls;
    const own = (type.names ?? this.schema.recordNames(type.object)).flatMap((name): Texts =>
      name === null
        ? NOT_KNOWN
        : this.waysOf(type, [name], subject).flatMap((conditions) =>
            under([[{ k: 'chars', text: name, at: undefined, held: true }]], conditions),
          ),
    );
    return [...own, ...ofCalls];
  }

  /**
   * The conditions under which a value is one of some records of a custom metadata type, in each way it can be: that the
   * variable `subject` holds one, that a query of the method gives one (`askedOf`), and what the record hangs on
   * (`RecordType.from`).
   */
  private waysOf(
    record: RecordType,
    records: readonly string[],
    subject: number | undefined,
  ): (readonly Condition[])[] {
    const askedOf = this.askedOf(record);
    const { ofHeld } = record;
    const isOne = (names: readonly string[]): readonly Condition[] => [
      ...(subject === undefined
        ? []
        : [{ param: subject, record: true as const, is: true, values: names, folded: true }]),
      ...(ofHeld === undefined || ofHeld.variable !== undefined ? [] : [holdsOneOf(ofHeld.number, names)]),
      ...askedOf(names),
    ];
    const { from } = record;
    if (from === undefined || records.length === 0) return records.length === 0 ? [[]] : [isOne(records)];
    return records.flatMap((name) =>
      (from.get(foldName(name)) ?? [[]]).map((conditions) => [...isOne([name]), ...conditions]),
    );
  }

  private name(name: Name, access: Access): Value {
    const folded = foldName(name.text);
    const local = this.lookup(folded);
    if (local !== undefined) {
      const texts = this.held(local);
      if (local.ofClass !== undefined) return this.ownOf(local, local.ofClass, texts, name, access);
      if (local.holdsObject !== undefined) {
        const object = Resolver.objectIn(this.context.texts.get(local.holdsObject));
        return object === undefined || object.made === ''
          ? this.recordHere(local)
          : { ...this.recordHere(local), object };
      }
      if (texts === undefined) return this.recordHere(local);
      if (local.ofRecords !== undefined) return { ...this.recordsIn(local, local.ofRecords, texts), list: texts };
      // The texts of a list that is followed are its items (decision record 0180).
      return local.followed === true ? { ...local, list: texts } : { ...local, texts };
    }
    const { cls } = this.context;
    const member = this.findVar(cls, folded);
    if (member !== undefined) return this.member(member, name, access);
    const found = this.findClass([name.text], cls);
    if (isOpaque(found)) return { type: { k: 'opaque', target: found.opaque } };
    if (found !== undefined) return { type: { k: 'static', cls: found } };
    if (this.schema.isObject(name.text)) return { type: { k: 'object', name } };
    if (NAMESPACES.has(folded)) return { type: { k: 'ns', name: folded as Namespace } };
    return VALUE;
  }

  /**
   * `ns.Name`, as code names a class of a managed package: `ns` stands for nothing in the code, and the snapshot has
   * the class `ns__Name`.
   */
  private namespaced(expr: Extract<Expr, { kind: 'dot' }>): Value | undefined {
    if (expr.target.kind !== 'name') return undefined;
    const first = expr.target.name.text;
    const standsFor = this.standsForCode(first) || NAMESPACES.has(foldName(first));
    const found = standsFor ? undefined : this.findClass([first, expr.name.text], this.context.cls);
    if (found === undefined) return undefined;
    return isOpaque(found) ? { type: { k: 'opaque', target: found.opaque } } : { type: { k: 'static', cls: found } };
  }

  /** Whether a name alone is a local, a parameter, a member, a class or an object, which Apex finds before a namespace. */
  private standsForCode(name: string): boolean {
    const folded = foldName(name);
    const { cls } = this.context;
    return (
      this.lookup(folded) !== undefined ||
      this.findVar(cls, folded) !== undefined ||
      this.findClass([name], cls) !== undefined ||
      this.schema.isObject(name)
    );
  }

  /** The namespace of Salesforce that a name, or `System.` and a name, stands for, where no name of the code hides it. */
  private namespaceOf(expr: Expr): Namespace | undefined {
    if (expr.kind === 'name') {
      const folded = foldName(expr.name.text);
      return NAMESPACES.has(folded) && !this.standsForCode(expr.name.text) ? (folded as Namespace) : undefined;
    }
    if (expr.kind !== 'dot' || this.namespaceOf(expr.target) !== 'system') return undefined;
    const folded = foldName(expr.name.text);
    return NAMESPACES.has(folded) ? (folded as Namespace) : undefined;
  }

  /**
   * `Label.ns.Name` and `System.Label.ns.Name`, as code names a custom label of a managed package: the label `ns__Name`.
   * A label is a text, which has no field, so a name after the name of a label is the label in a package.
   */
  private packagedLabel(expr: Extract<Expr, { kind: 'dot' }>): Value | undefined {
    const { target } = expr;
    if (target.kind !== 'dot' || this.namespaceOf(target.target) !== 'label') return undefined;
    const prefix = target.name.text;
    const name = expr.name.text;
    // `c` is the namespace of the org itself, as in `$Label.c.Name` of a Lightning component.
    const fullName = foldName(prefix) === 'c' ? name : `${prefix}__${name}`;
    this.add({ text: fullName, at: target.name.at }, 'references', this.schema.label(fullName), 'token', {
      raw: `${prefix}.${name}`,
    });
    return { type: prim('string') };
  }

  /** A variable or a property of a class, read or written at `name`. A constant has the type of its value. */
  private member(member: VarInfo, name: Name, access: Access, through?: ObjectReached): Value {
    const value = this.valueOf(member, name, access);
    const isObject = value.type.k === 'instance' && value.object === undefined;
    // The object that the member gave the variable, or the one that the code makes for it at one place.
    const kept = isObject && through === undefined ? this.keptNow(member) : undefined;
    const made = isObject && kept === undefined ? this.madeOnce(member) : undefined;
    const object = kept ?? (made === undefined ? undefined : { of: this.numbered(), made });
    const read = object === undefined ? value : { ...value, object };
    const known: Value = isObject && through === undefined ? { ...read, kept: member } : read;
    const held = known.list === undefined ? this.heldVar(member) : undefined;
    if (held === undefined) return known;
    const reached: Value = through === undefined ? known : { ...known, reached: through };
    if (held.text === true) {
      const now = this.heldNow(through, held);
      const texts = now === undefined ? this.heldText(held, name.at, through) : placed(now, name.at);
      if (texts === undefined) return { ...reached, held };
      if (held.objects !== true) return { ...reached, held, texts };
      const declared = this.resolveType(member.type, member.owner);
      if (this.holdsRecords(declared)) {
        const isEmpty = texts.every(isGivenByNone) || (Resolver.ofMetadata(declared) && this.isLeftEmpty(member));
        if (isEmpty) return { ...reached, held };
        const one = declared.k === 'record' ? { subject: this.recordOf(held, through) } : {};
        return { ...reached, type: this.ofRecordsHeld(declared, texts), declared, held, ...one };
      }
      return { ...reached, type: Resolver.ofObjectsHeld(declared, texts), declared, held };
    }
    const list = held.map ? undefined : this.heldLists(held.id, undefined, () => undefined, undefined, through);
    return { ...reached, held, ...(list === undefined || list === null ? {} : { list }) };
  }

  /** The value of a variable or a property of a class, by itself: that of a constant is followed. */
  private valueOf(member: VarInfo, name: Name, access: Access): Value {
    this.addMember(name, member, access);
    const declared = this.resolveType(member.type, member.owner);
    const gives = declared.k === 'map' ? this.keptByName(member) : undefined;
    if (gives !== undefined) return { type: { k: 'describes', gives }, declared };
    if (!member.constant || member.init === undefined) {
      if (Resolver.ofMetadata(declared) && this.isLeftEmpty(member)) return { type: Resolver.withoutRecords(declared) };
      return { type: declared };
    }
    if (member.value === undefined) {
      member.value = 'working';
      const outer = this.ctx;
      this.ctx = {
        from: member.key,
        unit: member.owner.unit,
        cls: member.owner,
        assigned: new Map(),
        quiet: true,
        returns: declared,
        scope: { vars: new Map(), parent: undefined },
        texts: new Map(),
        filled: new Set(),
        cut: new Set(),
      };
      try {
        const value = this.ev(member.init);
        // A list or a map that a constant holds can be given other records by any code (decision record 0223).
        const type = Resolver.unnamed(this.refine(declared, value.type));
        // So can a list of records of any object that the constant makes (decision record 0257).
        const made = member.init.kind === 'new' || member.init.kind === 'collection';
        member.value =
          isOfAnyObject(declared) && (made || (holderIn(type)?.k === 'record' && Resolver.isNamed(type)))
            ? declared
            : type;
        member.texts = value.texts ?? null;
        member.list = value.list ?? null;
      } finally {
        this.ctx = outer;
      }
    }
    // A constant that is set from itself has no value that can be followed.
    if (member.value === 'working') return { type: declared };
    // The names in the text of a constant stand where the constant is used.
    const texts = member.texts === null || member.texts === undefined ? undefined : usedAt(member.texts, name.at);
    const list = this.listOf(member, declared, foldName(name.text));
    return {
      type: member.value,
      declared,
      ...(texts === undefined ? {} : { texts }),
      ...(list === undefined ? {} : { list }),
    };
  }

  /**
   * The items of a constant list or set of texts, where the resolver follows them (decision record 0180): where no
   * code of the snapshot uses a list of its name in a way that can change its items or hand it on. They stand where the
   * text that `String.join` makes of them enters another text, as the characters of a constant stand where it is used.
   */
  private listOf(member: VarInfo, declared: Type, folded: string): Texts | undefined {
    const { list } = member;
    if (list === null || list === undefined || declared.k !== 'list' || !Resolver.holdsTexts(declared.of)) {
      return undefined;
    }
    if (this.listsLetGo === undefined) {
      const bodies = [...this.members.values()].flatMap((one) => bodiesOf(one.part.syntax));
      this.listsLetGo = listsLetGo(bodies, false);
    }
    return this.listsLetGo.has(folded) ? undefined : loosened(list, true);
  }

  /**
   * What `target.name` gives. `written` is the code of the target, where it has one, and `followed` says that a name or
   * a call follows.
   */
  private dot(
    target: Value,
    name: Name,
    access: Access,
    step: boolean,
    subject?: number,
    written?: Expr,
    followed = false,
  ): Value {
    const folded = foldName(name.text);
    const { type } = target;
    switch (type.k) {
      case 'record':
        if (folded === 'id' && (type.object !== undefined || type.named !== undefined)) {
          return { type: prim('id'), objects: namesOfObject(type) };
        }
        if (type.or !== undefined && folded !== 'id') {
          return Resolver.waysToRead(type)
            .filter((one) => one.k === 'beyond' || !this.isOfAnother(one, name))
            .map((one) => this.dot({ ...target, type: one }, name, access, step, subject, written, followed))
            .reduce((x, y) => ({ ...x, type: this.eitherEnd(x.type, y.type) }));
        }
        if (Resolver.isNameOfItsObject(type, name)) return { type: prim('string') };
        if (type.object !== undefined) {
          const value = this.field(type.object, name, access, step, type.guessed);
          return this.lookedUp(type, name, value, subject) ?? this.heldIn(type, name, value, subject);
        }
        // `rule.Object__r.QualifiedApiName`: the name of the object that a record of custom metadata looks up.
        if (type.from !== undefined && NAMES_OF_DEFINITIONS.has(folded))
          return this.heldIn({ ...type, object: 'EntityDefinition' }, name, { type: prim('string') });
        // `task.What.Name`: the relationship can lead to records of several objects, or to one not known here.
        if (type.through !== undefined && folded !== 'id')
          return type.among === undefined
            ? { type: this.notFollowed(type.through, [name.text], name.at) }
            : this.ofEachEnd(type, type.through, type.among, name, access, step);
        return folded === 'id' ? { type: prim('id') } : VALUE;
      case 'beyond':
        // `task.What.Owner.Name`: every name after the relationship is one that was not followed.
        if (type.names.length >= MOST_NAMES_SHOWN) return { type };
        return { type: this.notFollowed(type.through, [...type.names, name.text], name.at) };
      case 'instance':
      case 'static': {
        const inner = type.k === 'static' ? type.cls.inner.get(folded) : undefined;
        if (inner !== undefined) return { type: { k: 'static', cls: inner } };
        // `Mode.FAST`: a value of an enum.
        if (type.k === 'static' && type.cls.kind === 'enum' && type.cls.values.has(folded)) {
          this.addEnum(name, type.cls);
          return { type: { k: 'instance', cls: type.cls } };
        }
        const member = this.findVar(type.cls, folded, false);
        if (member !== undefined) {
          const isOfThis = type.k === 'static' || written?.kind === 'this' || Resolver.isStatic(member);
          return this.member(member, name, access, isOfThis ? undefined : this.throughOf(target, subject));
        }
        // A class of the snapshot that declares no variable or property of the name that code names by the class does
        // not compile with the code, as when the class changed after the code was saved. The code reads or writes the
        // class, as it does a class whose code is not read (decision records 0136 and 0200), unless the class is the
        // one the code is of or one around it, the code cannot name it so, or the name of the class can stand for
        // what Apex reads first. Where a name or a call follows, Apex reads the name of the class as a namespace, as
        // `kiln.Tinder.flare` of an org that holds a class `kiln`. A value of the class is left as it is.
        if (type.k === 'static' && !followed && this.namesStale(written, type.cls)) {
          this.addOpaque(name, { ...Resolver.targetOf(type.cls), resolution: 'resolved' }, access);
        }
        return VALUE;
      }
      case 'opaque':
        // `Handler.bypass = true` of a class whose code is not read: what it holds is not known, so the code reads
        // or writes the class, as a value of an enum reads its enum (decision record 0136).
        this.addOpaque(name, type.target, access);
        return VALUE;
      case 'object': {
        // A token: `Invoice__c.SObjectType` names the object, and `Invoice__c.Amount__c` the object and the field.
        // `Invoice__c.fields.Amount__c` names the field as `Schema.SObjectType.Invoice__c.fields.Amount__c` does.
        const object = type.name.text;
        this.add(type.name, 'references', this.schema.object(object), 'token');
        if (folded === 'sobjecttype') return { type: { k: 'objectToken', object } };
        if (folded === 'fields') return { type: { k: 'fields', object } };
        if (folded === 'id' || /__p?r$/i.test(name.text)) return VALUE;
        return this.fieldToken(object, name, false);
      }
      case 'ns':
        return this.inNamespace(type.name, name);
      case 'describe':
      case 'objectToken':
        // `Invoice__c.SObjectType.getDescribe().fields.Amount__c` names the field as `Schema.SObjectType.Invoice__c.fields` does.
        if (folded === 'fieldsets') return { type: { k: 'fieldSets', object: type.object } };
        return folded === 'fields' ? { type: { k: 'fields', object: type.object, ...byName(type) } } : VALUE;
      case 'fieldSets':
        // `Schema.SObjectType.Invoice__c.fieldSets.Invoice_Summary` names the field set.
        if (type.object === undefined) this.fieldSetNotKnown(name);
        else this.fieldSetOf(type.object, name, 'token');
        return VALUE;
      case 'fields':
        if (type.object === undefined) return { type: { k: 'fieldToken', object: undefined, field: name.text } };
        if (folded === 'id') return { type: { k: 'fieldToken', object: type.object, field: name.text } };
        return this.fieldToken(type.object, name);
      case 'fieldToken': {
        // `Invoice__Share.RowCause.Approver__c` is the sharing reason `Approver__c` of `Invoice__c`, which Salesforce
        // checks when it saves the code. A reason of Salesforce, such as `Manual`, is no component (decision record
        // 0183).
        const { object, field } = type;
        if (object === undefined || field === undefined || foldName(field) !== 'rowcause') return VALUE;
        if (!SHARE.test(object)) return VALUE;
        if (!/__c$/i.test(name.text)) return VALUE;
        const reason = `${object.replace(SHARE, '__c')}.${name.text}`;
        this.add(name, 'references', this.schema.component('SharingReason', reason), 'token');
        return VALUE;
      }
      default:
        return VALUE;
    }
  }

  /** The token of a field, or its describe where `described` says which, which refers to the field. */
  private fieldToken(object: string, name: Name, described?: boolean, via = 'token'): Value {
    const checked = this.schema.field(object, name.text);
    const made = this.add(name, 'references', checked, via, { object });
    this.notDescribed(name, checked, object);
    const type: Type = {
      k: 'fieldToken',
      object,
      field: name.text,
      ...(described === undefined ? {} : { described }),
      ...(via === 'text' ? { text: name } : {}),
    };
    return { type, made: made === undefined ? [] : [made] };
  }

  private inNamespace(namespace: Namespace, name: Name): Value {
    const folded = foldName(name.text);
    if (namespace === 'schema') {
      if (folded === 'sobjecttype') return { type: { k: 'ns', name: 'sobjecttype' } };
      return this.schema.isObject(name.text) ? { type: { k: 'object', name } } : VALUE;
    }
    if (namespace === 'sobjecttype') {
      // `Schema.SObjectType.Invoice__c` is the describe of the object.
      if (!this.schema.isObject(name.text)) return VALUE;
      this.add(name, 'references', this.schema.object(name.text), 'token');
      return { type: { k: 'describe', object: name.text } };
    }
    // `Label.Overdue_Notice` is the text of the custom label, and refers to it.
    if (namespace === 'label') {
      this.add(name, 'references', this.schema.label(name.text), 'token');
      return { type: prim('string') };
    }
    // `Page.InvoiceDetail` is a `PageReference` to the Visualforce page, and refers to it.
    if (namespace === 'page') {
      this.add(name, 'references', this.schema.page(name.text), 'token');
      return { type: { k: 'named', name: 'PageReference' } };
    }
    // `System.Label.Name` and `System.Database.insert(...)`.
    if (namespace === 'system')
      return NAMESPACES.has(folded) ? { type: { k: 'ns', name: folded as Namespace } } : VALUE;
    if (namespace === 'trigger') {
      const record: Type = { k: 'record', object: this.context.unit.object };
      if (folded === 'new' || folded === 'old') return { type: { k: 'list', of: record } };
      if (folded === 'newmap' || folded === 'oldmap') return { type: { k: 'map', key: OTHER, value: record } };
    }
    return VALUE;
  }

  /**
   * `Owner.Type` is the name of the object of the record, `User` or `Queue`, and no field of it (decision record 0260).
   */
  private static isNameOfItsObject({ among, typed, beyond }: RecordType, name: Name): boolean {
    return among !== undefined && typed === undefined && beyond === undefined && foldName(name.text) === 'type';
  }

  /** What a record can be: itself, and what else (`or`). */
  private static recordsOf({ or, ...itself }: RecordType): readonly [RecordType, ...RecordWay[]] {
    return [itself, ...(or ?? []).flatMap((one) => (one.k === 'record' || one.k === 'beyond' ? [one] : []))];
  }

  /** What a record can be, each with the others `beside` it, to read a name of each. */
  private static waysToRead(record: RecordType): readonly RecordWay[] {
    const ways = Resolver.recordsOf(record);
    if (ways.length === 1) return ways;
    return ways.map((one) => (one.k === 'record' ? { ...one, beside: ways.filter((other) => other !== one) } : one));
  }

  /**
   * Whether a name is one of another of the records that this one can be, and surely none of this one, as `Rating` of
   * `isRed ? one.Owner : account`: a reference or a warning of this one would be wrong (decision record 0260).
   */
  private isOfAnother({ beside, ...record }: RecordType, name: Name): boolean {
    const canHave = (one: RecordWay): boolean | undefined => {
      if (one.k === 'beyond' || one.named !== undefined) return undefined;
      const objects = one.object === undefined ? one.among : [one.object];
      if (objects === undefined) return undefined;
      const { has, unseen } = this.schema.having(objects, name.text);
      if (has.length > 0 || unseen || objects.length > MOST_AMONG) return true;
      // The name of a child relationship, as `getSObjects('Contacts')` asks for, is no field.
      return objects.some((object) => this.schema.child(object, name.text) !== null);
    };
    return beside !== undefined && canHave(record) === false && beside.some((one) => canHave(one) === true);
  }

  /** What a name after each of two records gives, of which one can be behind a name that was not followed. */
  private eitherEnd(a: Type, b: Type): Type {
    const [record, other] = a.k === 'record' ? [a, b] : [b, a];
    if (record.k !== 'record' || other.k !== 'beyond') return this.eitherType(a, b);
    return { ...record, or: [...(record.or ?? []), other] };
  }

  /**
   * A record that is one of two, where a relationship to several objects gives one of them, as `isRed ? one.Owner :
   * two` (decision record 0260). It is what it was without that rule, and the other beside it. Where nothing is known of
   * one of the two, the name after it leaves the warning, beside the fields of the other.
   */
  private eitherRecord(
    a: RecordType,
    b: RecordType,
    conditions: readonly [readonly Condition[], readonly Condition[]],
  ): Type {
    if (a.object === b.object && a.isOfNone === true) return b;
    if (a.object === b.object && b.isOfNone === true) return a;
    const [one, ...more] = Resolver.recordsOf(a);
    const [other, ...others] = Resolver.recordsOf(b);
    const isSeveral = ({ among, object }: RecordType): boolean => among !== undefined && object === undefined;
    // What the record is without the objects of the relationship: of no known object, behind it.
    const bare = (record: RecordType): RecordType => {
      const { through, guessed } = record;
      return isSeveral(record)
        ? {
            ...{ k: 'record', object: undefined, ...byText(record) },
            ...(through === undefined ? {} : { through }),
            ...(guessed === undefined ? {} : { guessed }),
          }
        : record;
    };
    const type = this.eitherOf(bare(one), bare(other), conditions);
    if (type.k !== 'record') return type;
    const isKnown = (record: RecordType): boolean =>
      isSeveral(record) || record.object !== undefined || record.named !== undefined;
    // Where the objects of both are known, the first is read as they say, and leaves no warning.
    const isFirst = type.object === undefined && type.named === undefined && isKnown(one) && isKnown(other);
    const itself = isFirst ? one : type;
    const same = (x: RecordWay, y: RecordWay): boolean => {
      if (x.through?.name.text !== y.through?.name.text) return false;
      if (x.k === 'beyond' || y.k === 'beyond') return x.k === y.k && String(x.names) === String(y.names);
      if (x.object !== y.object || x.named !== y.named || String(x.among) !== String(y.among)) return false;
      return String(x.beyond?.names) === String(y.beyond?.names);
    };
    // One that is of a known object is in the type already, unless the first is one of several.
    const beside = [one, other].filter((record) => isSeveral(record) || (isFirst && isKnown(record)));
    const or: RecordWay[] = [];
    for (const record of [...beside, ...more, ...others])
      if (![itself, ...or].some((x) => same(x, record))) or.push(record);
    return or.length === 0 ? itself : { ...itself, or };
  }

  /**
   * A name after a record that a relationship to several objects leads to, as `Name` of `Owner.Name`: the field, or the
   * relationship, of each of them that has it (decision record 0260). It is `possible`, since the record is of one of
   * them, and `probable` where only one has it. Where none has it, one can have it unseen or the relationship can lead
   * to nearly any object, as `What` of a task, the warning says that it was not followed, and the names after it join it.
   */
  private ofEachEnd(
    type: RecordType,
    through: Through,
    among: readonly string[],
    name: Name,
    access: Access,
    step: boolean,
  ): Value {
    const isType = foldName(name.text) === 'type';
    const { has, unseen } =
      among.length > MOST_AMONG
        ? { has: [], unseen: true }
        : this.schema.having(isType ? (type.typed ?? []) : among, name.text);
    // The others give the name of their object, and those that lack a field `Type` do too.
    if (isType && type.beyond === undefined && has.length === 0 && !unseen) return { type: prim('string') };
    const first: Through = among.length > MOST_AMONG ? through : { ...through, isKnown: true };
    const before = type.beyond ?? (has.length === 0 || unseen ? { through: first, names: [] } : undefined);
    const names = [...(before?.names ?? []), name.text];
    if (before !== undefined && names.length <= MOST_NAMES_SHOWN) this.notFollowed(before.through, names, name.at);
    const beyond =
      before === undefined ? undefined : { through: before.through, names: names.slice(0, MOST_NAMES_SHOWN) };
    if (beyond !== undefined && has.length === 0) return { type: { k: 'beyond', ...beyond } };
    const most = has.length > 1 || unseen || type.guessed === 'possible' ? 'possible' : 'probable';
    const types = has.map((object) => this.field(object, name, access, step, most).type);
    const records = types.flatMap((one) => (one.k === 'record' ? [one] : []));
    const ends = records.flatMap((one) => (one.object === undefined ? (one.among ?? []) : [one.object]));
    const objects = [...new Map(ends.map((one) => [foldName(one), one])).values()];
    if (records.length === 0) return { type: types[0] ?? OTHER };
    const typed = records.flatMap((one) =>
      one.object !== undefined && one.among === undefined ? [one.object] : (one.typed ?? []),
    );
    // A relationship of one of them can lead to an object that is not known: the next name is not followed there.
    const open = records.find((one) => one.object === undefined && one.among === undefined)?.through;
    const left = beyond ?? (open === undefined ? undefined : { through: open, names: [] });
    return {
      type: {
        ...{ k: 'record', object: undefined, guessed: most, among: objects },
        through: { name, object: has[0] ?? through.object, ...(through.ofText === true ? { ofText: true } : {}) },
        ...(typed.length === 0 ? {} : { typed }),
        ...(left === undefined ? {} : { beyond: left }),
      },
    };
  }

  /**
   * A name after a record of a known object: a child relationship, a relationship or a field. `guessed` where the
   * record can be of another object (`ofEachEnd`, and the short lists for a relationship to several objects): what is
   * read of it is of that tier at most, and so is what is reached through it.
   */
  private field(object: string, name: Name, access: Access, step: boolean, guessed?: 'probable' | 'possible'): Value {
    const folded = foldName(name.text);
    // The field `Id` cannot be changed or deleted: nothing refers to it in a way that matters.
    if (folded === 'id') return { type: prim('id') };
    const most: { readonly tier?: ConfidenceTier } = guessed === undefined ? {} : { tier: guessed };
    const child = this.schema.child(object, name.text);
    if (child !== null) {
      this.add(name, 'references', child.field, this.named, { object: child.object, ...most });
      this.notDescribed(name, child.field, child.object);
      return {
        type: { k: 'list', of: { k: 'record', object: child.object, ...(guessed === undefined ? {} : { guessed }) } },
      };
    }
    const report = (checked: Checked, tier: ConfidenceTier | undefined = most.tier): string[] => {
      const made: string[] = [];
      const more = { object, ...(tier === undefined ? {} : { tier }) };
      if (access !== 'write') made.push(this.add(name, 'reads', checked, this.named, more) ?? '');
      if (access !== 'read') made.push(this.add(name, 'writes', checked, this.named, more) ?? '');
      this.notDescribed(name, checked, object);
      return made.filter((id) => id !== '');
    };
    const custom = /__p?r$/i.test(name.text);
    if (
      custom ||
      (!folded.includes('__') &&
        !/[a-z0-9]id$/i.test(name.text) &&
        (step || this.schema.isRelationship(object, name.text)))
    ) {
      const relationship = this.schema.relationship(object, name.text);
      const { field, leadsTo, among } = relationship;
      // Whether Salesforce takes `Folder.Type` for the name of the object too was not verified, and a folder has a field
      // of that name.
      const ofFolder = folded === 'folder' && among?.some((one) => foldName(one) === 'folder') === true;
      const several = among === undefined ? {} : { among, ...(ofFolder ? { typed: ['Folder'] } : {}) };
      // A name of a relationship that nothing defines is taken for the lookup it would be, as `probable`.
      const unknown = custom && !field.known && !field.notDescribed;
      const made = report(field, unknown ? (guessed ?? 'probable') : most.tier);
      if (unknown) {
        const behind = `${name.text.slice(0, -1)}c`;
        this.warn(
          name,
          'RELATIONSHIP_GUESSED',
          `no file of the snapshot defines the relationship "${cut(name.text, 80)}" of "${cut(object, 80)}", so it is taken for the lookup field "${cut(behind, 80)}" and recorded as probable. It can be a child relationship.`,
          { relationship: name.text, object, field: behind },
        );
      }
      const record: Type =
        leadsTo === null
          ? {
              k: 'record',
              object: undefined,
              through: { name, object, ...(this.named === 'text' ? { ofText: true } : {}) },
              ...(guessed === undefined ? {} : { guessed }),
              ...several,
            }
          : {
              k: 'record',
              object: leadsTo,
              ...(guessed !== undefined || relationship.guessed === true ? { guessed: guessed ?? 'probable' } : {}),
              ...several,
            };
      return unknown ? { type: record, maybeChild: { object, name, made } } : { type: record };
    }
    const checked = this.schema.field(object, name.text);
    const made = report(checked);
    // A name of Salesforce that nothing checks can be a child relationship, which the use of it shows.
    const unsure = !checked.known && !checked.notDescribed && !folded.includes('__');
    return unsure ? { type: OTHER, maybeChild: { object, name, made } } : VALUE;
  }

  private construct(expr: Extract<Expr, { kind: 'new' }>): Value {
    const type = this.resolveType(expr.type, this.context.cls);
    const object =
      type.k === 'record'
        ? type.object
        : type.k === 'named' && !type.name.includes('.') && expr.args.some((arg) => arg.kind === 'assign')
          ? type.name
          : undefined;
    if (object !== undefined) {
      for (const arg of expr.args) {
        if (arg.kind === 'assign' && arg.left.kind === 'name') {
          // `new Invoice__c(Amount__c = 1)` writes the field.
          this.field(object, arg.left.name, 'write', false);
          this.ev(arg.right);
        } else this.ev(arg);
      }
      // A record of a custom metadata type that the code makes is none of the snapshot.
      return { type: type.k === 'record' && /__mdt$/i.test(object) ? { ...type, names: [null] } : type };
    }
    // `new Map<Id, Contact>(account.Contacts)`: what a list, a set or a map is made of is a list.
    const ofList = type.k === 'list' || type.k === 'map';
    const values = expr.args.map((arg) => {
      const value = this.ev(arg);
      return ofList ? this.asList(value) : value;
    });
    if (ofList && isOfAnyObject(type)) {
      // The records of the list it is made of, and none where it is made of none or of a size.
      const [from] = values;
      const objects = from === undefined || from.type.k === 'prim' ? [] : Resolver.objectsOf(from);
      return { type: ofObjects(type, objects), declared: type };
    }
    const at: Name = { text: expr.type.name.replace(/\s+/g, ''), at: expr.type.at };
    // `new DataWeaveScriptResource.helloWorld()` makes the script of the DataWeave resource `helloWorld`, which
    // Salesforce checks when it saves the code. The reference stands where the name of the resource does, or where the
    // type does where white space stands in it, as the parser gives no place of a part of it (decision record 0183).
    const script = type.k === 'instance' || type.k === 'opaque' ? undefined : DATA_WEAVE.exec(at.text)?.[1];
    if (script !== undefined && expr.type.args.length === 0 && expr.type.array === 0) {
      const checked = this.schema.component('DataWeaveResource', script);
      const { line, column } = expr.type.at;
      const place =
        expr.type.name === at.text ? { line, column: column + at.text.length - script.length } : expr.type.at;
      this.add({ text: script, at: place }, 'references', checked, 'new');
      return { type: { k: 'named', name: 'DataWeave.Script' } };
    }
    if (type.k === 'opaque') this.addCall(at, type.target, 'confirmed', 'new');
    if (type.k === 'list' && type.coll !== undefined) {
      // `new List<String>()` holds no item, and `new Set<String>(names)` those of the list (decision record 0180).
      const [from] = values;
      if (values.length === 0) return { type, list: [[]] };
      if (from?.type.k === 'list' && this.holdsRecords(type)) return { type: this.refine(type, from.type) };
      return values.length === 1 && from?.list !== undefined ? { type, list: from.list } : { type };
    }
    // `new Map<String, List<String>>()` holds no key (decision record 0217).
    if (this.isMapOfTexts(type)) {
      // One that is made of another holds its entries, and of a list the records by their ids (decision record 0259).
      const [from] = values;
      if (from === undefined) return { type, list: [[]] };
      return from.type.k === 'map' && from.list !== undefined ? { type, list: from.list } : { type };
    }
    if (type.k === 'map' && values.length === 0) return { type, pairs: new Map() };
    if (type.k !== 'instance') return { type };
    // A `new` of a class calls the constructor its arguments choose, or the class where it declares none.
    const constructors = this.constructorsOf(type.cls);
    const place = `${this.context.unit.file} ${placeKey(at.at)}`;
    const from = this.context.from;
    const made = { of: this.numbered(), by: from, made: place, isNew: true, from } as const;
    this.classAt.set(place, type.cls);
    this.makerAt.set(place, from);
    if (this.members.get(from)?.part.syntax.kind === 'var') this.sharedAt.add(place);
    this.begins(made);
    if (constructors.length === 0) {
      this.addCall(at, Resolver.targetOf(type.cls), 'confirmed', 'new');
      // With more arguments than a class that declares no constructor takes (decision record 0153).
      if (values.length > this.argumentsOfNone(type.cls)) this.addMissing(at, type.cls, 'new', values.length);
    } else {
      // A class that declares constructors, and none with the number of arguments, which a class does not have from
      // another (decision record 0152).
      if (!constructors.some((one) => one.params.length === values.length)) {
        this.addMissing(at, type.cls, 'new', values.length);
      }
      this.choose(at, constructors, values, undefined, 'new', expr.args, made);
    }
    return { type, object: made };
  }

  /**
   * The field an `upsert` statement tells records apart by: `upsert invoices External_Id__c` and
   * `upsert invoices Invoice__c.Fields.External_Id__c` name it, and `upsert invoices key` names a variable or a
   * constant that holds its token, as an argument of `Database.upsert` does. The field `Id` gives nothing.
   */
  private upsertKey(object: string, key: readonly Name[]): void {
    const [first] = key;
    const last = key.at(-1);
    if (first === undefined || last === undefined || foldName(last.text) === 'id') return;
    const folded = foldName(first.text);
    const { cls } = this.context;
    const found = key.length > 1 ? this.findClass([first.text], cls) : undefined;
    const holds =
      this.lookup(folded) !== undefined ||
      this.findVar(cls, folded) !== undefined ||
      (found !== undefined && !isOpaque(found));
    if (!holds) {
      const checked = this.schema.field(object, last.text);
      this.add(last, 'references', checked, 'dml', { object });
      this.notDescribed(last, checked, object);
      return;
    }
    let expr: Expr = { kind: 'name', name: first };
    for (const name of key.slice(1)) expr = { kind: 'dot', target: expr, name, safe: false };
    this.upsertToken(this.ev(expr), last);
  }

  /** The field whose token a value holds, as the field an `upsert` tells records apart by. */
  private upsertToken(token: Value, at: Name): void {
    const { type } = token;
    if (type.k !== 'fieldToken' || type.object === undefined || type.field === undefined) return;
    if (foldName(type.field) === 'id') return;
    // A token that a text named stays a name in a text.
    const via = type.text === undefined ? 'token' : 'text';
    this.add(at, 'references', this.schema.field(type.object, type.field), via, { object: type.object });
  }

  /**
   * Whether an argument is a text or the token of a field, which `get` of a record takes, and not a number, which
   * `get` of a list takes. Only what the syntax and the declarations show counts.
   */
  private textOrToken(arg: Expr): boolean {
    if (arg.kind === 'string') return true;
    // `prefix + 'Amount__c'`: a text put together.
    if (arg.kind === 'binary' && arg.op.trim() === '+')
      return this.textOrToken(arg.left) || this.textOrToken(arg.right);
    let first: Expr = arg;
    while (first.kind === 'dot') first = first.target;
    if (first.kind !== 'name') return false;
    const folded = foldName(first.name.text);
    const local = this.lookup(folded);
    const member = local === undefined ? this.findVar(this.context.cls, folded) : undefined;
    const isTextOrToken = (type: Type): boolean =>
      type.k === 'fieldToken' || (type.k === 'prim' && type.name === 'string');
    if (arg.kind === 'name') {
      if (local !== undefined) return isTextOrToken(local.type);
      return member !== undefined && isTextOrToken(this.resolveType(member.type, member.owner));
    }
    // `InvoiceConstants.FIELD_LEGACY`: a constant of a class that is a text or a token.
    const found =
      local === undefined && member === undefined ? this.findClass([first.name.text], this.context.cls) : undefined;
    if (arg.kind === 'dot' && found !== undefined && !isOpaque(found)) {
      const constant = this.findVar(found, foldName(arg.name.text), false);
      return constant !== undefined && isTextOrToken(this.resolveType(constant.type, constant.owner));
    }
    // `Invoice__c.Status__c`, `Schema.Invoice__c.Status__c`: a token, unless a variable has that name.
    return (
      arg.kind === 'dot' &&
      local === undefined &&
      member === undefined &&
      (folded === 'schema' || this.schema.isObject(first.name.text))
    );
  }

  private invoke(expr: Extract<Expr, { kind: 'call' }>): Value {
    const method = foldName(expr.name.text);
    const { args } = expr;
    const rest = (from: number): void => {
      for (const arg of args.slice(from)) this.ev(arg);
    };
    if (expr.target === undefined) return this.implicit(expr);
    let target = this.ev(expr.target, 'read', false, true);
    const ofRecord = method === 'get' && args.length === 1 && args[0] !== undefined && this.textOrToken(args[0]);
    if ((LIST_METHODS.has(method) && !ofRecord) || OF_LISTS.has(method)) target = this.asList(target);
    const { type } = target;
    if (type.k === 'other' && method === 'stripinaccessible' && Resolver.namesClass(expr.target, 'security')) {
      return this.strip(expr);
    }
    if (method === 'getrecords' && args.length === 0 && target.stripped !== undefined) {
      // The records of a decision of `stripInaccessible`: copies of those it was handed, of their object. Apex declares
      // them a `List<SObject>`, which chooses an overload.
      this.unknownCall(method, 0, true);
      return {
        type: target.stripped.records,
        declared: { k: 'list', of: { k: 'record', object: undefined }, coll: 'list' },
        stripped: target.stripped,
      };
    }
    if (OF_LISTS.has(method) && args[0] !== undefined && (type.k === 'list' || type.k === 'map')) {
      // `ids.addAll(account.Contacts)`: the argument is a list too.
      const more = this.asList(this.ev(args[0]));
      rest(1);
      const isOfMap = method === 'putall' && this.isMapOfTexts(type);
      if ((method === 'addall' || isOfMap) && args.length === 1) this.addToList(expr.target, more.list, true, target);
      if (method === 'removeall' && args.length === 1) this.takeFromList(expr.target, more.list ?? NOT_KNOWN, true);
      return VALUE;
    }
    if ((type.k === 'list' || type.k === 'map') && !KEEPS_PLACES.has(method)) this.gives(expr.target, type);
    if (method === 'contains' && target.namesOf !== undefined && args[0] !== undefined) {
      this.asksForField(this.textsOf(this.ev(args[0]), args[0]), target.namesOf, expr.name);
      return VALUE;
    }
    switch (type.k) {
      case 'record':
        if ((method === 'get' || method === 'put') && args[0] !== undefined) {
          const texts = this.byName(args[0], method === 'get' ? 'reads' : 'writes', type, expr.name);
          rest(1);
          // `get` gives an `Object`, whichever field it reads.
          return method === 'get'
            ? this.heldByName(type, texts, expr.name, this.subjectOf(target, expr.target))
            : VALUE;
        }
        if (RELATIONSHIP_METHODS.has(method) && args[0] !== undefined) {
          const value = this.byRelationship(args[0], method, type, expr.name);
          rest(1);
          return value;
        }
        rest(0);
        if (method === 'getsobjecttype') return Resolver.tokenOf(type);
        return method === 'clone' ? copyOf(target) : VALUE;
      case 'list':
        // `records.getSObjectType()`: the object that the list is declared with, or that its records are of.
        if (method === 'getsobjecttype' && args.length === 0 && type.of.k === 'record')
          return Resolver.tokenOf(type.of);
        // `lists.add(account.Contacts)`, on a list of lists: what is added is of the type of the items.
        if (method === 'add' && args.length === 1 && args[0] !== undefined) {
          const item = this.given(this.ev(args[0]), type.of);
          const texts = Resolver.isText(item)
            ? this.textsOf(item, args[0])
            : Resolver.metadataIn(type) !== undefined
              ? this.recordsAsTexts(item.type, item.subject)
              : [holeText(undefined, Resolver.holeOf(item.type))];
          this.addToList(expr.target, texts, false, target);
        } else if (method === 'get' && args.length === 1 && args[0] !== undefined) {
          return this.recordAt(this.itemOf(target, this.ev(args[0]), expr.target, args[0]), expr.target, args[0]);
        } else if (method === 'remove' && args.length === 1 && args[0] !== undefined) {
          const item = this.ev(args[0]);
          this.takeFromList(expr.target, Resolver.isText(item) ? this.textsOf(item, args[0]) : NOT_KNOWN, false);
        } else rest(0);
        if (method === 'remove') {
          return Resolver.part(target, (one) => (one.k === 'list' ? one.of : undefined));
        }
        return method === 'clone' || method === 'deepclone' ? copyOf(target) : VALUE;
      case 'map':
        if (method === 'get' && args.length === 1 && args[0] !== undefined && type.value.k === 'record') {
          const field = this.keyFieldOf(expr.target, type.value);
          const by = field === undefined ? undefined : this.boundBy(args[0], true);
          if (field !== undefined && by !== undefined) {
            const key = this.ev(args[0]);
            const of = Resolver.part(target, (one) => (one.k === 'map' ? one.value : undefined));
            const texts = Resolver.isText(key) ? { texts: this.textsOf(key, args[0]) } : {};
            // The entries of the map, where they are known, say what the key of a loop through its keys gives.
            const { list } = target;
            const entry =
              list === undefined
                ? undefined
                : this.ofMapOfTexts({ ...target, type, list }, method, { ...VALUE, ...texts });
            return this.recordAt(this.takenBy(field, by, entry ?? of), expr.target, args[0]);
          }
        }
        if (method === 'get' && args.length === 1 && args[0] !== undefined && type.key.k === 'objectToken') {
          // `describes.get(record.getSObjectType())`: what is kept by the token of an object is of that object.
          const token = this.ev(args[0]);
          const of = Resolver.part(target, (one) => (one.k === 'map' ? one.value : undefined));
          const isOfFields =
            of.type.k === 'map' && of.type.value.k === 'fieldToken' && Resolver.holdsTexts(of.type.key);
          if (token.type.k !== 'objectToken' || !(isOfFields || of.type.k === 'describe')) return of;
          return { ...Resolver.keptOf(token, isOfFields ? 'fields' : 'describe'), declared: of.type };
        }
        if (target.map !== undefined && method === 'get' && args.length === 1 && args[0] !== undefined) {
          return this.mapGet(
            target.map,
            this.ev(args[0]),
            Resolver.part(target, (one) => (one.k === 'map' ? one.value : undefined)),
          );
        }
        if (
          target.held !== undefined &&
          target.held.entries !== true &&
          method === 'get' &&
          args.length === 1 &&
          args[0] !== undefined
        ) {
          return this.heldGet(
            target.held,
            this.ev(args[0]),
            Resolver.part(target, (one) => (one.k === 'map' ? one.value : undefined)),
          );
        }
        if (
          method === 'get' &&
          args.length === 1 &&
          args[0] !== undefined &&
          type.value.k === 'fieldToken' &&
          Resolver.holdsTexts(type.key)
        ) {
          // A map of fields by texts that is not known to be the one of an object, as a method of the class gives it
          // back or a variable keeps it: the text names a field of an object that nothing says (decision record 0240).
          this.fieldByName(args[0], { k: 'fieldMap', object: undefined }, expr.name);
          return Resolver.part(target, (one) => (one.k === 'map' ? one.value : undefined));
        }
        if (method === 'get' && args.length === 1 && args[0] !== undefined && type.value.k === 'instance') {
          const value = Resolver.part(target, (one) => (one.k === 'map' ? one.value : undefined));
          const object = this.objectKept(expr.target, this.ev(args[0]), args[0], expr.name);
          return object === undefined ? value : { ...value, object };
        }
        if (target.list !== undefined && args.length < 2 && ['get', 'remove', 'keyset', 'values'].includes(method)) {
          const [arg] = args;
          const key = arg === undefined ? undefined : this.ev(arg);
          const texts =
            key === undefined || arg === undefined || !Resolver.isText(key) ? {} : { texts: this.textsOf(key, arg) };
          const made = this.ofMapOfTexts({ ...target, type, list: target.list }, method, { ...VALUE, ...texts });
          if (method === 'remove' && texts.texts !== undefined) this.takeFromList(expr.target, texts.texts, false);
          if (made !== undefined) return made;
        }
        if (method === 'put' && args.length === 2 && args[1] !== undefined) {
          const key = this.ev(args[0] ?? args[1]);
          const value = this.given(this.ev(args[1]), type.value);
          if (this.isMapOfTexts(type)) {
            const at = Resolver.isText(key) ? this.textsOf(key, args[0] ?? args[1]) : NOT_KNOWN;
            this.addToList(expr.target, entryOf(at, this.entryText(value, args[1], type.value)), false, target);
          }
          if (target.map !== undefined) this.mapPut(target.map, key, value);
          this.noteKept(expr.target, key, args[0] ?? args[1], value);
          const { held } = target;
          if (held !== undefined && held.entries !== true && held.objects !== true)
            this.put(held, key.texts ?? NOT_KNOWN, value.list, expr.name);
        } else rest(0);
        if (method === 'get' || method === 'remove') {
          const value = Resolver.part(target, (one) => (one.k === 'map' ? one.value : undefined));
          return method === 'get' && args[0] !== undefined ? this.recordAt(value, expr.target, args[0]) : value;
        }
        if (method === 'values') {
          return Resolver.part(target, (one) =>
            one.k === 'map' ? { k: 'list', of: one.value, coll: 'list' } : undefined,
          );
        }
        if (method === 'keyset') {
          const list = this.keysHeld(target);
          return { type: { k: 'list', of: type.key, coll: 'set' }, ...(list === undefined ? {} : { list }) };
        }
        return method === 'clone' || method === 'deepclone' ? copyOf(target) : VALUE;
      case 'fieldMap':
      case 'describes': {
        // `fields.getMap().get(name)` names a field of the object, `Schema.getGlobalDescribe().get(name)` an object.
        if (method === 'get' && args[0] !== undefined) {
          const value =
            type.k === 'fieldMap'
              ? this.fieldByName(args[0], type, expr.name, this.isHeldAgainstNull(expr))
              : Resolver.keptOf(this.objectByName(args[0], expr.name), type.gives);
          rest(1);
          return value;
        }
        if (method === 'containskey' && type.k === 'fieldMap' && args[0] !== undefined) {
          this.asksForField(this.textsOf(this.ev(args[0]), args[0]), type, expr.name);
          return VALUE;
        }
        rest(0);
        const item: Type =
          type.k === 'fieldMap'
            ? { k: 'fieldToken', object: type.object, field: undefined, described: false }
            : Resolver.keptOf({ type: { k: 'objectToken', object: undefined } }, type.gives).type;
        if (method === 'values') return { type: { k: 'list', of: item, coll: 'list' } };
        if (method === 'clone' || method === 'deepclone') {
          // The code can put fields of other objects into a copy, which is what a copy is for (decision record 0240).
          return { type: type.k === 'fieldMap' ? { k: 'fieldMap', object: undefined } : type };
        }
        if (method !== 'keyset') return VALUE;
        const names: Type = { k: 'list', of: prim('string'), coll: 'set' };
        return type.k === 'fieldMap' ? { type: names, namesOf: type } : { type: names };
      }
      case 'instance':
      case 'static': {
        // A method of a value can be overridden in a class that extends its class, unless `super` calls it.
        // Apex chooses the method among those of the class the code declares, and the object runs it as its class
        // has it, which can be the class of the value the variable was given, or one that extends it.
        const values = args.map((arg) => this.ev(arg));
        const declared = target.declared?.k === 'instance' ? target.declared.cls : type.cls;
        const methods = this.methodsOf(declared, method);
        if (methods.length === 0 && type.cls.kind === 'enum') return Resolver.ofEnum(type, method);
        // A class of the snapshot that declares no method of the name and the number of arguments a call of it names
        // does not compile with the call, as when the code of the class changed after the code that calls it. The call
        // refers to the class and names the method, as a call into a class whose code is not read (decision record
        // 0143), unless the class is the one the code is of or one around it, the code cannot name it so, or the name
        // of the class can be a variable the code has from what the snapshot does not show (decision record 0200). A
        // call on a value is left as it is: it can run a method of Salesforce, such as `getMessage` of an exception.
        const declares = methods.some((one) => one.params.length === values.length);
        if (type.k === 'static' && !declares && !this.isAround(type.cls)) {
          if (this.namesStale(expr.target, type.cls)) {
            this.addCall(expr.name, Resolver.targetOf(type.cls), 'confirmed', 'call', expr.name.text);
          }
          return VALUE;
        }
        // A call of the class's own code by its name, or one on a value of it, is kept with the class, the method and
        // the number of its arguments, where nothing of Salesforce can run for it (decision record 0152).
        const has = declares ? undefined : this.missing(declared, method);
        if (has !== undefined) this.addMissing(expr.name, declared, 'call', values.length, has === 'outside');
        if (type.k === 'static' && !declares) return VALUE;
        const on = type.k === 'instance' && expr.target.kind !== 'super' ? type.cls : undefined;
        const ofThis = type.k === 'static' || expr.target.kind === 'this' || expr.target.kind === 'super';
        const subject = expr.target.kind === 'name' ? this.lookup(foldName(expr.target.name.text))?.subject : undefined;
        const through = ofThis ? undefined : this.throughOf(target, subject);
        const value = this.choose(expr.name, methods, values, on, 'call', args, through ?? 'this', expr.target);
        if (through === undefined || value.type.k !== 'instance') return value;
        const fits = methods.filter((one) => one.params.length === values.length);
        return fits.length > 0 && fits.every((one) => this.givesThis(one)) ? { ...value, object: through } : value;
      }
      case 'opaque':
        // A class whose code is not read: the call refers to the class, and names the method.
        rest(0);
        this.addCall(expr.name, type.target, 'confirmed', 'call', expr.name.text);
        return VALUE;
      case 'object': {
        const object = type.name.text;
        if (this.schema.listedOnly(object)) {
          // `Site.getBaseUrl()`: an object has no method of its own to call so, and Salesforce has classes of some
          // names its orgs list. A name that only the list makes an object is here such a class (decision record
          // 0168), which gives nothing.
          rest(0);
          return VALUE;
        }
        // A method of a custom setting or of a custom metadata type: `Billing_Settings__c.getInstance()`.
        const metadata = /__mdt$/i.test(object);
        const [first] = args;
        if (metadata && method === 'getinstance' && args.length === 1 && first !== undefined) {
          // `Billing_Rule__mdt.getInstance('Invoice_Late_Fee')`: a text names a record of the type.
          this.add(type.name, 'references', this.schema.object(object), 'token');
          return this.recordByName(first, object, expr.name);
        }
        rest(0);
        this.add(type.name, 'references', this.schema.object(object), 'token');
        const record: Type = { k: 'record', object };
        if (RECORD_METHODS.has(method)) return { type: record };
        if (method === 'getsobjecttype') return { type: { k: 'objectToken', object } };
        if (method !== 'getall') return VALUE;
        return { type: metadata ? { k: 'records', object } : { k: 'map', key: OTHER, value: record } };
      }
      case 'records':
        // `Billing_Rule__mdt.getAll().get(name)`: a text names a record of the type.
        if (method === 'get' && args.length === 1 && args[0] !== undefined) {
          return this.recordByName(args[0], type.object, expr.name);
        }
        rest(0);
        if (method === 'clone' || method === 'deepclone') return copyOf(target);
        return method === 'values'
          ? { type: { k: 'list', of: { k: 'record', object: type.object }, coll: 'list' } }
          : VALUE;
      case 'fieldSets':
        rest(0);
        return method === 'getmap' ? { type: { k: 'fieldSetMap', object: type.object } } : VALUE;
      case 'fieldSetMap':
        // `fieldSets.getMap().get(name)`: a text names a field set of the object.
        if (method === 'get' && args.length === 1 && args[0] !== undefined) {
          this.fieldSetByName(args[0], type.object, expr.name);
          return VALUE;
        }
        rest(0);
        // Every field set of the object, whose fields the code can read: they are not followed.
        if (method === 'values' && type.object !== undefined) {
          const { object } = type;
          this.asMetadata(() => {
            this.possible(expr.name.at, 'reads', object);
          });
        }
        return VALUE;
      case 'objectToken':
        rest(0);
        if (method === 'tostring') return Resolver.nameOf(target);
        if (method === 'getdescribe') {
          return { type: { k: 'describe', object: type.object, ...byText(type), ...byName(type) } };
        }
        return method === 'newsobject'
          ? {
              type: { k: 'record', object: type.object, ...byText(type), ...byName(type) },
              // Apex declares it an `SObject`, which chooses an overload.
              declared: { k: 'record', object: undefined },
            }
          : VALUE;
      case 'describe':
        rest(0);
        // `Schema.sObjectType.Invoice__c.isAccessible()`: a check of the access of the user (decision record 0130).
        if (CHECKS.has(method) && type.object !== undefined) {
          (this.context.checks ??= []).push({ object: foldName(type.object), at: expr.name.at });
        }
        if (NAMES_OF_OBJECTS.has(method)) return Resolver.nameOf(target);
        return method === 'getsobjecttype'
          ? { type: { k: 'objectToken', object: type.object, ...byText(type), ...byName(type) } }
          : VALUE;
      case 'fieldToken':
        rest(0);
        if (method === 'getdescribe') return { type: { ...type, described: true } };
        // `Invoice__c.Amount__c.getDescribe().getName()`, or `toString()` of the token.
        if (type.described === true ? NAMES_OF_OBJECTS.has(method) : method === 'tostring')
          return Resolver.nameOf(target);
        return VALUE;
      case 'fields':
        rest(0);
        return method === 'getmap' ? { type: { k: 'fieldMap', object: type.object, ...byName(type) } } : VALUE;
      case 'ns':
        return this.system(type.name, expr);
      default: {
        // A value of no class known here can be of a class of the snapshot, whose method the call runs. A value of a
        // type of Salesforce or of a package can be only where a class of the snapshot extends or implements the type,
        // and a call on it runs no static method (decision record 0156).
        if (type.k === 'other') this.unknownCall(method, args.length, this.isValue(expr.target));
        else if (type.k === 'named' && this.holdsClassesOfTheSnapshot(type.name))
          this.unknownCall(method, args.length, true);
        // Only a record has `get` and `put` with a field token, also one whose type is not known here.
        if (
          (method === 'get' || method === 'put') &&
          args[0] !== undefined &&
          (type.k === 'other' || type.k === 'named')
        ) {
          this.byToken(this.ev(args[0]), args[0], method === 'get' ? 'reads' : 'writes');
          rest(1);
          return VALUE;
        }
        // `URL.getOrgDomainUrl()` gives a `URL`, and `toExternalForm()` of one its text, which begins with its protocol:
        // it names no named credential (decision record 0256). A method of that name of any other value can be one of a
        // class of the snapshot.
        if (type.k === 'other' && isUrlClass(expr.target) && URLS.has(method)) {
          return { type: { k: 'named', name: 'URL' } };
        }
        if (type.k === 'named' && /^(?:system\.)?url$/i.test(type.name) && method === 'toexternalform') {
          const text: Text = [{ k: 'chars', text: 'http', at: undefined }, ...holeText(expr.name.at, 'text')];
          return { type: prim('string'), texts: [text] };
        }
        // `request.setEndpoint(address)`: the address can go through a named credential.
        const [address] = args;
        if (
          type.k === 'named' &&
          foldName(type.name) === REQUEST &&
          method === 'setendpoint' &&
          address !== undefined &&
          args.length === 1
        ) {
          this.endpoint(address, this.ev(address), expr.name);
          return VALUE;
        }
        const values = args.map((arg) => this.ev(arg));
        // `String.valueOf(flag)`, `Decimal.valueOf(text)`: a value of the primitive type named in front.
        if (type.k === 'other' && expr.target.kind === 'name') {
          const named = foldName(expr.target.name.text);
          if (named === 'string' && (TEXT_METHODS.has(method) || method === 'valueof')) {
            return this.ofString(method, args, values, expr.name);
          }
          if (method === 'valueof' && PRIMITIVES.has(named) && named !== 'object') {
            const objects = named === 'id' ? values[0]?.objects : undefined;
            return { type: prim(named), ...(objects === undefined ? {} : { objects }) };
          }
        }
        // `JSON.serialize(records)` and `JSON.deserialize(text, List<SObject>.class)`: a text of records, and the
        // records of one (decision record 0257).
        if (type.k === 'other' && expr.target.kind === 'name' && foldName(expr.target.name.text) === 'json') {
          const [of] = values;
          if (of !== undefined && SERIALIZES.has(method)) {
            return { type: prim('string'), objects: Resolver.objectsOf(of) };
          }
          if (DESERIALIZES.has(method)) {
            // The type that the code asks for says which object, where it is known.
            const asked = values[1]?.objects;
            const objects =
              asked === undefined || (of?.objects !== undefined && asked.every((text) => this.isOpen(text)))
                ? of?.objects
                : asked;
            if (objects !== undefined) return { ...VALUE, objects };
          }
        }
        if (isTypeOfClass(type) && method === 'newinstance' && target.objects !== undefined)
          return { ...VALUE, objects: target.objects };
        if (type.k === 'prim' && type.name === 'id' && method === 'getsobjecttype' && target.objects !== undefined) {
          return { type: ofObjects({ k: 'objectToken', object: undefined }, target.objects) };
        }
        // A field of custom metadata that only its records say is a text (decision record 0224) is one where the code
        // calls a method on it that only a text has (`KEEPS_NAMES`). Any other method of it gives nothing, as before.
        // No other value of no known type is one by such a method, also where it holds texts: a class that the
        // snapshot does not hold can have a method of such a name of its own.
        const isText = (type.k === 'prim' && type.name === 'string') || target.byRecords === true;
        return isText ? Resolver.ofText(target, method, values) : VALUE;
      }
    }
  }

  /**
   * `Security.stripInaccessible(AccessType.READABLE, [SELECT ...])` strips the records a query gives of what the user
   * cannot read, so the query runs with the access of the user, and the decision it gives keeps where it was made and
   * for what, for the DML on its records (decision record 0130).
   */
  private strip(expr: Extract<Expr, { kind: 'call' }>): Value {
    const [kind, records, ...more] = expr.args;
    const access =
      kind?.kind === 'dot' && Resolver.namesClass(kind.target, 'accesstype') ? foldName(kind.name.text) : undefined;
    if (kind !== undefined) this.ev(kind);
    let given: Value = VALUE;
    if (records !== undefined) {
      const mode: StatementMode = {
        runs: 'user',
        how: 'strip-inaccessible',
        mark: expr.name.at,
        file: this.context.unit.file,
      };
      given =
        access === 'readable' && records.kind === 'soql'
          ? this.withGivenMode(mode, () => this.ev(records))
          : this.ev(records);
    }
    for (const arg of more) this.ev(arg);
    this.unknownCall(foldName(expr.name.text), expr.args.length);
    return access === undefined ? VALUE : { type: OTHER, stripped: { at: expr.name.at, access, records: given.type } };
  }

  /**
   * A call of a method of a name and a number of arguments that is not known, where the member is worked out for its
   * callers: it can be a call of a method of the snapshot (`called`). One on a value can run no static method.
   */
  private unknownCall(method: string, args: number, onValue = false): void {
    this.context.unknownCalls?.add(`${onValue ? '.' : ''}${method}/${String(args)}`);
  }

  /**
   * `names.add(item)` and `names.addAll(more)` on a list that the member follows (decision record 0180): the list holds
   * the item, or the items of `more`, after its own, `undefined` where they are not known. An item keeps the places of
   * the characters of a literal of the member, and the rest of it stands where the text that `String.join` makes of
   * the list enters another text (`loosened`). A list declared before a loop keeps what a round adds to it as a text of
   * any round, as a text does (`ofEveryRound`, decision record 0171).
   */
  private addToList(target: Expr, more: Texts | undefined, items: boolean, { inMap, held, inHeld }: Value): void {
    const unknown: Texts = NOT_KNOWN;
    const variable = held ?? inHeld?.of;
    // Of records, their objects are what counts (`givesHeld`).
    if (variable?.objects === true) return;
    if (variable !== undefined) {
      const list = items || more === undefined ? more : asItem(loosened(more));
      this.put(variable, inHeld?.key, list, anchor(target));
      return;
    }
    const { texts } = this.context;
    // `names.add(item)`, or `lists.get(key).add(item)` of a map.
    const name = folded(target.kind === 'call' ? target.target : target);
    const add = (local: Local, conditions: readonly Condition[], alone: boolean): void => {
      const list = texts.has(local) ? texts.get(local) : local.given;
      if (list === undefined) return;
      // Of a key of a map that the code can give another key, the item goes with that key only (decision record 0217).
      const can = under(more ?? unknown, conditions).filter((text) => canHold(conditionsOf(text)));
      const ways = madeWhere(can, this.context.under ?? []);
      // An item of no record that leads here is added by none (decision record 0255).
      if (ways.length === 0 && more !== undefined && more.length > 0) return;
      const from = this.context.loops?.[local.depth ?? 0];
      const item = from === undefined ? ways : ofEveryRound(ways, from);
      const made = this.added(name, local, list, joined([OWN], items ? asLists(item) : asItem(loosened(item))));
      const all = alone ? made : eitherText([list, made]);
      texts.set(local, from === undefined ? all : ofEveryRound(all, from));
    };
    if (inMap !== undefined) {
      if (inMap.lists === null) {
        this.mapLost(inMap.of);
        return;
      }
      for (const one of inMap.lists) add(one.local, one.under, inMap.lists.length === 1 && one.under.length === 0);
      return;
    }
    if (target.kind === 'ternary') {
      // `(isOpen ? first : second).add(item)` adds to one of the two (decision record 0255).
      const { yes, no } = this.again(() => this.condition(target.cond));
      const to = (one: Expr) => (): void => {
        this.addToList(one, more, items, VALUE);
      };
      this.branches([to(target.then), to(target.else)], [yes, no]);
      return;
    }
    if (target.kind !== 'name') return;
    const local = this.lookup(foldName(target.name.text));
    if (local?.followed !== true) return;
    add(local, [], true);
  }

  /**
   * `names.remove(item)` of a set and `names.removeAll(others)`, and `remove(key)` of a map of texts, which the member
   * follows (decision record 0266): what it holds is no longer in it. Where the code does not say which item it takes,
   * or takes it in a loop, what the list holds is not known, and a map keeps its entries.
   */
  private takeFromList(target: Expr, gone: Texts, isList: boolean): void {
    if (target.kind !== 'name') return;
    const local = this.lookup(foldName(target.name.text));
    if (local?.followed !== true) return;
    const { texts } = this.context;
    const list = texts.has(local) ? texts.get(local) : local.given;
    if (list === undefined) return;
    const names = this.context.loops?.[local.depth ?? 0] === undefined ? allKnown(gone, isList) : undefined;
    const left = names === undefined ? undefined : withoutItems(list, names);
    if (left !== undefined) texts.set(local, left);
    else if (!this.isMapOfTexts(local.type)) texts.set(local, NOT_KNOWN);
  }

  /**
   * `get` of a map whose lists the member follows (decision record 0217): the list of each key the key can be, under
   * the conditions under which it is that key. A key the map does not hold gives no list, as Apex gives `null`. Where
   * the key is not known, or the map lost a key, the list is not known, and where only some of the keys it can be are
   * known, neither is the list of the others.
   */
  private mapGet(map: FollowedMap, key: Value, part: Value): Value {
    const keys = (key.texts ?? []).map((text) => this.keysOf([text])?.[0]);
    const told = keys.filter((way) => way !== undefined);
    const ways = told.length === 0 ? null : this.keysIn(map, told);
    if (ways === null) {
      const any = told.length === 0 ? this.anyListOf(map, key.texts) : undefined;
      return { ...part, ...(any === undefined ? {} : { list: any }), inMap: { of: map, lists: null } };
    }
    const isAny = told.length < keys.length;
    const lists: InMap[] = [];
    for (const way of ways) {
      if (this.listOfKey(map, way.key) !== undefined) {
        lists.push({ local: Resolver.listOf(map, way.key), under: way.under });
      }
    }
    const list =
      lists.length === 0
        ? undefined
        : eitherText([
            ...ways.map((way) => Resolver.ofKey(this.listOfKey(map, way.key) ?? [], way)),
            ...(isAny ? [NOT_KNOWN] : []),
          ]).filter((text) => canHold(conditionsOf(text)));
    return { ...part, ...(list === undefined ? {} : { list }), inMap: { of: map, lists: isAny ? null : lists } };
  }

  /**
   * `keySet` of a map whose lists the member follows, or that a variable of a class holds (decision record 0239): its
   * keys, as a list. `undefined` where one is not known or is what a call gives, or where the code keeps the set and the
   * map can be given another key then.
   */
  private keysHeld({ map, held }: Value): Texts | undefined {
    if (held?.map === true) return this.heldLists(held.id, EVERY_KEY, () => undefined, undefined) ?? undefined;
    if (map === undefined || map.start !== undefined || map.keysKept) return undefined;
    if (!isWhole(this.context.texts.get(map.whole))) return undefined;
    const keys = [...map.lists].flatMap(([key, local]) => (this.context.texts.has(local) ? [key] : []));
    return keys.some((key) => paramOfKey(key) !== undefined)
      ? undefined
      : [listOf(keys.map((key) => map.keys.get(key) ?? keyText(key)))];
  }

  /**
   * The list that a map whose lists are followed gives for a key that is not known: that of any of its keys, under the
   * condition that says which (`Condition.ofEntry`, decision record 0259).
   */
  private anyListOf(map: FollowedMap, keys: Texts | undefined): Texts | undefined {
    if (map.start !== undefined || !isWhole(this.context.texts.get(map.whole))) return undefined;
    const lists = [...map.lists].flatMap(([key]) => {
      const list = this.listOfKey(map, key);
      return list === undefined ? [] : [{ key, list }];
    });
    return lists.some(({ key }) => paramOfKey(key) !== undefined) ? undefined : this.ofAnyKey(lists, keys);
  }

  /**
   * Lists of which the code takes one, that of a key that `asked` can be, each under the condition that says of which key
   * it is.
   */
  private ofAnyKey(
    lists: readonly { readonly key: string; readonly list: Texts }[],
    asked: Texts | undefined,
  ): Texts | undefined {
    const able = lists.filter(({ key }) => asked === undefined || asked.some((text) => couldBe(text, key)));
    if (able.length === 0) return undefined;
    // The key of a round is told by the variable of the loop.
    const round = asked?.length === 1 ? loopOf(asked[0] ?? []) : undefined;
    const which = (key: string): Condition =>
      round === undefined
        ? { param: subject, record: true, is: true, values: [key], folded: false, ofEntry: true }
        : { param: round, record: true, is: true, values: [key], folded: true };
    const subject = this.numbered();
    return eitherText(able.map(({ key, list }) => under(list, [which(key)])));
  }

  /**
   * The texts of the variable of a loop, each under the condition that the variable is that text (`Condition.record`):
   * so what a round makes of the variable, also by another name or by a method that is handed it, goes with the list of
   * a map that the round takes by it, and with that of no other round (decision record 0239).
   */
  private static asRounds(texts: Texts, { subject }: Local): Texts {
    if (subject === undefined) return texts;
    return texts.flatMap((text) => {
      const round = known(text);
      if (texts.length < 2 && round !== undefined) return [text];
      return round === undefined
        ? [inLoopOf(text, subject)]
        : under([text], [{ param: subject, record: true, is: true, values: [round], folded: true }]);
    });
  }

  /**
   * The list of a key of a map whose lists are followed, and that lost none: `undefined` where the map holds none. A map
   * that is a parameter holds of every key the list the call gives (decision record 0231). `own` leaves out what earlier
   * rounds of a loop made of it, which stays beside it (`hold`).
   */
  private listOfKey(map: FollowedMap, key: string, own = false): Texts | undefined {
    const local = map.lists.get(key);
    const { texts } = this.context;
    if (local !== undefined && texts.has(local)) return own ? texts.get(local) : this.held(local);
    return map.start === undefined ? undefined : [map.start(key)];
  }

  /**
   * The keys that a key can be, `ways`, in a map whose lists are followed, or `null` where one is not known or the map
   * lost its lists. A key that is a parameter of the method can be any other, so it is followed only where it is the only
   * key of the map (decision record 0231).
   */
  private keysIn(map: FollowedMap, ways: readonly KeyWay[] | null): readonly KeyWay[] | null {
    if (ways === null || !isWhole(this.context.texts.get(map.whole))) return null;
    for (const { key, text } of ways) if (!map.keys.has(key)) map.keys.set(key, text ?? keyText(key));
    return map.keys.size > 1 && [...map.keys.keys()].some((one) => paramOfKey(one) !== undefined) ? null : ways;
  }

  /**
   * `put` of a key and a list on a map whose lists the member follows (decision record 0217): the key holds the list,
   * where the key is the one of a text, and else may hold it besides what it held. A key or a list that is not known
   * loses the map.
   */
  private mapPut(map: FollowedMap, key: Value, value: Value): void {
    const { texts } = this.context;
    const ways = this.keysIn(map, this.keysOf(key.texts));
    if (ways === null || value.list === undefined) {
      this.mapLost(map);
      return;
    }
    const alone = ways.length === 1 && ways[0]?.under.length === 0;
    const from = this.context.loops?.[map.depth ?? 0];
    if (alone) this.stopsHere();
    for (const { key: one, under: conditions } of ways) {
      this.madeKey(map, one, conditions);
      const before = this.listOfKey(map, one, true);
      const local = Resolver.listOf(map, one);
      const list = this.madeHere(under(value.list, conditions).filter((text) => canHold(conditionsOf(text))));
      const put = alone || before === undefined ? list : eitherText([before, list]);
      if (alone) this.givenAnew(local);
      texts.set(local, from === undefined ? put : ofEveryRound(put, from));
    }
  }

  /** Notes that the code gives a key of a map a list, under some conditions and those around it (`FollowedMap.made`). */
  private madeKey(map: FollowedMap, key: string, conditions: readonly Condition[]): void {
    const made = under([keyText(key)], [...conditions, ...(this.context.under ?? [])]);
    map.made.set(key, distinct([...(map.made.get(key) ?? []), ...made]));
  }

  /** Where the code uses a key that is not known, no list of the map is known any more (decision record 0217). */
  private mapLost(map: FollowedMap): void {
    const { texts } = this.context;
    texts.set(map.whole, undefined);
    for (const local of map.lists.values()) if (texts.has(local)) texts.set(local, undefined);
  }

  /** The list of a key, under the conditions under which it is that key. */
  private static readonly ofKey = (list: Texts, { round, under: conditions }: KeyWay): Texts =>
    under(round === true ? list.map(ofRound) : list, conditions);

  /**
   * The keys that texts can be, each with the conditions under which it is that key, or `null` where one is not known. A
   * parameter as the call gives it is a key too (`keyOfParam`).
   */
  private keysOf(key: Texts | undefined): readonly KeyWay[] | null {
    if (key === undefined || key.length === 0) return null;
    const ways: KeyWay[] = [];
    for (const text of key) {
      const param = handedOn([text]);
      const one = param === undefined ? known(text) : keyOfParam(param);
      if (one === undefined) {
        if (this.context.uses !== undefined && holdsVariable(text)) this.keysLater.add(this.context.from);
        return null;
      }
      ways.push({
        key: one,
        under: conditionsOf(text),
        ...(isOfRound(text) ? { round: true } : {}),
        ...(param === undefined ? { text: freed(text) } : {}),
      });
    }
    return ways;
  }

  /** What a method of `String` gives that makes a text: `join`, `format`, `escapeSingleQuotes` and `valueOf`. */
  private ofString(method: string, args: readonly Expr[], values: readonly Value[], at: Name): Value {
    const type = prim('string');
    const [first, second] = values;
    const texts = ((): Texts | undefined => {
      if (first === undefined) return undefined;
      switch (method) {
        case 'join': {
          // The items of a list the code writes out, with the text that stands between them, or of a list the member
          // follows (decision record 0180).
          const { items, list } = first;
          if (items === undefined && list === undefined) return undefined;
          const between = second !== undefined && args[1] !== undefined ? this.textsOf(second, args[1]) : [[]];
          if (items === undefined) return list === undefined ? undefined : separated(list, between);
          let all: Texts = [[]];
          // An item that is no text, as `null`, is none, as in a list the member follows (`asItem`).
          for (const [index, item] of items.filter((one) => one?.length !== 0).entries()) {
            if (item === undefined) return undefined;
            all = joined(index > 0 ? joined(all, between) : all, item);
          }
          return all;
        }
        case 'format': {
          const items = second?.items;
          const formats = first.texts;
          if (formats === undefined) return undefined;
          const place = Resolver.placeOf(args[1]) ?? at.at;
          return eitherText(formats.map((format) => formatted(format, items, place)));
        }
        case 'escapesinglequotes':
          return first.texts === undefined ? undefined : changedAs(first.texts, ['escaped']);
        default:
          // `String.valueOf(x)`: the text of a text, of a number the code writes, or of a token of an object or a field.
          return Resolver.isToken(first.type) ? Resolver.nameOf(first).texts : first.texts;
      }
    })();
    // An id as a text, which a method can make an id again of (decision record 0263).
    const { objects } = method === 'join' || method === 'format' ? {} : (first ?? {});
    const ofId = objects === undefined ? {} : { objects };
    return texts === undefined ? { type, ...ofId } : { type, ...ofId, texts };
  }

  /**
   * An item of a list, with its text where what the list holds is known (decision record 0259): the one of a place that
   * is known, and otherwise any of them, which a loop that counts takes one after the other. Which part of a text that
   * `split` made a place is that is not known, nothing says: another part is another name of a path.
   */
  private itemOf(list: Value, index: Value, of: Expr, place: Expr): Value {
    const item = Resolver.part(list, (type) => (type.k === 'list' ? type.of : undefined));
    if (list.list === undefined || item.texts !== undefined) return item;
    const [at] = argumentsKnown([index]) ?? [];
    const isCut = of.kind === 'name' && this.lookup(foldName(of.name.text))?.cut !== undefined;
    const texts =
      typeof at === 'number' && this.isPlaced(list.list)
        ? itemAt(list.list, at)
        : isCut
          ? undefined
          : itemsOf(list.list, this.roundOf(list.list, of, place));
    return texts === undefined ? item : { ...item, texts };
  }

  /**
   * The number of what a variable that holds a number holds now, which is another one once the code gives it another
   * value: two items that it takes from two lists are of one place (`itemsOf`).
   */
  private counterOf(expr: Expr): number | undefined {
    const local = expr.kind === 'name' ? this.lookup(foldName(expr.name.text)) : undefined;
    if (local?.type.k !== 'prim' || !NUMBERS.includes(local.type.name)) return undefined;
    return this.numberNow(local);
  }

  /**
   * The number of the round in which the code takes an item of a list by a number, which it takes those of other lists
   * in as well (`itemsOf`): of a list of a class whose places are not known (`hasPlaces`), a round of that list alone.
   */
  private roundOf(list: Texts, of: Expr, place: Expr): number | undefined {
    if (this.isPlaced(list)) return this.counterOf(place);
    const [key, at] = [this.valueKey(of), this.valueKey(place)];
    return key === undefined || at === undefined ? undefined : this.numberAt(`${key}, round ${at}`);
  }

  /** The variables that the objects have whose variable one is, by their numbers. */
  private variablesBeside(variable: number): readonly number[] {
    const owner = this.heldById[variable]?.member.owner;
    if (owner === undefined) return [];
    const isBeside = ({ member }: HeldVar): boolean =>
      !Resolver.isStatic(member) && (this.isKindOf(owner, member.owner) || this.isKindOf(member.owner, owner));
    return this.heldById.filter(isBeside).map((one) => one.id);
  }

  /** Whether each item of a list stands where the list holds it, as far as it is known (`hasPlaces`). */
  private isPlaced(list: Texts): boolean {
    return list.every((text) =>
      text.every((piece) =>
        piece.k === 'hole' && piece.variable !== undefined ? this.hasPlaces(piece.variable) : !isSomewhere(piece),
      ),
    );
  }

  /** The number of what a key tells from anything else (`recordsAt`). */
  private numberAt(key: string): number {
    const known = this.recordsAt.get(key) ?? this.numbered();
    this.recordsAt.set(key, known);
    return known;
  }

  /** The number of the record that the variable of a class holds now, of each object that has one. */
  private recordOf(held: HeldVar, through: ObjectReached | undefined): number {
    const key = `record ${String(held.id)} of ${String(through?.of ?? 'this')}`;
    this.recordsRead.set(held, (this.recordsRead.get(held) ?? new Set()).add(key));
    return this.numberAt(key);
  }

  /** Notes that the variable of a class can hold another record now, of whichever object. */
  private holdsAnother(held: HeldVar): void {
    for (const key of this.recordsRead.get(held) ?? []) this.recordsAt.delete(key);
    const turn = this.turnsOf.get(held);
    if (turn !== undefined) this.turnsOf.set(held, turn + 1);
    this.recordsRead.delete(held);
    for (const local of this.context.own?.keys() ?? []) if (local.ofClass === held) this.values.delete(local);
  }

  /** Whether code gives a variable of a class something after the constructor of the class ran. */
  private canChangeLater({ member }: HeldVar): boolean {
    const before = this.changingLater.get(member);
    if (before !== undefined) return before;
    const can = [...this.giversOf(foldName(this.shortName(member)))].some((key) => {
      const giver = this.methods.get(key);
      return giver?.name !== '<init>' || giver.owner !== member.owner;
    });
    this.changingLater.set(member, can);
    return can;
  }

  /** The number of what a variable holds now. */
  private numberNow(variable: Local | VarInfo): number {
    const value = this.values.get(variable) ?? this.numbered();
    this.values.set(variable, value);
    return value;
  }

  /**
   * The variable that an expression names, with its type, and whether only code that names it changes what it holds: a
   * list or a map that the member makes and hands to nothing that can change it unseen, and any local variable that holds
   * neither. Any method can give a variable of a class something else.
   */
  private variableAt(
    expr: Expr,
  ): { readonly variable: Local | VarInfo; readonly type: Type; readonly isOwn: boolean } | undefined {
    const name = expr.kind === 'name' ? foldName(expr.name.text) : undefined;
    const local = name === undefined ? undefined : this.lookup(name);
    if (name === undefined || local === undefined) {
      const variable = this.varNamed(expr, this.context.cls, (one) => this.lookup(one) !== undefined);
      if (variable === undefined) return undefined;
      return { variable, type: this.resolveType(variable.type, variable.owner), isOwn: false };
    }
    const { letGo, mapsLetGo, ofNew } = this.context;
    const isHeld = local.type.k === 'list' || local.type.k === 'map';
    const isKept = letGo?.has(name) !== false || mapsLetGo?.has(name) !== false || ofNew?.has(name) !== true;
    return { variable: local, type: local.type, isOwn: local.ofClass === undefined && !(isHeld && isKept) };
  }

  /**
   * Notes that the code gives a variable something else, or, where `moved` is the type of the list or the map it holds,
   * changes which items that has where. What another variable holds can be the same list.
   */
  private gives(expr: Expr, moved?: Type): void {
    const named = expr.kind === 'index' ? expr.target : expr;
    const at = this.variableAt(named);
    if (at !== undefined) this.values.delete(at.variable);
    if ((expr.kind === 'index' || moved !== undefined) && at?.isOwn !== true) this.forgets(moved ?? at?.type);
  }

  /**
   * Notes that code which the member does not show changed what it can reach: any list or map of a type, or whatever a
   * method can change.
   */
  private forgets(type?: Type): void {
    for (const [variable, own] of this.shared) {
      if (type !== undefined && !canBeSame(own, type)) continue;
      this.values.delete(variable);
      this.shared.delete(variable);
    }
  }

  /** Notes that a method can change the lists and the maps that it is handed. */
  private movesIn(args: readonly Expr[]): void {
    for (const arg of args) {
      const at = this.variableAt(arg);
      if (at?.type.k === 'list' || at?.type.k === 'map') this.values.delete(at.variable);
    }
  }

  /**
   * The number of the record that a variable holds which the code gives another one elsewhere, while it holds this one, or
   * `undefined` for one whose record the member changes. The fields that the code reads of it go together
   * (decision record 0259).
   */
  private recordNow(expr: Expr, local: Local): number | undefined {
    const name = folded(expr);
    const isOne = local.type.k === 'record' && name !== undefined && this.context.changed?.has(name) !== true;
    return isOne ? this.numberNow(local) : undefined;
  }

  /** What tells the value of an expression from that of others for as long as nothing changes it, where that is known. */
  private valueKey(expr: Expr): string | undefined {
    if (expr.kind === 'literal') return `is ${foldName(expr.text)}`;
    if (expr.kind === 'string') return `text ${expr.raw}`;
    const at = this.variableAt(expr);
    if (at === undefined || ('owner' in at.variable && (at.variable.property?.accessors.length ?? 0) > 0))
      return undefined;
    if (!at.isOwn) this.shared.set(at.variable, at.type);
    return String(this.numberNow(at.variable));
  }

  /** An item of a list or a map, with the number of its record: `rules[i]` is one record as long as neither changes. */
  private recordAt(item: Value, of: Expr | string, place: Expr): Value {
    if (item.type.k !== 'record' || item.subject !== undefined) return item;
    const [list, at] = [typeof of === 'string' ? of : this.valueKey(of), this.valueKey(place)];
    if (list === undefined || at === undefined) return item;
    return { ...item, subject: this.numberAt(`${list}, ${at}`) };
  }

  /** What a method of a text gives that is the text changed in a way that keeps its names. */
  private static ofText(target: Value, method: string, values: readonly Value[]): Value {
    const type = prim('string');
    const { texts } = target;
    const [first] = values;
    const only = first?.texts?.length === 1 && first.texts[0] !== undefined ? known(first.texts[0]) : undefined;
    const changes = ((): readonly Change[] | undefined => {
      switch (method) {
        case 'tolowercase':
          return ['lower'];
        case 'touppercase':
          return ['upper'];
        case 'trim':
          return ['trimmed-start', 'trimmed-end'];
        case 'removeend':
          return only === undefined ? undefined : [{ end: only }];
        case 'removestart':
          return only === undefined ? undefined : [{ start: only }];
        default: {
          // A part of the text, or a text with other characters (decision record 0259).
          const args = isTextMethod(method) ? argumentsKnown(values) : undefined;
          if (args !== undefined) return [{ made: { name: method, args } }];
          // Something that is not known takes the place of a part of the text (decision record 0263).
          const isOfTwo = method === 'replace' && values.length === 2 && first?.texts !== undefined;
          const replaced = isOfTwo ? replacedWith(first.texts) : undefined;
          return replaced === undefined ? undefined : [replaced];
        }
      }
    })();
    if (method === 'split') {
      // `text.split(',')`: the list of its parts (decision record 0259).
      const ofTexts: Type = { k: 'list', of: type, coll: 'list' };
      const [by, more] = argumentsKnown(values) ?? [];
      const isKnown = texts !== undefined && typeof by === 'string' && more === undefined;
      return { type: ofTexts, ...(isKnown ? { list: distinct(cutInto(texts, by)) } : {}) };
    }
    if (!KEEPS_NAMES.has(method) && !isTextMethod(method)) return VALUE;
    const made = changes === undefined || texts === undefined ? undefined : changedAs(texts, changes);
    return made === undefined ? { type } : { type, texts: distinct(made) };
  }

  // -------------------------------------------------------------- calls

  /**
   * A call without anything in front: a method of the class or of a class it extends, of the closest class around it
   * that has one of the name. `this(...)` calls a constructor of the class, and `super(...)` one of the class it
   * extends, or that class where it declares none.
   */
  private implicit(expr: Extract<Expr, { kind: 'call' }>): Value {
    const method = foldName(expr.name.text);
    const values = expr.args.map((arg) => this.ev(arg));
    const { cls } = this.context;
    if (method === 'this' || method === 'super') {
      const of = method === 'this' ? cls : this.superOf(cls);
      if (of === undefined) {
        // `super(...)` of a class whose code is not read refers to the class.
        const hidden = method === 'super' ? this.hiddenSuperOf(cls) : undefined;
        if (hidden !== undefined) this.addCall(expr.name, hidden, 'confirmed', 'call');
        return VALUE;
      }
      const constructors = this.constructorsOf(of);
      if (constructors.length === 0 && of !== cls) {
        this.addCall(expr.name, Resolver.targetOf(of), 'confirmed', 'call');
        // With more arguments than a class that declares no constructor takes (decision record 0153).
        if (values.length > this.argumentsOfNone(of))
          this.addMissing(expr.name, of, 'call', values.length, false, true);
      } else {
        // No constructor of the class, or of the class it extends, with the number of arguments (decision record 0152).
        if (!constructors.some((one) => one.params.length === values.length)) {
          this.addMissing(expr.name, of, 'call', values.length, false, true);
        }
        this.choose(expr.name, constructors, values, undefined, 'call', expr.args, 'this');
      }
      return VALUE;
    }
    for (let at: ClassInfo | undefined = cls; at !== undefined; at = at.outer) {
      const methods = this.methodsOf(at, method).filter((one) => one.params.length === values.length);
      if (methods.length > 0) return this.choose(expr.name, methods, values, at, 'call', expr.args, 'this');
    }
    this.unknownCall(method, values.length);
    // A method that neither the class nor a class around it declares, with the number of arguments (decision record
    // 0152).
    const has: ('none' | 'outside' | undefined)[] = [];
    for (let at: ClassInfo | undefined = cls; at !== undefined; at = at.outer) has.push(this.missing(at, method));
    if (!has.includes(undefined)) this.addMissing(expr.name, cls, 'call', values.length, has.includes('outside'));
    return VALUE;
  }

  /**
   * The methods of a name that a value of `cls` has: its own, and those of the classes and interfaces it extends or
   * implements that it does not override.
   */
  private methodsOf(cls: ClassInfo, name: string): MethodInfo[] {
    const bySub = new Map<string, MethodInfo>();
    for (const at of this.ancestors(cls)) {
      for (const one of at.methods.get(name) ?? []) if (!bySub.has(one.sub)) bySub.set(one.sub, one);
    }
    return [...bySub.values()];
  }

  /**
   * The constructors of a class. An exception that declares one has those that every exception has too, without
   * arguments, with a message, a cause, or both, which Apex calls where the arguments choose them, and which call the
   * class. One that declares none is called as a class that declares none.
   */
  private constructorsOf(cls: ClassInfo): readonly MethodInfo[] {
    const declared = cls.methods.get('<init>') ?? [];
    if (declared.length === 0 || !this.isException(cls)) return declared;
    const spelled = (types: readonly string[]): string => types.map((one) => foldName(one)).join(',');
    const has = new Set(declared.map((one) => spelled(one.params.map((param) => unsystem(param.type.name)))));
    const at: Pos = { line: 0, column: 0 };
    const builtins = EXCEPTION_CONSTRUCTORS.filter((types) => !has.has(spelled(types))).map((types): MethodInfo => ({
      key: cls.key,
      owner: cls,
      name: '<init>',
      sub: `(${spelled(types)})`,
      params: types.map((name) => ({ type: { name, args: [], array: 0, at }, name: { text: '', at } })),
      returns: undefined,
      static: false,
      open: false,
      builtin: true,
      modifiers: [],
      annotations: [],
    }));
    return [...declared, ...builtins];
  }

  /** Whether a class is an exception: the class at the top of the classes it extends extends `Exception`. */
  private isException(cls: ClassInfo): boolean {
    let top = cls;
    for (const at of this.supers(cls)) top = at;
    return top.extends !== undefined && foldName(unsystem(top.extends.name)) === 'exception';
  }

  /**
   * Whether a value of a class of the snapshot can have no method of the name but those the snapshot declares.
   * `undefined` where Salesforce gives it one: a method every value has, one every exception has on an exception, and
   * one of an enum (decision record 0152). `outside` where something the snapshot does not hold can give it one
   * (decision record 0153): a class that the class, or one it extends, extends, but `Exception`, and for an abstract
   * class or an interface also an interface that it, or one it extends or implements, implements or extends. An
   * interface gives a class that is not abstract no method: it declares, or has from a class it extends, every method
   * of each interface it implements. `none` otherwise.
   */
  private missing(cls: ClassInfo, method: string): 'none' | 'outside' | undefined {
    if (cls.kind === 'enum' || OF_EVERY_VALUE.has(method)) return undefined;
    if (this.isException(cls) && OF_EVERY_EXCEPTION.has(method)) return undefined;
    const concrete = cls.kind === 'class' && !cls.abstract;
    for (const at of concrete ? this.supers(cls) : this.ancestors(cls)) {
      for (const ref of concrete ? (at.extends === undefined ? [] : [at.extends]) : at.supertypes) {
        if (this.supertypeOf(ref, at) !== undefined) continue;
        if (ref !== at.extends || foldName(unsystem(ref.name)) !== 'exception') return 'outside';
      }
    }
    return 'none';
  }

  /**
   * The most arguments a constructor of a class that declares none can take: none, as a class has no constructor from
   * another, or two for an exception, or a class that may be one through a class the snapshot does not hold, which
   * has those every exception has (decision record 0153).
   */
  private argumentsOfNone(cls: ClassInfo): number {
    let top = cls;
    for (const at of this.supers(cls)) top = at;
    return top.extends === undefined ? 0 : this.supertypeOf(top.extends, top) === undefined ? 2 : 0;
  }

  /** The class whose code is not read that a class extends. */
  private hiddenSuperOf(cls: ClassInfo): Target | undefined {
    if (cls.extends === undefined) return undefined;
    const found = this.findClass(wordsOf(cls.extends.name), cls.outer ?? cls);
    return isOpaque(found) ? found.opaque : undefined;
  }

  /**
   * The methods other than `method` that a value of a class that extends or implements `on`, at any depth, runs for
   * it: the method of the same signature the class declares, or has from a class it extends, as a class that
   * implements an interface through a method of the class it extends.
   */
  private overrides(on: ClassInfo, method: MethodInfo): MethodInfo[] {
    const found = new Set<MethodInfo>();
    const seen = new Set<ClassInfo>([on]);
    const queue = [...this.subtypesOf(on)];
    for (const at of queue) {
      if (seen.has(at)) continue;
      seen.add(at);
      const runs = this.methodsOf(at, method.name).find((one) => one.sub === method.sub);
      if (runs !== undefined && runs !== method && !runs.static) found.add(runs);
      queue.push(...this.subtypesOf(at));
    }
    return [...found];
  }

  /**
   * Reports the call of one of `methods`, the methods and constructors of the name that the call can reach. They are
   * told apart by the number of arguments, then by their types (`overload`). The method chosen is `confirmed`, and
   * each of several that the types do not tell apart `probable`. Where the call is on a value of the class `on`,
   * which can extend the class the code declares, the method of the same signature `on` has, where it is another,
   * and each method that a class that extends or implements `on` runs for it (`overrides`) are `probable` too. Gives
   * what the method gives back, where every method chosen gives back the same type, and makes an argument that every
   * method chosen takes as a list a list.
   */
  private choose(
    at: Name,
    methods: readonly MethodInfo[],
    values: readonly Value[],
    on: ClassInfo | undefined,
    via: 'call' | 'new',
    args?: readonly Expr[],
    through: ObjectReached | 'this' = 'this',
    onValue?: Expr,
  ): Value {
    const { chosen, sure } = this.overload(
      methods.filter((one) => one.params.length === values.length),
      values,
    );
    // The constructors every exception has are of the class, which each of them calls.
    const builtin = chosen.every((one) => one.builtin === true);
    /** The methods that can run for the call. */
    const run = new Set<MethodInfo>(chosen);
    for (const one of chosen) {
      // `this(message)` of an exception calls a constructor of Salesforce.
      if (one.builtin === true && via === 'call' && one.owner === this.context.cls) continue;
      this.addCall(at, Resolver.targetOf(one), sure || builtin ? 'confirmed' : 'probable', via);
      if (on === undefined || !one.open) continue;
      const runs = this.methodsOf(on, one.name).find((each) => each.sub === one.sub);
      if (runs !== undefined && runs !== one) {
        this.addCall(at, Resolver.targetOf(runs), 'probable', via);
        run.add(runs);
      }
      for (const override of this.overrides(on, runs ?? one)) {
        this.addCall(at, Resolver.targetOf(override), 'probable', via);
        run.add(override);
      }
    }
    values.forEach((value, index) => {
      if (chosen.length === 0) return;
      const lists = chosen.every((one) => {
        const type = this.paramType(one, index);
        return type.k === 'list' || type.k === 'map';
      });
      if (lists) this.asList(value);
    });
    for (const one of run) {
      if (one.builtin === true) continue;
      this.noteCall(one, args, values);
      const reached = this.context.reached?.get(one) ?? new Set();
      this.context.reached?.set(one, reached.add(through === 'this' ? through : this.whereIs(onValue, through)));
      this.noteHanded(one, args, values);
      if (through === 'this' || through.isNew !== true) this.context.onOld?.add(one);
    }
    if (args !== undefined) {
      const isOfNew = onValue === undefined && through !== 'this' && through.isNew === true;
      // A constructor that runs a query of its object reads there what it gave the object.
      if (isOfNew) this.givesTexts(at, run, values, args, through);
      this.replay(at, run, values, args, through, isOfNew ? { ...at.at, ofNew: true } : Resolver.placeOf(onValue));
      this.fill(at, run, values, args);
      this.filledWithRecords(at, run, values, args);
      this.showsTexts(at, run, through);
      if (!isOfNew) this.givesTexts(at, run, values, args, through);
      this.othersGive(run, through);
    }
    this.notesGiven(run, through);
    this.othersHold(run, through);
    const [first] = chosen;
    if (first === undefined) return VALUE;
    const spelled = (one: MethodInfo): string => (one.returns === undefined ? '' : typeText(one.returns));
    if (!chosen.every((one) => spelled(one) === spelled(first))) return VALUE;
    const type = this.resolveType(first.returns, first.owner);
    if (args !== undefined && Resolver.ofMetadata(type)) return { type: this.recordsGiven(type, run, args) };
    if (type.k === 'instance') {
      const [made, ...others] = new Set([...run].map((one) => this.work(one.key)?.made));
      if (made === undefined || others.length > 0) return { type };
      const own = this.forThisCall(run, at, through);
      if (own !== undefined) {
        const { from } = this.context;
        const ofOwn = own.isStatic ? { from } : this.onWhich(through);
        const object = { of: this.numbered(), by: from, made: own.made, isNew: true, ...ofOwn } as const;
        this.classAt.set(own.made, own.cls);
        this.makerAt.set(own.made, from);
        this.begins(object);
        const below = [...run].map((one) => this.runBelow(one.key));
        const gives = below.includes(undefined) ? null : new Set(below.flatMap((one) => [...(one?.gives ?? [])]));
        this.givenOn.set(Resolver.madeBy(object), gives);
        if (args !== undefined) this.holdsAsGiven(object, run, at, values, args, through, own.place);
        return { type, object };
      }
      const ofOwn = [...run].every((one) => this.work(one.key)?.isOwn === true);
      const kept = this.keptForCall(run, made, values, args)?.made ?? made;
      const object = { of: this.numbered(), made: kept, ...(ofOwn ? this.onWhich(through) : {}) };
      this.begins(object);
      if (args !== undefined) this.holdsAsGiven(object, run, at, values, args, through);
      return { type, object };
    }
    const ofAny = isOfAnyObject(type);
    const ofList = this.isFollowedAsList(type);
    if ((!ofAny && !ofList && (type.k !== 'prim' || type.name !== 'string')) || args === undefined) return { type };
    // A text that a method of the snapshot gives back, with what the call gives its parameters.
    const texts = values.map((value, index) => {
      const arg = args[index];
      if (arg === undefined) return undefined;
      return (isBoolean(value.type) ? this.flagHanded(arg) : undefined) ?? this.textsOf(value, arg);
    });
    const objects = this.withSeveral(
      values.map((value, index) => {
        const taking = [...run].find((one) => this.takesObject(one, index));
        return taking === undefined ? undefined : this.objectGiven(value, args[index], this.paramType(taking, index));
      }),
    );
    const given = [...texts, ...objects];
    const shown = [
      ...args.map((arg, index) => this.shown(arg, values[index] ?? VALUE)),
      ...objects.map((one) => Resolver.shownObject(one)),
    ];
    // The type the method declares is what chooses an overload that is given it.
    const lists = this.listsThrough(through);
    const givenTo = (one: MethodInfo): readonly (Given | undefined)[] => this.withLists(one, values, args, given);
    // The map of a global describe, which a method gives back (decision record 0259).
    const [byName, ...more] = new Set([...run].map((one) => this.work(one.key)?.byName));
    if (type.k === 'map' && byName !== undefined && more.length === 0)
      return { type: { k: 'describes', gives: byName }, declared: type };
    if (ofAny) return { type: this.objectsGivenBack(type, run, at, givenTo, shown, lists, through), declared: type };
    const { texts: made } = this.textGivenBack(type, run, at, givenTo, shown, lists, through);
    // The items of a list that a method gives back (decision record 0259), or a text.
    return made === undefined ? { type } : ofList ? { type, list: made } : { type, texts: made };
  }

  /** What a call gives a method, with each list and each map of lists that the method follows as the call has it. */
  private withLists(
    one: MethodInfo,
    values: readonly Value[],
    args: readonly Expr[],
    given: readonly (Given | undefined)[],
  ): readonly (Given | undefined)[] {
    const kinds = this.kindsOf(one);
    if (!kinds.includes('list') && !kinds.includes('map')) return given;
    return given.map((texts, index) => {
      const [value, arg] = [values[index], args[index]];
      if (value === undefined || arg === undefined) return texts;
      if (kinds[index] === 'list') return this.listGiven(value, arg);
      return kinds[index] === 'map' ? this.mapGiven(value, arg, given) : texts;
    });
  }

  /**
   * What a method without parameters gives back of an object of which nothing says who made it: the same at each call, but
   * for its place and what ties the object together, so it is worked out once.
   */
  private asBefore(
    method: MethodInfo,
    template: Texts,
    { at }: Name,
    through: ObjectReached | 'this' = 'this',
  ): Texts | undefined {
    if (through === 'this' || through.by !== undefined || through.made !== undefined) return undefined;
    if (this.context.quiet || this.context.uses !== undefined || method.params.length > 0) return undefined;
    let known = this.givenBefore.get(method.key);
    if (known === undefined) {
      const any = { of: ANY_OBJECT };
      known = { texts: usedAt(textsThrough(template, any), at, [], [], undefined, this.listsThrough(any)), at };
      this.givenBefore.set(method.key, known);
    }
    return ofObject(known.texts, known.at, at, through.of);
  }

  /** What a call says of the object that a method runs on, for an object that the method makes (`ObjectReached.from`). */
  private onWhich(through: ObjectReached | 'this'): Pick<ObjectReached, 'from' | 'on'> {
    if (through === 'this') return { from: this.context.from };
    const { of, made } = through;
    return { on: made === undefined ? { of } : { of, made } };
  }

  /** What a method says of its own object, as it is of the object that a call is made on (`textsThrough`). */
  private textsOfCall(method: MethodInfo, texts: Texts, through: ObjectReached | 'this'): Texts {
    const told = new Map<ObjectReached, ObjectReached>();
    const named = (object: ObjectReached): ObjectReached | undefined => {
      const { from, ...rest } = object;
      if (from !== method.key) return undefined;
      const now = told.get(object) ?? { ...rest, ...this.onWhich(through) };
      told.set(object, now);
      return now;
    };
    return textsOn(through === 'this' ? texts : textsThrough(texts, through), named);
  }

  /** The text that a call of the methods `run` gives (`choose`). */
  private textGivenBack(
    type: Type,
    run: ReadonlySet<MethodInfo>,
    at: Name,
    givenTo: (one: MethodInfo) => readonly (Given | undefined)[],
    shown: readonly Shown[],
    lists: HeldLists,
    through?: ObjectReached | 'this',
  ): Value {
    const texts: Texts[] = [];
    for (const one of run) {
      const template = this.template(one);
      if (template === undefined) return { type };
      // A method that calls itself was worked out without what it does then: a call chooses none of its ways.
      const chooses = this.looping.has(one.key) ? [] : shown;
      const own = through === undefined ? template : this.textsOfCall(one, template, through);
      const made =
        this.asBefore(one, template, at, through) ?? usedAt(own, at.at, givenTo(one), chooses, undefined, lists);
      texts.push(this.context.quiet ? made : asCalled(made, (param) => this.valuesOfParam(param), this.ownHeld));
    }
    return { type, texts: eitherText(texts) };
  }

  /**
   * The type of the records of any object that a call of the methods `run` gives (decision record 0257): of the objects
   * of what each gives back, with what the call gives its parameters. Any object, where one of them can give any, calls
   * itself, also through others, or can be overridden by code outside the snapshot.
   */
  private objectsGivenBack(
    type: Type,
    run: ReadonlySet<MethodInfo>,
    at: Name,
    givenTo: (one: MethodInfo) => readonly (Given | undefined)[],
    shown: readonly Shown[],
    lists: HeldLists,
    through: ObjectReached | 'this',
  ): Type {
    const all: Texts[] = [];
    for (const one of run) {
      const objects = this.looping.has(one.key) ? undefined : this.work(one.key)?.objects;
      if (objects === undefined || objects.length === 0) return type;
      if (one.open && Resolver.globalAround(one.owner)) return type;
      const own = this.textsOfCall(one, objects, through);
      all.push(usedAt(own, at.at, givenTo(one), shown, undefined, lists));
    }
    // What the call gives `null`, or a list of one object for one of several (`withOthers`), names nothing.
    const objects = eitherText(all).filter((text) => !isNone(text));
    return objects.some(
      (text) =>
        'name' in nameIn(text) ||
        holdsParam([text]) ||
        // What the object holds that the member is of is left to the calls of the member too (decision record 0263).
        this.holdsOwn([text]) ||
        text.some((piece) => piece.k === 'hole' && piece.arg !== undefined),
    )
      ? ofObjects(type, objects)
      : type;
  }

  /**
   * The methods of one name and number of parameters that the types of the arguments choose: the one they fit, or
   * of several, the one they fit as they are, or the one whose parameters each fit the parameters of the others, as
   * Apex chooses. `sure` is false where the types do not tell them apart, also where the type of an argument is not
   * known here: then every method they can fit is chosen.
   */
  private overload(
    methods: readonly MethodInfo[],
    values: readonly Value[],
  ): { chosen: readonly MethodInfo[]; sure: boolean } {
    if (methods.length <= 1) return { chosen: methods, sure: true };
    // A parameter of the same type in every method does not tell them apart.
    const spelled = (one: MethodInfo, index: number): string => {
      const type = one.params[index]?.type;
      return type === undefined ? '' : typeText(type);
    };
    const differ = values.map((_, index) =>
      methods.some((one) => spelled(one, index) !== spelled(methods[0] ?? one, index)),
    );
    const fitOf = (one: MethodInfo): Fit =>
      worst(
        values.map((value, index) =>
          differ[index] === true ? this.fits(value.declared ?? value.type, this.paramType(one, index)) : 'exact',
        ),
      );
    const scored = methods.map((one) => ({ one, fit: fitOf(one) }));
    const fitting = scored.filter((each) => each.fit !== 'no');
    const [only] = fitting;
    if (fitting.length === 1 && only !== undefined) return { chosen: [only.one], sure: true };
    if (fitting.length === 0) return { chosen: methods, sure: false };
    // A method that takes each argument as the type it is of is more specific than any other that takes them, also
    // where it is not known whether another takes them.
    const exact = fitting.filter((each) => each.fit === 'exact');
    const [one] = exact;
    if (exact.length === 1 && one !== undefined) return { chosen: [one.one], sure: true };
    const all = fitting.map((each) => each.one);
    if (fitting.some((each) => each.fit === 'unknown')) return { chosen: all, sure: false };
    // `null` fits every parameter alike, so the parameters it is given to do not make a method more specific.
    const narrower = (a: MethodInfo, b: MethodInfo): boolean =>
      a.params.every((_, index) => {
        if (isNull(values[index]?.type ?? OTHER)) return true;
        const fit = this.fits(this.paramType(a, index), this.paramType(b, index));
        return fit === 'exact' || fit === 'wider';
      });
    const specific = all.filter((a) => all.every((b) => a === b || narrower(a, b)));
    return specific.length === 1 ? { chosen: specific, sure: true } : { chosen: all, sure: false };
  }

  private paramType(method: MethodInfo, index: number): Type {
    return this.resolveType(method.params[index]?.type, method.owner);
  }

  /**
   * How a value of the type `from` fits a parameter of the type `to`. `null` fits every type, and every value fits
   * `Object`. Where the type of either is not known here, such as a field of a record or a class whose code is not
   * read, it is not known, as between two types of Salesforce, which can extend one another. A primitive value fits
   * only a primitive type, and a value of a type of Salesforce no primitive type and no class of the snapshot.
   */
  private fits(from: Type, to: Type): Fit {
    if (isNull(from)) return 'wider';
    if (isObjectType(to)) return isObjectType(from) ? 'exact' : 'wider';
    const vague = to.k === 'other' || to.k === 'named' || to.k === 'opaque';
    switch (from.k) {
      case 'prim':
        if (to.k !== 'prim') return 'no';
        if (from.name === to.name) return 'exact';
        if (from.name === 'string' && to.name === 'id') return 'unknown';
        return WIDER.get(from.name)?.has(to.name) === true ? 'wider' : 'no';
      case 'named':
        if (to.k === 'named') return foldName(from.name) === foldName(to.name) ? 'exact' : 'unknown';
        // A type of Salesforce that is no object the analysis knows can be an object all the same.
        return to.k === 'other' || to.k === 'opaque' || to.k === 'record' ? 'unknown' : 'no';
      case 'record':
        // A record is of no type of Salesforce but its object, `SObject` and `Object`, which an object the analysis
        // does not know is not (`named`).
        if (to.k !== 'record') return to.k === 'other' ? 'unknown' : 'no';
        if (to.object === undefined) return from.object === undefined ? 'exact' : 'wider';
        if (from.object === undefined) return 'unknown';
        return foldName(from.object) === foldName(to.object) ? 'exact' : 'no';
      case 'list': {
        if (to.k !== 'list') return to.k === 'other' ? 'unknown' : 'no';
        if (from.coll !== undefined && to.coll !== undefined && from.coll !== to.coll) return 'no';
        const items = this.fits(from.of, to.of);
        // An `Iterable` takes a list and a set.
        return items === 'exact' && to.coll === undefined && from.coll !== undefined ? 'wider' : items;
      }
      case 'map':
        if (to.k !== 'map') return to.k === 'other' ? 'unknown' : 'no';
        return worst([this.fits(from.key, to.key), this.fits(from.value, to.value)]);
      case 'instance':
        if (to.k !== 'instance') return vague ? 'unknown' : 'no';
        if (from.cls === to.cls) return 'exact';
        return [...this.ancestors(from.cls)].includes(to.cls) ? 'wider' : 'no';
      case 'fieldToken':
        if (to.k !== 'fieldToken') return to.k === 'other' || to.k === 'opaque' ? 'unknown' : 'no';
        if (from.described === undefined || to.described === undefined) return 'unknown';
        return from.described === to.described ? 'exact' : 'no';
      case 'objectToken':
      case 'describe':
        if (to.k === from.k) return 'exact';
        return to.k === 'other' || to.k === 'opaque' ? 'unknown' : 'no';
      case 'records':
        // The map of the records of a custom metadata type by their names.
        return this.fits({ k: 'map', key: prim('string'), value: { k: 'record', object: from.object } }, to);
      case 'fieldSetMap':
        // The map of the field sets of an object by their names.
        return this.fits({ k: 'map', key: prim('string'), value: { k: 'named', name: 'Schema.FieldSet' } }, to);
      default:
        return 'unknown';
    }
  }

  /** What a call of a method or a constructor, or of a class that declares none, refers to. */
  private static targetOf(of: MethodInfo | ClassInfo): { to: ComponentKey; toType: string } {
    return { to: of.key, toType: ('owner' in of ? of.owner : of).unit.type };
  }

  /** `record.get(token)` and `record.put(token, value)`: the token names the field it reads or writes. */
  private byToken(value: Value, arg: Expr, kind: 'reads' | 'writes'): void {
    const { type } = value;
    const at = anchor(arg);
    if (type.k !== 'fieldToken' || type.object === undefined || type.field === undefined || at === undefined) return;
    const checked = this.schema.field(type.object, type.field);
    if (type.text === undefined) {
      this.retract(value.made);
      this.add(at, kind, checked, 'token', { object: type.object });
      return;
    }
    // A token that a text named stays a name in a text: read where the text stands when the code reads it right
    // there (`record.get(fields.getMap().get('Amount__c'))`), and where the code uses the token otherwise.
    const made = value.made ?? [];
    this.retract(made);
    this.add(made.length > 0 ? type.text : at, kind, checked, 'text', { object: type.object });
  }

  /** A method of `Database` or of `EventBus`. */
  private system(namespace: Namespace, expr: Extract<Expr, { kind: 'call' }>): Value {
    const method = foldName(expr.name.text);
    const { args } = expr;
    const [first, second] = args;
    const op =
      namespace === 'database'
        ? DATABASE_DML.get(method)
        : namespace === 'eventbus' && method === 'publish'
          ? 'publish'
          : undefined;
    if (op !== undefined && first !== undefined) {
      this.dml(expr.name, op, [this.ev(first)], this.accessLevel(args.slice(1)));
      if (op === 'upsert' && second !== undefined) {
        // The field that says which record is which: a field token, here or in a constant.
        const at = anchor(second);
        const token = this.ev(second);
        if (at !== undefined) this.upsertToken(token, at);
        for (const arg of args.slice(2)) this.ev(arg);
      } else for (const arg of args.slice(1)) this.ev(arg);
      return VALUE;
    }
    const rest = (from: number): void => {
      for (const arg of args.slice(from)) this.ev(arg);
    };
    const binds = TEXT_QUERIES.get(method);
    if (first !== undefined && namespace === 'database' && binds !== undefined) {
      // `Database.query(soql)`: the text of a query, which `AccessLevel` can make run as the user, as it can a query
      // the call is given as it is (`Database.getQueryLocator([SELECT ...])`).
      const mode = this.accessLevel(args.slice(1));
      const value = first.kind === 'soql' ? this.withGivenMode(mode, () => this.ev(first)) : this.ev(first);
      const read = this.withGivenMode(mode, () => this.textQuery(first, value, 'soql', binds, expr.name));
      rest(1);
      // What `getQueryLocator` gives finds the records of the query, which `start` of a batch job gives back.
      if (method === 'getquerylocator' && this.context.uses !== undefined) {
        const { from } = this.context;
        this.located.set(from, distinct([...(this.located.get(from) ?? []), ...(value.texts ?? [])]));
      }
      if (method === 'getquerylocator') return { ...VALUE, objects: Resolver.objectsOf({ type: read ?? value.type }) };
      if (!DATABASE_QUERIES.has(method)) return VALUE;
      return { type: read?.k === 'list' ? read : { k: 'list', of: { k: 'record', object: undefined } } };
    }
    if (first !== undefined && namespace === 'search' && (method === 'query' || method === 'find')) {
      const value = this.ev(first);
      const read = this.withGivenMode(this.accessLevel(args.slice(1)), () =>
        this.textQuery(first, value, 'sosl', true, expr.name),
      );
      rest(1);
      return method === 'query' && read !== undefined ? { type: read } : VALUE;
    }
    if (namespace === 'schema' && method === 'getglobaldescribe') {
      rest(0);
      return { type: { k: 'describes', gives: 'token' } };
    }
    if (first !== undefined && namespace === 'schema' && method === 'describesobjects') {
      const value = this.describeObjects(first, this.ev(first), expr.name);
      rest(1);
      return value;
    }
    if (namespace === 'type' && method === 'forname') return this.forNameText(expr);
    rest(0);
    if (namespace === 'database' && DATABASE_QUERIES.has(method)) {
      return { type: { k: 'list', of: { k: 'record', object: undefined } } };
    }
    return VALUE;
  }

  // -------------------------------------------------------------- names in texts

  /** A reference to an object of which a text names something that is not known: `possible` (decision record 0012). */
  private possible(at: Pos, kind: 'reads' | 'writes' | 'references', object: string, part = true): void {
    // Where a parameter enters the text, the calls of the method say what it names.
    if (this.silent(at) || this.nones.has(at)) return;
    const checked = this.schema.object(object);
    // An object that nothing defines has no field that the snapshot holds, and a name of it says that it is not
    // found.
    if (checked.target.to === null) return;
    this.add({ text: object, at }, kind, checked, 'text', { tier: 'possible', part });
  }

  /**
   * The warning that nothing says which object the field a text names is of, or which object the relationship the
   * record was reached through leads to.
   */
  private fieldNotKnown(name: Name, record?: RecordType, access: Access = 'read', step = false): void {
    if (foldName(name.text) === 'id') return;
    this.naming('text', () => {
      if (record?.through !== undefined) this.dot({ type: record }, name, access, step);
      else {
        this.warn(name, 'PATH_NOT_FOLLOWED', Resolver.ofNoObject(name.text, 1), {
          ...{ notFollowed: [name.text], endsAt: 'field', origin: 'parser:apex' },
        });
      }
    });
  }

  /**
   * The warning that a name the code holds in a text is not known here: of a field of an object nothing says, of an
   * object, of a class, or the text of a query or a search as a whole. It stands where the text is not known, or at
   * `sink` where nothing says where that is.
   */
  private nameNotKnown(
    at: Pos | undefined,
    sink: Name,
    what: 'field' | 'field set' | 'object' | 'class' | 'named credential' | 'query' | 'search',
  ): void {
    const message =
      what === 'field'
        ? 'the name of the field is a text that is not known here, and nothing says which object it is a field of, so it was not followed.'
        : what === 'field set'
          ? 'the name of the field set is a text that is not known here, and nothing says which object it is of, so the fields it holds were not followed.'
          : what === 'object'
            ? 'the name of the object is a text that is not known here, so it was not followed.'
            : what === 'class'
              ? 'the name of the class is a text that is not known here, so it was not followed.'
              : what === 'named credential'
                ? 'the address of the request is a text that is not known here, so the named credential it can name was not followed.'
                : `the text of the ${what} is not known here, so what it reads was not followed.`;
    // Only an object can be named by a name of an object, and only a named credential by the address of a request.
    const ends = what === 'object' ? { endsAt: 'object' } : what === 'named credential' ? { endsAt: 'credential' } : {};
    this.naming('text', () =>
      this.warn({ text: '', at: at ?? sink.at }, 'PATH_NOT_FOLLOWED', message, {
        notFollowed: [],
        ...ends,
        origin: 'parser:apex',
      }),
    );
  }

  /** The name of a whole text, at the place of its first character, or at `sink`. */
  private static named(name: { readonly text: string; readonly at: Pos | undefined }, sink: Name): Name {
    return { text: name.text, at: name.at ?? sink.at };
  }

  /** `record.get(name)` and `record.put(name, value)`: a token or a text names the field that is read or written. */
  private byName(arg: Expr, kind: 'reads' | 'writes', record: RecordType, sink: Name): Texts | undefined {
    const value = this.ev(arg);
    if (value.type.k === 'fieldToken') {
      this.byToken(value, arg, kind);
      return undefined;
    }
    if (!Resolver.isText(value)) return undefined;
    const texts = this.textsOf(value, arg);
    for (const one of Resolver.waysToRead(record)) {
      if (one.k === 'beyond') {
        for (const text of texts) this.beyondNamed(one, text, sink);
        continue;
      }
      if (one.named !== undefined) {
        // A name that the object of a call lacks can be one of what else the record can be.
        this.namedOfObjects(one.named, texts, { kind, ...(one.beside === undefined ? {} : { asks: true }) }, sink);
        continue;
      }
      this.atSink({ k: 'field', kind, record: one }, sink, [texts]);
      this.namedField(texts, kind, one, sink);
    }
    return texts;
  }

  /**
   * What `record.get(name)` gives (decision record 0264): of a record of a custom metadata type, where each text that the
   * name can be is known, what the records hold in the field of that name, as `record.Name` gives it (`heldIn`). Of a
   * name that the calls of the method give, that of each field that the code names anywhere (`fieldsWritten`), for the
   * calls that give it.
   */
  private heldByName(record: RecordType, names: Texts | undefined, at: Name, subject: number | undefined): Value {
    const value: Value = { type: prim('object') };
    if (names === undefined || record.or !== undefined || !/__mdt$/i.test(record.object ?? '')) return value;
    const all: Text[] = [];
    const ways: { readonly text: string; readonly of: readonly Condition[] }[] = [];
    for (const name of names) {
      const text = known(name);
      const param = text === undefined ? handedOn([name]) : undefined;
      const written = param === undefined ? [] : this.fieldsWritten(record.object ?? '');
      if (text !== undefined) ways.push({ text, of: conditionsOf(name) });
      else if (param === undefined || written.length === 0) return value;
      else {
        const isOne = (is: boolean, values: readonly string[]): readonly Condition[] => [
          ...conditionsOf(name),
          { param, is, values, folded: true },
        ];
        ways.push(...written.map((one) => ({ text: one, of: isOne(true, [one]) })));
        all.push(...under([holeText(at.at, 'text')], isOne(false, written)));
      }
    }
    for (const { text, of } of ways) {
      const held = this.heldIn(record, { text, at: at.at }, value, subject).texts;
      if (held === undefined) return value;
      all.push(...under(held, of).filter((one) => canHold(conditionsOf(one))));
      if (all.length > MOST_HELD) return value;
    }
    // The member that is reported reads only the fields that its calls name.
    const texts = this.context.method === undefined ? all : asCalled(all, (param) => this.valuesOfParam(param));
    return { ...value, texts: distinct(texts), byRecords: true };
  }

  /** The fields of a custom metadata type that a text in the code names and whose texts the records hold. */
  private fieldsWritten(type: string): readonly string[] {
    this.literals ??= literalsIn([...this.members.values()].flatMap((one) => bodiesOf(one.part.syntax)));
    const key = foldName(type);
    const kept = this.writtenFields.get(key);
    if (kept !== undefined) return kept;
    const fields = this.literals.filter((one) => this.schema.held(type, one) !== undefined);
    this.writtenFields.set(key, fields);
    return fields;
  }

  /** `getSObjectType()` of a record, or of a list of such. */
  private static tokenOf(record: RecordType): Value {
    return { type: { k: 'objectToken', object: record.object, ...byText(record), ...byName(record) } };
  }

  /** The number of the variable that holds the record of which a field is read (`Local.subject`). */
  private subjectOf(target: Value, written: Expr): number | undefined {
    const local = written.kind === 'name' ? this.lookup(foldName(written.name.text)) : undefined;
    return local === undefined ? target.subject : (local.subject ?? this.recordNow(written, local));
  }

  /** A name in a text after one that was not followed, which joins its warning. */
  private beyondNamed(way: Extract<Type, { k: 'beyond' }>, text: Text, sink: Name): Type {
    const found = nameIn(text);
    if (!('name' in found)) return way;
    return this.naming('text', () => this.dot({ type: way }, Resolver.named(found.name, sink), 'read', false).type);
  }

  /** The field each text names, which a record of `record` reads or writes. */
  private namedField(texts: Texts, kind: 'reads' | 'writes', record: RecordType, sink: Name): void {
    this.asOneUse(() => {
      this.eachNamedField(texts, kind, record, sink);
    });
  }

  private eachNamedField(texts: Texts, kind: 'reads' | 'writes', record: RecordType, sink: Name): void {
    const { object } = record;
    // What `get` reads of a row of a query with an aggregate function is no field: the query reads the fields.
    if (object !== undefined && isRowOfAggregates({ k: 'named', name: object })) return;
    // A field that a call asks for by its key is one of the object, whether or not the object is known to have it.
    const ofOthers = this.ofOtherEntries(
      texts.map((text) => ({ object: this.isAsked(text) ? undefined : object, text })),
    );
    for (const [index, text] of texts.entries()) {
      if (ofOthers.has(index)) continue;
      this.own(text);
      this.reading(text);
      const found = fieldIn(text);
      if ('unknown' in found && this.isUnsaid(found)) continue;
      if ('name' in found) {
        const name = Resolver.named(found.name, sink);
        if (Resolver.isNameOfItsObject(record, name) || this.isOfAnother(record, name)) continue;
        if (object === undefined) this.fieldNotKnown(name, record, kind === 'reads' ? 'read' : 'write');
        else if (kind === 'reads' && this.isNoField(object, name.text, text)) continue;
        else {
          this.naming('text', () =>
            this.field(object, name, kind === 'reads' ? 'read' : 'write', false, record.guessed),
          );
        }
      } else if (object !== undefined) this.possible(found.unknown ?? sink.at, kind, object);
      else this.nameNotKnown(found.unknown, sink, 'field');
    }
  }

  /**
   * `record.getSObject(name)`, `record.getSObjects(name)` and `record.putSObject(name, value)`: a text names a
   * relationship, or a child relationship, which is read as the code reads one after a dot.
   */
  private byRelationship(arg: Expr, method: string, record: RecordType, sink: Name): Value {
    const value = this.ev(arg);
    if (!Resolver.isText(value)) return this.namedRelationship([], method, record, sink);
    const texts = this.textsOf(value, arg);
    return Resolver.waysToRead(record)
      .map((one): Value => {
        if (one.k === 'record') return this.relationshipOf(texts, method, one, sink);
        return { type: texts.map((text) => this.beyondNamed(one, text, sink))[0] ?? one };
      })
      .reduce((x, y) => ({ ...x, type: this.eitherEnd(x.type, y.type) }));
  }

  private relationshipOf(texts: Texts, method: string, record: RecordType, sink: Name): Value {
    if (record.named !== undefined) {
      const children = method === 'getsobjects';
      const kind = method === 'putsobject' ? 'writes' : 'reads';
      const found = this.namedOfObjects(
        record.named,
        texts,
        {
          ...{ kind, ...(children ? { children } : { step: true }) },
          ...(record.beside === undefined ? {} : { asks: true }),
        },
        sink,
      );
      if (found !== undefined && kind === 'reads') return { type: textMarked(found.type, true) };
      return kind === 'writes' ? VALUE : this.namedRelationship([], method, record, sink);
    }
    this.atSink({ k: 'relationship', method, record }, sink, [texts]);
    return this.asOneUse(() => this.namedRelationship(texts, method, record, sink));
  }

  /** The relationship each text names, of a record of `record`, with what `method` gives through it. */
  private namedRelationship(texts: Texts, method: string, record: RecordType, sink: Name): Value {
    const { object } = record;
    const children = method === 'getsobjects';
    const write = method === 'putsobject';
    const none: Value = {
      type: children ? { k: 'list', of: { k: 'record', object: undefined } } : { k: 'record', object: undefined },
    };
    const found: Value[] = [];
    for (const text of texts) {
      this.own(text);
      this.reading(text);
      const one = nameIn(text);
      if ('unknown' in one && this.isUnsaid(one)) continue;
      if ('name' in one) {
        const name = Resolver.named(one.name, sink);
        if (this.isOfAnother(record, name)) continue;
        if (object === undefined) this.fieldNotKnown(name, record, write ? 'write' : 'read', !children);
        else {
          found.push(
            this.naming('text', () =>
              children
                ? this.asList(this.field(object, name, 'read', false, record.guessed))
                : this.field(object, name, write ? 'write' : 'read', true, record.guessed),
            ),
          );
        }
      } else if (object !== undefined) this.possible(one.unknown ?? sink.at, write ? 'writes' : 'reads', object);
      else this.nameNotKnown(one.unknown, sink, 'field');
    }
    const [only] = found;
    // Only the text names the object of what it gives (decision record 0157).
    return write ? VALUE : found.length === 1 && only !== undefined ? { type: textMarked(only.type, true) } : none;
  }

  /**
   * `fields.getMap().get(name)`: a text names a field of the object, which gives its token. Where the code holds the
   * token against `null`, `asks`, it asks the object for the field (`asksForField`).
   */
  private fieldByName(arg: Expr, of: Extract<Type, { k: 'fieldMap' }>, sink: Name, asks = false): Value {
    const { object, named } = of;
    const value = this.ev(arg);
    if (!Resolver.isText(value)) return this.namedToken([], object, sink);
    const texts = this.textsOf(value, arg);
    if (asks) this.asksForField(texts, of, sink);
    if (named === undefined) {
      this.atSink({ k: 'fieldMap', object }, sink, [texts]);
      return this.namedToken(texts, object, sink);
    }
    return (
      this.namedOfObjects(named, texts, {}, sink) ?? {
        type: { k: 'fieldToken', object: undefined, field: undefined, described: false },
      }
    );
  }

  /**
   * The code asks an object whether it has a field that each of `texts` names, as `fields.getMap().containsKey(name)`
   * does (decision record 0266): of an object that lacks it, the code does without the field. Where a call gives the
   * name of the object or that of the field, the call asks.
   */
  private asksForField(texts: Texts, { object, named }: Extract<Type, { k: 'fieldMap' }>, at: Name): void {
    const sink = { k: 'asks', object, isPair: named !== undefined } as const;
    const slot = named === undefined ? texts : pairsOf(placed(this.saidHere(named), at.at), texts);
    if (holdsParam(slot) || this.holdsOwn(slot))
      this.keep({ id: this.useOf(Resolver.nameOfUse(sink), at), sink, name: at, slots: [slot] });
    this.noteAsked(slot, sink);
  }

  private noteAsked(texts: Texts, { object, isPair }: Extract<Sink, { k: 'asks' }>): void {
    for (const text of texts) {
      const [first, second] = isPair ? pairOf(text) : [undefined, text];
      const [of, field] = [first === undefined ? undefined : nameIn(first), fieldIn(second)];
      if ('name' in field)
        this.askedFor.add(askedName((of !== undefined && 'name' in of ? of.name.text : object) ?? '', field.name.text));
    }
  }

  /** Whether the code holds a call against `null`, at once or through the variable it declares with it. */
  private isHeldAgainstNull(call: Expr): boolean {
    const { bodies = [] } = this.context;
    const known = HELD_AGAINST_NULL.get(bodies) ?? heldAgainstNull(bodies);
    HELD_AGAINST_NULL.set(bodies, known);
    return known.has(call);
  }

  /**
   * The field that each of `texts` names of each object that `named` names, which the code uses as `use` says (decision
   * records 0238 and 0257), with its value where it is one field.
   */
  private namedOfObjects(named: Texts, texts: Texts, use: ReadOfObject, sink: Name): Value | undefined {
    // The two are one text for a call that reads the name again: what ties them in the method is the method's. The pairs
    // of each object are texts of their own, so that as many fields are followed as of one object.
    const here = this.marked(placed(this.saidHere(named), sink.at));
    const objects = here.length > MOST_TEXTS ? [here] : here.map((one): Texts => [one]);
    const pairs = objects.map((one) => pairsOf(one, texts));
    const how: ReadOfObject = {
      ...use,
      // Where the use is one of records of several objects, a call that gives one of them judges that one alone.
      ...(use.kind !== undefined && (this.context.asksForObjects === true || here.length > 1) ? { asks: true } : {}),
      ...(use.kind !== undefined || here.some((one) => this.objectNamed([one]) !== undefined) ? { given: true } : {}),
    };
    for (const one of pairs) this.atSink({ k: 'fieldOf', ...how }, sink, [one]);
    return this.namedOf(pairs.flat(), how, sink);
  }

  /**
   * The field that each of `pairs` names of the object it names (`pairsOf`), used as `use` says: its token (decision
   * record 0238), or a read or a write of it on a record of the object (decision record 0257). A call that reads the
   * names again, and gives a part of either of the two, reports the field. Gives its value where it is one field.
   */
  private namedOf(pairs: Texts, use: ReadOfObject, sink: Name): Value | undefined {
    return this.asOneUse(() => this.eachNamedOf(pairs, use, sink));
  }

  private eachNamedOf(pairs: Texts, use: ReadOfObject, sink: Name): Value | undefined {
    const { kind = 'references' } = use;
    // Each field once: two texts can name one object.
    const found = new Map<string, Value>();
    const lacking = this.lacking(pairs, use);
    const all = pairs.map(pairOf);
    const ofOthers = this.ofOtherEntries(
      all.map(([first, text]) => {
        const one = nameIn(first);
        return { object: 'name' in one ? one.name.text : undefined, text };
      }),
    );
    const given = this.context.replay !== undefined;
    const crossed = given ? crossedAtCall(all) : all.map((pair) => isCrossed(pair));
    const sorted = all.flatMap((pair, index) => {
      const [object, field] = [nameIn(pair[0]), nameIn(pair[1])];
      if (!('name' in object) || !('name' in field)) return [];
      const isApart = crossed[index] === true;
      return [{ object: object.name.text, field: field.name.text, isApart }];
    });
    const mixed = this.mixed(
      sorted.filter((one) => one.isApart),
      (object, name) => this.isFieldOf(object, name),
      false,
      sorted.filter((one) => !one.isApart),
    );
    const notHeld = this.notHeld(
      all.map(([first, text]) => {
        const [object, field] = [nameIn(first), nameIn(text)];
        return 'name' in object && 'name' in field && isHeldByObject(first) && isHeldByObject(text)
          ? [{ object: object.name.text, name: field.name.text, pair: [first, text] as const }]
          : [];
      }),
    );
    for (const [index, [first, second]] of all.entries()) {
      if (ofOthers.has(index) || (notHeld[index] ?? []).length > 0) continue;
      const object = nameIn(first);
      const field = fieldIn(second);
      // What `get` reads of a row of a query with an aggregate function is no field: the query reads the fields.
      if ('name' in object && isRowOfAggregates({ k: 'named', name: object.name.text })) continue;
      // The method keeps only pairs that hold a parameter for its calls: each is the caller's, who gives a part of it.
      this.own(second, true);
      this.reading(second);
      if ('name' in field) {
        const name = Resolver.named(field.name, sink);
        if ('name' in object) {
          const key = foldName(`${object.name.text}.${name.text}`);
          if (
            lacking.has(key) ||
            mixed.pairs.has(key) ||
            this.isOfOtherUse([first, second], object.name.text, name.text) ||
            (kind === 'reads' && this.isNoField(object.name.text, name.text, second))
          )
            continue;
          found.set(key, this.useField(object.name.text, name, use));
        }
        // Where the object is a parameter of the member, its calls say what they give.
        else if (
          object.none !== true &&
          (use.given === true
            ? this.saysOfObject(first, this.methodSays(name.at))
            : !this.silent(object.unknown ?? sink.at))
        )
          this.fieldNotKnown(name);
      } else if (field.none === true) {
        // A name that holds `null` names no field (decision record 0242).
      } else if ('name' in object) {
        // Of a field that the method that is called does not know, the call says of which object it is one.
        const at = this.methodSays(field.unknown) ? object.name.at : field.unknown;
        this.possible(at ?? sink.at, kind, object.name.text);
      } else if (
        this.context.replay === undefined ||
        (field.unknown !== undefined && !this.methodSays(field.unknown))
      ) {
        // An empty text, which stands nowhere, is one of the method that is called, which says so itself.
        this.nameNotKnown(field.unknown, sink, 'field');
      }
    }
    if (mixed.names.length > 0) this.fieldsNotKnown(mixed.names, sink);
    const [only] = found.values();
    return found.size === 1 ? only : undefined;
  }

  /**
   * At a call on an object that holds the name of an object and that of a field, which of the fields are not of that
   * one: nothing says which of several it holds, so a name that its object lacks is the one that code gives for another
   * one, where the object has those of another text, and where an object of another text has it or the method that is
   * called chooses it, for any object it is made for (decision record 0263). A name that the member itself gives the one
   * object it names is told as one that the object lacks. `uses` are the names of each text, with the object it
   * names and the texts of both (`pair`). Where one record of custom metadata names both, only a description of the
   * object says that it lacks the field: the files of a repository do not name every field of it.
   */
  private notHeld<T extends { readonly object: string; readonly name: string; readonly pair: readonly [Text, Text] }>(
    uses: readonly (readonly T[])[],
  ): readonly (readonly T[])[] {
    const objects = new Map(uses.flat().map(({ object }) => [foldName(object), object]));
    const isOfOne = objects.size < 2 && uses.every((names) => names.every(({ pair }) => isWrittenHere(pair[1])));
    if (this.context.replay === undefined || isOfOne) return uses.map(() => []);
    const isKnown = ({ object, name }: T): boolean => this.isNameOf(object, name);
    const having = new Set(
      uses.flatMap((names) => (names.every(isKnown) ? names.map(({ object }) => foldName(object)) : [])),
    );
    const isOfAnother = ({ name, pair }: T): boolean =>
      [...objects.values()].some((one) => this.isNameOf(one, name)) ||
      (!isWrittenHere(pair[1]) && (this.schema.isFieldName(foldName(name)) || isGivenToSome(name)));
    const isTied = ({ object, pair }: T): boolean => !this.schema.described(object) && isOfOneRecord(pair);
    return uses.map((names) =>
      names.filter((one) => having.has(foldName(one.object)) && !isKnown(one) && isOfAnother(one) && !isTied(one)),
    );
  }

  /**
   * Whether a field that the object of a use lacks is one that another member gives an object of the same place, as where
   * one is kept for every use (`isOfAnotherUse`): it is of another object, where the snapshot knows such a field.
   */
  private isOfOtherUse(pair: readonly [Text, Text], object: string, name: string): boolean {
    if (!isOfAnotherUse(pair) || this.isNameOf(object, name)) return false;
    return this.schema.isFieldName(foldName(name)) || isGivenToSome(name);
  }

  /**
   * Whether the snapshot knows a field on an object, where pairs that nothing holds together are sorted (`mixed`). A
   * field that Salesforce gives custom objects, as `CreatedById`, is one of a custom object that the org did not
   * describe: no file names it there (decision record 0261).
   */
  private isFieldOf(object: string, name: string): boolean {
    if (this.schema.field(object, name).known) return true;
    return !this.schema.described(object) && isGivenToCustomObjects(object, name);
  }

  /** Whether a name is one of a field of an object, or of a relationship of it, as far as the snapshot knows. */
  private isNameOf(object: string, name: string): boolean {
    return (
      this.isFieldOf(object, name) ||
      isLookupOfShare(object, name) ||
      this.schema.relationship(object, name).field.known ||
      this.isFieldOf(object, lookupFieldOf(name))
    );
  }

  /**
   * Of pairs of an object and a field that nothing holds together (`isCrossed`), as the values of two variables of a
   * class that other code gives them, those that are left out, by folded name: where the snapshot knows the field on some
   * of several objects, it is of those. The names of the fields that it knows on none of them are told apart, since
   * nothing says which object they are of (decision record 0259), also of one object where `areSome`: there are
   * more pairs than are followed. An object that the same use holds together with the field (`beside`) is one of the
   * objects it can be of, and stays (decision record 0261).
   */
  private mixed(
    crossed: readonly { readonly object: string; readonly field: string }[],
    isKnown: (object: string, field: string) => boolean,
    areSome = false,
    beside: readonly { readonly object: string; readonly field: string }[] = [],
  ): { readonly pairs: ReadonlySet<string>; readonly names: readonly string[] } {
    const left = new Set<string>();
    const byField = new Map<string, { readonly text: string; readonly objects: Map<string, boolean> }>();
    for (const { object, field } of crossed) {
      const one = byField.get(foldName(field)) ?? { text: field, objects: new Map<string, boolean>() };
      if (!one.objects.has(foldName(object))) one.objects.set(foldName(object), isKnown(object, field));
      byField.set(foldName(field), one);
    }
    const held = new Map<string, Set<string>>();
    for (const { object, field } of beside) {
      if (!byField.has(foldName(field))) continue;
      held.set(foldName(field), (held.get(foldName(field)) ?? new Set<string>()).add(foldName(object)));
    }
    const names: string[] = [];
    for (const [name, { text, objects }] of byField) {
      const others = [...(held.get(name) ?? [])].filter((object) => !objects.has(object));
      if (objects.size + others.length < 2 && !areSome) continue;
      if (![...objects.values()].includes(true) && !others.some((object) => isKnown(object, text))) names.push(text);
      for (const [object, known] of objects) if (!known) left.add(`${object}.${name}`);
    }
    return { pairs: left, names };
  }

  /** The warning that nothing says which object several fields are of, which texts name. */
  private fieldsNotKnown(names: readonly string[], sink: Name): void {
    const [first = ''] = names;
    if (names.length === 1) this.fieldNotKnown({ text: first, at: sink.at });
    else {
      this.naming('text', () => {
        this.warn(sink, 'PATH_NOT_FOLLOWED', Resolver.ofNoObject(first, names.length), {
          ...{ notFollowed: names.slice(0, MOST_NAMES_SHOWN), endsAt: 'field', origin: 'parser:apex' },
        });
      });
    }
  }

  /** That nothing says which object `count` fields are of, by the name of the first. */
  private static ofNoObject(first: string, count: number): string {
    const name = cut(first, 80);
    if (count < 2) return `nothing says which object "${name}" is a field of, so it was not followed.`;
    const more = count === 2 ? '1 more name' : `${String(count - 1)} more names`;
    return `nothing says which object "${name}" and ${more} are fields of, so they were not followed.`;
  }

  /**
   * Reads what the texts of one use name, as those of a `get` in a loop through a list of names: the fields of which
   * nothing says the object are one warning, at the place of the first (decision record 0259).
   */
  private asOneUse<T>(run: () => T): T {
    const outer = this.used;
    this.used = { first: undefined, names: new Set() };
    try {
      return run();
    } finally {
      this.used = outer;
    }
  }

  /**
   * Whether it is said here that nothing says the object `object` of a record (decision record 0257). The method whose
   * code uses the record says it, once, where a call gives it a record of an object that is not known, and the calls
   * say nothing, unless the call gives the name that the method uses (`own` is false), or leaves some of its texts out.
   * Where a call gives the name of the object as a text, it says itself that it does not know it, as of any text.
   */
  private saysOfObject(object: Text, own = true): boolean {
    if (leavesOut([object])) return true;
    const parts = object.filter((piece) => piece.k === 'hole');
    if (this.context.replay === undefined || !own) {
      return parts.length === 0 || parts.some((piece) => !this.isOfCalls(piece));
    }
    const { arity = Infinity } = this.context;
    // Of a part of a text that this call gives and does not know, the method said nothing.
    return parts.some((piece) => {
      const isOfMethod = piece.of === 'object' || this.methodSays(piece.at);
      return !isOfMethod && (piece.param ?? piece.arg ?? -1) < arity && !this.isOfCalls(piece);
    });
  }

  /**
   * Whether every call of the method that is reported names what a part of the name of an object stands for, also the
   * call of Salesforce.
   */
  private isOfCalls(piece: Extract<Text[number], { readonly k: 'hole' }>): boolean {
    const { method, arity = 0 } = this.context;
    const param = piece.param ?? piece.arg;
    if (piece.ofCalls === true) return piece.at !== undefined && this.silent(piece.at);
    if (method === undefined || param === undefined || piece.spread !== undefined) return false;
    // A text can be changed on its way, as by `escapeSingleQuotes`.
    if (param < arity) return piece.at !== undefined && this.silent(piece.at);
    // Of a list that holds several objects under a condition on one item, only its calls say something (`withOthers`).
    if (this.context.bySalesforce?.has(param) === true || param >= 2 * arity) return true;
    // So can the name of the object be, as by `removeEnd`.
    const { changed, ...rest } = piece;
    const { all, likes } = this.valuesOfParam(param);
    return handedOn([[changed === undefined ? piece : rest]]) !== undefined && (all || likes !== undefined);
  }

  /**
   * Which of the texts that name a field of their object are values of a map whose key is not known here
   * (`Condition.ofEntry`) and name none that the object is known to have, where another of them does: the code gets
   * those under a key that it asks for with a record of another object (decision record 0259).
   */
  private ofOtherEntries(
    uses: readonly { readonly object: string | undefined; readonly text: Text }[],
  ): ReadonlySet<number> {
    const lacking = new Map<number, string>();
    const having = new Set<string>();
    for (const [index, { object, text }] of uses.entries()) {
      const name = object === undefined ? undefined : known(text);
      if (object === undefined || name === undefined) continue;
      if (this.schema.field(object, name).known) having.add(foldName(object));
      else if (isOfSomeEntry(text)) lacking.set(index, foldName(object));
    }
    return new Set([...lacking].flatMap(([index, object]) => (having.has(object) ? [index] : [])));
  }

  /** Whether a text is the value of an entry of a map whose key a call of the method that is reported names. */
  private isAsked(text: Text): boolean {
    const isOfParam = conditionsOf(text).some((one) => one.ofEntry === true && one.record !== true);
    return isOfParam && asCalled([text], (param) => ({ ...this.valuesOfParam(param), all: true })).length > 0;
  }

  /** Whether a name that `get` of a record of `object` reads is an alias of a query, which is no field. */
  private isNoField(object: string, name: string, text: Text): boolean {
    return this.isAlias(object, name) || this.isAliasOfText(object, name, text.length > 1);
  }

  /** A field of `object` that a text names, used as `use` says. */
  private useField(object: string, name: Name, { kind, step, children }: ReadOfObject): Value {
    if (kind === undefined) return this.fieldToken(object, name, false, 'text');
    const read = this.naming('text', () =>
      this.field(object, name, kind === 'reads' ? 'read' : 'write', step === true),
    );
    return children === true ? this.asList(read) : read;
  }

  /**
   * The fields among those that `pairs` name that no reference is made to, though a text names them, by folded name:
   * where the records of one use can be of several objects and only some of them have the field, those of the others,
   * and where the use can be one that is never made on a record of the object (`asks`), those of an object that lacks it
   * (decision record 0257). That the org described an object without the field is enough, and so is a name that no custom
   * object can have, such as `Amount`. That no file defines a custom field, where one defines its object, is enough only
   * where another of the objects has it, or with `asks` where a file defines a field of the name on another object. A name
   * that is taken as a relationship (`step`) is asked for as the lookup field behind it, and one of a child relationship
   * (`children`) is lacking only where the org described the object without it.
   */
  private lacking(pairs: Texts, { kind, asks, step, children }: ReadOfObject): ReadonlySet<string> {
    const lacking = new Set<string>();
    if (kind === undefined) return lacking;
    const byField = new Map<string, { readonly key: string; readonly known: boolean; readonly lacks: Lacks }[]>();
    for (const [first, second] of pairs.map(pairOf)) {
      const object = nameIn(first);
      const field = nameIn(second);
      if (!('name' in object) || !('name' in field)) continue;
      const name = foldName(field.name.text);
      const key = `${foldName(object.name.text)}.${name}`;
      if (children === true) {
        const known = this.schema.child(object.name.text, field.name.text) !== null;
        const lacks = known || !this.schema.described(object.name.text) ? 'no' : 'sure';
        byField.set(name, [...(byField.get(name) ?? []), { key, known, lacks }]);
        continue;
      }
      const behind = step === true ? foldName(lookupFieldOf(field.name.text)) : name;
      const { known, notDescribed } =
        step === true
          ? this.schema.relationship(object.name.text, field.name.text).field
          : this.schema.field(object.name.text, field.name.text);
      const noFile = behind.endsWith('__c') && this.schema.object(object.name.text).known;
      const isSure = notDescribed || isOfNoCustomObject(object.name.text, behind);
      const lacks = known ? 'no' : isSure ? 'sure' : noFile ? 'files' : 'no';
      byField.set(behind, [...(byField.get(behind) ?? []), { key, known, lacks }]);
    }
    for (const [name, objects] of byField) {
      const isKnown = objects.some((one) => one.known) || (asks === true && this.schema.isFieldName(name));
      const isOfOther = asks === true || objects.some((one) => one.lacks === 'no');
      for (const { key, lacks } of objects) {
        if (lacks === 'sure' ? isOfOther : lacks === 'files' && isKnown) lacking.add(key);
      }
    }
    return lacking;
  }

  /** The field of `object` each text names, with its token. */
  private namedToken(texts: Texts, object: string | undefined, sink: Name): Value {
    return this.asOneUse(() => this.eachNamedToken(texts, object, sink));
  }

  private eachNamedToken(texts: Texts, object: string | undefined, sink: Name): Value {
    const none: Value = { type: { k: 'fieldToken', object, field: undefined, described: false } };
    const found: Value[] = [];
    for (const text of texts) {
      this.own(text);
      this.reading(text);
      const one = fieldIn(text);
      if ('unknown' in one && this.isUnsaid(one)) continue;
      if ('name' in one) {
        const name = Resolver.named(one.name, sink);
        if (object === undefined) this.fieldNotKnown(name);
        else found.push(this.fieldToken(object, name, false, 'text'));
      } else if (object !== undefined) this.possible(one.unknown ?? sink.at, 'references', object);
      else this.nameNotKnown(one.unknown, sink, 'field');
    }
    const [only] = found;
    return found.length === 1 && only !== undefined ? only : none;
  }

  /**
   * `getInstance(name)` and `getAll().get(name)` of a custom metadata type: a text names a record of the type
   * (decision record 0092), which gives a record of the type, of the names where they are known.
   */
  private recordByName(arg: Expr, object: string, sink: Name): Value {
    // An id names a record too, which is not known here.
    const texts = this.textsOf(this.ev(arg), arg);
    this.atSink({ k: 'record', object }, sink, [texts]);
    const names = this.namedRecords(texts, object, sink);
    if (names !== undefined) return { type: { k: 'record', object, names } };
    const taken = this.takenBy('DeveloperName', this.boundBy(arg, true), { type: { k: 'record', object } });
    return this.recordAt(taken, `all ${object}`, arg);
  }

  /**
   * A record of a custom metadata type that the code takes from others by a key, `value`: one that holds the key, `to`,
   * in the field, as a query with that condition gives it (`chosen`), so that a call that gives the key says which.
   */
  private takenBy(field: string, to: Bound | undefined, value: Value): Value {
    const { type } = value;
    if (type.k !== 'record' || type.object === undefined) return value;
    const { asked = [], from } = type;
    const by = this.chosen(type.object, [], [{ field, holds: true, to }], type.names);
    const all = [...asked, ...(by.asked ?? [])];
    // The record is of a name under what it was kept under, and under what the key says of it.
    const both =
      from === undefined || by.from === undefined
        ? (by.from ?? from)
        : new Map(
            [...by.from].map(([name, ways]) => [
              name,
              ways.flatMap((way) => (from.get(name) ?? [[]]).map((before) => [...before, ...way])),
            ]),
          );
    return {
      ...value,
      type: {
        ...type,
        ...(by.names === undefined ? {} : { names: by.names }),
        ...(all.length === 0 ? {} : { asked: all }),
        ...(both === undefined ? {} : { from: both }),
      },
    };
  }

  /**
   * The field by whose value a map of records of custom metadata holds them, where the code says so (`KeyedMaps`). None,
   * where code besides the tests can put a record there that no file holds: one that it makes, or whose field it sets.
   */
  private keyFieldOf(map: Expr, record: Type): string | undefined {
    if (!Resolver.ofMetadata(record)) return undefined;
    const { scope, from } = this.context;
    const locals = new Set<string>();
    for (let at: Scope | undefined = scope; at !== undefined; at = at.parent)
      for (const name of at.vars.keys()) locals.add(name);
    const field = this.keyedMaps.fieldOf(map, from, locals);
    if (field === undefined || record.k !== 'record' || record.object === undefined) return undefined;
    const { records, fields } = this.madeRecords();
    return records.has(foldName(record.object)) || fields.has(field) ? undefined : field;
  }

  /** The types of custom metadata whose records code besides the tests makes, and the fields that it gives a value. */
  private madeRecords(): { readonly records: ReadonlySet<string>; readonly fields: ReadonlySet<string> } {
    if (this.recordsMade !== undefined) return this.recordsMade;
    const [records, fields] = [new Set<string>(), new Set<string>()];
    for (const [key, { part }] of this.members) {
      if (this.isTest(key)) continue;
      const types = new Map(paramTypes(part.syntax));
      for (const body of bodiesOf(part.syntax)) {
        eachStmt(body, (stmt) => {
          if (stmt.kind === 'local') for (const one of stmt.vars) types.set(foldName(one.name.text), stmt.type);
          if (stmt.kind === 'foreach') types.set(foldName(stmt.name.text), stmt.type);
        });
        eachExpr(body, (expr) => {
          if (expr.kind === 'assign' && expr.left.kind === 'dot') fields.add(foldName(expr.left.name.text));
          if (expr.kind === 'call' && foldName(expr.name.text) === 'put' && expr.args.length === 2) {
            // `rule.put('Name__c', value)`, also on a record of any object, or by a token.
            const [name] = expr.args;
            const of = name?.kind === 'dot' ? name.target : undefined;
            const isToken = of?.kind === 'name' || of?.kind === 'dot' ? /^fields$|__mdt$/iu.test(of.name.text) : false;
            const text = name?.kind === 'string' ? known(literalText(name.at, name.raw)) : undefined;
            const field = foldName(text ?? (name?.kind === 'dot' && isToken ? name.name.text : ''));
            const made = foldName(types.get(folded(expr.target) ?? '')?.name ?? '');
            if (field.endsWith('__c')) fields.add(field);
            else if (made.endsWith('__mdt')) records.add(made);
          }
          if (expr.kind !== 'new' && expr.kind !== 'class') return;
          const { name, args } = expr.type;
          // `List<Billing_Rule__mdt>.class`, of which JSON makes records, and not `new List<Billing_Rule__mdt>()`.
          for (const one of [name, ...(expr.kind === 'class' ? args.map((arg) => arg.name) : [])]) {
            const made = foldName(one);
            if (made.endsWith('__mdt')) records.add(made);
          }
        });
      }
    }
    this.recordsMade = { records, fields };
    return this.recordsMade;
  }

  private asMapVariable(member: VarInfo): MapVariable {
    const { key, owner, field, property, init } = member;
    const declared = field ?? property;
    const isOpen =
      declared?.modifiers.some((one) => ['global', 'webservice'].includes(one)) === true ||
      (declared?.static !== true && this.isOfJson(owner));
    return { key, name: foldName(this.shortName(member)), init, isOpen };
  }

  /** The methods of the snapshot by their folded names. */
  private methodsByName(name: string): readonly MethodInfo[] {
    if (this.methodNames === undefined) {
      this.methodNames = new Map();
      for (const one of this.methods.values())
        this.methodNames.set(one.name, [...(this.methodNames.get(one.name) ?? []), one]);
    }
    return this.methodNames.get(name) ?? [];
  }

  /** The code of the snapshot, as `KeyedMaps` asks for it. */
  private readonly keyedMaps = new KeyedMaps({
    bodiesOf: (key) => {
      const syntax = this.members.get(key)?.part.syntax;
      if (syntax === undefined) return { bodies: [], params: [] };
      const params = syntax.kind === 'method' ? syntax.member.params.map((one) => foldName(one.name.text)) : [];
      return { bodies: bodiesOf(syntax), params: syntax.kind === 'property' ? ['value'] : params };
    },
    variableAt: (key) => {
      const member = this.members.get(key);
      if (member?.part.syntax.kind !== 'var') return undefined;
      const found = [...member.holder.vars.values()].find((one) => one.key === key);
      return found === undefined ? undefined : this.asMapVariable(found);
    },
    variableOf: (expr, key, locals) => {
      const holder = this.members.get(key)?.holder;
      const found = holder === undefined ? undefined : this.assignedVariable(expr, holder, locals);
      return found === undefined ? undefined : this.asMapVariable(found);
    },
    canBe: (expr, variable, key, locals) => {
      if ((expr.kind !== 'name' && expr.kind !== 'dot') || foldName(expr.name.text) !== variable.name) return false;
      const member = this.members.get(key);
      const found = member === undefined ? undefined : this.assignedVariable(expr, member.holder, locals);
      if (found !== undefined) return found.key === variable.key;
      // `other.rules` of a value whose class is not looked for here, and a variable of a class that the class extends.
      return expr.kind === 'dot' || !locals.has(variable.name);
    },
    usersOf: (name, of) => {
      const unit = this.members.get(of)?.holder.unit;
      const all = this.usersOf(name);
      return unit !== undefined && this.isOfTests(unit) ? all : all.filter((key) => !this.isTest(key));
    },
    methodsOf: (name, count) =>
      this.methodsByName(name).flatMap((one) => (one.params.length === count ? [one.key] : [])),
    nameOf: (key) => foldName(nameOfKey(key).replace(/\(.*$/s, '')),
  });

  /**
   * The record of the custom metadata type `type` each text names, with a reference to it. `undefined` where a text
   * is not known, so that the record can be any. A text that is known and no name names no record, and neither does
   * `null`: the code gets no record then.
   */
  private namedRecords(texts: Texts, type: string, sink: Name): string[] | undefined {
    const names: string[] = [];
    let any = false;
    for (const text of texts) {
      this.own(text);
      this.reading(text);
      const one = nameIn(text);
      if ('name' in one) {
        const name = Resolver.named(one.name, sink);
        this.add(name, 'references', this.schema.record(type, name.text), 'text', { object: type });
        names.push(name.text);
      } else if (known(text) === undefined) any = true;
    }
    return any ? undefined : names;
  }

  /** The type of a list of records of a custom metadata type that holds none, or of a record that is `null`. */
  private static withoutRecords(type: Type): Type {
    if (type.k === 'list') return { ...type, of: Resolver.withoutRecords(type.of) };
    return type.k === 'record' ? { ...type, ...Resolver.leading([]) } : type;
  }

  /**
   * The type of `expr`, which is one of two values, or one that a method gives back: a new list of records of a custom
   * metadata type without any adds none to those of the other way (decision record 0257).
   */
  private static emptied(type: Type, expr: Expr): Type {
    return Resolver.ofMetadata(type) && isNewAndEmpty(expr) ? Resolver.withoutRecords(type) : type;
  }

  /**
   * Whether no code but that of tests gives a variable of a class records of a custom metadata type: a private one that
   * starts as `null` or as a new list, and that the code of its file assigns nothing else (decision record 0257). What
   * the code does with the variable besides reading it, it can do to fill it: so also a local variable that it is given
   * to and a method or a property that gives it back may only be read.
   */
  private isLeftEmpty(member: VarInfo): boolean {
    const known = this.leftEmpty.get(member.key);
    if (known !== undefined) return known;
    const { field, init, owner } = member;
    const isOpen = field?.modifiers.some((one) => ['global', 'protected', 'public', 'webservice'].includes(one));
    const isNone = (expr: Expr | undefined): boolean =>
      expr === undefined || isNullLiteral(expr) || isNewAndEmpty(expr);
    let empty = isOpen === false && isNone(init) && (field?.static === true || !this.isOfJson(owner));
    const name = foldName(this.shortName(member));
    // `other.rules` of a value whose class is not looked for here can be the variable too.
    const isIt = (expr: Expr, holder: ClassInfo, locals: ReadonlySet<string>): boolean => {
      if ((expr.kind !== 'name' && expr.kind !== 'dot') || foldName(expr.name.text) !== name) return false;
      const found = this.assignedVariable(expr, holder, locals);
      return found === member || (found === undefined && expr.kind === 'dot');
    };
    const givenBack = new Set<ComponentKey>();
    for (const key of empty ? this.membersOf(owner.unit) : []) {
      const one = this.members.get(key);
      if (one === undefined) continue;
      const does = this.doesWith(one, (expr, locals) => isIt(expr, one.holder, locals), isNone);
      if (does.isChanged) empty = false;
      if (does.isGivenBack) givenBack.add(key);
    }
    for (const key of empty ? givenBack : []) {
      const back = foldName(nameOfKey(key).replace(/\(.*$/s, ''));
      const isBack = (expr: Expr, locals: ReadonlySet<string>): boolean =>
        (expr.kind === 'call' || expr.kind === 'dot' || (expr.kind === 'name' && !locals.has(back))) &&
        foldName(expr.name.text) === back;
      for (const user of empty ? this.usersOf(back) : []) {
        const one = this.members.get(user);
        const does = one === undefined ? undefined : this.doesWith(one, isBack, () => false);
        if (does?.isChanged === true || (does?.isGivenBack === true && !givenBack.has(user))) givenBack.add(user);
        if (does?.isChanged === true) empty = false;
      }
    }
    this.leftEmpty.set(member.key, empty);
    return empty;
  }

  /** What the code of a member does with a list or a record besides reading it (`doesWith` of `apex-shared-lists.ts`). */
  private doesWith(
    { part: { syntax } }: MemberInfo,
    isIt: (expr: Expr, locals: ReadonlySet<string>) => boolean,
    isNone: (expr: Expr) => boolean,
  ): DoneWith {
    const params = syntax.kind === 'method' ? syntax.member.params.map((one) => foldName(one.name.text)) : [];
    const locals = new Set(syntax.kind === 'property' ? ['value'] : params);
    return doesWith(bodiesOf(syntax), locals, isIt, isNone);
  }

  /** The members whose code holds a name: that of a call, of what follows a dot, or alone. */
  private usersOf(name: string): readonly ComponentKey[] {
    if (this.users === undefined) {
      this.users = new Map();
      for (const [key, { part }] of this.members) {
        const names = new Set<string>();
        for (const body of bodiesOf(part.syntax)) {
          eachExprAndBind(body, (expr) => {
            if (expr.kind === 'call' || expr.kind === 'dot' || expr.kind === 'name')
              names.add(foldName(expr.name.text));
          });
        }
        for (const one of names) this.users.set(one, [...(this.users.get(one) ?? []), key]);
      }
    }
    return this.users.get(name) ?? [];
  }

  /** Whether a type is of a record of a custom metadata type, or of a list of them. */
  private static ofMetadata(type: Type): boolean {
    if (type.k === 'list') return type.of.k === 'record' && Resolver.ofMetadata(type.of);
    return type.k === 'record' && type.object !== undefined && /__mdt$/i.test(type.object);
  }

  /**
   * Which records of the custom metadata type `object` a query with these conditions can give: those `written` choose
   * (decision record 0223), and of the conditions that compare a field with what the code gives (`bound`) those a known
   * value chooses (decision record 0230). A condition with a parameter of the method that is read is kept as `asked`, so
   * that each call says what it is. Where the method is reported and every call of it is known, the values the calls give
   * choose too, all together. `among` are the records the conditions choose among, where they are not every one.
   */
  private chosen(
    object: string,
    written: readonly QueryCondition[],
    bound: readonly {
      readonly field: string;
      readonly holds: boolean;
      readonly to: Bound | undefined;
      readonly by?: BoundCondition['by'];
    }[],
    among?: readonly (string | null)[],
  ): Pick<RecordType, 'names' | 'asked' | 'from' | 'ofHeld'> {
    const conditions: Asking[] = [...written];
    const asked: Asked[] = [];
    const ofVariables: ((name: string) => Condition | undefined)[] = [];
    let ofHeld: RecordType['ofHeld'];
    for (const { field, holds, to, by } of bound) {
      if (to === undefined) continue;
      const { ofBoolean } = to;
      if ('variable' in to) {
        // The record goes with what the variable of the class holds then (decision record 0259).
        const letting = holds ? this.schema.letting(object, { field: { text: field }, holds, ofBoolean }) : undefined;
        if (letting === undefined) continue;
        ofVariables.push((name) => {
          const values = letting(name);
          return values.length === 0 ? undefined : holdsOneOf(to.variable, values);
        });
        const said = this.ownHeld(to.variable);
        if (said === undefined) continue;
        const values = said.own.flatMap((text) => known(text) ?? []);
        conditions.push({ field: { text: field }, holds, values, ofBoolean });
        const variable = said.left === undefined ? undefined : this.heldOfNumber.get(to.variable)?.id;
        if (variable !== undefined) ofHeld ??= { number: to.variable, variable };
        continue;
      }
      const params =
        'param' in to
          ? { ...{ field, holds, ofBoolean, param: to.param }, ...(to.ofItem === true ? { ofItem: to.ofItem } : {}) }
          : undefined;
      if (params !== undefined && this.schema.letting(object, { field: { text: field }, holds, ofBoolean })) {
        asked.push(params);
      }
      const { values, all } = 'param' in to ? this.valuesOfParam(to.param) : { values: to.values, all: true };
      const shapes = 'values' in to && to.shapes !== undefined ? { shapes: to.shapes } : {};
      // A record that holds one of several values meets `!=` with another of them, and `NOT IN` with none. Of a list of
      // one text that the calls give, each call gives another list.
      if (all && (holds || (by === 'in' && !('param' in to)) || new Set(values).size === 1)) {
        conditions.push({ field: { text: field }, holds, values, ofBoolean, ...shapes });
      }
    }
    const names = this.schema.meeting(object, conditions);
    const left =
      among === undefined
        ? names
        : names === undefined
          ? among
          : [
              ...among.filter((name) => name !== null && names.includes(name)),
              ...(among.includes(null) || names.includes(null) ? [null] : []),
            ];
    if (asked.length === 0 && ofVariables.length === 0) return left === undefined ? {} : { names: left };
    const all = left ?? this.schema.recordNames(object);
    const from = new Map(
      all.flatMap((name) =>
        name === null ? [] : [[foldName(name), [ofVariables.flatMap((of) => of(name) ?? [])]] as const],
      ),
    );
    return {
      names: all,
      ...(asked.length === 0 ? {} : { asked }),
      ...(ofVariables.length === 0 ? {} : { from }),
      // The calls of the member say which record it is where they give the variable its text.
      ...(ofHeld === undefined ? {} : { ofHeld: all.length === 0 ? { ...ofHeld, isAll: true } : ofHeld }),
    };
  }

  /** Whether a part of a text is a parameter of the member, or a variable of its class, also changed on its way. */
  private static isGivenByCalls(piece: Extract<Text[number], { readonly k: 'hole' }>): boolean {
    const { changed, ...rest } = piece;
    const one: Text = [changed === undefined ? piece : rest];
    const variable = variableAlone(one);
    return handedOn([one]) !== undefined || (variable !== undefined && variable.key === undefined);
  }

  /** What the calls of the method that is reported give a parameter of it (`valuesGiven`). */
  private valuesOfParam(param: number): GivenValues {
    const { method } = this.context;
    return method === undefined ? { values: [], all: false } : this.valuesGiven(method, param);
  }

  /**
   * The values that the calls of a method give a parameter of it (decision record 0230): what the code writes, and what
   * the calls of the member that calls give, where that hands on a parameter of its own. `all` where every call is one of
   * the snapshot (`covered`) and gives such a value, also of each member whose parameter is handed on.
   */
  private valuesGiven(method: MethodInfo, param: number): GivenValues {
    const id = (of: MethodInfo, index: number): string => `${of.key} ${String(index)}`;
    const start = id(method, param);
    const kept = this.givenValues.get(start);
    if (kept !== undefined) return kept.given;
    const values = new Set<string>();
    const likes = new Map<string, Like>();
    let sure = true;
    let isLater = false;
    const namesIn = (texts: Texts): (string | undefined)[] => texts.map((text) => known(text));
    // Members can hand a parameter on to each other in a circle: each parameter is asked about once.
    const asked = new Set([start]);
    this.valuesAsked.add(start);
    const open = [{ method, param }];
    for (const one of open) {
      const known = this.givenValues.get(id(one.method, one.param));
      if (known?.asked.has(start) === true) {
        // Each hands the parameter on to the other: the calls give both the same.
        this.givenValues.set(start, known);
        this.valuesAsked.delete(start);
        return known.given;
      }
      if (known !== undefined) {
        for (const value of known.given.values) values.add(value);
        for (const [key, like] of known.likes) likes.set(key, like);
        sure &&= known.sure;
        continue;
      }
      sure &&= this.covered(one.method);
      for (const key of this.callersOf(one.method.name)) {
        const given = this.work(key)?.calls.get(one.method)?.[one.param];
        if (given === undefined) continue;
        if (given.unknown) sure = false;
        for (const value of given.values) values.add(value);
        for (const [key, like] of given.likes) likes.set(key, like);
        for (const variable of given.variables) {
          // What the variables of the classes hold is being gathered (`textsInto`): it is not known yet.
          const texts = this.gathering ? undefined : this.classLists.list(variable);
          if (this.gathering) isLater = true;
          const names = namesIn(texts?.length === 0 ? [] : textsOfOne(texts ?? NOT_KNOWN));
          for (const name of names) {
            if (name === undefined) sure = false;
            else values.add(name);
          }
        }
        const caller = given.params.size + given.among.size === 0 ? undefined : this.methods.get(key);
        for (const [index, among] of given.among) {
          if (caller === undefined || given.params.has(index)) continue;
          // One that is asked about already is handed on in a circle: then it can be any of them.
          const own = this.valuesAsked.has(id(caller, index)) ? undefined : this.valuesGiven(caller, index);
          const left = own?.all === true ? new Set(own.values.map((value) => foldName(value))) : undefined;
          for (const value of among) if (left?.has(foldName(value)) !== false) values.add(value);
        }
        for (const index of given.params) {
          if (caller === undefined || asked.has(id(caller, index))) continue;
          asked.add(id(caller, index));
          open.push({ method: caller, param: index });
        }
      }
    }
    // Members that only call each other give nothing: they are read as one that nobody calls.
    const given = {
      values: [...values],
      all: sure && values.size > 0 && likes.size === 0,
      ...(sure && likes.size > 0 ? { likes: [...likes.values()] } : {}),
    };
    if (!isLater) this.givenValues.set(start, { given, likes, sure, asked });
    this.valuesAsked.delete(start);
    return given;
  }

  /**
   * Keeps a call of a method, where the member is worked out for its callers, with what the call gives each parameter of
   * the type `String` or `Boolean` (`valuesGiven`).
   */
  private noteCall(method: MethodInfo, args: readonly Expr[] | undefined, values: readonly Value[]): void {
    const { calls } = this.context;
    if (calls === undefined) return;
    const kinds = this.kindsOf(method);
    const given =
      calls.get(method) ??
      kinds.map((): GivenTo => ({
        values: new Set(),
        params: new Set(),
        among: new Map(),
        variables: new Set(),
        likes: new Map(),
        unknown: false,
      }));
    calls.set(method, given);
    given.slice(method.params.length).forEach((one, index) => {
      // The object of what the call gives (decision record 0257).
      const value = values[index];
      if (kinds[method.params.length + index] === undefined) return;
      const taken = this.paramType(method, index);
      for (const text of value === undefined ? NOT_KNOWN : this.objectGiven(value, args?.[index], taken)) {
        const object = nameIn(text);
        const param = handedOn([text]);
        const variable = variableAlone(text);
        if (variable !== undefined && variable.key === undefined && variable.changed === undefined) {
          one.variables.add(variable.variable);
          continue;
        }
        // A name put together of what the calls of this member give, as `name + 'Share'`, each of them says.
        const like = text.map((piece) => (piece.k === 'chars' ? piece.text : undefined));
        const isOfCalls = text.every((piece) => piece.k === 'chars' || Resolver.isGivenByCalls(piece));
        const some =
          param === undefined ? undefined : conditionsOf(text).find((each) => each.param === param && each.is);
        if ('name' in object) one.values.add(object.name.text);
        else if (param !== undefined && some !== undefined)
          one.among.set(param, new Set([...(one.among.get(param) ?? []), ...some.values]));
        else if (param !== undefined) one.params.add(param);
        else if (isOfCalls) one.likes.set(JSON.stringify(like), like);
        else one.unknown = true;
      }
    });
    given.slice(0, method.params.length).forEach((one, index) => {
      const type = this.paramType(method, index);
      const taken = type.k === 'prim' ? type.name : '';
      const arg = args?.[index];
      const isList = type.k === 'list' && Resolver.holdsTexts(type.of);
      const to =
        arg === undefined || !(isList || ['string', 'boolean'].includes(taken))
          ? undefined
          : isList
            ? this.boundBy(arg, true, 'in')
            : this.bound(arg);
      const like = to === undefined && arg !== undefined && taken === 'string' ? this.likeOf(arg) : undefined;
      if (like !== undefined) one.likes.set(JSON.stringify(like), like);
      else if (to !== undefined && 'variable' in to) {
        const held = this.heldOfNumber.get(to.variable);
        if (held === undefined) one.unknown = true;
        else one.variables.add(held.id);
      } else if (to === undefined || ('shapes' in to && to.shapes.length > 0)) one.unknown = true;
      else if ('param' in to) one.params.add(to.param);
      else for (const value of to.values) one.values.add(value);
    });
  }

  /**
   * Gathers the records of a custom metadata type that a method gives back (decision record 0230): of each `return`
   * those its query chose, and any where one gives another record. `null` is no record.
   */
  private giveRecords(gives: NonNullable<Context['gives']>, type: Type): void {
    const { returns } = this.context;
    if (!Resolver.ofMetadata(returns) || isNull(type)) return;
    const given = this.refine(returns, type);
    gives.records = gives.records === undefined ? given : this.eitherType(gives.records, given);
  }

  /**
   * The records of a custom metadata type that a call gives, of the type `type` its method declares (decision record
   * 0230): of each method that can run, those its query chose, with what the call gives where a condition of the query
   * compares a field with a parameter. Any record, where one of the methods can give any, calls itself, also through
   * others, or can be overridden by code outside the snapshot.
   */
  private recordsGiven(type: Type, run: ReadonlySet<MethodInfo>, args: readonly Expr[]): Type {
    let all: Type | undefined;
    for (const one of run) {
      const records = this.work(one.key)?.records;
      const record = records?.k === 'list' ? records.of : records;
      if (records === undefined || record?.k !== 'record' || record.object === undefined) return type;
      if (this.looping.has(one.key) || (one.open && Resolver.globalAround(one.owner))) return type;
      const { asked = [], ...rest } = record;
      const bound = asked.map(({ field, holds, param, ofItem }) => {
        const arg = args[param];
        const by = ofItem === true ? 'in' : undefined;
        return { field, holds, to: arg === undefined ? undefined : this.boundBy(arg, holds, by) };
      });
      const given: Type = { ...rest, ...this.chosen(record.object, [], bound, record.names) };
      const found: Type = records.k === 'list' ? { ...records, of: given } : given;
      all = all === undefined ? found : this.eitherType(all, found);
    }
    return all ?? type;
  }

  /**
   * The conditions on parameters of the method that is read under which its query gives one of some records, which hold
   * one text (decision record 0230): of each condition of the query that compares a field with a parameter, the values
   * the field holds of them. None, where a record can meet the condition whatever the parameter is.
   */
  private askedOf(record: RecordType): (records: readonly string[]) => Condition[] {
    const { object, asked = [] } = record;
    const conditions = asked.flatMap(({ field, holds, ofBoolean, param, ofItem }) => {
      const letting =
        object === undefined ? undefined : this.schema.letting(object, { field: { text: field }, holds, ofBoolean });
      return letting === undefined ? [] : [{ holds, ofBoolean, param, letting, of: ofItem === true ? { ofItem } : {} }];
    });
    return (records) =>
      conditions.flatMap(({ holds, ofBoolean, param, letting, of }): Condition[] => {
        const held = records.map(letting);
        if (held.some((values) => values.length === 0)) return [];
        // An item of the list can be `null`, for which the query gives a record that leaves the field empty.
        if ('ofItem' in of && held.some((values) => values.includes(''))) return [];
        if (holds) {
          // A query takes an empty field for an empty text and for `null`.
          const values = new Set(held.flatMap((all) => all.flatMap((one) => (one === '' ? ['', NO_TEXT] : [one]))));
          return [{ ...of, param, is: true, values: [...values], folded: true, asked: true }];
        }
        // A record that holds the value is left out, so a text of several records only where each holds the same.
        const [value, ...others] = new Set(held.map(([first]) => first));
        return value === undefined || others.length > 0
          ? []
          : [{ param, is: false, values: [value], folded: ofBoolean }];
      });
  }

  /**
   * The conditions under which the query of a method that is worked out for its callers asks for a record by a
   * `DeveloperName` that no record of the snapshot has (decision record 0230), where it can.
   */
  private lackingOf(record: RecordType): Condition[] {
    const { object, asked = [] } = record;
    if (object === undefined || this.context.gives === undefined) return [];
    const byName = asked.find((one) => one.holds && foldName(one.field) === 'developername');
    const letting =
      byName === undefined
        ? undefined
        : this.schema.letting(object, { field: { text: byName.field }, holds: true, ofBoolean: false });
    if (byName === undefined || letting === undefined) return [];
    const values = this.schema.recordNames(object).flatMap(letting);
    return [{ param: byName.param, is: false, values, folded: true, asked: true }];
  }

  /**
   * A field of a record of a custom metadata type: the texts the records of the snapshot hold in it, which stand
   * where the code reads it (decision record 0092). The field is a text by its file, or its values are texts by the
   * files of the records, where no file defines it (decision record 0224): then the type the code reads it with stays
   * what it was, not known, so that a call is not chosen by it. A record of another object has no record of the
   * snapshot. Where the code writes the field, the value is not used. Where the record is that of a
   * variable that is never assigned again (`subject`), each text is made under the condition that the variable holds
   * one of the records that hold it, so that it goes only with the fields of the same record (decision record 0171).
   * Where the query of the record compares a field with a parameter of the method, each text is made under the condition
   * that the parameter lets through one of the records that hold it (`askedOf`, decision record 0230).
   */
  private heldIn(record: RecordType, name: Name, value: Value, subject?: number): Value {
    // What the records hold that the objects of the calls have, the calls say.
    const ofCalls = placed(Resolver.leftOfRecords(record), name.at);
    const own = ofCalls.length === 0 ? undefined : this.heldIn(Resolver.ofAnyHeld(record), name, value, subject);
    if (own?.texts !== undefined)
      return { ...own, texts: record.ofHeld?.isAll === true ? ofCalls : distinct([...own.texts, ...ofCalls]) };
    const held = this.textsOfField(record, name);
    if (held === undefined) return value;
    // Where the code runs for no record of the snapshot, what the field holds is not known.
    if (record.isOfNone === true) {
      const texts = placed(OF_NO_RECORD, name.at);
      return held.byFile ? { type: prim('string'), texts } : { ...value, texts, byRecords: true };
    }
    const texts = held.texts.flatMap((text, index) =>
      this.waysOf(record, held.records[index] ?? [], subject).map((conditions) =>
        heldText(text, name.at, conditions.length === 0 ? undefined : conditions),
      ),
    );
    const lacking = held.unknown ? [] : this.lackingOf(record);
    // A record whose file leaves the field empty holds `null`, which names nothing: the text that the code makes of
    // the other fields of that record is still read (decision record 0261). Without a condition that says which record
    // it is, it would stand beside every text of the others.
    const empty = record.object === undefined ? [] : this.schema.empty(record.object, name.text, record.names);
    const none = (empty.length === 0 ? [] : this.waysOf(record, empty, subject)).flatMap((conditions) =>
      conditions.length === 0 ? [] : under([noneText(name.at)], conditions),
    );
    const all = distinct([
      ...texts,
      ...none,
      ...(held.unknown || lacking.length > 0 ? under([holeText(name.at, 'text')], lacking) : []),
    ]);
    return held.byFile ? { type: prim('string'), texts: all } : { ...value, texts: all, byRecords: true };
  }

  /**
   * What the records that a value can be hold in a field: a text, or their own name, and of an object or a field that a
   * record looks up, the name of that.
   */
  private textsOfField({ object, names }: RecordType, name: Name): HeldTexts | undefined {
    if (object === undefined) return undefined;
    const isOfObject = DEFINITIONS.has(foldName(object));
    if (!isOfObject && !/__mdt$/i.test(object)) return undefined;
    if (!NAMES_OF_DEFINITIONS.has(foldName(name.text)))
      return isOfObject ? undefined : this.schema.held(object, name.text, names);
    if (isOfObject && names === undefined) return undefined;
    const all = names ?? this.schema.recordNames(object);
    const known = all.filter((one) => one !== null);
    // The `DeveloperName` of an object or a field is its name without the suffix.
    const isPlain = isOfObject && foldName(name.text) === 'developername';
    return {
      texts: known.map((one) => (isPlain ? one.replace(/__[a-z]+$/i, '') : one)),
      records: known.map((one) => [one]),
      unknown: known.length < all.length || known.length === 0,
      byFile: true,
    };
  }

  /**
   * `rule.Target__r` of a record of a custom metadata type: the records of another one, the object or the field that the
   * lookup of each record leads to, with the record that it is the lookup of (decision record 0259). `undefined` for
   * any other name.
   */
  private lookedUp(record: RecordType, name: Name, value: Value, subject?: number): Value | undefined {
    const { object = '' } = record;
    const { type } = value;
    if (type.k !== 'record' || !/__mdt$/i.test(object) || !/__r$/i.test(name.text)) return undefined;
    const found = this.schema.looksUp(object, `${name.text.slice(0, -1)}c`, record.names);
    if (found === undefined) return undefined;
    if (record.isOfNone === true) return { ...value, type: { ...type, names: [null], isOfNone: true } };
    const { ofHeld } = record;
    const ofCalls = ofHeld?.variable === undefined ? {} : { ofHeld };
    if (ofHeld?.isAll === true) return { ...value, type: { ...type, ...ofCalls } };
    const from = new Map(
      found.texts.map((text, index) => [foldName(text), this.waysOf(record, found.records[index] ?? [], subject)]),
    );
    return { ...value, type: { ...type, names: [...found.texts, ...(found.unknown ? [null] : [])], from, ...ofCalls } };
  }

  /** `fieldSets.getMap().get(name)` of a describe: a text names a field set of the object (decision record 0092). */
  private fieldSetByName(arg: Expr, object: string | undefined, sink: Name): void {
    const texts = this.textsOf(this.ev(arg), arg);
    this.atSink({ k: 'fieldSet', object }, sink, [texts]);
    this.namedFieldSet(texts, object, sink);
  }

  /** The field set of `object` each text names. */
  private namedFieldSet(texts: Texts, object: string | undefined, sink: Name): void {
    for (const text of texts) {
      this.own(text);
      this.reading(text);
      const one = nameIn(text);
      if ('unknown' in one && this.isUnsaid(one)) continue;
      if ('name' in one) {
        const name = Resolver.named(one.name, sink);
        if (object === undefined) this.fieldSetNotKnown(name);
        else this.fieldSetOf(object, name, 'text');
      } else if (known(text) !== undefined) {
        // A text that is known and no name names no field set: the code gets none.
      } else if (object !== undefined) this.possible(one.unknown ?? sink.at, 'reads', object);
      else this.nameNotKnown(one.unknown, sink, 'field set');
    }
  }

  /**
   * The field set `name` of `object`, which the code refers to, and the fields it holds, which the code reads by it:
   * each is a text of the field set, read where the code names the field set, also through relationships. Where the
   * snapshot does not hold the field set, they are fields of the object or of what its relationships lead to.
   */
  private fieldSetOf(object: string, name: Name, via: 'text' | 'token'): void {
    const { checked, members } = this.schema.fieldSet(object, name.text);
    this.add(name, 'references', checked, via, { object });
    this.asMetadata(() => {
      if (members === undefined) this.possible(name.at, 'reads', object);
      else {
        this.naming('text', () => {
          for (const path of members) {
            this.fieldPath(
              object,
              path.split('.').map((text) => ({ text, at: { ...name.at } })),
            );
          }
        });
      }
    });
  }

  /** The warning that nothing says which object the field set a name names is of. */
  private fieldSetNotKnown(name: Name): void {
    // The names a field set holds are names in a text (decision record 0093).
    this.naming('text', () =>
      this.warn(
        name,
        'PATH_NOT_FOLLOWED',
        `nothing says which object the field set "${cut(name.text, 80)}" is of, so the fields it holds were not followed.`,
        { notFollowed: [], origin: 'parser:apex' },
      ),
    );
  }

  /** `Schema.getGlobalDescribe().get(name)`: a text names an object, which gives its token. */
  private objectByName(arg: Expr, sink: Name): Value {
    const texts = this.textsOrNone(this.ev(arg), arg);
    this.atSink({ k: 'object' }, sink, [texts]);
    const objects = this.objectsNamed(texts, sink);
    const [only] = objects;
    const named = Resolver.namesOf(texts);
    if (objects.length !== 1 || only === undefined) return { type: { k: 'objectToken', object: undefined, ...named } };
    return { type: { k: 'objectToken', object: only, ofText: true, ...named } };
  }

  /** What a map gives of an object of which it is the token, the describe or the map of its fields (`GivenByName`). */
  private static keptOf(token: Value, gives: GivenByName): Value {
    const { type } = token;
    if (gives === 'token' || type.k !== 'objectToken') return token;
    const { ofText, ...of } = type;
    if (gives === 'fields') return { type: { ...of, k: 'fieldMap' } };
    return { type: { ...of, k: 'describe', ...(ofText === undefined ? {} : { ofText }) } };
  }

  /** The texts that name an object, where they are not one name that is known (`NamedObject`). */
  private static namesOf(texts: Texts): NamedObject {
    const [only] = texts;
    return only === undefined || (texts.length === 1 && 'name' in nameIn(only)) ? {} : { named: texts };
  }

  /** `Schema.describeSObjects(names)`: each text of the list the code writes out names an object. */
  private describeObjects(arg: Expr, value: Value, sink: Name): Value {
    const objects: string[] = [];
    let named: NamedObject = {};
    if (value.items === undefined) this.nameNotKnown(Resolver.placeOf(arg), sink, 'object');
    for (const item of value.items ?? []) {
      const texts = item ?? [holeText(sink.at, 'text')];
      this.atSink({ k: 'object' }, sink, [texts]);
      objects.push(...this.objectsNamed(texts, sink));
      named = Resolver.namesOf(texts);
    }
    // Which of several items a describe is of is not known.
    const isOne = value.items?.length === 1;
    if (!isOne) named = {};
    const [only] = objects;
    const object = isOne && objects.length === 1 ? only : undefined;
    // Only the texts name the object (decision record 0157).
    return { type: { k: 'list', of: textMarked({ k: 'describe', object, ...named }, true), coll: 'list' } };
  }

  /** The texts of a value that can be a text, and none of one that cannot. */
  private textsOrNone(value: Value, arg: Expr): Texts {
    return Resolver.isText(value) ? this.textsOf(value, arg) : [];
  }

  /** Each object the texts name, with a reference to it, and the warning where a text is not known. */
  private objectsNamed(texts: Texts, sink: Name): string[] {
    const objects: string[] = [];
    for (const text of texts) {
      this.own(text);
      this.reading(text);
      const one = nameIn(text);
      if ('unknown' in one && this.isUnsaid(one)) continue;
      if ('name' in one) {
        const name = Resolver.named(one.name, sink);
        this.add(name, 'references', this.schema.object(name.text), 'text');
        if (!objects.includes(name.text)) objects.push(name.text);
      } else this.nameNotKnown(one.unknown, sink, 'object');
    }
    return objects;
  }

  /**
   * What a variable of a class keeps by the names of objects (decision record 0259): the map of every object of the org,
   * or tokens, describes or maps of fields that only the code of its file puts in it, each under the name of its object.
   */
  private keptByName(member: VarInfo): GivenByName | undefined {
    if (this.keepsDescribes(member.key)) return 'token';
    const { unit } = member.owner;
    const known = this.keptNames.get(unit);
    if (known !== undefined) return known.get(member);
    const all = new Map<VarInfo, GivenByName>();
    this.keptNames.set(unit, all);
    const names = new Map<string, GivenByName>();
    const starts = new Map<string, Expr>();
    const asked: [string, VarInfo][] = [];
    for (const cls of this.all) {
      if (cls.unit !== unit) continue;
      for (const [name, one] of cls.vars) {
        const gives = givenByName(one.type);
        if (gives === undefined || one.field === undefined) continue;
        // Two variables of one name that keep something else of an object are not told apart.
        if (names.has(name) && names.get(name) !== gives) return undefined;
        names.set(name, gives);
        asked.push([name, one]);
        if (one.init !== undefined) starts.set(name, one.init);
      }
    }
    if (asked.length === 0) return undefined;
    const code = this.membersOf(unit).flatMap((key) => {
      const syntax = this.members.get(key)?.part.syntax;
      if (syntax === undefined || syntax.kind === 'var') return [];
      const params = syntax.kind === 'method' ? syntax.member.params.map((one) => foldName(one.name.text)) : [];
      return [{ bodies: bodiesOf(syntax), params: new Set(params) }];
    });
    const kept = keptByName(names, starts, code);
    for (const [name, one] of asked) {
      const gives = names.get(name);
      if (gives !== undefined && kept.has(name) && !this.usedOutside(one, name, 'maps')) all.set(one, gives);
    }
    return all.get(member);
  }

  /**
   * Whether code of the snapshot fills a variable of a class with the map of every object of the org: its value, or an
   * assignment `gd = Schema.getGlobalDescribe()` in its class or a class in it, also as `this.gd`, or `Describer.gd`
   * anywhere (decision record 0112). Worked out for every variable at the first question.
   */
  private keepsDescribes(variable: ComponentKey): boolean {
    if (this.keptDescribes === undefined) {
      const kept = new Set<ComponentKey>();
      for (const [key, member] of this.members) {
        const { syntax } = member.part;
        if (syntax.kind === 'var' && isGlobalDescribe(syntax.declarator.init)) kept.add(key);
        // A parameter of a method, or a local, of the same name is no variable of the class.
        const params = new Set(
          syntax.kind === 'method' ? syntax.member.params.map((one) => foldName(one.name.text)) : [],
        );
        const visit = (expr: Expr, locals: ReadonlySet<string>): void => {
          if (expr.kind !== 'assign' || expr.op !== '=' || !isGlobalDescribe(expr.right)) return;
          const found = this.assignedVariable(expr.left, member.holder, locals);
          if (found !== undefined) kept.add(found.key);
        };
        for (const body of bodiesOf(syntax)) eachExprWithLocals(body, params, visit);
      }
      this.keptDescribes = kept;
    }
    return this.keptDescribes.has(variable);
  }

  /**
   * The variable of a class that an assignment in code of `holder` sets: `gd`, unless a parameter or a local of that
   * name hides it, `this.gd` or `Describer.gd`.
   */
  private assignedVariable(left: Expr, holder: ClassInfo, locals: ReadonlySet<string>): VarInfo | undefined {
    if (left.kind === 'name') {
      const folded = foldName(left.name.text);
      if (locals.has(folded)) return undefined;
      for (let cls: ClassInfo | undefined = holder; cls !== undefined; cls = cls.outer) {
        const found = cls.vars.get(folded);
        if (found !== undefined) return found;
      }
      return undefined;
    }
    if (left.kind !== 'dot') return undefined;
    const folded = foldName(left.name.text);
    if (left.target.kind === 'this') return holder.vars.get(folded);
    if (left.target.kind !== 'name') return undefined;
    const cls = this.findClass([left.target.name.text], holder);
    return cls === undefined || isOpaque(cls) ? undefined : cls.vars.get(folded);
  }

  /**
   * `Type.forName(name)` and `Type.forName(namespace, name)` with a text that is no literal: the class it names, as
   * a literal names one (`apex.ts`), which the call uses as a type.
   */
  private forNameText(expr: Extract<Expr, { kind: 'call' }>): Value {
    const values = expr.args.map((arg) => this.ev(arg));
    const none: Value = { type: { k: 'named', name: 'Type' } };
    if (values.length === 0 || values.length > 2) return none;
    const at = values.length - 1;
    const [value, arg] = [values[at], expr.args[at]];
    if (value === undefined || arg === undefined || !Resolver.isText(value)) return none;
    // The object that the text names (decision record 0259): only what the code does with the type says whether it is one.
    const names = ofNamedType(this.textsOf(value, arg));
    const type: Value = { ...none, objects: names };
    if (forName(expr) !== undefined) return type;
    // The namespace: none where it is an empty text or `null`.
    const [space, spaceArg] = [
      values.length === 2 ? values[0] : undefined,
      expr.args.length === 2 ? expr.args[0] : undefined,
    ];
    const spaces =
      space === undefined || spaceArg === undefined
        ? undefined
        : spaceArg.kind === 'literal' && foldName(spaceArg.text) === 'null'
          ? [[]]
          : this.textsOf(space, spaceArg);
    this.atSink(
      { k: 'class', space: spaces !== undefined },
      expr.name,
      spaces === undefined ? [names] : [spaces, names],
    );
    this.namedClass(spaces, names, expr.name);
    return type;
  }

  /** `Invoice__c.class`, and `List<Invoice__c>.class`, with the object whose records a type of it is of (record 0259). */
  private ofClassLiteral(named: TypeRef): Value {
    const type: Value = { type: { k: 'named', name: 'Type' } };
    const of = holderIn(this.resolveType(named, this.context.cls));
    return of?.k === 'record' && of.object !== undefined ? { ...type, objects: [typeName(of.object)] } : type;
  }

  /**
   * `request.setEndpoint(address)`: a text that begins with `callout:` names a named credential (decision record
   * 0097).
   */
  private endpoint(arg: Expr, value: Value, sink: Name): void {
    if (!Resolver.isText(value)) return;
    const texts = this.textsOf(value, arg);
    this.atSink({ k: 'credential' }, sink, [texts]);
    this.namedCredential(texts, sink);
  }

  /**
   * The named credential each address names, `probable` as every name in a text. An address that begins with
   * something else names none. Where its beginning, or the name after `callout:`, is not known, a warning says so.
   */
  private namedCredential(texts: Texts, sink: Name): void {
    for (const text of texts) {
      this.own(text);
      this.reading(text);
      const found = credentialIn(text);
      if (found === null) continue;
      if ('unknown' in found) {
        if (!this.methodSays(found.unknown)) this.nameNotKnown(found.unknown, sink, 'named credential');
        continue;
      }
      // Read again at a call, the name is the caller's where the call gives a part of the text up to the end of the
      // name: a character of `callout:` or of the name, or an empty text before the name. What a call adds behind a
      // name that the method writes leaves the name the method's, which reports it where it stands.
      this.own(found.of);
      const name = Resolver.named(found.name, sink);
      this.add(name, 'references', this.schema.credential(name.text), 'credential', { tier: 'probable' });
    }
  }

  /** The class each text names, in the namespace each of `spaces` names, or in none. */
  private namedClass(spaces: Texts | undefined, names: Texts, sink: Name): void {
    const prefixes: (string | undefined)[] = [];
    for (const text of spaces ?? [[]]) {
      const whole = known(text);
      if (whole === undefined) {
        this.nameNotKnown(text.find((piece) => piece.k === 'hole')?.at, sink, 'class');
        return;
      }
      prefixes.push(whole === '' ? undefined : whole);
    }
    const { replay } = this.context;
    const spaced = replay !== undefined && (spaces ?? []).some((text) => charsBeside(text, replay.at));
    for (const text of names) {
      this.own(text, spaced);
      this.reading(text);
      const whole = known(text);
      const start = text[0]?.at;
      if (whole === undefined || !/^[A-Za-z]\w*(?:\.[A-Za-z]\w*)?$/.test(whole)) {
        const unknown = nameIn(text);
        if (!('unknown' in unknown && this.methodSays(unknown.unknown))) {
          this.nameNotKnown('unknown' in unknown ? unknown.unknown : start, sink, 'class');
        }
        continue;
      }
      for (const prefix of prefixes) {
        const target = this.types.find(prefix === undefined ? whole : `${prefix}.${whole}`, this.context.unit.key);
        if (target === undefined || target.to === this.context.from) continue;
        const checked: Checked = { target, checked: true, known: true, notDescribed: false };
        this.add({ text: whole, at: start ?? sink.at }, 'uses-type', checked, 'text');
      }
    }
  }

  /**
   * The text of a query or a search (`kind`) that a method of `Database` or `Search` runs: each text it can be is
   * read as a query, and the names in it are reported where they stand in the code, at `probable`. Gives the type
   * of what the query gives, or `undefined` where the value is no text.
   */
  private textQuery(arg: Expr, value: Value, kind: 'soql' | 'sosl', binds: boolean, sink: Name): Type | undefined {
    if (!Resolver.isText(value)) return undefined;
    const texts = this.textsOf(value, arg);
    const mode = this.givenMode;
    const checks = this.nearestChecks(sink.at).map((one) => ({ object: one.object, mode: this.checkMode(one.at) }));
    // A check counts where it stands before the call that runs the query, wherever the text was written.
    const outer = this.textAt;
    this.textAt = sink.at;
    let type: Type | undefined;
    this.handsOn({ id: this.useOf('text', sink), name: sink, slots: [texts] });
    try {
      type = this.readQuery(texts, kind, binds, sink);
    } finally {
      this.textAt = outer;
    }
    this.atSink(
      {
        k: 'text',
        kind,
        ...(mode === undefined ? {} : { mode }),
        ...(checks.length === 0 ? {} : { checks }),
      },
      sink,
      [texts],
    );
    return type;
  }

  /** The texts of a query or a search, each read as one. Gives the type of what the query gives. */
  private readQuery(all: Texts, kind: 'soql' | 'sosl', binds: boolean, sink: Name): Type | undefined {
    const every = withoutNobody(all).flatMap((text) => this.parsedTexts(text, kind));
    const some = every.filter(({ put }) => !OF_NO_FIELD.test(put.source));
    const areRead = some.some((one) => one.read !== undefined);
    const parsed = this.ofFittingEntries(areRead ? some : every.map((one) => this.withAField(one)));
    const texts = inOneMode(this.heldTogether(parsed, sink));
    // The parts that are not known of the texts that are read as a query.
    const read = texts.some((one) => one.read !== undefined) ? new Set<string>() : undefined;
    // The objects that those name.
    const objects = new Set<string>();
    for (const one of texts) {
      if (one.read === undefined) continue;
      for (const filled of one.put.filled) if (filled.at !== undefined) read?.add(placeKey(filled.at));
      for (const { text } of 'from' in one.read ? one.read.from : []) objects.add(foldName(text));
    }
    let type: Type | undefined;
    for (const one of texts) {
      const found = this.readText(one, kind, binds, sink, read, objects);
      type = type === undefined ? found : this.eitherType(type, found);
    }
    if (read !== undefined) this.namesNotRead(texts, kind, sink);
    return type;
  }

  /**
   * The texts without those of an entry of a map whose key is not known here and that names a field its object is not
   * known to have, where that of another entry names only such as it has (`ofOtherEntries`).
   */
  private ofFittingEntries(texts: readonly ParsedText[]): readonly ParsedText[] {
    if (!texts.some(({ text }) => isOfSomeEntry(text))) return texts;
    const fits = texts.map(({ text, read }): { readonly object: string; readonly has: boolean } | undefined => {
      const [object, ...more] = read !== undefined && 'from' in read ? read.from : [];
      if (read === undefined || !('from' in read) || object === undefined || more.length > 0) return undefined;
      if (!isOfSomeEntry(text) || !this.schema.object(object.text).known) return undefined;
      const names = read.fields.flatMap(([name, other]) =>
        name === undefined || other !== undefined ? [] : [name.text],
      );
      return { object: foldName(object.text), has: names.every((name) => this.schema.field(object.text, name).known) };
    });
    const having = new Set(fits.flatMap((one) => (one?.has === true ? [one.object] : [])));
    return texts.filter((_, index) => {
      const one = fits[index];
      return one === undefined || one.has || !having.has(one.object);
    });
  }

  /**
   * Of the texts of a query, those whose fields the object after `FROM` can have. Where nothing holds the object and a
   * field together (`isCrossed`), as the values of two variables of a class that other code gives them, a field is not
   * read on an object on which the snapshot knows none of its name, where another text names it on another object
   * (`mixed`). The rest of the text is read.
   */
  private heldTogether(texts: readonly ParsedText[], sink: Name): readonly ParsedText[] {
    // A query reads one object, where it names no relationship after `FROM`, and a search each one that it returns. What
    // the queries in the `WHERE` of it read is held against one another, as `Id IN (SELECT field FROM object)`.
    const readOf = ({ from: [object, ...more], fields }: Query): ReadOfText[] =>
      object === undefined || more.length > 0 ? [] : [{ object, fields }];
    const ofText = texts.map(({ read }) => (read === undefined ? [] : 'from' in read ? readOf(read) : read.returning));
    const ofNested = texts.map(({ read }) =>
      read === undefined || !('from' in read) ? [] : read.nested.flatMap(readOf),
    );
    const others = [ofText, ofNested].map((reads) => this.namesOfOthers(texts, reads, sink));
    return texts.map((one, index) => {
      const ofOthers = others.flatMap((names) => names[index] ?? []);
      return ofOthers.length === 0 ? one : { ...one, ofOthers: new Set(ofOthers.map(({ at }) => at.column - 1)) };
    });
  }

  /**
   * The names of fields in each of the texts of a query that are not of the object they are read on, where `readsOf`
   * says what each text reads (`heldTogether`).
   */
  private namesOfOthers(
    texts: readonly ParsedText[],
    readsOf: readonly (readonly ReadOfText[])[],
    sink: Name,
  ): readonly (readonly { readonly at: Pos }[])[] {
    const given = this.context.replay !== undefined;
    const parsed = texts.map(({ text, put }, index) => {
      const reads = readsOf[index] ?? [];
      const pairs = reads.flatMap(({ object: from, fields }) => {
        if (fields.length === 0) return [];
        const piecesOf = piecesByWord(text);
        const of = piecesOf(from.text);
        return fields.flatMap(([name]) => {
          if (name === undefined || of.length === 0 || isFilled(put, name)) return [];
          const pair = [of, piecesOf(name.text)] as const;
          const isApart = isCrossed(pair, given) || (given && isOfSomeRecord(pair));
          return [{ object: from.text, name, pair, isApart }];
        });
      });
      return { objects: reads.length === 0 ? [''] : reads.map((one) => one.object.text), pairs };
    });
    // An optional part of a text has the conditions of the whole text too: another text says whether they go together.
    const apart = new Set(
      parsed.flatMap(({ pairs }) => pairs.flatMap((one) => (one.isApart ? [chosenBy(one.pair)] : []))),
    );
    const queries = parsed.map(({ pairs }) =>
      pairs.flatMap(({ object, name, pair, isApart }) =>
        isApart || apart.has(chosenBy(pair)) ? [{ object, name }] : [],
      ),
    );
    const notHeld = this.notHeld(
      parsed.map(({ pairs }) =>
        pairs.flatMap(({ object, name, pair }) =>
          pair.every(isHeldByObject) ? [{ object, name: name.text, at: name.at, pair }] : [],
        ),
      ),
    );
    // A name that Salesforce gives no custom object, as `ContactId`, is of the other object that a text names it on.
    const ofNone = ({ object, name }: { readonly object: string; readonly name: Name }): boolean =>
      [name.text, lookupFieldOf(name.text)].every((one) => isOfNoCustomObject(object, one)) &&
      !this.isNameOf(object, name.text);
    const ofSome = new Set(
      parsed.flatMap(({ pairs }) => pairs.flatMap((one) => (ofNone(one) ? [] : [foldName(one.name.text)]))),
    );
    const notOfCustom = parsed.map(({ pairs }) =>
      pairs.flatMap((one) => (ofNone(one) && ofSome.has(foldName(one.name.text)) ? [one.name] : [])),
    );
    const isOfUse = parsed.every(({ pairs }) => !pairs.some(({ pair }) => isOfAnotherUse(pair)));
    const areHeld = [...notHeld, ...notOfCustom, ...queries].every((some) => some.length === 0);
    if (isOfUse && areHeld) return [];
    const known = (object: string, name: string): boolean => this.isNameOf(object, name);
    // A text that stands for others can hold the field on an object of which no text here names it.
    const objects = new Set(parsed.flatMap((one) => one.objects.map((name) => foldName(name))));
    const areSome = objects.size > 1 && texts.some(({ text }) => isFolded(text));
    const beside = parsed.flatMap(({ pairs }) =>
      pairs.flatMap(({ object, name, pair, isApart }) =>
        isApart || apart.has(chosenBy(pair)) ? [] : [{ object, field: name.text }],
      ),
    );
    const mixed = this.mixed(
      queries.flatMap((crossed) => crossed.map(({ object, name }) => ({ object, field: name.text }))),
      known,
      areSome,
      beside,
    );
    if (mixed.names.length > 0) this.fieldsNotKnown(mixed.names, sink);
    return texts.map((_, index) => [
      ...(queries[index] ?? [])
        .filter(({ object, name }) => mixed.pairs.has(foldName(`${object}.${name.text}`)))
        .map(({ name }) => name),
      ...(notHeld[index] ?? []),
      ...(notOfCustom[index] ?? []),
      ...(parsed[index]?.pairs ?? [])
        .filter(({ object, name, pair }) => this.isOfOtherUse(pair, object, name.text))
        .map(({ name }) => name),
    ]);
  }

  /**
   * A text of a query or a search, read. One that stands for others which lack parts of it (decision record 0255) is
   * read as a whole, and where it is no query so, as some of the others: the one without any part, and one with each of
   * them, as far as each is a query. A part can need another one beside it, as `DESC` needs the `ORDER BY` before it: it
   * is read with those that are made wherever it is and those it stands inside of (`partsAround`), then with the one
   * before it, then with all that were read. Where
   * a part is in none that is read, the whole text stays beside the others, for what it holds that they do not.
   */
  private parsedTexts(all: Text, kind: 'soql' | 'sosl'): readonly ParsedText[] {
    const text = offInside(all);
    const whole = this.parsedText(text, kind);
    if (whole.read !== undefined || !isFolded(text)) return [whole];
    const read = (one: Text | undefined): ParsedText | undefined => {
      if (one === undefined) return undefined;
      const parsed = this.parsedText(one, kind);
      if (parsed.read !== undefined) return parsed;
      const right = joinedRight(one);
      const again = right === one ? parsed : this.parsedText(right, kind);
      return again.read === undefined ? undefined : again;
    };
    // Most parts look the same to the reader, as one field after another: of a text that is no query with one of them,
    // it is none with the next one either.
    const readWith = (some: typeof parts): ParsedText | undefined => {
      const looks = shortOf(`${kind} ${looksOf(text, some)}`);
      if (this.noQueries.has(looks)) return undefined;
      const one = withParts(text, some);
      const found = read(one);
      if (one === undefined || found !== undefined) return found;
      if (this.noQueries.size >= MOST_NO_QUERIES) this.noQueries.clear();
      this.noQueries.add(looks);
      return undefined;
    };
    const right = read(joinedRight(text));
    if (right !== undefined) return [right];
    const parts = partsToLeaveOut(text);
    const around = partsAround(text);
    const withAround = (some: typeof parts): typeof parts => [
      ...new Set(some.flatMap((one) => [...(around.get(one) ?? []), one])),
    ];
    const taken: (typeof parts)[number][] = [];
    const none = readWith([]);
    const made = none === undefined ? [] : [none];
    let isWhole = none !== undefined || parts.length > 0;
    for (const [index, part] of parts.entries()) {
      const needed = madeWith(parts, part).filter((one) => one !== part);
      const before = parts.slice(Math.max(index - 1, 0), index);
      const found =
        readWith(withAround([...needed, part])) ??
        (before.length === 0 ? undefined : readWith(withAround([...needed, ...before, part]))) ??
        (taken.length === 0 ? undefined : readWith(withAround([...needed, ...taken, part])));
      if (found === undefined) isWhole = false;
      else {
        made.push(found);
        taken.push(part);
      }
    }
    return isWhole ? made : [...made, whole];
  }

  /**
   * Notes that a text is no query whatever a call gives, where what the member says is asked: no call gives a character
   * of it, or it holds a part that the member does not know.
   */
  private noteNotRead({ source, filled }: Composed): void {
    const own = this.ofMember?.();
    if (own === undefined) return;
    const isOwn = filled.some((one) => !one.none && one.at !== undefined && own.parts.has(placeKey(one.at)));
    if (isOwn || (filled.length === 0 && own.whole.has(source))) this.saying?.add(NOT_READ);
  }

  /**
   * Says where a text that is not read as a query holds a name that no text of the same value holds that is read
   * (decision record 0232): the code can put it together with what is missing, as `', Status__c'` that a loop adds.
   */
  private namesNotRead(texts: readonly ParsedText[], kind: 'soql' | 'sosl', sink: Name): void {
    const { replay } = this.context;
    const read = new Set(
      texts.flatMap((one) => (one.read === undefined ? [] : namesIn(one.put).map(({ word }) => word))),
    );
    // The method says itself that it could not read its own names, whatever a call gives it.
    const isOfMethod = (at: Pos | undefined): boolean =>
      at !== undefined && replay?.said?.what.has(NOT_READ) === true && samePlace(at, replay.at);
    for (const { text, put, read: query } of texts) {
      const name =
        query === undefined ? namesIn(put).find(({ word, at }) => !read.has(word) && !isOfMethod(at)) : undefined;
      if (name === undefined) continue;
      this.noteNotRead(put);
      this.own(text);
      if (replay !== undefined) replay.unread = true;
      this.reading(text);
      this.textNotRead(name.at, sink, kind, put.filled.length > 0);
    }
  }

  // -------------------------------------------------------------- texts a method is given

  /** Keeps what a member does with a text that holds a parameter, where the member is worked out for its callers. */
  private atSink(sink: Sink, name: Name, slots: readonly (Texts | undefined)[]): void {
    // Of a query or a search, that was noted before its texts were read (`textQuery`).
    const id = this.useOf(Resolver.nameOfUse(sink), name);
    if (sink.k !== 'text') this.handsOn({ id, name, slots });
    this.leftOut({ sink, name, slots });
    if (this.context.uses === undefined) return;
    if (!slots.some((slot) => slot !== undefined && (holdsParam(slot) || this.holdsOwn(slot)))) return;
    this.keep({ id, sink, name, slots, ...(sink.k === 'text' ? { said: this.saidOf(sink, name, slots) } : {}) });
  }

  /**
   * Notes what a use of a text leaves to the calls of the member, where the member is worked out for them. Where it is
   * reported, the member says itself what the calls cannot give (decision record 0239): what a variable of a class holds
   * is known only there. So a list that the member takes from a map it is handed, by a key that such a variable holds,
   * is one that a call gives where the member is reported, and one of no known key where a call reads the text again.
   */
  private handsOn({ id, name, slots }: Pick<Use, 'id' | 'name' | 'slots'>): void {
    const { left, args, blocked, method } = this.context;
    if (left === undefined && (args === undefined || blocked === undefined || method === undefined)) return;
    const texts = slots.flatMap((slot) => slot ?? []);
    const key = `${String(id)} ${placeKey(name.at)}`;
    if (left !== undefined) {
      const { params, unknown } = partsLeft(texts);
      const noted = left.get(key) ?? { params: new Set(), unknown: new Set(), cut: false };
      left.set(key, noted);
      noted.cut ||= leavesOut(texts);
      for (const param of params) noted.params.add(param);
      for (const place of unknown) noted.unknown.add(placeKey(place));
      // A call chooses a text that only an object which holds a record gives by what its object holds (`heldBeside`).
      for (const { param } of texts.flatMap(conditionsOf)) {
        const held = this.heldOfNumber.get(param);
        if (held !== undefined) noted.params.add(leftAs(held.id));
      }
      return;
    }
    const given = texts
      .flat()
      .filter((piece) => piece.k === 'hole' && (piece.arg ?? piece.variable) !== undefined && piece.at !== undefined);
    if (given.length === 0 || method === undefined) return;
    if (given.every((piece) => piece.k === 'hole' && piece.arg !== undefined) && !this.covered(method)) return;
    const worked = this.work(method.key)?.left.get(key);
    if (worked?.cut === true) return;
    for (const piece of given) {
      if (piece.k !== 'hole' || piece.at === undefined) continue;
      const left = piece.arg ?? (piece.variable === undefined ? undefined : leftAs(piece.variable));
      if (left === undefined) continue;
      const place = placeKey(piece.at);
      if (worked?.params.has(left) !== true || worked.unknown.has(place)) blocked?.add(place);
    }
  }

  /**
   * The number of a use: of what a member does at a place itself, or where it calls a method, of what that method does
   * at a place, `of`. A call stands at one place for every use of the method, so its place does not tell them apart
   * (decision record 0239). The number hangs on nothing but the code, also where a member is worked out again.
   */
  private useOf(what: string | ComponentKey, { at }: Name, of?: Use): number {
    const key = `${what} ${placeKey(at)} ${of === undefined ? '' : String(of.id)}`;
    const number = this.useNumbers.get(key) ?? this.useNumbers.size;
    this.useNumbers.set(key, number);
    return number;
  }

  /** What a use is numbered by: a field is named with its object or by itself, as the object is known. */
  private static nameOfUse(sink: Sink): string {
    if (sink.k !== 'fieldOf') return sink.k;
    if (sink.kind === undefined) return 'fieldMap';
    return sink.step === true || sink.children === true ? 'relationship' : 'field';
  }

  /** Notes whether some of the texts of a use are left out (decision record 0233), for `sayLeftOut`. */
  private leftOut(use: Omit<Use, 'id'>): void {
    const { sink, name, slots } = use;
    const object = sink.k === 'field' || sink.k === 'relationship' ? sink.record.object : undefined;
    const key = JSON.stringify([sink.k, object ?? ('object' in sink ? sink.object : undefined), name]);
    if (slots.some((slot) => slot !== undefined && leavesOut(slot))) this.context.cut.add(key);
    else this.context.whole?.set(key, use);
  }

  /**
   * Says that there are other texts where a member that was reported left none out of a use and its callers leave some
   * out: where it is reported, a text that a method gives back is only what its calls can make of it (`asCalled`), so it
   * can have fewer texts than its callers have of it (decision record 0233).
   */
  private sayLeftOut(key: ComponentKey): void {
    // A type has no code of its own that is read, and only a method has callers.
    const { cut, whole } = this.ctx ?? {};
    const worked = this.works.get(key);
    if (cut === undefined || whole === undefined || worked === undefined || worked === 'working') return;
    for (const one of worked.cut) {
      const use = cut.has(one) ? undefined : whole.get(one);
      if (use === undefined) continue;
      const others = othersAt([OTHERS], use.name.at);
      this.readSink(
        use.sink,
        use.name,
        use.slots.map((slot) => (slot === undefined ? undefined : others)),
      );
    }
  }

  /**
   * Keeps a use of a member that is worked out for its callers, once: a use kept twice would be read twice. Of two uses
   * at one place, the one whose texts hold those of the other stands for both, as a later round of a loop finds it with
   * more texts (decision record 0232). Its texts are made under the conditions the statement runs under (decision record
   * 0170), but of more than `MOST_USES` at one place without those that say whether a parameter is `null`: methods that
   * hand the same values on in the ways of many such checks would keep a use for each way of all of them (decision
   * record 0242).
   */
  private keep(found: Use): void {
    const { uses, kept, unit, under: conditions = [] } = this.context;
    if (uses === undefined || kept === undefined) return;
    // The words of a mode that the member writes keep their place, wherever the text is read.
    const placedMarks = (slot: Texts): Texts => (found.sink.k === 'text' ? marked(slot, unit.file) : slot);
    const key = JSON.stringify([found.sink, found.name]);
    const same = kept.get(key) ?? [];
    const madeUnder = (slot: Texts): Texts => {
      const made = under(placedMarks(slot), conditions);
      return same.length < MOST_USES ? made : withoutNull(made);
    };
    const use = { ...found, slots: found.slots.map((slot) => (slot === undefined ? undefined : madeUnder(slot))) };
    for (const index of same) {
      const slots = uses[index]?.slots ?? [];
      if (holdsSlots(slots, use.slots)) return;
      if (!holdsSlots(use.slots, slots)) continue;
      uses[index] = use;
      return;
    }
    kept.set(key, [...same, uses.length]);
    uses.push(use);
  }

  /** What a use of a text does, read with the texts it is given. */
  private readSink(sink: Sink, name: Name, slots: readonly (Texts | undefined)[]): void {
    const [first = [], second = []] = slots;
    switch (sink.k) {
      case 'field':
        this.namedField(first, sink.kind, sink.record, name);
        return;
      case 'relationship':
        this.asOneUse(() => this.namedRelationship(first, sink.method, sink.record, name));
        return;
      case 'fieldMap':
        this.namedToken(first, sink.object, name);
        return;
      case 'fieldOf':
        this.namedOf(first, sink, name);
        return;
      case 'asks':
        this.noteAsked(first, sink);
        return;
      case 'dml':
        this.dmlOnNamed(first, sink, name);
        return;
      case 'object':
        this.objectsNamed(first, name);
        return;
      case 'record':
        this.namedRecords(first, sink.object, name);
        return;
      case 'fieldSet':
        this.namedFieldSet(first, sink.object, name);
        return;
      case 'class':
        if (sink.space) this.namedClass(first, second, name);
        else this.namedClass(undefined, first, name);
        return;
      case 'credential':
        this.namedCredential(first, name);
        return;
      case 'put':
        return;
      case 'text':
        // What the query binds is code of the method, which the method reads. The query runs as its text or the call
        // of the method makes it run, and a check of the member that calls is not of the method.
        this.replayed(sink, () => this.readQuery(first, sink.kind, false, name));
        return;
    }
  }

  /**
   * A use of a text, as a call at `at` reads it: the relationship a record was reached through stands at the call. Which
   * of `several` methods runs with a record of an object, the call does not say.
   */
  private static movedSink(sink: Sink, at: Pos, several: boolean): Sink {
    if (sink.k === 'fieldOf' && sink.kind !== undefined && several) return { ...sink, asks: true };
    if (sink.k !== 'field' && sink.k !== 'relationship') return sink;
    const { through } = sink.record;
    if (through === undefined) return sink;
    return { ...sink, record: { ...sink.record, through: { ...through, name: { ...through.name, at } } } };
  }

  /**
   * Reads again, at a call at `at`, what each method the call can run does with a text that holds a parameter of the
   * type `String`, with the texts the call gives (decision record 0091). What the call gives is the caller's, and is
   * reported by it where its characters stand. Where the caller is worked out for its own callers, a use that holds a
   * parameter of it is kept for them.
   *
   * So is a text that holds what a variable of the object holds (decision record 0263): at a call on an object that the
   * code makes at a known place, with what that object holds, which the caller reports. What has no place of its own in
   * the caller stands where the value does that the call is made on, `onValue`.
   */
  private replay(
    at: Name,
    run: ReadonlySet<MethodInfo>,
    values: readonly Value[],
    args: readonly Expr[],
    through: ObjectReached | 'this',
    onValue?: Pos,
  ): void {
    const ctx = this.context;
    if (ctx.quiet && ctx.uses === undefined) return;
    const ofAnother = this.listsThrough(through);
    const ofObject = this.listsThrough(through, onValue ?? at.at, at.at);
    const isOfTest = this.isTest(ctx.from);
    for (const one of run) {
      if (one.builtin === true) continue;
      // What a class that is no test gives its objects it is not given by a test: of a test class, its tests say it.
      const reads =
        through === 'this'
          ? ctx.uses !== undefined
          : through.made !== undefined && (!isOfTest || this.isOfTests(one.owner.unit));
      // Not asked for nothing: what a member asks about can call back to it, and then no use of it is handed on.
      const isHanded = this.kindsOf(one).some((kind) => Resolver.stands(kind));
      if (!isHanded && !(reads && this.objectsHold(one.owner))) continue;
      const worked = this.work(one.key);
      // What a method of a group that calls each other does is worked out without what the others do, and a method
      // that calls itself without what it does again: it says what it does not know of a text it is handed.
      if (worked === undefined || (ctx.uses !== undefined && this.looping.has(one.key))) continue;
      const { uses } = worked;
      if (uses.length === 0) continue;
      const { given, shown, stands, places } = this.givenTo(one, values, args, at.at);
      const forCall = this.forThisCall(run, at, through) ?? this.keptForCall(run, worked.made, values, args);
      // Uses that differ in the method can be the same at the call, where all its characters stand.
      const read = new ReadOnce();
      const counts = new Map<string, number>();
      for (const use of uses) {
        // What a method puts into a variable of a class refers to nothing.
        if (use.sink.k === 'put' && ctx.uses === undefined) continue;
        const isOfObject = use.slots.some((slot) => slot !== undefined && this.holdsOwn(slot));
        const isGiven = !isOfObject || use.slots.some((slot) => slot !== undefined && holdsParam(slot));
        if (!isGiven && !reads) continue;
        const isHeld = isOfObject && reads && through !== 'this';
        const lists = isHeld ? ofObject : ofAnother;
        // So is a call of the member that is reported on its own object, which is any that the code makes of the class.
        const ofOne = isHeld || (through === 'this' && ctx.uses === undefined);
        const heldBy = use.sink.k === 'put' ? this.heldById[use.sink.variable] : undefined;
        const makes =
          heldBy !== undefined && one.name === '<init>' && through !== 'this' && !Resolver.isStatic(heldBy.member);
        const made = use.slots.map((all, index) => {
          if (all === undefined) return undefined;
          // Who gives another object something is the member that calls.
          const slot = heldBy === undefined || through === 'this' ? all : withoutGiver(all, heldBy.id);
          const own = this.callsPart(use, slot);
          const tied = this.textsOfCall(one, own, through);
          const part = ofOne ? this.heldBeside(own, tied, lists, onValue === undefined ? undefined : at.at) : tied;
          const isList = makes && index === 1;
          const filled = usedAt(isList ? this.tiedList(one, part) : part, at.at, given, shown, stands, lists, places);
          // What the method chooses by a variable of its object goes with what the object holds.
          const texts = ofOne && heldBy === undefined ? filled.filter((text) => canHold(conditionsOf(text))) : filled;
          if (isList) return this.tiedCall(one, texts, at.at);
          // The member that is reported makes a text only where one of its own calls does (decision record 0170).
          return ctx.uses === undefined
            ? this.marked(asCalled(texts, (param) => this.valuesOfParam(param), this.ownHeld))
            : texts;
        });
        // A name that the object is never given, where the code gives one to others of its class, is `null` and names
        // nothing (decision record 0263).
        const isOfNone = (slot: Texts | undefined): boolean => slot?.every(isOfNothing) === true && slot.length > 0;
        if (isHeld && use.sink.k !== 'put' && made.some(isOfNone)) continue;
        // What stands for the texts that are left out stands at an argument, which the caller reports.
        const isCut = made.some((slot) => slot !== undefined && leavesOut(slot));
        const place = isCut ? (Resolver.placeGiven(use.slots, given, args, counts) ?? at.at) : undefined;
        const slots =
          place === undefined ? made : made.map((slot) => (slot === undefined ? undefined : othersAt(slot, place)));
        const sink = Resolver.movedSink(use.sink, at.at, run.size > 1);
        const name: Name = { text: use.name.text, at: at.at };
        const id = this.useOf(one.key, use.name, use);
        this.handsOn({ id, name, slots });
        this.leftOut({ sink, name, slots });
        if (ctx.uses !== undefined) {
          const held = sink.k === 'put' ? this.heldById[sink.variable] : undefined;
          if (held !== undefined) {
            // What the method gives an object of another class says already which one that is.
            const isPlaced = (slots[1] ?? []).some((text) => conditionsOf(text).some(isPlace));
            const isOfOther = through !== 'this' && !isPlaced && !Resolver.isStatic(held.member);
            const own =
              forCall === undefined ? this.givenByCallsOf(one, slots[1]) : this.givenForCall(slots[1], forCall);
            this.put(held, slots[0], isOfOther ? this.putHere(held, slots[1], through) : own, name);
          } else if (slots.some((slot) => slot !== undefined && (holdsParam(slot) || this.holdsOwn(slot))))
            this.keep({
              id,
              sink,
              name,
              slots,
              ...(sink.k === 'text' ? { said: this.saidOf(sink, name, slots, use) } : {}),
            });
          continue;
        }
        if (read.had(sink, name, slots)) continue;
        const before = ctx.replay;
        ctx.replay = {
          ...{
            at: at.at,
            all: false,
            cut: place === undefined ? undefined : placeKey(place),
          },
          said: use.said?.(),
        };
        try {
          this.readSink(sink, name, slots);
        } finally {
          ctx.replay = before;
        }
      }
    }
  }

  /** The object that the one method which a call runs makes for it (`forCallsOf`), and the place of the `new`. */
  private forThisCall(
    run: ReadonlySet<MethodInfo>,
    at: Name,
    through: ObjectReached | 'this',
  ): (MadeForCalls & { readonly made: string; readonly isStatic: boolean }) | undefined {
    const [method, more] = run;
    // Of an object that the member is handed, nothing says here what it gives the one that it makes.
    const isOfKnown = through === 'this' || (through.made !== undefined && paramHanded(through.made) === undefined);
    if (method?.static === false && !isOfKnown) return undefined;
    const one = method === undefined || more !== undefined ? undefined : this.madeForCalls(method);
    if (method === undefined || one === undefined || this.work(method.key)?.made !== one.place) return undefined;
    const made = madeFor(one.place, `${this.context.unit.file} ${placeKey(at.at)}`);
    return { ...one, made, isStatic: method.static };
  }

  /** What a call gives the object that the method `one` makes of its parameters, as of one call of it (`givenByCalls`). */
  private givenByCallsOf({ key }: MethodInfo, texts: Texts | undefined): Texts | undefined {
    return texts === undefined ? undefined : givenByCalls(texts, key, (place) => this.makerAt.get(place) === key);
  }

  /** What such a method gives a variable of the object, as the member gives it to the object of its call. */
  private givenForCall(
    texts: Texts | undefined,
    { made, place }: { readonly made: string; readonly place: string },
  ): Texts | undefined {
    return texts === undefined ? undefined : givenFor(texts, place, made, this.context.from);
  }

  /**
   * The texts of a use that are made under a condition on what a variable of the object holds, as of a record that a list
   * of it has, and that do not hold the variable: each where the object that the call is made on holds one that meets
   * the condition, with what ties it to the rest of the object (decision record 0263). `tied` are the texts as they are
   * of that object. What the class gives each object itself stands at `ofClass`: a text that nothing else makes is said
   * by the class.
   */
  private heldBeside(texts: Texts, tied: Texts, lists: HeldLists, ofClass: Pos | undefined): Texts {
    if (!texts.some((text) => conditionsOf(text).some((one) => this.heldOfNumber.has(one.param)))) return tied;
    const items = new Map<HeldVar, readonly Text[] | undefined>();
    const itemsOfHeld = (held: HeldVar): readonly Text[] | undefined => {
      if (items.has(held)) return items.get(held);
      const list = lists(held.id, undefined, () => undefined, undefined);
      const all = list === undefined || list === null ? undefined : textsOfOne(list);
      const known = all?.some((one) => one.some((piece) => piece.k === 'hole')) === true ? undefined : all;
      items.set(held, known);
      return known;
    };
    return texts.flatMap((text, index) => {
      const asked = new Map<HeldVar, Condition[]>();
      for (const one of conditionsOf(text)) {
        const held = this.heldOfNumber.get(one.param);
        if (held !== undefined) asked.set(held, [...(asked.get(held) ?? []), one]);
      }
      const isOfClass = (item: Text): boolean =>
        ofClass !== undefined && item.length > 0 && item.every(({ at }) => at !== undefined && samePlace(at, ofClass));
      const isGiven = text.some(
        (piece) => piece.k === 'hole' && (piece.variable ?? piece.param ?? piece.arg) !== undefined,
      );
      let made = [{ texts: [tied[index] ?? text] as Texts, isSaid: asked.size > 0 && !isGiven }];
      for (const [held, conditions] of asked) {
        if (text.some((piece) => piece.k === 'hole' && piece.variable === held.id)) continue;
        const items = itemsOfHeld(held)?.filter((item) => meets(item, conditions));
        const before = made;
        made = before.flatMap(({ texts: some, isSaid }) =>
          items === undefined
            ? [{ texts: some, isSaid: false }]
            : items.map((item) => ({
                texts: under(some, conditionsOf(item)),
                isSaid: isSaid && isOfClass(item),
              })),
        );
      }
      return made.flatMap((one) => (one.isSaid ? [] : one.texts));
    });
  }

  /**
   * What the member that is worked out says of a query or a search, where a call of it reads it again. Where it hands
   * the text on to a method, whose use of it is `of`, what that method says counts too. It is worked out where such a
   * call asks for it, when what the calls of the member give it is known.
   */
  private saidOf(sink: Sink, name: Name, slots: Use['slots'], of?: Use): () => Said {
    const own = this.context;
    let said: Said | undefined;
    return () => {
      if (said !== undefined) return said;
      const outer = this.ctx;
      this.ctx = own;
      try {
        // Of a record that the object holds, the calls say which one it is.
        const ofMember = slots[0]?.filter((text) => !this.isOfHeldRecord(text)) ?? [];
        const beside = this.sayingOf(ofMember, name, (texts, at) => {
          this.readSink(sink, at, [texts]);
        });
        const ofCalled = of?.said?.();
        said = {
          what: new Set([...(ofCalled?.what ?? []), ...beside]),
          more: this.keysLater.has(own.from) || ofCalled?.more === true,
        };
      } finally {
        this.ctx = outer;
      }
      return said;
    };
  }

  /**
   * The texts of a use that a call can make something of: a name without a parameter, and without what a variable of the
   * object holds, is the method's, which reports it.
   * Of two texts that are read together, every text is read. Of a query, so is one whose parts are all known, and one
   * that stands for others (`OTHERS`), which can hold a parameter.
   */
  private callsPart({ sink, slots }: Use, slot: Texts): Texts {
    if (slots.length > 1) return slot;
    const counts = (text: Text): boolean => sink.k === 'text' && (!holdsGap(text) || leavesOut([text]));
    return slot.filter((text) => holdsParam([text]) || this.holdsOwn([text]) || counts(text));
  }

  /**
   * The argument that gives the most texts to a parameter that stands in the texts of a use, or the list with the most
   * items, and the first of those that give as many (decision record 0233). `counts` keeps how many each gives, for the
   * other uses that the call reads again.
   */
  private static placeGiven(
    slots: Use['slots'],
    given: readonly (Given | undefined)[],
    args: readonly Expr[],
    counts: Map<string, number>,
  ): Pos | undefined {
    let place: Pos | undefined;
    let most = -1;
    for (const piece of slots.flatMap((slot) => slot ?? []).flat()) {
      if (piece.k !== 'hole' || piece.param === undefined) continue;
      const one = `${String(piece.param)} ${piece.key ?? ''}`;
      let count = counts.get(one);
      if (count === undefined) {
        const all = given[piece.param];
        const texts = typeof all === 'function' ? all(piece.key ?? '') : all;
        count = texts === undefined || texts === null ? 0 : itemsOf(texts).length;
        counts.set(one, count);
      }
      const at = Resolver.placeOf(args[piece.param]);
      if (count <= most || at === undefined) continue;
      most = count;
      place = at;
    }
    return place;
  }

  /** What each parameter of a method is to its calls: a primitive type, a list or a map of lists it follows, or neither. */
  private kindsOf(one: MethodInfo): readonly (string | undefined)[] {
    const kinds = one.params.map((_, index) => {
      const type = this.paramType(one, index);
      // A list of texts that the method only reads or fills, whose items it reads (decision records 0219 and 0231). A
      // list that it can change otherwise is a part that is not known in the method.
      if (this.isMapOfTexts(type)) return this.followsList(one, index) ? 'list' : undefined;
      if (type.k === 'list' || type.k === 'map') return this.followsList(one, index) ? type.k : undefined;
      return type.k === 'prim' ? type.name : undefined;
    });
    // The object of what each parameter is given, as a parameter of its own (`Context.arity`, decision record 0257).
    const objects = one.params.map((_, index) => {
      if (!this.takesObject(one, index)) return undefined;
      return this.recordsOf(this.paramType(one, index)).length > 0 ? 'record of' : 'object of';
    });
    return objects.some((object) => object !== undefined) ? [...kinds, ...objects] : kinds;
  }

  /**
   * Whether a parameter stands in a text of its method. A flag that a call gives chooses the ways of the method too, but
   * stands in no text: what the method makes of it stays the method's to report (decision record 0173).
   */
  private static stands(kind: string | undefined): boolean {
    return kind === 'string' || kind === 'list' || kind === 'map' || kind === 'object of' || kind === 'record of';
  }

  /**
   * What a call gives the parameters of a method whose texts, lists and maps of lists the method follows, what each
   * argument shows of the conditions of the method, and which parameters stand in a text of it. `call` is the place of a
   * call that reads the uses of the method again: no text that it gives stands there (`movedTo`).
   */
  private givenTo(one: MethodInfo, values: readonly Value[], args: readonly Expr[], call?: Pos): GivenArgs {
    const kinds = this.kindsOf(one);
    const stands = kinds.map((kind) => Resolver.stands(kind));
    const given: (Given | undefined)[] = [];
    if (stands.includes(true) || kinds.includes('boolean')) {
      values.forEach((value, index) => {
        const arg = args[index];
        const kind = kinds[index];
        const texts =
          arg === undefined
            ? undefined
            : kind === 'list'
              ? this.listGiven(value, arg)
              : kind === 'map'
                ? this.mapGiven(value, arg, given)
                : kind === 'string' || kind === 'boolean'
                  ? Resolver.handed(
                      (kind === 'boolean' ? this.flagHanded(arg) : undefined) ?? this.textsOf(value, arg),
                      arg,
                      call,
                    )
                  : undefined;
        given.push(texts);
      });
    }
    // A method of a group that calls each other was worked out without what the others do, so a call chooses none of
    // its ways.
    const looping = this.looping.has(one.key);
    const isFlag = (arg: Expr, index: number): boolean =>
      arg.kind === 'dot' && kinds[index] === 'boolean' && this.flagHanded(arg) !== undefined;
    const shown = looping
      ? []
      : args.map((arg, index) => (isFlag(arg, index) ? 'whole' : this.shown(arg, values[index] ?? VALUE)));
    const places = args.map((arg) => Resolver.placeOf(arg));
    if (kinds.length === one.params.length) return { given, stands, shown, places };
    const objects = values.map((value, index) =>
      kinds[one.params.length + index] === undefined
        ? undefined
        : this.objectGiven(value, args[index], this.paramType(one, index)),
    );
    const ofObjectsGiven = this.withSeveral(objects);
    return {
      given: [...given, ...ofObjectsGiven],
      stands: [...stands, ...stands.slice(one.params.length)],
      shown: looping ? [] : [...shown, ...ofObjectsGiven.map((texts) => Resolver.shownObject(texts))],
      places: [...places, ...places, ...places],
    };
  }

  /**
   * What a call gives the parameters that stand for the objects of what it gives (`Context.arity`), and after them, as
   * parameters of their own, what it gives those that hold records of several objects (`withOthers`).
   */
  private withSeveral(objects: readonly (Texts | undefined)[]): (Texts | undefined)[] {
    const several = objects.map((texts): Texts | undefined => {
      if (texts === undefined || texts.length > 1) return texts;
      return texts[0] !== undefined && this.objectNamed(texts) !== undefined ? this.ofSeveral(texts[0]) : [];
    });
    return [...objects, ...several];
  }

  /** The texts that name the object of what a call gives a parameter (decision record 0257), where the argument stands. */
  private objectGiven(value: Value, arg: Expr | undefined, taken: Type): Texts {
    const isNone = arg !== undefined && isNullLiteral(arg);
    if (this.recordsOf(taken).length > 0) return isNone ? [] : this.recordsGivenTo(value);
    const objects = isNone ? [] : [...Resolver.objectsOf(value), ...this.withOthers(value)];
    const isKnownLater = (piece: Text[number]): boolean => piece.k !== 'hole' || handedOn([[piece]]) !== undefined;
    const marked = objects.map((text): Text =>
      text.map((piece) => (isKnownLater(piece) || piece.k !== 'hole' ? piece : { ...piece, of: 'object' })),
    );
    return this.marked(placed(marked, Resolver.placeOf(arg)));
  }

  /**
   * The names of the records of custom metadata that a call gives a parameter (decision record 0259): a parameter of the
   * caller that it hands on, or each record that the value is, or that the list holds, under the condition that it is.
   */
  private recordsGivenTo({ type, subject, list, pairs, held }: Value): Texts {
    // `null`, and a list or a map that is made with nothing in it.
    if (isNull(type) || pairs?.size === 0 || (list?.length === 1 && list[0]?.length === 0)) return [];
    const inside = type.k === 'map' ? type.value : type;
    const of = inside.k === 'list' ? inside.of : inside;
    if (of.k !== 'record' || of.object === undefined) return NOT_KNOWN;
    // What a variable of a class holds is known once every member was worked out.
    if (held?.objects === true && of.names === undefined && this.context.uses !== undefined)
      return textsOfOne([heldList(held.id, undefined)]);
    const { arity = Infinity } = this.context;
    const handed = of.asked?.find((one) => one.param >= arity);
    if (handed === undefined) return this.recordsAsTexts(of, type.k === 'record' ? subject : undefined);
    const { param } = handed;
    const names = (of.names ?? []).flatMap((one) => one ?? []);
    const left = type.k === 'record' ? this.recordsHere(names, subject) : names;
    const hole = this.context.gives === undefined ? argText('text', param) : holeText(undefined, 'text', param);
    if (left.length === this.recordsOf(of).length) return [hole];
    return left.length === 0 ? [] : under([hole], [{ param, is: true, values: left, folded: true }]);
  }

  /**
   * Those of some records that a variable can hold where the code stands that is read (decision record 0266): in a way of
   * `if (rule.Is_Active__c)`, the ones whose file says so.
   */
  private recordsHere(names: readonly string[], subject: number | undefined): readonly string[] {
    const own = (this.context.under ?? []).filter((one) => one.record === true && one.param === subject);
    if (subject === undefined || own.length === 0) return names;
    const said = own.map(({ is, values }) => ({ is, folded: new Set(values.map((value) => foldName(value))) }));
    return names.filter((name) => said.every(({ is, folded }) => folded.has(foldName(name)) === is));
  }

  /**
   * The text of the name of the object of a token or a describe (decision record 0257), or of the field of one
   * (decision record 0259).
   */
  private static nameOf({ type }: Value): Value {
    if (type.k === 'fieldToken') {
      const { field } = type;
      const texts: Texts | undefined = field === undefined ? undefined : [[{ k: 'chars', text: field, at: undefined }]];
      return { type: prim('string'), ...(texts === undefined ? {} : { texts }) };
    }
    const isKnown = isOfObject(type) && (type.object !== undefined || type.named !== undefined);
    return isKnown ? { type: prim('string'), texts: namesOfObject(type) } : { type: prim('string') };
  }

  /** Whether a value is the token of an object or of a field, whose text is its name. */
  private static isToken(type: Type): boolean {
    return type.k === 'objectToken' || (type.k === 'fieldToken' && type.described !== true);
  }

  /** Whether texts name the object of the records that a type is of. */
  private static isNamed(type: Type): boolean {
    const of = holderIn(type);
    return of?.k === 'record' && of.named !== undefined;
  }

  /** What the texts of the object of an argument show: every object it can be of, or a parameter of the caller. */
  private static shownObject(texts: Texts | undefined): Shown {
    if (texts === undefined || texts.length === 0) return undefined;
    if (handedOn(texts) !== undefined) return 'handed';
    return texts.every((text) => known(text) !== undefined) ? 'whole' : undefined;
  }

  /**
   * The texts that name the objects of the records, the token or the describe that a value is or holds, of an id and of
   * the records in a text (decision record 0257): one that is not known where nothing says it, and none of `null`.
   */
  private static objectsOf({ type, objects }: Value): Texts {
    if (isNull(type)) return [];
    if (objects !== undefined) return objects;
    const of = holderIn(type);
    if (of?.k !== 'named') return of === undefined ? [holeText(undefined, 'text')] : namesOfObject(of);
    return [of.name.includes('.') ? holeText(undefined, 'text') : typeName(of.name)];
  }

  /**
   * A flag of the member that it hands on as it is, whose calls choose the ways in turn, as of a text (`Shown`), or the
   * answer of a condition (`answerOf`).
   */
  private flagHanded(arg: Expr): Texts | undefined {
    const flag = arg.kind === 'name' ? this.paramOf(arg, 'boolean') : undefined;
    return flag === undefined ? this.answerOf(arg) : [argText('boolean', flag)];
  }

  /**
   * The lists of a map as a call gives them to a parameter (decision record 0231): the list of a key, also of one that is
   * another parameter of the method, as the call gives that. What is not known stands where the map is given.
   */
  private mapGiven(value: Value, arg: Expr, given: readonly (Given | undefined)[]): ListsGiven {
    const ofCall: ArgOf = (param) => given[param];
    const at = Resolver.placeOf(arg);
    const unknown: Texts = [holeText(at, 'text')];
    const { map, held } = value;
    const lists: ListsGiven =
      map !== undefined
        ? this.listsOf(map, ofCall)
        : held === undefined
          ? () => undefined
          : (key, argOf = ofCall) => this.heldLists(held.id, key, argOf, at);
    return (key, argOf) => {
      const list = lists(key, argOf);
      return list === null ? null : this.marked(list === undefined ? unknown : placed(list, at));
    };
  }

  /** The list of each key of a map whose lists are followed, as they are now, by the key as a method names it. */
  private listsOf(map: FollowedMap, ofCall: ArgOf): ListsGiven {
    const found = new Map<string, Texts | null | undefined>();
    return (key, argOf) => {
      const isKnown = argOf === undefined || paramOfKey(key) === undefined;
      if (isKnown && found.has(key)) return found.get(key);
      const ways = this.keysIn(map, this.keyGiven(key, argOf ?? ofCall));
      const held = ways?.filter((way) => this.listOfKey(map, way.key) !== undefined);
      const lists = held?.map((way) => under(this.listOfKey(map, way.key) ?? [], way.under));
      const list = lists === undefined ? undefined : lists.length === 0 ? null : eitherText(lists);
      if (isKnown) found.set(key, list);
      return list;
    };
  }

  /** The keys that a key of a map is at a call: those the call gives, where the key is a parameter of the method. */
  private keyGiven(key: string, argOf: ArgOf): readonly KeyWay[] | null {
    const param = paramOfKey(key);
    if (param === undefined) return [{ key, under: [] }];
    const texts = argOf(param);
    return typeof texts === 'function' ? null : this.keysOf(texts);
  }

  /**
   * Notes what a call leaves in each list and each map of the member that it is handed and that the method fills
   * (decision record 0231): what the method adds, with what the call gives it. Where several methods can run for the
   * call, what any of them leaves.
   */
  private fill(at: Name, run: ReadonlySet<MethodInfo>, values: readonly Value[], args: readonly Expr[]): void {
    this.movesIn(args);
    if ([...run].some((one) => one.builtin !== true)) this.forgets();
    this.fillHeld(at, run, values, args);
    const filled: Handed[] = [];
    args.forEach((arg, index) => {
      const name = folded(arg);
      const local = name === undefined ? undefined : this.lookup(name);
      if (name === undefined || local === undefined || (local.followed !== true && local.map === undefined)) return;
      this.context.filled.add(arg);
      const fillers = [...run].filter((one) => this.handling(one, index) !== 'reads');
      if (run.size === 0 || fillers.length > 0) filled.push({ name, local, index, fillers });
    });
    if (filled.length === 0) return;
    const ctx = this.context;
    if (ctx.stops !== undefined && ctx.leavesOnly !== true) {
      const stopped = this.leftBy('stopped', filled, at, run, values, args);
      if (stopped !== undefined) ctx.stops.push({ texts: stopped, under: ctx.under ?? [] });
    }
    ctx.texts = this.leftBy('ended', filled, at, run, values, args) ?? ctx.texts;
  }

  /**
   * What the variables hold after a call that fills lists and maps of the member, where the method ends, or where an
   * exception leaves it, `undefined` where none does with something changed. Each is worked out from what the call finds,
   * not from what it leaves in another.
   */
  private leftBy(
    how: keyof Left,
    filled: readonly Handed[],
    at: Name,
    run: ReadonlySet<MethodInfo>,
    values: readonly Value[],
    args: readonly Expr[],
  ): Map<Local, Texts | undefined> | undefined {
    const ctx = this.context;
    const { texts } = ctx;
    const out = new Map(texts);
    let some = how === 'ended';
    try {
      for (const { name, local, index, fillers } of filled) {
        const all: (Leaves | null)[] = [];
        for (const one of fillers) {
          // What a method of a group that calls each other hands on within the group is not known. Whether it is of one
          // is known once it was worked out.
          const worked = this.work(one.key);
          const left = this.looping.has(one.key) ? undefined : worked?.fills.get(index);
          const what = left === undefined ? null : left[how];
          if (what !== undefined) all.push(what === null ? null : { what, index, ...this.givenTo(one, values, args) });
        }
        if (how === 'stopped' && all.length === 0) continue;
        some = true;
        ctx.texts = new Map(texts);
        const known = all.filter((one) => one !== null);
        const alone = run.size === 1;
        if (known.length === 0 || known.length < all.length) this.lose(local);
        else if (local.map === undefined) this.fillList(name, local, at, known, alone);
        else this.fillMap(name, local.map, at, known, alone);
        for (const [one, list] of ctx.texts) if (list !== texts.get(one)) out.set(one, list);
      }
    } finally {
      ctx.texts = texts;
    }
    return some ? out : undefined;
  }

  /** No item of a list, and no list of a map, is known any more. */
  private lose(local: Local): void {
    if (local.map === undefined) this.context.texts.set(local, undefined);
    else this.mapLost(local.map);
  }

  /** A call that a method was to fill a list or a map for, and that no method was found for: it is not known any more. */
  private notFilled(call: Extract<Expr, { kind: 'call' }>): void {
    call.args.forEach((arg, index) => {
      if ((arg.kind !== 'name' && arg.kind !== 'dot') || this.context.filled.delete(arg)) return;
      const declared = (one: string): boolean => this.lookup(one) !== undefined;
      const declaredAs = (one: string): DeclaredAs => this.lookup(one)?.type;
      const local = arg.kind === 'name' ? this.lookup(foldName(arg.name.text)) : undefined;
      const variable = this.varNamed(arg, this.context.cls, declared);
      const held = variable === undefined ? undefined : this.heldVar(variable);
      if (held === undefined && local?.followed !== true && local?.map === undefined) return;
      if (this.context.handed?.(call, index, declaredAs) !== 'fills') return;
      if (local !== undefined) this.lose(local);
      else if (held !== undefined) this.putNotKnown(held, call.name);
    });
  }

  // ------------------------------------------------------- the variables of classes

  /**
   * The variable of a class whose items the resolver follows (decision record 0235): a list or a set of texts, or a map
   * of texts to such lists, that only the code of the file of the class can change, in ways that are followed of a
   * variable of a member (decision records 0180, 0217 and 0231). `undefined` for any other.
   */
  private heldVar(member: VarInfo): HeldVar | undefined {
    const { unit } = member.owner;
    let all = this.heldVars.get(unit);
    if (all === undefined) {
      all = this.heldOf(unit);
      this.heldVars.set(unit, all);
    }
    return all.get(member);
  }

  /** Whether an object of a class holds something in a variable that is followed (`heldVar`), also one of a class above. */
  private objectsHold(cls: ClassInfo): boolean {
    let holds = this.holders.get(cls);
    if (holds === undefined) {
      const isHeld = (member: VarInfo): boolean => !Resolver.isStatic(member) && this.heldVar(member) !== undefined;
      holds = [...this.supers(cls)].some((one) => [...one.vars.values()].some(isHeld));
      this.holders.set(cls, holds);
    }
    return holds;
  }

  /** Works out `heldVar` for the variables of the classes of a file. */
  private heldOf(unit: UnitInfo): ReadonlyMap<VarInfo, HeldVar> {
    const found = new Map<VarInfo, HeldVar>();
    const asked = new Map<VarInfo, 'lists' | 'maps' | 'entries'>();
    const types = new Map<string, TypeRef>();
    const classes = new Set<string>();
    const ofObjects = (member: VarInfo): void => {
      const adds = this.recordsOfClass(unit).adds(member) ? { adds: true as const } : {};
      const held: HeldVar = { id: this.heldById.length, member, map: false, text: true, objects: true, ...adds };
      this.heldById.push(held);
      found.set(member, held);
    };
    /** Code outside the snapshot, a flow or a page can fill a variable that is global or that an annotation offers. */
    const isOnlyOfFile = (member: VarInfo): boolean => {
      const plain = this.plainOf(member);
      return (
        plain !== undefined &&
        !plain.modifiers.includes('global') &&
        !plain.modifiers.includes('webservice') &&
        plain.annotations.every((one) => one === 'testvisible') &&
        !this.isSetOnPage(member)
      );
    };
    for (const cls of this.all) {
      if (cls.unit !== unit || cls.kind !== 'class') continue;
      classes.add(foldName(nameOfKey(cls.key)));
      for (const [name, member] of cls.vars) {
        if (this.isTextOfClass(member)) {
          const held: HeldVar = { id: this.heldById.length, member, map: false, text: true };
          this.heldById.push(held);
          found.set(member, held);
          continue;
        }
        const type = this.resolveType(member.type, cls);
        const isMapOfTexts = this.isMapOfTexts(type) && !(member.constant && this.isObjectsOfClass(member));
        if (this.isObjectsOfClass(member) && !(isMapOfTexts && isOnlyOfFile(member))) {
          ofObjects(member);
          continue;
        }
        if (!isOnlyOfFile(member) || !(isList(member.type) || isMap(member.type))) continue;
        const map = Resolver.isMapOfLists(type);
        if (!map && !isMapOfTexts && !Resolver.isListOfTexts(type)) continue;
        asked.set(member, isMapOfTexts ? 'entries' : map ? 'maps' : 'lists');
        types.set(name, member.type);
      }
    }
    if (asked.size === 0) return found;
    const letGo = new Set<string>();
    const entriesLetGo = new Set<string>();
    const hasEntries = [...asked.values()].includes('entries');
    for (const key of this.membersOf(unit)) {
      const member = this.members.get(key);
      if (member === undefined) continue;
      const { syntax } = member.part;
      const params = new Map(
        syntax.kind === 'method' ? syntax.member.params.map((one) => [foldName(one.name.text), one.type]) : [],
      );
      const handed = this.handedOn(member.holder, params);
      // A variable of the class hides a class of its name, as a variable of the member does.
      const inFront = new Set([...classes].filter((one) => this.findVar(member.holder, one) === undefined));
      const own = { types, classes: inFront };
      // A getter gives back what its property holds, which lets go of it no more than the name of a variable does.
      const itself = syntax.kind === 'property' ? foldName(syntax.member.name.text) : undefined;
      const among = (all: Set<string>, entries: boolean): void => {
        const find = (gives: boolean): Set<string> =>
          listsLetGo(bodiesOf(syntax), true, !entries, handed, gives, params, own, entries);
        for (const name of find(false)) if (name !== itself) all.add(name);
        if (itself !== undefined && find(true).has(itself)) all.add(itself);
      };
      among(letGo, false);
      if (hasEntries) among(entriesLetGo, true);
    }
    for (const [member, as] of asked) {
      const name = foldName(this.shortName(member));
      if ((as === 'entries' ? entriesLetGo : letGo).has(name) || this.usedOutside(member, name, as)) {
        // Of a map of records, which it holds is known all the same, whatever their keys are.
        if (as === 'entries' && this.isObjectsOfClass(member)) ofObjects(member);
        continue;
      }
      const entries = as === 'entries' ? { entries: true as const } : {};
      const held: HeldVar = { id: this.heldById.length, member, map: as === 'maps', ...entries };
      this.heldById.push(held);
      found.set(member, held);
    }
    return found;
  }

  /** Whether a variable or a property is one of its class, and not of each object of it. */
  private static isStatic({ field, property }: VarInfo): boolean {
    return field?.static === true || property?.static === true;
  }

  /** The same of the variable with a number, of those that are followed (`heldVar`). */
  private isStaticHeld(variable: number): boolean {
    const member = this.heldById[variable]?.member;
    return member !== undefined && Resolver.isStatic(member);
  }

  /**
   * What stands in front of a variable of a class, or of a property that holds what the code gives it as a variable does
   * (decision record 0264): one whose accessors have no code, `{ get; set; }`, or whose getter gives back what the
   * property itself holds, as one does that fills it when it is first asked for.
   */
  private plainOf(member: VarInfo): VarInfo['field'] {
    const { field, property } = member;
    if (property === undefined) return field;
    let isPlain = true;
    for (const accessor of property.accessors) {
      if (!givesBack(accessor)) isPlain = false;
      eachStmt(accessor, (stmt) => {
        if (stmt.kind === 'return' && stmt.expr !== undefined && !this.isItself(stmt.expr, member)) isPlain = false;
      });
    }
    return isPlain && !this.changesItself(member) ? property : undefined;
  }

  /**
   * Whether a getter makes something else of what its property holds, which it gives back, as `return name + 'x';` does,
   * or gives the property, as `name += 'x';` does.
   */
  private changesItself(member: VarInfo): boolean {
    const changes = (expr: Expr): boolean => {
      if (expr.kind === 'ternary') return changes(expr.then) || changes(expr.else);
      if (expr.kind === 'cast') return changes(expr.expr);
      if (this.isItself(expr, member)) return false;
      let named = false;
      eachExpr(expr, (one) => {
        named ||= this.isItself(one, member);
      });
      return named;
    };
    let does = false;
    for (const accessor of member.property?.accessors ?? []) {
      eachStmt(accessor, (stmt) => {
        if (stmt.kind === 'return' && stmt.expr !== undefined && changes(stmt.expr)) does = true;
      });
      eachExpr(accessor, (expr) => {
        if (expr.kind !== 'assign' || !this.isItself(expr.left, member)) return;
        if (expr.op !== '=' || changes(expr.right)) does = true;
      });
    }
    return does;
  }

  /**
   * Whether the getter of a property makes another name of the one that the property holds (`changesItself`): with a
   * method that gives a part of it, or with something beside it that is no text or that a name can go on with.
   */
  private makesAnother(member: VarInfo): boolean {
    const isOfIt = (expr: Expr | undefined): boolean => {
      let is = false;
      eachExpr(expr, (one) => {
        is ||= this.isItself(one, member);
      });
      return is;
    };
    const goesOn = (beside: Expr | undefined, by: RegExp): boolean =>
      beside !== undefined && (beside.kind !== 'string' || by.test(known(literalText(beside.at, beside.raw)) ?? ''));
    let does = false;
    const visit = (made: Expr): void => {
      eachExpr(made, (expr) => {
        if (expr.kind === 'call' && expr.target !== undefined && MAKES_ANOTHER.has(foldName(expr.name.text)))
          does ||= isOfIt(expr.target);
        const all = summandsOf(expr);
        for (const [index, one] of all.length > 1 ? all.entries() : [])
          if (isOfIt(one)) does ||= goesOn(all[index - 1], /(?:^|[\w.])$/) || goesOn(all[index + 1], /^(?:[\w.]|$)/);
      });
    };
    for (const accessor of member.property?.accessors ?? []) {
      eachStmt(accessor, (stmt) => {
        if (stmt.kind === 'return' && stmt.expr !== undefined) visit(stmt.expr);
      });
      eachExpr(accessor, (expr) => {
        if (expr.kind !== 'assign' || !this.isItself(expr.left, member)) return;
        visit(expr.right);
        if (expr.op === '+=') does ||= goesOn(summandsOf(expr.right)[0], /^(?:[\w.]|$)/);
      });
    }
    return does;
  }

  /** Whether an expression of the code of a property names the property, as `rims` or `this.rims`. */
  private isItself(expr: Expr, member: VarInfo): boolean {
    if (expr.kind === 'dot' && expr.target.kind !== 'this') return false;
    return (
      (expr.kind === 'name' || expr.kind === 'dot') && foldName(expr.name.text) === foldName(this.shortName(member))
    );
  }

  /** The name of a variable of a class, as its code writes it. */
  private shortName(member: VarInfo): string {
    const syntax = this.members.get(member.key)?.part.syntax;
    if (syntax?.kind === 'property') return syntax.member.name.text;
    return syntax?.kind === 'var' ? syntax.declarator.name.text : '';
  }

  /** The members of a file, in their order. */
  private membersOf(unit: UnitInfo): readonly ComponentKey[] {
    if (this.unitMembers === undefined) {
      this.unitMembers = new Map();
      for (const [key, { holder }] of this.members) {
        const known = this.unitMembers.get(holder.unit);
        if (known === undefined) this.unitMembers.set(holder.unit, [key]);
        else known.push(key);
      }
    }
    return this.unitMembers.get(unit) ?? [];
  }

  /**
   * Whether code of another file can change what a variable holds: code that names a variable of its name after a dot, as
   * `pricing.names`, and changes a list of that name or hands it on, and code of a class that extends its class and uses
   * the name. Only code of its own file sees a variable that is private, unless a test can.
   */
  private usedOutside(member: VarInfo, name: string, as: 'lists' | 'maps' | 'entries'): boolean {
    const { modifiers = [], annotations = [] } = this.plainOf(member) ?? {};
    const isPrivate = !modifiers.some((one) => one !== 'private' && ACCESS_MODIFIERS.has(one));
    if (isPrivate && !annotations.includes('testvisible')) return false;
    if (this.usesOutside === undefined) {
      this.usesOutside = new Map();
      for (const cls of this.all) {
        if (this.usesOutside.has(cls.unit)) continue;
        const bodies = this.membersOf(cls.unit).flatMap((key) => {
          const syntax = this.members.get(key)?.part.syntax;
          return syntax === undefined ? [] : bodiesOf(syntax);
        });
        const dotted = new Set<string>();
        const own = new Set<string>();
        // `pricing.names = other` changes no list, but what the variable holds.
        const given = new Set<string>();
        for (const body of bodies) {
          eachExprAndBind(body, (expr) => {
            if (expr.kind === 'name') own.add(foldName(expr.name.text));
            if (expr.kind === 'assign' && expr.left.kind === 'dot') given.add(foldName(expr.left.name.text));
            if (expr.kind !== 'dot') return;
            const ofThis = expr.target.kind === 'this' || expr.target.kind === 'super';
            (ofThis ? own : dotted).add(foldName(expr.name.text));
          });
        }
        const among = (names: Set<string>): Set<string> =>
          new Set([...names, ...given].filter((one) => dotted.has(one)));
        this.usesOutside.set(cls.unit, {
          lists: among(listsLetGo(bodies, false)),
          maps: among(listsLetGo(bodies, false, true)),
          entries: among(listsLetGo(bodies, false, false, undefined, false, new Map(), undefined, true)),
          own,
        });
      }
    }
    const { unit } = member.owner;
    for (const [one, uses] of this.usesOutside) {
      if (one !== unit && uses[as].has(name)) return true;
    }
    const below = [...this.subtypesOf(member.owner)];
    const seen = new Set<ClassInfo>();
    for (const cls of below) {
      if (seen.has(cls)) continue;
      seen.add(cls);
      if (cls.unit !== unit && this.usesOutside.get(cls.unit)?.own.has(name) === true) return true;
      below.push(...this.subtypesOf(cls));
    }
    return false;
  }

  /**
   * Whether JSON can fill the variables of an object of a class: the code names the type of the class, of one that
   * extends it or of one that holds an object of it, as `JSON.deserialize(body, Pricing.class)` does, also as a literal
   * that `Type.forName` is given, or such a type is that of a parameter that Salesforce makes of a request
   * (`TAKES_JSON`).
   */
  private isOfJson(cls: ClassInfo): boolean {
    if (this.ofJson === undefined) {
      const all = new Set<ClassInfo>();
      const named = (words: readonly string[], from: ClassInfo): void => {
        const found = this.findClass(words, from);
        if (found !== undefined && !isOpaque(found)) all.add(found);
      };
      const take = (type: TypeRef, from: ClassInfo): void => {
        named(wordsOf(type.name), from);
        for (const arg of type.args) take(arg, from);
      };
      for (const { part, holder } of this.members.values()) {
        for (const body of bodiesOf(part.syntax)) {
          const only = new Set<Expr>();
          eachExprAndBind(body, (expr) => {
            // `Pricing.class.getName()` and `Type.forName('Pricing').newInstance()` hand the type to no code that reads JSON.
            if (expr.kind === 'call' && expr.target !== undefined) only.add(expr.target);
            const asText = valueOfArg(expr, 'string');
            if (asText !== undefined) only.add(asText);
            if (only.has(expr)) return;
            if (expr.kind === 'class') take(expr.type, holder);
            const written = expr.kind === 'call' ? forName(expr) : undefined;
            if (written !== undefined) named(written.name.split('.'), holder);
            // `Type.forName(Pricing.class.getName())` gives the type again.
            const isType = expr.kind === 'call' && foldName(expr.name.text) === 'forname';
            for (const arg of isType ? expr.args : [])
              if (arg.kind === 'call' && arg.target?.kind === 'class') take(arg.target.type, holder);
          });
        }
      }
      for (const method of this.methods.values()) {
        if (!method.annotations.some((one) => TAKES_JSON.has(one))) continue;
        for (const { type } of method.params) take(type, method.owner);
      }
      // A set gives what is added to it while it is read. JSON fills what a class takes over from another one as well.
      for (const one of all) {
        for (const at of this.supers(one)) all.add(at);
        for (const variable of one.vars.values()) take(variable.type, one);
      }
      this.ofJson = all;
    }
    return this.ofJson.has(cls);
  }

  /** Whether the value of a constant is worked out, which is the same wherever it is used. */
  private isAside(): boolean {
    return this.context.quiet && this.context.uses === undefined;
  }

  /**
   * The list that a variable of a class holds, or that of a key of the map it holds (`HeldLists`). Where a member is
   * worked out for its callers, the variable stands for it, and it is filled in where the member is reported.
   */
  private readonly heldLists: HeldLists = (variable, key, given, at, through) =>
    this.heldListOf(variable, key, given, at, through);

  /** `heldLists`, with the place where what the class gives each object itself stands (`objectHolds`). */
  private heldListOf(
    variable: number,
    key: string | undefined,
    given: Parameters<HeldLists>[2],
    at: Pos | undefined,
    through?: ObjectReached,
    ofClass?: Pos,
  ): Texts | null | undefined {
    const param = key === undefined ? undefined : paramOfKey(key);
    if (key === undefined || param === undefined) return this.heldList(variable, key, at, through, ofClass);
    const texts = given(param);
    if (texts === undefined || typeof texts === 'function') return undefined;
    // The call says which list it is: so its items are the caller's, and stand where it gives the key.
    const place = texts[0]?.[0]?.at ?? at;
    const ways = this.keysOf(texts);
    // Of a key that the caller makes of a parameter of its own and something else, no call of it says which list it is.
    if (ways === null) return [holeText(place, 'text')];
    const lists = ways.map((way) => {
      const list = this.heldList(variable, way.key, place, through, ofClass);
      return list === null ? NOTHING : Resolver.ofKey(list ?? [holeText(place, 'text')], way);
    });
    const list = eitherText(lists);
    return list.length === 0 ? null : list;
  }

  /**
   * The list that a variable of a class holds, or that of a key of the map it holds, where the member is reported. Of the
   * list of a key that the calls of the member give, they say what is in it.
   */
  private readonly heldThere: HeldLists = (variable, key) => {
    const param = key === undefined ? undefined : paramOfKey(key);
    return param === undefined ? this.classLists.list(variable, key) : [argList(param)];
  };

  private heldList(
    variable: number,
    key: string | undefined,
    at: Pos | undefined,
    through?: ObjectReached,
    ofClass?: Pos,
  ): Texts | null | undefined {
    if (this.context.uses !== undefined) return [heldList(variable, key, through)];
    if (this.isAside()) return undefined;
    const list = this.heldThere(variable, key, () => undefined, at);
    if (list === null) return list;
    if (through === undefined && this.areSomeOfCalls(variable, list)) {
      const own = this.ownOfObject(variable, list, key);
      return own === undefined ? undefined : placed(own, at);
    }
    return list === undefined ? undefined : this.heldOfObject(variable, key, at, through, ofClass);
  }

  /**
   * The object whose variables another one was given something of, where the code says which that is: a class that hands
   * a list of its own to a builder gives it that of the object it is then (decision record 0263). `of` are the numbers
   * it has there (`handedTo`), and `maker` is the object, `undefined` where it is the one that the member is of.
   */
  private makerOf({ made = '', from, on }: ObjectReached): Maker | undefined {
    const [of, member] = [this.handedAt.get(made) ?? this.handedAt.get(newOf(made)), this.context.from];
    if (of === undefined) return undefined;
    const [place, kept] = [this.tieNumber('made'), this.placesKept()];
    const ofNone = kept.size === 0 ? undefined : { ...madeAt(place, ...kept), is: false };
    if (on?.made !== undefined) return { of, maker: on, made: madeAt(place, on.made), isKept: kept.has(on.made) };
    if (on !== undefined) return { of, maker: on, made: ofNone };
    return from === member ? { of, maker: undefined, made: undefined } : undefined;
  }

  /** Whether an object that another one gave something of its own can hold an item, by what is known of that other one. */
  private ofMakerThere({ of, made, isKept }: Maker): ((item: Text) => boolean) | undefined {
    if (made === undefined) return undefined;
    const there = [...of].map((one) => tieThrough(made, { of: one }));
    const isOfUnknown = (one: Condition): boolean => isAnywhere(one) && there.some(({ param }) => param === one.param);
    return (item) => {
      const own = conditionsOf(item);
      return canHold([...there, ...own]) && !(isKept === true && own.some(isOfUnknown));
    };
  }

  /** What a variable of an object holds, as `objectHolds` says it, with what it holds of the object that makes it. */
  private ofMaker(texts: Texts | undefined, through: ObjectReached | undefined): Texts | undefined {
    const maker = texts === undefined || through === undefined ? undefined : this.makerOf(through);
    if (texts === undefined || through === undefined || maker === undefined) return texts;
    return textsOfMaker(texts, through, maker.of, maker.maker);
  }

  /** What a variable holds of an object that the code reaches through something, or of any (`objectHolds`). */
  private heldOfObject(
    variable: number,
    key: string | undefined,
    at: Pos | undefined,
    through: ObjectReached | undefined,
    ofClass?: Pos,
  ): Texts | null | undefined {
    const list = this.heldThere(variable, key, () => undefined, at);
    if (list === null || list === undefined) return list;
    const held = this.heldById[variable];
    // A method that is read again for an object asks about the variable as one of its own object.
    const number = held?.text === true ? this.numberHeld(held, ofClass === undefined ? through : undefined) : undefined;
    // Of a list, who gives each item says which the object holds (decision record 0261).
    const ofList = held !== undefined && held.text !== true && !held.map && key === undefined ? variable : undefined;
    const given =
      ofList === undefined || through === undefined ? undefined : this.givenOn.get(Resolver.madeBy(through));
    const untouched = given !== undefined && given !== null && !given.has(variable);
    const isHeld = this.ofThis(held, through);
    const holds = objectHolds(list, through, number, isHeld, ofList, untouched, ofClass, this.readerOf(through));
    const texts = this.ofMaker(holds, through);
    if (texts === undefined) return undefined;
    return placed(held?.text === true || this.hasPlaces(variable) ? texts : ofNoPlaces(texts), at);
  }

  /** The member that reads what an object holds, where code elsewhere makes the object, `undefined` of any other. */
  private readerOf(through: ObjectReached | undefined): Reader | undefined {
    const { from: member } = this.context;
    const made = through?.made ?? '';
    if (through === undefined || this.makerAt.get(made) === member) return undefined;
    const at = newOf(made);
    return { member, isShared: this.sharedAt.has(at), maker: this.makerAt.get(at) };
  }

  /**
   * Whether the object that the member is of can hold an item: one that only an object of another class has, or one that
   * the code makes where it never runs the member on it (`placesOf`), it cannot.
   */
  private ofThis(held: HeldVar | undefined, through: ObjectReached | undefined): ((item: Text) => boolean) | undefined {
    if (held === undefined || Resolver.isStatic(held.member) || this.gathering) return undefined;
    if (through !== undefined) {
      if (through.made === undefined) return this.ofNoneKept(held);
      const cls = this.classAt.get(through.made);
      const maker = this.makerOf(through);
      const isThere = maker === undefined ? undefined : this.ofMakerThere(maker);
      const isOf = cls === undefined || held.text === true ? undefined : cls;
      if (isOf === undefined) return isThere;
      return (item) => this.isGivenTo(isOf, item, held.id) && isThere?.(item) !== false;
    }
    const isThis = held.text === true ? this.givenToThis(held) : undefined;
    const isOwn = this.isKindOf(this.context.cls, held.member.owner);
    const read = isOwn ? this.readByCalls(this.context.from) : undefined;
    // What the calls read on objects that the code makes at known places is not said here once more.
    const rest = read === 'known' ? this.restAtCalls.get(this.context.from) : undefined;
    const places = rest ?? (isOwn ? this.placesOf(this.context.from) : undefined);
    const isRest = places === undefined && read !== 'none';
    const canBe = isRest ? this.ofNoneKept(held) : undefined;
    if (isThis === undefined && places === undefined && canBe === undefined) return undefined;
    return (item) =>
      (places === undefined || !isMadeElsewhere(item, places)) &&
      (canBe === undefined || canBe(item)) &&
      (isThis === undefined || canHold([isThis, ...conditionsOf(item)]));
  }

  /** Whether an object of the class `cls` can hold an item, by the classes whose own code gives it (`givenByClass`). */
  private isGivenTo(cls: ClassInfo, item: Text, variable: number): boolean {
    const givers = classesGiving(item, variable);
    return givers.length === 0 || givers.every((key) => [...this.supers(cls)].some((one) => one.key === key));
  }

  /**
   * Whether an object of which nothing says where the code makes it can hold an item of a variable (decision record
   * 0263): not one that only objects are given which the members that make them keep to themselves (`placesKept`).
   */
  private ofNoneKept({ id }: HeldVar): ((item: Text) => boolean) | undefined {
    const kept = this.placesKept();
    return kept.size === 0 ? undefined : (item) => !isGivenOnlyAt(item, id, kept);
  }

  /**
   * Whether texts hold what a variable holds of the object that the member is of (`Piece.variable`), or are made under a
   * condition on that, as those of the fields of a record that the object holds.
   */
  private holdsOwn(texts: Texts): boolean {
    return texts.some(
      (text) =>
        text.some((piece) => {
          if (piece.k !== 'hole' || piece.variable === undefined || piece.through !== undefined) return false;
          const held = this.heldById[piece.variable];
          return held !== undefined && !Resolver.isStatic(held.member);
        }) || this.isOfHeldRecord(text),
    );
  }

  /** Whether a text is made under a condition on what a variable of the object of the member holds (`numberHeld`). */
  private isOfHeldRecord(text: Text): boolean {
    return conditionsOf(text).some(({ param }) => {
      const held = this.heldOfNumber.get(param);
      return held !== undefined && !Resolver.isStatic(held.member);
    });
  }

  /** Whether calls of the member that is worked out read what it does with a variable of its object. */
  private isLeftToCalls(variable: number): boolean {
    const held = this.heldById[variable];
    return held !== undefined && !Resolver.isStatic(held.member) && this.readByCalls(this.context.from) !== 'none';
  }

  /**
   * Whether the calls of the member that is reported read some of what a variable of its object holds, `list`: what is
   * given to an object that the code makes at a known place, where each call on it reads the member again. Where the
   * member runs on no other object, they read all of it, also of a variable that can hold anything, `undefined`.
   */
  private areSomeOfCalls(variable: number, list: Texts | undefined): boolean {
    const held = this.heldById[variable];
    if (held === undefined || this.gathering || this.context.method === undefined) return false;
    if (!this.isKindOf(this.context.cls, held.member.owner) || !this.isLeftToCalls(variable)) return false;
    const rest = this.restAtCalls.get(this.context.from);
    if (rest?.size === 0 && this.onlyKnown.has(this.context.from)) return true;
    return rest !== undefined && list?.some((way) => isMadeElsewhere(way, rest)) === true;
  }

  /**
   * What the member that is reported says itself of a variable of its object, whose list is `list`: what the class gives
   * each object, with a part for what the calls read (`Piece.ofCalls`).
   */
  private ownOfObject(variable: number, list: Texts | null | undefined, key?: string): Texts | undefined {
    const held = this.heldById[variable];
    const ofCalls = [heldByCalls(variable, key)];
    if (list === null || list === undefined || held === undefined) return ofCalls;
    const number = held.text === true ? this.numberHeld(held, undefined) : undefined;
    const canBe = this.ofThis(held, undefined) ?? (() => true);
    // What a call gives of which nothing tells the object is of none that the member runs on, where the code makes each
    // of those at a known place and the calls on them are read. Those say too that a list can hold anything, unless it
    // is that of an object whose calls are not read (`restAtCalls`).
    // What the class gives each of its objects is said once, by the member that reads it.
    const { from } = this.context;
    const [areKnown, rest] = [this.onlyKnown.has(from), this.restAtCalls.get(from)];
    // What a constructor reads of an object that the code makes at a known place is the say of that `new`.
    const isNew = this.methods.get(from)?.name === '<init>';
    const isNone = (item: Text): boolean =>
      (isNew && isMadeElsewhere(item, new Set())) ||
      (areKnown && rest?.size === 0 && isOfManyCalls(item, variable)) ||
      (areKnown &&
        isAnything(item) &&
        classesGiving(item, variable).length === 0 &&
        (rest === undefined || !isGivenAt(item, variable, rest))) ||
      (rest !== undefined && isOfUnknownCall(item, variable) && (areKnown || holdsPart(item)));
    const own = objectHolds(list, undefined, number, (item) => canBe(item) && !isNone(item));
    if (
      own === undefined ||
      own.every((text) => text.length === 0 || text === GIVEN_BY_NONE || text === GIVEN_TO_OTHERS)
    )
      return ofCalls;
    return held.text === true ? [...own, ...ofCalls] : appendedAll(own, ofCalls);
  }

  /**
   * What of the texts that a method makes of the variables of its object its calls read, each with what the object holds
   * that it is made on (`replay`, decision record 0263): `known` where the code makes some or all of those objects at a
   * known place, also where no code that is no test calls it, and `none` of a method that calls itself, whose uses no
   * call is handed.
   */
  private readByCalls(member: ComponentKey): 'known' | 'none' {
    const before = this.readAtCalls.get(member);
    if (before !== undefined) return before;
    const start = this.methods.get(member);
    if (start === undefined || start.static || start.name === '<init>') return 'none';
    const tests = this.isOfTests(start.owner.unit);
    let read: 'known' | 'none' = 'known';
    const rest = new Set<string>();
    let isOpen = false;
    // Whether a call is made on an object that the code makes at a known place.
    let isReached = false;
    const queue = new Set([start]);
    for (const method of queue) {
      const isCalled = this.calledAs(method);
      if (this.looping.has(method.key)) read = 'none';
      if (read === 'none') break;
      if (isCalled === undefined || this.outside(method) || (!isCalled && this.isOffered(method))) isOpen = true;
      if (this.isOnPage(method)) isOpen = true;
      const callers = this.callersIn(method, tests);
      // A page, or code that makes an object of a class it knows by its name alone, runs such a constructor.
      if (callers.length === 0 && Resolver.isForOutside(method)) isOpen = true;
      for (const key of callers) {
        const caller = this.methods.get(key);
        for (const place of this.aside(() => this.work(key))?.reached.get(method) ?? [undefined]) {
          const param = place === undefined ? undefined : paramHanded(place);
          if (place !== undefined && place !== 'this') isReached = true;
          if (place === 'this' && caller !== undefined) queue.add(caller);
          else if (place === undefined || place === 'this') isOpen = true;
          else if (param !== undefined) {
            const handed = caller === undefined ? undefined : this.placesHanded(caller, param);
            if (handed === undefined) isOpen = true;
            for (const one of handed ?? []) rest.add(one);
          }
        }
      }
    }
    this.restAtCalls.set(member, isOpen ? undefined : rest);
    if (isReached && !isOpen) this.onlyKnown.add(member);
    this.readAtCalls.set(member, read);
    return read;
  }

  /**
   * The places where a member makes an object that it keeps to itself (decision record 0263): it only calls methods of it
   * and reads its variables, in a chain from the `new` on or through a local variable that it gives nothing else, and the
   * class hands its own object to nothing. Of any other object that code runs a method on, nothing of such a one is read.
   */
  private placesKept(): ReadonlySet<string> {
    if (this.kept !== undefined) return this.kept;
    const kept = new Set<string>();
    for (const member of this.members.values()) for (const place of this.keptIn(member).places) kept.add(place);
    this.kept = kept;
    return kept;
  }

  /** The places of `placesKept` in one member, and that of the object it makes for each call (`MadeForCalls`). */
  private keptIn(member: MemberInfo): { readonly places: readonly string[]; readonly forCalls?: MadeForCalls } {
    const { part, holder } = member;
    const bodies = bodiesOf(part.syntax);
    const made = new Map<Expr, MadeForCalls>();
    this.eachOf(member, (expr, locals) => {
      if (expr.kind === 'call') {
        const one = this.forCallsOf(expr, holder, locals);
        if (one !== undefined)
          made.set(expr, {
            cls: one.cls,
            place: madeFor(one.place, `${holder.unit.file} ${placeKey(expr.name.at)}`),
          });
        return;
      }
      if (expr.kind !== 'new') return;
      const type = this.resolveType(expr.type, holder);
      if (type.k !== 'instance' || this.handsThis(type.cls, true)) return;
      made.set(expr, { cls: type.cls, place: `${holder.unit.file} ${placeKey(expr.type.at)}` });
    });
    if (made.size === 0) return { places: [] };
    const isMade = (expr: Expr): boolean => made.has(expr);
    // The variables that are given such an object where they are declared, and nothing else, by their names.
    const given = new Map<string, { readonly classes: ClassInfo[]; readonly places: string[] }>();
    const assigned = assignments(bodies);
    const ofNew = (expr: Expr): MadeForCalls | undefined => {
      const one = made.get(rootOfCalls(expr, isMade));
      return one !== undefined && this.givesItsObject(expr, one.cls, isMade) === 'always' ? one : undefined;
    };
    const names = new Map<string, number>();
    for (const body of bodies) {
      eachStmt(body, (stmt) => {
        if (stmt.kind !== 'local') return;
        for (const { name, init } of stmt.vars) {
          const folded = foldName(name.text);
          names.set(folded, (names.get(folded) ?? 0) + 1);
          const one = init === undefined ? undefined : ofNew(init);
          if (one === undefined || assigned.has(folded)) continue;
          const known = given.get(folded) ?? { classes: [], places: [] };
          known.classes.push(one.cls);
          known.places.push(one.place);
          given.set(folded, known);
        }
      });
    }
    const places = new Set<string>();
    const times = new Map<string, number>();
    // The local variable whose object an expression is, with methods called on it that give it back.
    const ofLocal = (expr: Expr): string | undefined => {
      const root = rootOfCalls(expr, isMade);
      const name = root.kind === 'name' ? foldName(root.name.text) : undefined;
      const local = name === undefined ? undefined : given.get(name);
      return local?.classes.every((cls) => this.givesItsObject(expr, cls) === 'always') === true ? name : undefined;
    };
    const keeps = (expr: Expr): void => {
      const one = made.get(rootOfCalls(expr, isMade));
      if (one !== undefined) {
        if (this.givesItsObject(expr, one.cls, isMade) === 'always') places.add(one.place);
        return;
      }
      const name = ofLocal(expr);
      if (name !== undefined) times.set(name, (times.get(name) ?? 0) + 1);
    };
    const all = new Map<string, number>();
    // What each `return` gives back: an object that the member makes there or keeps in a local variable.
    const back: (MadeForCalls | string | undefined)[] = [];
    for (const body of bodies) {
      eachStmt(body, (stmt) => {
        if (stmt.kind === 'expr') keeps(stmt.expr);
        if (stmt.kind === 'return' && stmt.expr !== undefined && !isNullLiteral(stmt.expr))
          back.push(ofNew(stmt.expr) ?? ofLocal(stmt.expr));
      });
      eachExpr(body, (expr) => {
        if (expr.kind === 'name') {
          const name = foldName(expr.name.text);
          all.set(name, (all.get(name) ?? 0) + 1);
        } else if (expr.kind === 'dot') keeps(expr.target);
        else if (expr.kind === 'call' && expr.target !== undefined) {
          const root = rootOfCalls(expr, isMade);
          const local = root.kind === 'name' ? given.get(foldName(root.name.text))?.classes : undefined;
          const one = made.get(root);
          const classes = one === undefined ? (local ?? []) : [one.cls];
          if (classes.length > 0 && classes.every((cls) => this.givesItsObject(expr, cls, isMade) === 'never'))
            keeps(expr.target);
        }
      });
    }
    const isOwn = (name: string, more = 0): boolean =>
      names.get(name) === given.get(name)?.places.length && (all.get(name) ?? 0) === (times.get(name) ?? 0) + more;
    for (const [name, { places: of }] of given) if (isOwn(name)) for (const place of of) places.add(place);
    const [first] = back;
    const object = typeof first === 'string' ? given.get(first) : undefined;
    const forCalls =
      typeof first === 'string'
        ? object?.places.length === 1 && isOwn(first, back.length)
          ? { cls: object.classes[0], place: object.places[0] }
          : undefined
        : first;
    const isOne = back.every((one) => one === first);
    if (!isOne || forCalls?.cls === undefined || forCalls.place === undefined) return { places: [...places] };
    return { places: [...places], forCalls: { cls: forCalls.cls, place: forCalls.place } };
  }

  /**
   * Of a call of a static method of the snapshot, the object that the method makes anew for it and gives back, which it
   * hands to nothing else, as `Query.of('Invoice__c')` of a class whose `of` ends with `return new Query(name);`
   * (decision record 0263): each call has an object of its own. Where the method asks another one for the object, `place`
   * names that call too, up to `MOST_FOR_CALLS`.
   */
  private forCallsOf(
    { target, name, args }: Extract<Expr, { kind: 'call' }>,
    cls: ClassInfo,
    locals: ReadonlySet<string>,
  ): MadeForCalls | undefined {
    let of: ClassInfo | Opaque | undefined = cls;
    if (target !== undefined && target.kind !== 'this') {
      if (target.kind !== 'name') return undefined;
      const folded = foldName(target.name.text);
      if (locals.has(folded) || this.findVar(cls, folded) !== undefined) return undefined;
      of = this.findClass([folded], cls);
    }
    if (of === undefined || isOpaque(of)) return undefined;
    const [method, more] = this.methodsOf(of, foldName(name.text)).filter((one) => one.params.length === args.length);
    return method === undefined || more !== undefined ? undefined : this.madeForCalls(method);
  }

  /** The object that a method makes anew for each of its calls (`forCallsOf`). */
  private madeForCalls(method: MethodInfo): MadeForCalls | undefined {
    // Code outside the snapshot can override it, and make another one.
    if (method.open && Resolver.globalAround(method.owner)) return undefined;
    const known = this.forCalls.get(method.key);
    if (known !== undefined) return known ?? undefined;
    // One that asks itself for the object makes none that is known here.
    this.forCalls.set(method.key, null);
    const member = this.members.get(method.key);
    const made = member === undefined ? undefined : this.keptIn(member).forCalls;
    const one = made === undefined || made.place.split(FOR).length > MOST_FOR_CALLS ? null : made;
    this.forCalls.set(method.key, one);
    return one ?? undefined;
  }

  /**
   * Whether a chain of calls on an object of a class gives the object itself: `always` where each call is of a method that
   * gives back the object it is called on, `never` where the last one is of a method that gives something back which
   * cannot be it, and `undefined` where that is not known.
   */
  private givesItsObject(
    expr: Expr,
    cls: ClassInfo,
    isMade: (expr: Expr) => boolean = () => false,
  ): 'always' | 'never' | undefined {
    for (let at = expr; at.kind === 'call' && at.target !== undefined && !isMade(at); at = at.target) {
      const { args, name } = at;
      const run = this.methodsOf(cls, foldName(name.text)).filter((one) => one.params.length === args.length);
      if (run.length > 0 && run.every((one) => this.givesThis(one))) continue;
      const canBe = run.some((one) => this.canGiveObject(one, cls));
      return run.length > 0 && !canBe && at === expr && this.givesItsObject(at.target, cls, isMade) === 'always'
        ? 'never'
        : undefined;
    }
    return 'always';
  }

  /** Whether a method can give back an object of the class `cls`, by the type that it declares. */
  private canGiveObject({ returns, owner }: MethodInfo, cls: ClassInfo): boolean {
    if (returns === undefined) return false;
    const type = this.resolveType(returns, owner);
    if (type.k !== 'instance') return type.k === 'other';
    return this.isKindOf(cls, type.cls) || this.isKindOf(type.cls, cls);
  }

  /**
   * The places where the code makes the objects that a member can run on (decision record 0259): those that the calls of
   * the method are made on, and for a call on the object of the calling method those that this can run on, of the classes
   * that have both. `undefined` where a call can be made on an object of no known place, or is not known here.
   */
  private placesOf(member: ComponentKey): ReadonlySet<string> | undefined {
    if (this.gathering) return undefined;
    if (!this.places.has(member)) this.places.set(member, this.findPlaces(member));
    return this.places.get(member);
  }

  /** Works out `placesOf`. */
  private findPlaces(member: ComponentKey): ReadonlySet<string> | undefined {
    const start = this.methods.get(member);
    if (start === undefined) return undefined;
    const tests = this.isOfTests(start.owner.unit);
    const places = new Set<string>();
    const met = new Set<string>();
    const queue = [{ method: start, cls: start.owner }];
    for (const { method, cls } of queue) {
      const id = `${method.key} ${cls.key}`;
      if (met.has(id)) continue;
      met.add(id);
      const callers = !method.static && this.covered(method) ? this.callersIn(method, tests) : [];
      if (callers.length === 0) return undefined;
      for (const key of callers) {
        const caller = this.methods.get(key);
        for (const place of this.aside(() => this.work(key))?.reached.get(method) ?? [undefined]) {
          if (place === undefined || (place === 'this' && caller === undefined)) return undefined;
          if (place === 'this' && caller !== undefined) {
            queue.push({ method: caller, cls: this.isKindOf(caller.owner, cls) ? caller.owner : cls });
            continue;
          }
          const param = paramHanded(place);
          const all = param === undefined ? [place] : caller && this.placesHanded(caller, param);
          if (all === undefined) return undefined;
          for (const one of all) {
            const made = this.classAt.get(one);
            if (made === undefined || this.isKindOf(made, cls)) places.add(one);
          }
        }
      }
    }
    return places;
  }

  /**
   * What a call of a method of another object is given for what the variables of that object hold (`heldLists`). With
   * `place`, a use of the method is read again with it, and what has no place in the member stands there.
   */
  private listsThrough(through: ObjectReached | 'this', place?: Pos, ofClass?: Pos): HeldLists {
    if (through === 'this') return this.heldLists;
    return (variable, key, given, at, one) => {
      const held = this.heldById[variable];
      const isOfObject = held !== undefined && !Resolver.isStatic(held.member);
      // What the member itself follows of the object comes first (decision record 0261).
      const now = isOfObject && one === undefined && key === undefined ? this.heldNow(through, held) : undefined;
      // A name of it stands where the method reads the variable, as one that the class holds.
      // A variable that the code set to `null` holds no text: it reads as a text of no character.
      if (now !== undefined && held !== undefined) {
        const texts = now.length === 0 ? [[]] : now;
        if (place === undefined) return [listOf(loosened(texts, true))];
        const number = this.numberHeld(held, undefined);
        const each = holdingEach(texts, number, through);
        // Of several texts, the variables that the member does not follow say which of them goes with which.
        const list = each.length > 1 ? this.heldListOf(variable, key, given, undefined, through, ofClass) : undefined;
        const there = placed(list === undefined || list === null ? each : tiedAs(each, list), place);
        return [listOf(place.ofNew === true ? heldByNew(there, place) : there)];
      }
      const other = one ?? (isOfObject ? through : undefined);
      const isMaker =
        held?.map === false && key === undefined && other?.made !== undefined && other.by === this.context.from;
      if (held === undefined || other === undefined || !isMaker)
        return this.heldListOf(variable, key, given, place ?? at, other, ofClass);
      const own = this.givenOwn(held, other);
      const asMaker: ObjectReached = { ...other, isMaker: true, ...(own.length === 0 ? {} : { knowsParams: true }) };
      const list = this.heldListOf(variable, key, given, place ?? at, asMaker, ofClass);
      if (own.length === 0) return list;
      if (held.text !== true) return own.reduce((all, ways) => appendedAll(all, ways), list ?? NOT_KNOWN);
      // Of a text, each way is one that the variable can hold, beside what the class gives each of its objects.
      const rest = (list ?? NOT_KNOWN).filter((way) => way !== GIVEN_TO_OTHERS && way !== GIVEN_BY_NONE);
      return eitherText([...givenAfter(own, rest, variable), rest]);
    };
  }

  /**
   * What the member gives a list of an object that it makes of what its own calls say (decision record 0263), one for
   * each call that gives it: of such an item the list of the class says only that it is not known.
   */
  private givenOwn(held: HeldVar, through: ObjectReached | undefined): readonly Texts[] {
    const { from, uses } = this.context;
    if (through?.made === undefined || through.by !== from) return [];
    const by = givenBy(from, held.id, through.made);
    const isOwn = (way: Text): boolean =>
      conditionsOf(way).some((one) => one.putBy === true && one.param === by.param && one.values[0] === by.values[0]);
    return (uses ?? this.work(from)?.uses ?? []).flatMap(({ sink, slots: [, ways = []] }) => {
      const own = sink.k === 'put' && sink.variable === held.id && sink.of === undefined ? ways.filter(isOwn) : [];
      return own.length === 0 ? [] : [givenOfParams(own, uses === undefined)];
    });
  }

  /** What the code reaches an object through whose variable it reads or whose method it calls (`Through`). */
  private throughOf({ object }: Value, subject?: number): ObjectReached {
    return object ?? { of: subject ?? this.numbered() };
  }

  /**
   * The object that a local variable starts with, where the member makes it with `new`: unless the member can hand the
   * variable to other code, only the member gives the object something.
   */
  private objectOfLocal(folded: string, { object }: Value): ObjectReached | undefined {
    const { bodies } = this.context;
    // An object that a call hands the member is one that the code makes at the place the call names.
    if (object?.by === undefined) return object?.made === undefined ? undefined : object;
    if (bodies === undefined) return undefined;
    let handed = this.handedNames.get(bodies);
    if (handed === undefined) {
      handed = namesHandedOn(bodies);
      this.handedNames.set(bodies, handed);
    }
    if (!handed.has(folded)) return object;
    const { of, made, from } = object;
    return { of, ...(made === undefined ? {} : { made }), ...(from === undefined ? {} : { from }) };
  }

  /**
   * Whether a method gives back the object it is called on wherever it gives something back, as `return this;` does, also
   * through another such method of the object.
   */
  private givesThis(method: MethodInfo): boolean {
    const known = this.givingThis.get(method.key);
    if (known !== undefined) return known;
    // One that calls itself is asked about while it is worked out.
    this.givingThis.set(method.key, true);
    const { part, holder } = this.members.get(method.key) ?? {};
    const given: boolean[] = [];
    const isThis = (expr: Expr | undefined): boolean => {
      if (expr?.kind === 'this') return true;
      if (expr?.kind !== 'call' || holder === undefined) return false;
      if (expr.target !== undefined && !isThis(expr.target)) return false;
      const methods = this.methodsOf(holder, foldName(expr.name.text));
      return (
        methods.length > 0 && methods.every((one) => one.params.length !== expr.args.length || this.givesThis(one))
      );
    };
    for (const body of part === undefined ? [] : bodiesOf(part.syntax)) {
      eachStmt(body, (stmt) => {
        if (stmt.kind === 'return') given.push(isThis(stmt.expr));
      });
    }
    const gives = given.length > 0 && !given.includes(false);
    this.givingThis.set(method.key, gives);
    return gives;
  }

  /** The list that a map of a class gives for a key that is not known (`anyListOf`), where the member is reported. */
  private anyHeldList(held: HeldVar, asked: Texts | undefined): Texts | undefined {
    if (this.isAside() || this.context.uses !== undefined) return undefined;
    const names = this.heldLists(held.id, EVERY_KEY, () => undefined, undefined);
    const keys = names === null || names === undefined ? [] : itemsOf(names).map(known);
    const lists = keys.flatMap((key) => {
      const list = key === undefined ? undefined : this.heldList(held.id, key, undefined);
      return key === undefined || list === null || list === undefined ? [] : [{ key, list }];
    });
    return lists.length < keys.length ? undefined : this.ofAnyKey(lists, asked);
  }

  /**
   * `get` of a map that a variable of a class holds: the list of each key the key can be, and one that is not known for
   * a key that is not.
   */
  private heldGet(held: HeldVar, key: Value, part: Value): Value {
    const inHeld = { of: held, key: key.texts ?? NOT_KNOWN };
    const ways = (key.texts ?? []).map((text) => this.keysOf([text])?.[0]);
    if (ways.every((way) => way === undefined)) {
      const any = this.anyHeldList(held, key.texts);
      return { ...part, ...(any === undefined ? {} : { list: any }), inHeld };
    }
    const lists = ways.map((way) => {
      if (way === undefined) return NOT_KNOWN;
      const list = this.heldList(held.id, way.key, undefined);
      return Resolver.ofKey(list ?? (list === null ? NOTHING : NOT_KNOWN), way);
    });
    const list = eitherText(lists);
    return { ...part, inHeld, ...(list.length === 0 ? {} : { list }) };
  }

  /**
   * Whether a variable or a property of a class holds a text that is followed (decision record 0259): one of the type
   * `String` that is no constant with a value (`valueOf`), and no property with code that sets it or whose getter makes
   * another name of it.
   */
  private isTextOfClass(member: VarInfo): boolean {
    const type = foldName(member.type.name);
    if (member.constant && member.init !== undefined) return false;
    if (member.property?.accessors.some((one) => !givesBack(one)) === true || this.makesAnother(member)) return false;
    return member.type.array === 0 && ['string', 'system.string', 'boolean', 'system.boolean'].includes(type);
  }

  /**
   * Whether a variable or a property of a class holds records, a token or a describe of any object, also in a list or a
   * map, whose object is followed (decision record 0259): not one of a constant with a value that no code changes, which
   * is followed itself (`valueOf`), nor a property with code that sets it.
   */
  private isObjectsOfClass(member: VarInfo): boolean {
    const type = this.resolveType(member.type, member.owner);
    if (!isOfAnyObject(type) && !Resolver.isMapOfFields(type) && !this.holdsRecords(type)) return false;
    if (member.constant && member.init !== undefined && type.k !== 'list' && type.k !== 'map') return false;
    // What a map keeps by the names of objects, the name it is asked for says.
    if (type.k === 'map' && this.keptByName(member) !== undefined) return false;
    return member.property?.accessors.some((one) => !givesBack(one)) !== true;
  }

  /** Whether a type is that of the map that `fields.getMap()` gives, of an object that it does not say. */
  private static isMapOfFields(type: Type): boolean {
    return (
      type.k === 'map' &&
      Resolver.holdsTexts(type.key) &&
      type.value.k === 'fieldToken' &&
      type.value.object === undefined
    );
  }

  /** Whether a type is of records of a custom metadata type, or of a list or a map of them, of which files are read. */
  private holdsRecords(type: Type): boolean {
    if (type.k === 'list') return this.holdsRecords(type.of);
    return type.k === 'map' ? this.holdsRecords(type.value) : this.recordsOf(type).length > 0;
  }

  /**
   * What a variable of a class holds whose records of a custom metadata type `texts` name (decision record 0259): each
   * under what its text is made under, of a list or a map only under what ties the object together, since it holds
   * several, and any record where one is not known.
   */
  private ofRecordsHeld(type: Type, texts: Texts): Type {
    if (type.k === 'list') return { ...type, of: Resolver.ofItemsHeld(this.ofRecordsHeld(type.of, texts)) };
    if (type.k === 'map') return { ...type, value: Resolver.ofItemsHeld(this.ofRecordsHeld(type.value, texts)) };
    if (type.k !== 'record') return type;
    const left = this.recordsLeft(type, texts);
    const from = new Map<string, (readonly Condition[])[]>();
    const names = new Map<string, string>();
    for (const text of texts) {
      if (
        isNullText(text) ||
        (left?.variable !== undefined && text.some((piece) => piece.k === 'hole' && piece.ofCalls === true))
      )
        continue;
      const name = known(text);
      if (name === undefined) return left === undefined ? type : { ...type, ofHeld: left };
      names.set(foldName(name), name);
      from.set(foldName(name), [...(from.get(foldName(name)) ?? []), conditionsOf(text)]);
    }
    if (left !== undefined && names.size === 0) return { ...type, ofHeld: { ...left, isAll: true } };
    return { ...type, names: [...names.values()], from, ...(left === undefined ? {} : { ofHeld: left }) };
  }

  /**
   * Of the records of a custom metadata type that a variable of the object holds, by the names `texts`: what ties them to
   * that variable, where the calls of the method say which records the object that they are made on holds
   * (`RecordType.ofHeld`).
   */
  private recordsLeft(type: RecordType, texts: Texts): RecordType['ofHeld'] {
    if (!Resolver.ofMetadata(type)) return undefined;
    const isReported = this.context.uses === undefined;
    for (const piece of texts.flat()) {
      if (piece.k !== 'hole' || piece.variable === undefined || piece.through !== undefined) continue;
      const held = this.heldById[piece.variable];
      if (held === undefined || Resolver.isStatic(held.member) || (isReported && piece.ofCalls !== true)) continue;
      return { number: this.numberHeld(held, undefined), ...(isReported ? { variable: held.id } : {}) };
    }
    return undefined;
  }

  /** What stands for the records that the calls of the method that is reported say (`RecordType.ofHeld`). */
  private static leftOfRecords({ ofHeld }: RecordType): Texts {
    return ofHeld?.variable === undefined ? [] : textsOfOne([heldByCalls(ofHeld.variable)]);
  }

  /** A record of which the calls do not say which a variable of their object holds (`RecordType.ofHeld`). */
  private static ofAnyHeld(type: RecordType): RecordType {
    const { ofHeld, ...rest } = type;
    return ofHeld === undefined ? type : rest;
  }

  /** A record without the conditions under which it is each that it can be (`RecordType.from`). */
  private static withoutConditions(type: Type): Type {
    if (type.k !== 'record') return type;
    const { from, ...rest } = type;
    return from === undefined ? type : rest;
  }

  /** The records of a list, each under what ties the object that holds the list together (`RecordType.from`). */
  private static ofItemsHeld(type: Type): Type {
    if (type.k !== 'record' || type.from === undefined) return type;
    const { from, ...rest } = type;
    const ties = new Map(
      [...from].map(([name, ways]) => [
        name,
        ways.map((conditions) => conditions.filter((one) => isOfOneObject(one) && one.ofHeld !== true)),
      ]),
    );
    return [...ties.values()].every((ways) => ways.some((one) => one.length === 0)) ? rest : { ...rest, from: ties };
  }

  /** What a variable of a class holds whose records, token or describe are of the objects that `texts` name. */
  private static ofObjectsHeld(type: Type, texts: Texts): Type {
    const of: Type = Resolver.isMapOfFields(type) ? { k: 'fieldMap', object: undefined } : type;
    const [only, other] = texts;
    // Of one object, it is of that one whatever leads to it, but for the place that makes the object of the class.
    const isOne = only !== undefined && other === undefined && known(only) !== undefined;
    return ofObjects(of, isOne ? under([freed(only)], conditionsOf(only).filter(isPlace)) : texts);
  }

  /**
   * What the code of a file does with the lists and maps of its classes that hold records of any object (decision record
   * 0259), by the name of the variable: which it gives more (`adds`), and which of these it hands on where the resolver
   * does not see what becomes of them, so that they can hold others (`open`).
   */
  private recordsOfClass(unit: UnitInfo): {
    readonly adds: (member: VarInfo) => boolean;
    readonly open: (member: VarInfo) => boolean;
  } {
    let known = this.recordsHeldIn.get(unit);
    if (known === undefined) {
      /** How many times the code takes something from a variable of a name before it gives it more, at the least. */
      const given = new Map<string, number>();
      /** The same of what it gives more in a way that the resolver does not follow. */
      const unseen = new Map<string, number>();
      const letGo = new Set<string>();
      const atLeast = (of: Map<string, number>, name: string, steps: number): void => {
        of.set(name, Math.min(of.get(name) ?? Infinity, steps));
      };
      for (const key of this.membersOf(unit)) {
        const member = this.members.get(key);
        if (member === undefined) continue;
        const types = paramTypes(member.part.syntax);
        const handed = this.handedOn(member.holder, types);
        const names = this.secondNamesOf(member);
        const gives = (expr: Expr | undefined, isHanded = false): void => {
          for (const one of givenMore(expr, names)) {
            if (one.as === 'call') continue;
            atLeast(given, one.name, one.steps);
            // A second name that a method fills does not say here of which variable it is one.
            if (one.isUnsure || (isHanded && one.name !== heldNameOf(expr))) atLeast(unseen, one.name, one.steps);
          }
        };
        for (const { name, steps } of this.sharedBy(member, names)) atLeast(unseen, name, steps);
        this.eachOf(member, (expr, locals) => {
          gives(givesMore(expr));
          if (expr.kind === 'new' && !isList(expr.type) && !isMap(expr.type)) {
            for (const arg of expr.args) {
              const name = stepsTo(arg) === 0 ? heldNameOf(arg) : undefined;
              if (name !== undefined) letGo.add(name);
            }
          }
          if (expr.kind !== 'call') return;
          const method = foldName(expr.name.text);
          const on = expr.target?.kind === 'name' ? foldName(expr.target.name.text) : undefined;
          const reads = (on !== undefined && ONLY_READ.has(on) && !locals.has(on)) || READS_ANOTHER.has(method);
          if (reads) return;
          expr.args.forEach((arg, index) => {
            const name = stepsTo(arg) === 0 ? heldNameOf(arg) : undefined;
            if (name === undefined || (arg.kind === 'name' && locals.has(name))) return;
            const as = (one: string): DeclaredAs =>
              locals.has(one) ? (types.get(one) ?? true) : this.findVar(member.holder, one)?.type;
            const how = handed(expr, index, as);
            if (how === 'adds') gives(arg, true);
            else if (how === undefined) letGo.add(name);
          });
        });
      }
      const adds = (member: VarInfo): boolean => {
        const depth = depthOf(member.type);
        return depth > 0 && (given.get(foldName(this.shortName(member))) ?? Infinity) < depth;
      };
      const open = (member: VarInfo): boolean => {
        const name = foldName(this.shortName(member));
        return (adds(member) && letGo.has(name)) || (unseen.get(name) ?? Infinity) < depthOf(member.type);
      };
      known = { adds, open };
      this.recordsHeldIn.set(unit, known);
    }
    return known;
  }

  /** The variables of a member that can be a second name of a list or a map (`secondNames`). */
  private secondNamesOf(member: MemberInfo): SecondNames {
    let known = this.namesOfLists.get(member);
    if (known === undefined) {
      known = secondNames(bodiesOf(member.part.syntax));
      this.namesOfLists.set(member, known);
    }
    return known;
  }

  /**
   * The variables of a class of which a method or a property gives the list back, or a part of it, where code gives more
   * to what a method or a property of its name gives: `mine().add(record)`.
   */
  private sharedBy({ part: { syntax } }: MemberInfo, names: SecondNames): readonly { name: string; steps: number }[] {
    if (syntax.kind !== 'method' && syntax.kind !== 'property') return [];
    const given = this.givenResults().get(`${syntax.kind} ${foldName(syntax.member.name.text)}`);
    if (given === undefined) return [];
    const shared: { name: string; steps: number }[] = [];
    for (const body of bodiesOf(syntax)) {
      eachStmt(body, (stmt) => {
        if (stmt.kind !== 'return') return;
        for (const { name, as, steps } of givenMore(stmt.expr, names, given))
          if (as !== 'call') shared.push({ name, steps });
      });
    }
    return shared;
  }

  /**
   * The methods and the properties to whose lists and maps code of the snapshot gives more, by their names, with how many
   * times it takes something from them before, at the least.
   */
  private givenResults(): ReadonlyMap<string, number> {
    if (this.resultsGiven === undefined) {
      const all = new Map<string, number>();
      for (const member of this.members.values()) {
        const names = this.secondNamesOf(member);
        const handed = this.handedOn(member.holder, paramTypes(member.part.syntax));
        const gives = (expr: Expr | undefined): void => {
          for (const { name, as, steps } of givenMore(expr, names)) {
            const key = `${as === 'call' ? 'method' : 'property'} ${name}`;
            all.set(key, Math.min(all.get(key) ?? Infinity, steps));
          }
        };
        for (const body of bodiesOf(member.part.syntax)) {
          eachExpr(body, (expr) => {
            gives(givesMore(expr));
            if (expr.kind !== 'call') return;
            expr.args.forEach((arg, index) => {
              const isShared = givenMore(arg, names).some((one) => one.as === 'call');
              if (isShared && handed(expr, index, () => undefined) === 'adds') gives(arg);
            });
          });
        }
      }
      this.resultsGiven = all;
    }
    return this.resultsGiven;
  }

  /** The next number of a variable, or of what stands for one (`Local.subject`). */
  private numbered(): number {
    this.subjects += 1;
    return this.subjects;
  }

  /**
   * What a run of `method` gives the variables of one object, tied together (decision record 0259): by what the call
   * gives its parameters and by the records that its variables hold. The texts of two of them go together only where one
   * run can have given both. A variable that the method can leave as it was is not tied, unless it is a constructor.
   */
  private tied(method: MethodInfo, leaves: Texts, held: HeldVar): Texts {
    const isLeft = leaves.some((text) => text.some((piece) => piece.k === 'hole' && piece.variable === held.id));
    if (isLeft && method.name !== '<init>') return leaves;
    return leaves.flatMap((text) =>
      under(
        [text],
        conditionsOf(text)
          .filter(({ record, param }) => record !== true || param > 0)
          .map((condition) => ({
            ...condition,
            param: this.tieOf(method, `${condition.record === true ? 'r' : ''}${String(condition.param)}`),
            record: true,
          })),
      ),
    );
  }

  /**
   * What a call of `method` gives a variable of another object, tied to what it gives the others of that object: by the
   * place of the call, and by the records that the variables of the member hold where it makes the call (decision record
   * 0259).
   */
  private tiedCall(method: MethodInfo, texts: Texts, at: Pos): Texts {
    const tie = this.tieOfCall(method, at);
    return texts.flatMap((text) => {
      const records = conditionsOf(text).filter((one) => one.record === true && one.param > 0);
      return under(
        [text],
        [tie, ...records.map((one) => ({ ...one, param: this.tieOf(method, `by ${String(one.param)}`) }))],
      );
    });
  }

  /**
   * The condition that what a method gives is what the call at `at` gives. The constructor that `super(...)` or
   * `this(...)` calls runs for the object that another call makes: it is told from that one.
   */
  private tieOfCall(method: MethodInfo, at: Pos, through?: ObjectReached | 'this'): Condition {
    const call = `${this.context.unit.file} ${placeKey(at)}`;
    const isChained = through === 'this' && method.name === '<init>';
    return atCall(isChained ? this.tieNumber(`${method.key} of an object`) : this.tieOf(method), call);
  }

  /** What the constructor of an object gives a list of it, tied to what its calls give its parameters (`tied`). */
  private tiedList(method: MethodInfo, list: Texts): Texts {
    const items = (text: Text): Texts => {
      const ties = conditionsOf(text)
        .filter(({ record, param }) => record !== true && param >= 0)
        .map((one) => ({ ...one, param: this.tieOf(method, String(one.param)), record: true as const }));
      return under([text], ties);
    };
    return list.flatMap(items);
  }

  /**
   * The number by which the calls of a method, or what each gives a parameter of it, are told apart. An object is made
   * by one call of one constructor of its class, whichever it is.
   */
  private tieOf(method: MethodInfo, param = ''): number {
    const tie = this.tieNumber(method.name === '<init>' && param === '' ? 'new' : `${method.key} ${param}`);
    this.tying?.add(tie);
    return tie;
  }

  /**
   * The condition that a variable of the code that is read holds one of some records, as a tie of the object that the
   * code makes and gives texts of the record: by the place where the variable is declared, which is the same each time
   * the code is read, so that what two readings give objects of one class is told apart by the record alone. None
   * where the variable is none that the code declares.
   */
  private tieOfRecord(one: Condition, { of }: ObjectReached, line: number | undefined): readonly Condition[] {
    for (let scope: Scope | undefined = this.context.scope; scope !== undefined; scope = scope.parent) {
      for (const local of scope.vars.values()) {
        if (local.subject !== one.param || local.declaredAt === undefined) continue;
        // A variable that a loop declares holds another record in each round, and an object that the loop does not
        // make is the same in each: what two rounds give it is of two records. So the record ties only what one line
        // of statements gives the object, which a round gives as a whole or not at all.
        const ofRounds = (this.context.loops ?? []).some((from) => one.param >= from && of < from);
        if (ofRounds && line === undefined) return [];
        const where = ofRounds ? ` line ${String(line)}` : '';
        const tie = this.tieNumber(`record ${this.context.unit.file} ${placeKey(local.declaredAt)}${where}`);
        this.tying?.add(tie);
        return [{ ...one, param: tie }];
      }
    }
    return [];
  }

  /** The numbers of the ties that are made while a call says what it gives an object that the member follows. */
  private tying: Set<number> | undefined;

  private tieNumber(id: string): number {
    const known = this.ties.get(id) ?? OF_ONE_OBJECT - this.ties.size;
    this.ties.set(id, known);
    return known;
  }

  /**
   * The number that ties two reads of a variable of one object together: of an object that the code reaches through
   * something, another one once code can have given the variable something else (`holdsAnother`).
   */
  private numberHeld(held: HeldVar, through: ObjectReached | undefined): number {
    const id = `variable ${String(held.id)}`;
    if (through === undefined) {
      const number = this.tieNumber(id);
      this.heldOfNumber.set(number, held);
      return number;
    }
    const turn = this.turnsOf.get(held) ?? 0;
    this.turnsOf.set(held, turn);
    return this.tieNumber(`${id} turn ${String(turn)}`);
  }

  /**
   * The variable of the member that stands for a variable of an object which it follows itself (decision record 0261):
   * one that holds a text, of an object that the code makes at a known place. With `makes`, it is made where there is
   * none.
   */
  private inObject(object: ObjectReached | undefined, held: HeldVar, makes = false): Local | undefined {
    const ctx = this.context;
    const { of, made } = object ?? {};
    if (of === undefined || made === undefined) return undefined;
    if (held.text !== true || held.objects === true || Resolver.isStatic(held.member)) return undefined;
    const key = `${String(of)} ${String(held.id)}`;
    const known = ctx.followed?.get(key);
    if (known !== undefined || !makes) return known;
    // After a way that did not come by here, the member does not follow the variable (`Resolver.merged`).
    const since = ctx.followed?.get(`object ${String(of)}`);
    const local: Local = {
      type: prim('string'),
      given: NOT_FOLLOWED,
      inObject: { of, variable: held.id, made, since },
    };
    ctx.followed = (ctx.followed ?? new Map<string, Local>()).set(key, local);
    return local;
  }

  /** What a variable of an object holds at the place that is read, where the member follows it. */
  private heldNow(object: ObjectReached | undefined, held: HeldVar | undefined): Texts | undefined {
    const local = held === undefined ? undefined : this.inObject(object, held);
    const texts = local === undefined ? undefined : this.context.texts.get(local);
    return isFollowed(texts) ? texts : undefined;
  }

  /** The static variable of a class that an expression names where a map is used. */
  private mapOfClass(expr: Expr): VarInfo | undefined {
    const named = this.varNamed(expr, this.context.cls, (name) => this.lookup(name) !== undefined);
    return named !== undefined && Resolver.isStatic(named) ? named : undefined;
  }

  /** Notes what the code puts into a map that a static variable keeps (`objectsKept`). */
  private noteKept(map: Expr, key: Value, arg: Expr, { object }: Value): void {
    const { keeping } = this;
    if (keeping?.from !== this.context.from || this.mapOfClass(map) !== keeping.map) return;
    const { of, made } = object ?? {};
    if (of === undefined || made === undefined || !Resolver.isText(key)) {
      keeping.open = true;
      return;
    }
    keeping.found.push({ key: this.textsOf(key, arg), of, made, ends: [], under: this.context.under ?? [] });
  }

  /** Notes what the objects hold that the member put into such a map, where it ends or gives something back. */
  private endsWithKept(): void {
    const { keeping } = this;
    const { from, followed, texts, under: conditions = [] } = this.context;
    if (keeping?.from !== from || this.context.ended === true) return;
    for (const { of, ends } of keeping.found) {
      const mark = followed?.get(`object ${String(of)}`);
      if (mark === undefined || texts.has(mark)) ends.push({ of: this.allHeldNow({ of }), under: conditions });
    }
  }

  /**
   * The objects that the code keeps in a map of a static variable (decision record 0263), each as the member that puts it
   * there makes it: where it is made, what its variables hold, and the key. `undefined` where code does something else
   * with the map than to ask for a key and to put an object that a member makes, all of them at one place.
   */
  private objectsKept(map: VarInfo): readonly KeptObject[] | undefined {
    const known = this.keptBy.get(map);
    if (known !== undefined) return known ?? undefined;
    const members = this.membersThatPut(map);
    if (members === undefined || members.length === 0) {
      this.keptBy.set(map, null);
      return undefined;
    }
    // A map that is asked for while the member that fills it is read for another one is not known there: each member is
    // read once for a map, however many maps it fills, and what hangs on that is not kept for other places that ask.
    const outer = this.keeping;
    const meanwhile = outer?.meanwhile ?? new Map<VarInfo, readonly KeptObject[] | null>();
    let isUnderWay = meanwhile.has(map);
    for (let at = outer; at !== undefined; at = at.outer) if (members.includes(at.from)) isUnderWay = true;
    if (isUnderWay) {
      this.askedAgain += 1;
      return meanwhile.get(map) ?? undefined;
    }
    const before = [this.askedAgain, this.askedEarly];
    const all: KeptObject[] = [];
    let isOpen = false;
    for (const key of members) {
      const member = this.members.get(key);
      const keeping: Keeping = { map, from: key, found: [], open: false, outer, meanwhile };
      this.keeping = keeping;
      try {
        // What such a member asks of others says nothing of what the member that asks for the map does.
        if (member !== undefined) this.aside(() => this.workOut(key, member));
      } finally {
        this.keeping = outer;
      }
      isOpen ||= keeping.open || keeping.found.length === 0;
      if (isOpen) break;
      all.push(...keeping.found.map(({ ends, ...one }) => ({ ...one, holds: heldByEach(ends) })));
    }
    const isOne = !isOpen && new Set(all.map(({ made }) => made)).size === 1;
    for (const { key, made } of isOne ? all : []) {
      const [param, [keeper, ...others]] = [handedOn(key), members];
      const own = param === undefined || keeper === undefined || others.length > 0 ? undefined : { keeper, param };
      const before = this.keyAt.get(made);
      const isSame = before === undefined || (before?.keeper === own?.keeper && before?.param === own?.param);
      this.keyAt.set(made, isSame && own !== undefined ? { ...own } : null);
      this.sharedAt.add(made);
    }
    const isWhole = this.askedEarly === before[1] && (outer === undefined || this.askedAgain === before[0]);
    (isWhole ? this.keptBy : meanwhile).set(map, isOne ? all : null);
    return isOne ? all : undefined;
  }

  /**
   * The members that put an object into a map of a static variable, `undefined` where code of the snapshot can do
   * something else with the map than to ask for a key, to put an object under one, and to start with an empty one.
   */
  private membersThatPut(map: VarInfo): readonly ComponentKey[] | undefined {
    const isNew = (expr: Expr | undefined): boolean =>
      expr === undefined ||
      isNullLiteral(expr) ||
      (expr.kind === 'new' && expr.args.length === 0) ||
      (expr.kind === 'collection' && expr.elements.length === 0 && expr.pairs.length === 0);
    if (!isNew(map.init)) return undefined;
    const name = foldName(this.shortName(map));
    const ofTests = this.isTest(map.key);
    const putting: ComponentKey[] = [];
    for (const key of this.membersNaming(name)) {
      const member = this.members.get(key);
      if (member === undefined || (this.isTest(key) && !ofTests)) continue;
      const fine = new Set<Expr>();
      // What a getter of the variable itself gives back is the map.
      if (key === map.key) {
        for (const body of bodiesOf(member.part.syntax)) {
          eachStmt(body, (stmt) => {
            if (stmt.kind === 'return' && stmt.expr !== undefined) fine.add(stmt.expr);
          });
        }
      }
      const does = { put: false, other: false };
      this.eachOf(member, (expr, locals) => {
        const isMap = (one: Expr): boolean => this.varNamed(one, member.holder, (each) => locals.has(each)) === map;
        if (expr.kind === 'call' && expr.target !== undefined && ASKS_OF_A_MAP.has(foldName(expr.name.text))) {
          fine.add(expr.target);
          if (foldName(expr.name.text) === 'put' && isMap(expr.target)) does.put = true;
        } else if (expr.kind === 'assign' && isNew(expr.right)) fine.add(expr.left);
        else if (expr.kind === 'binary' && [expr.left, expr.right].some(isNullLiteral)) {
          fine.add(expr.left);
          fine.add(expr.right);
        } else if ((expr.kind === 'name' || expr.kind === 'dot') && foldName(expr.name.text) === name) {
          if (!fine.has(expr) && (isMap(expr) || (expr.kind === 'dot' && expr.target.kind === 'dot')))
            does.other = true;
        }
      });
      if (does.other) return undefined;
      if (does.put) putting.push(key);
    }
    return putting;
  }

  /** The members whose code names a variable, by the name alone: of the maps of static variables (`objectsKept`). */
  private membersNaming(name: string): readonly ComponentKey[] {
    if (this.mapNames === undefined) {
      const names = new Set<string>();
      for (const { vars } of this.all) {
        for (const one of vars.values())
          if (Resolver.isStatic(one) && foldName(one.type.name) === 'map') names.add(foldName(this.shortName(one)));
      }
      this.mapNames = new Map();
      for (const [key, { part }] of this.members) {
        const found = new Set<string>();
        for (const body of bodiesOf(part.syntax)) {
          eachExpr(body, (expr) => {
            if (expr.kind === 'name' || expr.kind === 'dot') found.add(foldName(expr.name.text));
          });
        }
        for (const one of found) if (names.has(one)) this.mapNames.set(one, [...(this.mapNames.get(one) ?? []), key]);
      }
    }
    return this.mapNames.get(name) ?? [];
  }

  /**
   * The object that `get` of a map of a static variable gives (`objectsKept`), whose variables hold what the member that
   * put it under the key gave them, with the key for what the member was asked for.
   */
  private objectKept(map: Expr, key: Value, arg: Expr, at: Name): ObjectReached | undefined {
    if (this.isAside()) return undefined;
    const named = this.mapOfClass(map);
    const kept = named === undefined ? undefined : this.objectsKept(named);
    const [first] = kept ?? [];
    if (named === undefined || kept === undefined || first === undefined) return undefined;
    const keys = Resolver.isText(key) ? this.textsOf(key, arg) : undefined;
    const ofKey = (this.keyAt.get(first.made) ?? null) !== null;
    const object = { of: this.numbered(), made: ofKey ? this.underOne(first.made, keys) : first.made };
    this.begins(object);
    if (keys === undefined) return object;
    for (const variable of first.holds.keys()) {
      const held = this.heldById[variable];
      if (held === undefined || !this.isGivenByKeepers(held, this.membersThatPut(named) ?? [])) continue;
      const ways = kept.map((one) => this.underKey(one, variable, keys, this.shown(arg, key), at));
      const texts = ways.flatMap((way) => (way === undefined ? [] : [way]));
      if (texts.length === ways.length) this.holdsNow(object, held, eitherText(texts));
    }
    return object;
  }

  /** The place of an object that is made at `made` and kept under a key, where the code says which one key that is. */
  private underOne(made: string, keys: Texts | undefined): string {
    const [key, ...others] = keys ?? [];
    const name = key === undefined || others.length > 0 ? undefined : known(key);
    if (name === undefined) return made;
    const place = keptUnder(made, name);
    const cls = this.classAt.get(made);
    if (cls !== undefined) this.classAt.set(place, cls);
    return place;
  }

  /**
   * The place of the object that a call of a method gives, which the method makes at `place`: where it keeps it in a static
   * map under one of its parameters, as `Spool.of('Swatch__c')`, that of the key that the call gives (`objectsKept`).
   */
  private keptForCall(
    run: ReadonlySet<MethodInfo>,
    place: string | undefined,
    values: readonly Value[],
    args: readonly Expr[] | undefined,
  ): { readonly made: string; readonly place: string } | undefined {
    const kept = place === undefined ? undefined : this.keyAt.get(place);
    const [method, more] = run;
    if (place === undefined || more !== undefined || method?.key !== kept?.keeper) return undefined;
    const [value, arg] = kept ? [values[kept.param], args?.[kept.param]] : [];
    if (value === undefined || arg === undefined || !Resolver.isText(value)) return undefined;
    const made = this.underOne(place, this.textsOf(value, arg));
    return made === place ? undefined : { made, place };
  }

  /** What a variable of an object that is kept under a key holds, `undefined` where the key does not say it. */
  private underKey(
    { key, holds, under: conditions }: KeptObject,
    variable: number,
    keys: Texts,
    shown: Shown,
    at: Name,
  ): Texts | undefined {
    const texts = under(holds.get(variable) ?? NOT_KNOWN, conditions);
    if (this.holdsOwn(texts)) return undefined;
    const ofCalls = new Set([
      ...partsLeft(texts).params,
      ...texts.flatMap((text) => conditionsOf(text).flatMap((one) => (one.record === true ? [] : [one.param]))),
    ]);
    /** The texts with the key for the parameter `param`. */
    const asked = (all: Texts, param: number): Texts => {
      const given: Texts[] = [];
      const shows: Shown[] = [];
      given[param] = keys;
      shows[param] = shown;
      return usedAt(all, at.at, given, shows, undefined, this.heldLists);
    };
    const param = handedOn(key);
    if (param !== undefined) return [...ofCalls].some((one) => one !== param) ? undefined : asked(texts, param);
    const names = key.map((text) => ({ name: known(text), of: conditionsOf(text) }));
    const own = handedOn(keys);
    const askedFor = keys.map(known);
    if (ofCalls.size > 0 || names.some(({ name }) => name === undefined)) return undefined;
    if (own === undefined && askedFor.includes(undefined)) return undefined;
    const made = texts.flatMap((text) =>
      names.flatMap(({ name = '', of }) => {
        if (!canHold([...of, ...conditionsOf(text)])) return [];
        if (own === undefined) return askedFor.includes(name) ? [text] : [];
        return under([text], [{ param: own, is: true, values: [name], folded: false }]);
      }),
    );
    return made.length === 0 ? undefined : asked(made, own ?? 0);
  }

  /**
   * Whether only the members that put objects into a map give a variable of them something (`objectsKept`), beside the
   * constructors of the class, and code that gives it to an object of its own: then an object of the map holds what it was
   * given before it was put there.
   */
  private isGivenByKeepers({ member }: HeldVar, keepers: readonly ComponentKey[]): boolean {
    const name = foldName(this.shortName(member));
    const ofTests = this.isTest(member.key);
    return this.giversOf(name).every((key) => {
      const giver = this.members.get(key);
      if (giver === undefined || keepers.includes(key) || (this.isTest(key) && !ofTests)) return true;
      const isConstructor = this.methods.get(key)?.name === '<init>';
      const gives = { other: false };
      this.eachOf(giver, (expr, locals) => {
        const to = expr.kind === 'assign' ? expr.left : undefined;
        if ((to?.kind !== 'name' && to?.kind !== 'dot') || foldName(to.name.text) !== name) return;
        const named = this.varNamed(to, giver.holder, (one) => locals.has(one));
        if (named !== undefined) {
          if (named === member && !isConstructor) gives.other = true;
          return;
        }
        if (to.kind === 'name') return;
        const type = this.typeOfName(to.target, giver);
        if (type === 'new') return;
        if (type === undefined || this.isKindOf(type, member.owner) || this.isKindOf(member.owner, type))
          gives.other = true;
      });
      return !gives.other;
    });
  }

  /**
   * The class that a local variable or a parameter of a member is declared with, `new` of a local variable that holds an
   * object that the member makes where it declares it, and nothing else, and `undefined` of any other expression.
   */
  private typeOfName(expr: Expr, { part, holder }: MemberInfo): ClassInfo | 'new' | undefined {
    if (expr.kind !== 'name') return undefined;
    const name = foldName(expr.name.text);
    const types: (ClassInfo | undefined)[] = [];
    const inits: (Expr | undefined)[] = [];
    const add = (ref: TypeRef, init: Expr | undefined): void => {
      const type = this.resolveType(ref, holder);
      types.push(type.k === 'instance' ? type.cls : undefined);
      inits.push(init);
    };
    const bodies = bodiesOf(part.syntax);
    if (part.syntax.kind === 'method')
      for (const one of part.syntax.member.params) if (foldName(one.name.text) === name) add(one.type, undefined);
    for (const body of bodies) {
      eachStmt(body, (stmt) => {
        if (stmt.kind === 'local')
          for (const one of stmt.vars) if (foldName(one.name.text) === name) add(stmt.type, one.init);
      });
    }
    const [first, ...others] = types;
    if (first === undefined || others.some((one) => one !== first)) return undefined;
    return inits.every((init) => init?.kind === 'new') && !assignments(bodies).has(name) ? 'new' : first;
  }

  /** What the variables of an object hold at the place that is read, as far as the member follows them. */
  private allHeldNow(object: ObjectReached | undefined): ReadonlyMap<number, Texts> {
    const held = new Map<number, Texts>();
    for (const local of this.context.followed?.values() ?? []) {
      const texts = this.context.texts.get(local);
      if (local.inObject?.of === object?.of && local.inObject !== undefined && isFollowed(texts))
        held.set(local.inObject.variable, texts);
    }
    return held;
  }

  /**
   * Notes what a variable of an object holds from here on (decision record 0261), `undefined` where that is not known.
   * The same variable of another object that the member follows can be the one that is given something, unless the code
   * makes the two at two places: what that one holds is no longer followed.
   */
  private holdsNow(object: ObjectReached | undefined, held: HeldVar, texts: Texts | undefined): void {
    const ctx = this.context;
    for (const local of ctx.followed?.values() ?? []) {
      const other = local.inObject;
      if (other?.variable !== held.id || other.of === object?.of) continue;
      if (object?.made !== undefined && !canBeOfOne(other.made, object.made)) continue;
      this.letGo(local);
    }
    const local = this.inObject(object, held, true);
    if (local === undefined) return;
    const now = isFollowed(texts) ? this.madeHere(texts) : NOT_FOLLOWED;
    // A statement before this one can fail, and then the variable holds what it held.
    if (ctx.texts.get(local) !== now) this.stopsHere();
    ctx.texts.set(local, now);
  }

  /** Notes that the member no longer follows what a variable stands for (`Local.inObject`, `Local.keeps`). */
  private letGo(local: Local): void {
    const { texts } = this.context;
    if (!isFollowed(texts.get(local))) return;
    this.stopsHere();
    texts.set(local, NOT_FOLLOWED);
  }

  /**
   * A loop whose rounds can change what an object holds, or which object a variable of a class holds: a call, a `new` or
   * an assignment in it. What the member followed of them before the loop is not followed in it or after it, since a
   * round starts with what the one before left.
   */
  private letsGo(bodies: readonly (Stmt | Expr | undefined)[]): void {
    const followed = [...(this.context.followed?.values() ?? [])];
    if (followed.length === 0) return;
    if (bodies.some(changesWhatIsHeld)) for (const local of followed) this.letGo(local);
  }

  /** The object that a variable of a class holds since the member gave it one, where it follows that. */
  private keptNow(member: VarInfo): ObjectReached | undefined {
    const local = this.context.followed?.get(`variable ${member.key}`);
    const kept = local === undefined ? undefined : Resolver.objectIn(this.context.texts.get(local));
    return kept === undefined || kept.made === '' ? undefined : kept;
  }

  /**
   * Notes which object a variable of a class holds once an assignment gave it one (decision record 0261): the one that
   * the member makes, or that a call hands it which made it. A variable of that name which the code gives a value by a
   * dot can be the same one of another object.
   */
  private keepsNow(to: Expr, left: Value, right: Value): void {
    const ctx = this.context;
    if (left.kept === undefined) {
      const local = to.kind === 'name' ? this.lookup(foldName(to.name.text))?.holdsObject : undefined;
      if (local !== undefined) this.localKeeps(local, right);
      if (to.kind !== 'dot') return;
      const name = foldName(to.name.text);
      for (const local of ctx.followed?.values() ?? [])
        if (local.keeps !== undefined && foldName(this.shortName(local.keeps)) === name) this.letGo(local);
      return;
    }
    const key = `variable ${left.kept.key}`;
    const { of, made } = right.object ?? {};
    const known = ctx.followed?.get(key);
    if (known === undefined && made === undefined) return;
    const local: Local = known ?? { type: OTHER, given: NOT_FOLLOWED, keeps: left.kept };
    ctx.followed = (ctx.followed ?? new Map<string, Local>()).set(key, local);
    const now: Texts = of === undefined || made === undefined ? NOT_FOLLOWED : Resolver.objectText({ of, made });
    if (made !== undefined) this.sharedAt.add(newOf(made));
    const before = ctx.texts.get(local);
    const same = isFollowed(before) && isFollowed(now) && JSON.stringify(before) === JSON.stringify(now);
    if (same) return;
    this.stopsHere();
    ctx.texts.set(local, now);
  }

  /**
   * What the variables of the object hold that a call gives back which a method of the snapshot made (`Worked.holds`),
   * with what the call gives the parameters of the method (decision record 0261): the member follows them from there.
   */
  private holdsAsGiven(
    object: ObjectReached,
    run: ReadonlySet<MethodInfo>,
    at: Name,
    values: readonly Value[],
    args: readonly Expr[],
    through: ObjectReached | 'this',
    place?: string,
  ): void {
    if (this.isAside()) return;
    const all = [...run].map((one) => {
      const worked = this.work(one.key);
      return this.looping.has(one.key) ? undefined : worked?.holds;
    });
    const [first, ...rest] = all;
    const lists = this.listsThrough(through);
    for (const variable of first?.keys() ?? []) {
      const held = this.heldById[variable];
      if (held === undefined || !rest.every((one) => one?.has(variable) === true)) continue;
      const ways = [...run].map((one, index) => {
        const template = all[index]?.get(variable) ?? NOT_KNOWN;
        const own = this.textsOfCall(one, template, through);
        const { given, shown, stands, places } = this.givenTo(one, values, args);
        return usedAt(own, at.at, given, shown, stands, lists, places);
      });
      const texts = eitherText(ways);
      const { made } = object;
      const isFor = place !== undefined && made !== undefined;
      this.holdsNow(object, held, isFor ? givenFor(texts, place, made, this.context.from) : texts);
    }
  }

  /** What names an object that a member makes at a place and hands to nothing (`givenOn`), or `''` of any other. */
  private static madeBy({ by, made }: ObjectReached): string {
    return by === undefined || made === undefined ? '' : `${by}\n${made}`;
  }

  /**
   * What the calls of a member give an object that it makes and hands to nothing (`givenOn`): the variables that a
   * method which can run for a call, or one that it runs, gives something (`runBelow`). A list of the object that no
   * call gives anything holds what `new` gave it (decision record 0261).
   */
  private notesGiven(run: ReadonlySet<MethodInfo>, through: ObjectReached | 'this'): void {
    const key = through === 'this' ? '' : Resolver.madeBy(through);
    if (key === '' || this.givenOn.get(key) === null) return;
    const given = this.givenOn.get(key) ?? new Set<number>();
    this.givenOn.set(key, given);
    for (const one of run) {
      if (one.builtin === true) continue;
      const below = this.runBelow(one.key);
      if (below === undefined) {
        this.givenOn.set(key, null);
        return;
      }
      for (const variable of below.gives) given.add(variable);
    }
  }

  /**
   * After a call of the methods `run`: what the member follows of an object (`Local.inObject`) that the code they run
   * can have given something else is no longer followed, but for what a method gives the object it is called on, which
   * the call says (`givesTexts`). So a variable of a class that the code they run can give another object.
   */
  private othersHold(run: ReadonlySet<MethodInfo>, through: ObjectReached | 'this'): void {
    const ctx = this.context;
    const followed = [...(ctx.followed?.values() ?? [])].filter((local) => isFollowed(ctx.texts.get(local)));
    const methods = [...run].filter((one) => one.builtin !== true);
    if (followed.length === 0 || methods.length === 0) return;
    const below = methods.map((one) => this.runBelow(one.key));
    const isWhole = !below.includes(undefined);
    for (const local of followed) {
      const { inObject, keeps } = local;
      if (inObject !== undefined) {
        const { of, variable } = inObject;
        const held = this.heldById[variable];
        if (isWhole && !below.some((one) => one?.gives.has(variable) === true)) continue;
        // What a method gives the object it is called on, by its own name alone, the call has said.
        const isSaid =
          isWhole &&
          held !== undefined &&
          through !== 'this' &&
          through.of === of &&
          methods.every((one) => {
            const { ofOwn, ofOthers } = this.givenBelow(one.key);
            return !ofOthers.has(variable) && (!ofOwn.has(variable) || this.givenIn(one.key).has(held));
          });
        if (!isSaid) this.letGo(local);
      } else if (keeps !== undefined) {
        const givers = this.giversOf(foldName(this.shortName(keeps)));
        const runs = (key: ComponentKey): boolean => below.some((one) => one?.members.has(key) === true);
        if (!isWhole || givers.some(runs)) this.letGo(local);
      }
    }
  }

  /** The texts that a variable of a class can be, where the member does not give it one itself. */
  private heldText(held: HeldVar, at: Pos | undefined, through?: ObjectReached): Texts | undefined {
    const { learnsFor, uses } = this.context;
    if (learnsFor === undefined && this.isAside()) return undefined;
    if (uses !== undefined || learnsFor === 'calls') return textsOfOne([heldList(held.id, undefined, through)]);
    const list = this.classLists.list(held.id);
    if (list === null) return undefined;
    if (through === undefined && this.areSomeOfCalls(held.id, list)) {
      const own = this.ownOfObject(held.id, list);
      return own === undefined ? undefined : placed(textsOfOne(own), at);
    }
    if (list === undefined) return undefined;
    const number = this.numberHeld(held, through);
    const texts = this.ofMaker(objectHolds(list, through, number, this.ofThis(held, through)), through);
    return texts === undefined ? undefined : placed(textsOfOne(texts), at);
  }

  /**
   * The code of a member in which each variable of a class whose text it gives, itself or through a method it calls,
   * is a variable of its own, with a name that no other has: so it is followed as a variable of the member is.
   */
  private withOwnTexts(
    key: ComponentKey,
    member: MemberInfo,
  ): { readonly syntax: MemberInfo['part']['syntax']; readonly own: readonly HeldVar[] } {
    const known = this.ownTexts.get(key);
    if (known !== undefined) return known;
    const { part, holder } = member;
    const own = part.syntax.kind === 'var' ? new Set<HeldVar>() : this.givenIn(key);
    let { syntax } = part;
    if (own.size > 0) {
      const by = new Map<unknown, unknown>();
      this.eachOf(member, (expr, locals) => {
        const variable = this.varNamed(expr, holder, (name) => locals.has(name));
        const held = variable === undefined ? undefined : this.heldVar(variable);
        if (held === undefined || !own.has(held) || (expr.kind !== 'name' && expr.kind !== 'dot')) return;
        const text = `${expr.name.text}${OF_CLASS}${String(held.id)}`;
        by.set(expr, { kind: 'name', name: { ...expr.name, text } });
      });
      syntax = replaced(syntax, by);
    }
    const made = { syntax, own: [...own] };
    this.ownTexts.set(key, made);
    return made;
  }

  /** Calls `visit` for every expression of a member, with the names of the parameters and locals that hide others there. */
  private eachOf({ part: { syntax } }: MemberInfo, visit: (expr: Expr, locals: ReadonlySet<string>) => void): void {
    const params = syntax.kind === 'method' ? syntax.member.params.map((one) => foldName(one.name.text)) : [];
    const locals = new Set(syntax.kind === 'property' ? ['value'] : params);
    for (const body of bodiesOf(syntax)) eachExprWithLocals(body, locals, visit);
  }

  /**
   * The variables of classes that hold a text (`isTextOfClass`) and that a member gives one, itself or through the methods
   * that it calls on its own object.
   */
  private givenIn(key: ComponentKey): ReadonlySet<HeldVar> {
    return this.allIn(key, 'given');
  }

  /**
   * Those that a member uses for more than to make another text of them, or to ask what they hold, itself or through
   * the methods that it calls on its own object.
   */
  private usedIn(key: ComponentKey): ReadonlySet<HeldVar> {
    return this.allIn(key, 'used');
  }

  private allIn(key: ComponentKey, which: 'given' | 'used'): ReadonlySet<HeldVar> {
    const found = new Set<HeldVar>();
    const queue = new Set([key]);
    // A set gives what is added to it while it is read.
    for (const one of queue) {
      const alone = this.givenAlone(one);
      for (const held of alone[which]) found.add(held);
      for (const call of alone.calls) queue.add(call);
    }
    return found;
  }

  /**
   * The variables that a member gives a text itself, those that it uses, and the methods that it calls on its own object,
   * by their names.
   */
  private givenAlone(key: ComponentKey): {
    readonly given: readonly HeldVar[];
    readonly used: readonly HeldVar[];
    readonly calls: readonly ComponentKey[];
  } {
    const known = this.textsGiven.get(key);
    if (known !== undefined) return known;
    const given = new Set<HeldVar>();
    const used = new Set<HeldVar>();
    const calls = new Set<ComponentKey>();
    const member = this.members.get(key);
    if (member !== undefined) {
      const { holder } = member;
      const passedBy = new Set<Expr>();
      this.eachOf(member, (expr, locals) => {
        const heldAs = (one: Expr): HeldVar | undefined => {
          const variable = this.varNamed(one, holder, (name) => locals.has(name));
          const held = variable === undefined ? undefined : this.heldVar(variable);
          return held?.text === true && held.adds !== true ? held : undefined;
        };
        const held = expr.kind === 'assign' ? heldAs(expr.left) : undefined;
        if (held !== undefined) given.add(held);
        // An expression comes before those that are in it.
        for (const one of onlyAsked(expr)) passedBy.add(one);
        // A method of a text gives another one, and a method of a record or a token uses it.
        if (expr.kind === 'call' && expr.target !== undefined && heldAs(expr.target)?.objects !== true)
          passedBy.add(expr.target);
        if (held !== undefined && expr.kind === 'assign') {
          eachExpr(expr.right, (one) => {
            if (heldAs(one) === held) passedBy.add(one);
          });
        }
        const use = (expr.kind === 'name' || expr.kind === 'dot') && !passedBy.has(expr) ? heldAs(expr) : undefined;
        if (use !== undefined) used.add(use);
        if (expr.kind !== 'call') return;
        const name = foldName(expr.name.text);
        const alone = expr.target === undefined;
        if (!alone && expr.target.kind !== 'this' && expr.target.kind !== 'super' && expr.target.kind !== 'name')
          return;
        const isOfConstructor = alone && (name === 'this' || name === 'super');
        const around = alone && !isOfConstructor ? this.chain(holder) : this.supers(holder);
        for (const at of around) {
          for (const one of at.methods.get(isOfConstructor ? '<init>' : name) ?? []) {
            if (one.params.length === expr.args.length && one.key !== key) calls.add(one.key);
          }
        }
      });
    }
    const all = { given: [...given], used: [...used], calls: [...calls] };
    this.textsGiven.set(key, all);
    return all;
  }

  /** Gives a member the variables of classes whose text it gives, each with what it holds where the member starts. */
  private startsWithTexts({ part }: MemberInfo, own: readonly HeldVar[]): void {
    const { syntax } = part;
    const isConstructor = this.methods.get(this.context.from)?.name === '<init>';
    const isStatic = part.subs.at(-1)?.name === 'static';
    const starts = new Map<Local, Texts | undefined>();
    for (const held of own) {
      const isOfClass = Resolver.isStatic(held.member);
      const declared = this.resolveType(held.member.type, held.member.owner);
      const type = held.objects === true || isBoolean(declared) ? declared : prim('string');
      const local: Local = { type, declared: type, ofClass: held };
      // A constructor and an initialiser find what the variable is declared with, or `null`.
      const isFirst = (isConstructor && !isOfClass) || (syntax.kind === 'init' && isOfClass === isStatic);
      const texts = isFirst ? this.declaredWith(held) : this.heldText(held, undefined);
      starts.set(local, texts);
      this.context.scope.vars.set(foldName(`${this.shortName(held.member)}${OF_CLASS}${String(held.id)}`), local);
      this.context.texts.set(local, texts);
    }
    this.ctx = { ...this.context, own: starts };
  }

  /** The text that a variable of a class is declared with, and none for one that is declared with no value. */
  private declaredWith({ id, member }: HeldVar): Texts | undefined {
    if (member.init === undefined) return NOTHING;
    const puts = this.work(member.key)?.puts.filter((one) => one.variable === id) ?? [];
    return puts.length === 0 ? undefined : textsOfOne(eitherText(puts.map((one) => one.list)));
  }

  /** Such a variable, read or given a text at `name`. */
  private ownOf(local: Local, held: HeldVar, texts: Texts | undefined, name: Name, access: Access): Value {
    const written = { text: name.text.slice(0, name.text.indexOf(OF_CLASS)), at: name.at };
    this.addMember(written, held.member, access);
    if (texts === undefined) return local;
    if (held.objects !== true) return { ...local, texts: placed(texts, name.at) };
    if (this.holdsRecords(local.type))
      return texts.every(isGivenByNone) ? local : { ...local, type: this.ofRecordsHeld(local.type, texts) };
    return { ...local, type: Resolver.ofObjectsHeld(local.type, placed(texts, name.at)) };
  }

  /** Notes what the variables of classes whose text the member gives hold where it ends or gives something back. */
  private leavesTexts(): void {
    this.endsWithKept();
    const { own, ends, seen, texts, under: conditions = [] } = this.context;
    if (own === undefined || ends === undefined || this.context.ended === true) return;
    for (const [local, start] of own) {
      const { ofClass } = local;
      if (ofClass === undefined) continue;
      const isThis = this.givenToThis(ofClass);
      const left = texts.get(local);
      for (const one of seen?.get(local) ?? []) {
        if (one.texts === left) continue;
        const kept = under(one.texts ?? NOT_KNOWN, [...one.under, ...(isThis === undefined ? [] : [isThis])]);
        this.put(ofClass, undefined, asLists(kept), one.at);
      }
      seen?.delete(local);
      const ways = ends.get(ofClass) ?? [];
      ends.set(ofClass, [...ways, { texts: left ?? NOT_KNOWN, under: conditions }]);
      if (left === start) continue;
      const method = this.methods.get(this.context.from);
      const kept = under(left ?? NOT_KNOWN, isThis === undefined ? conditions : [...conditions, isThis]);
      const list = asLists(method === undefined || own.size < 2 ? kept : this.tied(method, kept, ofClass));
      this.context.puts?.push({ variable: ofClass.id, key: undefined, list, own: true });
    }
  }

  /**
   * Notes what the variables of classes whose text the member gives hold where it calls a method that uses them: the
   * member can give them another text afterwards, and the method has read the one of before.
   */
  private showsTexts(at: Name, run: ReadonlySet<MethodInfo>, through: ObjectReached | 'this'): void {
    const { own, seen, texts, under: conditions = [] } = this.context;
    if (own === undefined || seen === undefined || this.isAside()) return;
    const methods = [...run].filter((one) => one.builtin !== true);
    for (const [local, start] of own) {
      const held = local.ofClass;
      const now = texts.get(local);
      if (held === undefined || now === start || !(through === 'this' || Resolver.isStatic(held.member))) continue;
      const before = seen.get(local) ?? [];
      if (before.some((one) => one.texts === now) || !methods.some((one) => this.usedIn(one.key).has(held))) continue;
      seen.set(local, [...before, { texts: now, under: conditions, at }]);
    }
  }

  /**
   * After a call of the methods `run`, a variable of a class can hold what other code gives it: a static variable what
   * a method gives it that they reach through another object or class, and a variable of the object also what they give
   * it where the class hands its object to other code. When that code runs is not known, so the variable holds what it
   * held or anything that is put into it.
   */
  private othersGive(run: ReadonlySet<MethodInfo>, through: ObjectReached | 'this'): void {
    const { own, texts } = this.context;
    if (this.isAside()) return;
    const methods = [...run].filter((one) => one.builtin !== true);
    if (methods.length === 0) return;
    // Asked once of each method: nothing below is worked out while the variables are gone through.
    const below = new Map<MethodInfo, ReturnType<Resolver['givenBelow']>>();
    const isGivenBelow = ({ id }: HeldVar, one: MethodInfo): boolean => {
      const given = below.get(one) ?? this.givenBelow(one.key);
      below.set(one, given);
      return given.ofOwn.has(id) || given.ofOthers.has(id);
    };
    for (const held of new Set([
      ...this.recordsRead.keys(),
      ...this.turnsOf.keys(),
      ...[...(own?.keys() ?? [])].map(({ ofClass }) => ofClass),
    ]))
      if (held !== undefined && methods.some((one) => isGivenBelow(held, one))) this.holdsAnother(held);
    for (const [local, start] of own ?? []) {
      const held = local.ofClass;
      const now = texts.get(local);
      if (held === undefined || now === undefined || now === start) continue;
      const isStatic = Resolver.isStatic(held.member);
      if (!isStatic && !this.handsThis(held.member.owner)) continue;
      const isGiven = methods.some((one) => {
        // A method that is given no text is not asked about by the call itself (`replay`).
        this.aside(() => this.work(one.key));
        const { ofOwn, ofOthers } = this.givenBelow(one.key);
        // What a method gives its own object, or a static variable, is followed where the code calls it (`givesTexts`).
        const isFollowed = isStatic || (through === 'this' && !one.static && this.givenIn(one.key).has(held));
        return ofOthers.has(held.id) || (!isFollowed && ofOwn.has(held.id));
      });
      if (isGiven) texts.set(local, eitherText([now, this.heldText(held, undefined) ?? NOT_KNOWN]));
    }
  }

  /**
   * The variables of classes that hold a text and that a member gives one: `ofOwn` itself or through the methods it calls
   * on its own object, and `ofOthers` through any other code that it runs. What a method gives the object it is called
   * on is not in it where that is one the code makes on the way: it was not there before (decision record 0263).
   */
  private givenBelow(key: ComponentKey): {
    readonly ofOwn: ReadonlySet<number>;
    readonly ofOthers: ReadonlySet<number>;
  } {
    const before = this.belowOf.get(key);
    if (before !== undefined) return before;
    const notDone = new Set<ComponentKey>();
    const ofOwn = new Set<number>();
    const ofOthers = new Set<number>();
    const ownCalls = new Set([key]);
    for (const one of ownCalls) for (const call of this.givenAlone(one).calls) ownCalls.add(call);
    const isOfObject = (id: number): boolean => !this.isStaticHeld(id);
    // Members that run on an object that was there before, and those that run only on one the code makes on the way.
    const all = new Set([key]);
    const onNew = new Set<ComponentKey>();
    const go = (one: ComponentKey, isNew: boolean): void => {
      const given = ownCalls.has(one) ? ofOwn : ofOthers;
      const alone = this.givenAlone(one);
      const give = (id: number, isOwn: boolean): void => {
        if (!isNew || !isOwn || !isOfObject(id)) given.add(id);
      };
      for (const { id } of alone.given) give(id, true);
      const worked = this.workPath.length === 0 ? this.work(one) : this.works.get(one);
      if (worked === undefined || worked === 'working') {
        notDone.add(one);
        return;
      }
      const put = [
        ...worked.puts.map(({ variable }) => variable),
        ...worked.uses.flatMap(({ sink }) => (sink.k === 'put' ? [sink.variable] : [])),
      ];
      // What it gives its own object is in `alone`, of it or of the methods that it calls on that object.
      for (const id of put) if (worked.givesOthers.get(id) !== false) give(id, !worked.givesOthers.has(id));
      for (const [called] of worked.calls) {
        const on = worked.reached.get(called);
        const isOfSame = isNew && on?.size === 1 && on.has('this');
        (worked.onOld.has(called) && !isOfSame ? all : onNew).add(called.key);
      }
    };
    // A set gives what is added to it while it is read.
    for (let before = -1; before !== all.size + onNew.size;) {
      before = all.size + onNew.size;
      for (const one of all) go(one, false);
      for (const one of onNew) if (!all.has(one)) go(one, true);
    }
    if (notDone.size === 0) this.belowOf.set(key, { ofOwn, ofOthers });
    return { ofOwn, ofOthers };
  }

  /**
   * Every member that a member runs, itself too, and the variables of classes that hold a text and that any of them gives
   * one, by their numbers. `undefined` where one of them is not worked out, as one that is worked out while it is asked.
   */
  private runBelow(key: ComponentKey): Below | undefined {
    const before = this.runsBelow.get(key);
    if (before !== undefined) return before;
    const members = new Set([key]);
    const gives = new Set<number>();
    // A set gives what is added to it while it is read.
    for (const one of members) {
      for (const { id } of this.givenAlone(one).given) gives.add(id);
      // While a member is worked out, only the method the call names is started for this, as the call starts it to read
      // what it does: any other would be worked out in another order than without the question.
      const isAsked = this.workPath.length === 0 || one === key;
      const worked = isAsked ? this.aside(() => this.work(one)) : this.works.get(one);
      if (worked === undefined || worked === 'working') return undefined;
      for (const { variable } of worked.puts) gives.add(variable);
      for (const { sink } of worked.uses) if (sink.k === 'put') gives.add(sink.variable);
      for (const [called] of worked.calls) members.add(called.key);
    }
    this.runsBelow.set(key, { members, gives });
    return { members, gives };
  }

  /** Whether a class, or one that it extends or that extends it, hands its object to other code. */
  private handsThis(cls: ClassInfo, itself = false): boolean {
    if (this.handing === undefined) {
      const handing = new Set<ClassInfo>();
      for (const { part, holder } of this.members.values()) {
        if (handing.has(holder)) continue;
        // What a method of the object gives back can be the object too, as `return this;` does.
        const isThis = (expr: Expr | undefined): boolean => {
          if (expr?.kind === 'this') return true;
          if (expr?.kind === 'cast') return isThis(expr.expr);
          if (expr?.kind === 'ternary') return isThis(expr.then) || isThis(expr.else);
          if (expr?.kind !== 'call' || (expr.target !== undefined && !isThis(expr.target))) return false;
          return this.methodsOf(holder, foldName(expr.name.text)).some(
            (one) => !one.static && one.params.length === expr.args.length && this.canGiveObject(one, holder),
          );
        };
        for (const body of bodiesOf(part.syntax)) {
          eachStmt(body, (stmt) => {
            if (stmt.kind === 'local' && stmt.vars.some((one) => isThis(one.init))) handing.add(holder);
          });
          eachExpr(body, (expr) => {
            const given =
              expr.kind === 'call' || expr.kind === 'new'
                ? expr.args
                : expr.kind === 'assign'
                  ? [expr.right]
                  : expr.kind === 'collection'
                    ? [...expr.elements, ...expr.pairs.map(({ value }) => value)]
                    : [];
            if (given.some(isThis)) handing.add(holder);
          });
        }
      }
      // An object that a static variable keeps is one that any code can reach.
      const reached = new Set(handing);
      for (const { vars } of this.all) {
        for (const one of vars.values()) {
          const kept = Resolver.isStatic(one) ? this.resolveType(one.type, one.owner) : undefined;
          if (kept?.k === 'instance') reached.add(kept.cls);
        }
      }
      this.handing = { itself: handing, reached };
    }
    const handing = itself ? this.handing.itself : this.handing.reached;
    const below = new Set([cls]);
    for (const one of below) for (const sub of this.subtypesOf(one)) below.add(sub);
    return [...below, ...this.supers(cls)].some((one) => handing.has(one));
  }

  /**
   * What a call of the methods `run` makes of the texts of variables of classes that they give (`Worked.leaves`): of a
   * method of the same object, or of a static variable, the member goes on with it, where the variable is one of its own
   * (`withOwnTexts`). Of another object, it is put into the variable.
   */
  private givesTexts(
    at: Name,
    run: ReadonlySet<MethodInfo>,
    values: readonly Value[],
    args: readonly Expr[],
    through: ObjectReached | 'this',
  ): void {
    const { texts, own, puts } = this.context;
    // The member follows what an object holds that it makes, or that a call hands it which made it (record 0261).
    const follows = through !== 'this' && through.made !== undefined;
    if (this.isAside() || (own === undefined && puts === undefined && !follows)) return;
    const methods = [...run].filter((one) => one.builtin !== true && this.givenIn(one.key).size > 0);
    const all = new Set(methods.flatMap((one) => [...this.givenIn(one.key)]));
    const heldBy = this.listsThrough(through);
    for (const held of all) {
      const isOwn = through === 'this' || Resolver.isStatic(held.member);
      const local = isOwn ? [...(own?.keys() ?? [])].find((one) => one.ofClass === held) : undefined;
      if (local === undefined && puts === undefined && (isOwn || !follows)) continue;
      const before = local === undefined ? undefined : texts.get(local);
      // Whether each method that can run leaves the variable of the object as it is.
      const stays: boolean[] = [];
      const outer = this.tying;
      const ties = new Set<number>();
      this.tying = ties;
      const handed: Texts[] = [];
      const ways = [...run].map((one): Texts | undefined => {
        // Whether a method calls itself is known once it is worked out: the first call that asks is told as the others.
        const left = one.builtin === true ? undefined : this.work(one.key);
        const ends = left?.leaves.get(held.id);
        stays.push(ends === undefined || ends.some((text) => isAsBefore(text, held.id)));
        if (left !== undefined && ends === undefined) return local === undefined ? NOTHING : before;
        // A method that leaves an object what the variable holds gives it nothing.
        const leaves =
          through === 'this' || ends === undefined
            ? ends
            : this.textsOfCall(
                one,
                ends.filter((text) => !isAsBefore(text, held.id)),
                through,
              );
        if (leaves === undefined) return local === undefined ? NOT_KNOWN : undefined;
        const { given, shown, stands, places } = this.givenTo(one, values, args);
        for (const texts of given) if (Array.isArray(texts)) handed.push(texts as Texts);
        const lists: HeldLists = (variable, key, argOf, where, other) =>
          variable !== held.id || local === undefined || other !== undefined
            ? heldBy(variable, key, argOf, where, other)
            : before === undefined
              ? undefined
              : [listOf(before)];
        // What a constructor gives a list of the object goes with the text it gives (`replay`).
        const isOfNew = local === undefined && one.name === '<init>' && through !== 'this';
        const fills = isOfNew && left?.uses.some(({ sink }) => sink.k === 'put') === true;
        const tied = all.size < 2 && !fills ? leaves : this.tied(one, leaves, held);
        if (tied === leaves && !fills) return usedAt(leaves, at.at, given, shown, stands, lists, places);
        const texts = usedAt(tied, at.at, given, shown, stands, lists, places);
        return local === undefined
          ? this.tiedCall(one, texts, at.at)
          : under(texts, [this.tieOfCall(one, at.at, through)]);
      });
      const made = ways.includes(undefined) ? undefined : eitherText(ways.map((one) => one ?? NOT_KNOWN));
      this.tying = outer;
      if (local !== undefined) texts.set(local, made);
      else {
        // An object that `new` makes is one of the class whose constructor runs.
        const classes = [...run].filter((one) => one.name === '<init>').map((one) => one.owner);
        const isMade = classes.length > 0 && !isOwn && this.subtypesOf(held.member.owner).length > 0;
        const given = isMade ? under(made ?? NOT_KNOWN, [this.isOfClass(classes)]) : made;
        // What a call gives the variable whichever way its method takes is given in the line of the call.
        const line = stays.includes(true) ? undefined : this.context.line;
        this.put(held, undefined, this.putHere(held, given, through, line), at);
        if (through !== 'this' && !isOwn) {
          // What the call ties together of the object is told from the same of another object, as where the variable
          // is read from what the class holds (`objectHolds`).
          const ofObject = made === undefined ? undefined : tiesThrough(made, ties, through, handed);
          const now = stays.includes(true) ? this.heldNow(through, held) : NOTHING;
          const both = ofObject === undefined || now === undefined ? undefined : eitherText([now, ofObject]);
          this.holdsNow(through, held, both);
        }
      }
    }
  }

  /** What the member gives the variable of another object than its own, under the condition that it is the member. */
  private putHere(
    { id, member }: HeldVar,
    texts: Texts | undefined,
    through: ObjectReached | 'this' = 'this',
    line?: number,
  ): Texts {
    const isOwn = through === 'this' || Resolver.isStatic(member);
    const made = isOwn ? undefined : through.made;
    const by = givenBy(this.context.from, id, made);
    const given = isOwn || texts === undefined ? texts : this.handedTo(through, textsWithin(texts, through));
    // What a variable is declared with, and what an initialiser gives it, each object of the class starts with, whichever
    // member makes it (decision record 0263).
    const kind = this.members.get(this.context.from)?.part.syntax.kind;
    const ofEach = !Resolver.isStatic(member) && (kind === 'var' || kind === 'init');
    if (isOwn) return asLists(under(given ?? NOT_KNOWN, [ofEach ? givenByClass(member.owner.key, id) : by]));
    const { givesOthers } = this.context;
    givesOthers?.set(id, givesOthers.get(id) === true || through.isNew !== true);
    const place = this.tieNumber('made');
    const here = [by, made === undefined ? madeAnywhere(place) : madeAt(place, made)];
    // An object that the member makes is given what it holds here by the run that makes it: what that gives two
    // variables of the object under the condition that a variable of its own holds a record goes together as that
    // record holds it (decision record 0261).
    if (made === undefined || through.by !== this.context.from) return asLists(under(given ?? NOT_KNOWN, here));
    return asLists(
      (given ?? NOT_KNOWN).flatMap((text) => {
        const records = conditionsOf(text).filter((one) => one.record === true && one.param > 0);
        return under([text], [...here, ...records.flatMap((one) => this.tieOfRecord(one, through, line))]);
      }),
    );
  }

  /**
   * Texts that the member gives another object: what they hold of the variables of its own object is that object's, and
   * what ties it together there says nothing of the object it is given to.
   */
  private handedTo({ of, made, from }: ObjectReached, texts: Texts): Texts {
    const isOwn = (piece: Text[number]): boolean => {
      if (piece.k !== 'hole' || piece.variable === undefined || piece.through !== undefined) return false;
      const held = this.heldById[piece.variable];
      return held !== undefined && !Resolver.isStatic(held.member);
    };
    if (!texts.some((text) => text.some(isOwn))) return texts;
    const id = `${this.context.from} ${made ?? String(of)}`;
    const number = this.handed.get(id) ?? HANDED + this.handed.size;
    this.handed.set(id, number);
    if (made !== undefined && from === this.context.from)
      this.handedAt.set(made, (this.handedAt.get(made) ?? new Set<number>()).add(number));
    return texts.map((text) => text.map((piece) => (isOwn(piece) ? { ...piece, through: { of: number } } : piece)));
  }

  /** The condition that an object, whose variable the member reads or gives something as its own, is one it can be of. */
  private givenToThis({ member }: HeldVar): Condition | undefined {
    return Resolver.isStatic(member) ? undefined : this.isBelow(this.context.cls, member.owner);
  }

  /** Notes that a member gives a variable of a class a list or a map: a new one, or one that is not known. */
  private giveHeld(held: HeldVar, value: Value, at: Name | undefined, through?: ObjectReached): void {
    this.holdsAnother(held);
    if (isNull(value.type)) return;
    const { line } = this.context;
    if (held.objects === true)
      this.put(held, undefined, this.putHere(held, this.objectsPut(held, value), through, line), at);
    else if (held.text === true) this.put(held, undefined, this.putHere(held, value.texts, through, line), at);
    else if (!held.map) this.put(held, undefined, value.list, at);
    else if (value.pairs === undefined) this.putNotKnown(held, at);
    else for (const [key, list] of value.pairs) this.put(held, [keyText(key)], list, at);
  }

  /**
   * Where the code makes the object that a variable of a class holds (`ObjectReached.made`): where the variable is given
   * what one `new` makes and nothing else but `null`, by itself or with methods called on it that give the object back,
   * as `new Query().from('Case')` does. Code of tests, which can put another in its place, is not asked.
   */
  private madeOnce(member: VarInfo): string | undefined {
    const known = this.madeOf.get(member.key);
    if (known !== undefined) return known ?? undefined;
    this.madeOf.set(member.key, null);
    const places = new Set<string | undefined>();
    const give = (expr: Expr, cls: ClassInfo): void => {
      if (!isNullLiteral(expr)) places.add(this.placeOfNew(expr, cls));
    };
    const { init, owner, property } = member;
    const name = foldName(this.shortName(member));
    if (init !== undefined) give(init, owner);
    // What a `get` gives back is the variable.
    for (const body of property?.accessors ?? []) {
      eachStmt(body, ({ kind, ...stmt }) => {
        const back = kind === 'return' && 'expr' in stmt ? stmt.expr : undefined;
        if (back !== undefined && this.varNamed(back, owner, () => false) !== member) places.add(undefined);
      });
    }
    for (const key of this.giversOf(name)) {
      const giver = this.members.get(key);
      if (giver === undefined || (this.isTest(key) && !this.isTest(member.key))) continue;
      this.eachOf(giver, (expr, locals) => {
        const to = expr.kind === 'assign' ? expr.left : undefined;
        if (expr.kind !== 'assign' || (to?.kind !== 'name' && to?.kind !== 'dot')) return;
        if (foldName(to.name.text) !== name) return;
        const given = this.varNamed(to, giver.holder, (one) => locals.has(one));
        if (given === member) give(expr.right, giver.holder);
        else if (given === undefined && to.kind === 'dot') places.add(undefined);
      });
    }
    const [place, ...others] = places;
    const made = others.length === 0 ? place : undefined;
    this.madeOf.set(member.key, made ?? null);
    return made;
  }

  /** The place of the `new` whose object an expression gives, alone or through methods of it that give it back. */
  private placeOfNew(expr: Expr, cls: ClassInfo): string | undefined {
    const root = rootOfCalls(expr);
    const type = root.kind === 'new' ? this.resolveType(root.type, cls) : undefined;
    if (root.kind !== 'new' || type?.k !== 'instance') return undefined;
    for (let at = expr; at.kind === 'call' && at.target !== undefined; at = at.target) {
      const { args, name } = at;
      const run = this.methodsOf(type.cls, foldName(name.text)).filter((one) => one.params.length === args.length);
      if (run.length === 0 || !run.every((one) => this.givesThis(one))) return undefined;
    }
    return `${cls.unit.file} ${placeKey(root.type.at)}`;
  }

  /** The names of the objects of the records, the token or the describe that a variable of a class is given. */
  private objectsPut({ member }: HeldVar, value: Value): Texts {
    if (this.holdsRecords(this.resolveType(member.type, member.owner))) return this.recordsGivenTo(value);
    return [...Resolver.objectsOf(value), ...this.withOthers(value)];
  }

  /**
   * Notes what a call gives a list or a map of records of any object that a variable of a class holds (decision record
   * 0259), as `records.add(record)` does, and a method that adds to the list it is handed.
   */
  private givesHeld(expr: Extract<Expr, { kind: 'call' | 'assign' }>): void {
    const target = givesMore(expr);
    const item = expr.kind === 'call' ? expr.args.at(-1) : expr.right;
    if (this.context.puts === undefined || target === undefined || item === undefined || this.givingRecords) return;
    this.givingRecords = true;
    const { held, steps } = this.heldRecords(target);
    if (held !== undefined && steps < depthOf(held.member.type)) {
      const value = isNullLiteral(item) ? undefined : this.again(() => this.asList(this.ev(item)));
      const at = expr.kind === 'call' ? expr.name : heldOfExpr(target)?.name;
      if (value !== undefined) this.put(held, undefined, this.putHere(held, this.objectsPut(held, value)), at);
    }
    this.givingRecords = false;
  }

  /**
   * The variable of a class that holds the list or the map of records that an expression is, or takes something from, also
   * by a second name, with how many times it takes something from it.
   */
  private heldRecords(expr: Expr): { readonly held?: HeldVar; readonly steps: number } {
    const steps = stepsTo(expr);
    const of = heldOfExpr(expr);
    if (of === undefined) return { steps };
    const name = foldName(of.name.text);
    if (of.kind === 'name' && this.lookup(name) !== undefined) {
      const member = this.members.get(this.context.from);
      const names = member === undefined ? undefined : this.secondNamesOf(member);
      const [second] = names?.alone.has(name) === true ? (names.all.get(name) ?? []) : [];
      if (second === undefined || heldNameOf(second.of) === name) return { steps };
      const { held, steps: before } = this.heldRecords(second.of);
      return { ...(held === undefined ? {} : { held }), steps: before - stepsTo(second.of) + second.steps + steps };
    }
    const { held } = this.again(() => this.ev(of));
    return held?.adds === true ? { held, steps } : { steps };
  }

  /** Notes that a member can put anything into a variable of a class. */
  private putNotKnown(held: HeldVar, at: Name | undefined): void {
    this.put(held, held.map ? NOT_KNOWN : undefined, undefined, at);
  }

  /**
   * Notes what a member puts into a variable of a class, under a key of a map where `key` is given (decision record
   * 0235). What holds a parameter of the member, or is made under a condition on one, its calls say: it is kept for
   * them, as any use of such a text.
   */
  private put(held: HeldVar, key: Texts | undefined, list: Texts | undefined, at: Name | undefined): void {
    const { puts, from, under: conditions = [] } = this.context;
    if (puts === undefined) return;
    const method = this.methods.get(from);
    // A parameter that is no text, as an `Object` or an `Id`, is not known at a call either.
    const stands = method === undefined ? [] : this.kindsOf(method).map((kind) => Resolver.stands(kind));
    // What a flag says is the object's own where a variable of the class keeps it (decision record 0264).
    const chooses = stands.includes(true) || isBoolean(this.resolveType(held.member.type, held.member.owner));
    for (const one of key === undefined ? [undefined] : withParams(key, stands)) {
      const around = [...conditions, ...(one === undefined ? [] : conditionsOf(one))];
      const given = withParams(list ?? NOT_KNOWN, stands);
      const ways = under(given, around).filter((text) => canHold(conditionsOf(text)));
      const all = [...(one === undefined ? [] : [one]), ...ways];
      const asks =
        holdsParam(all) || (chooses && all.some((text) => conditionsOf(text).some((each) => each.record !== true)));
      if (ways.length === 0) continue;
      if (!asks) puts.push({ variable: held.id, key: one, list: ways });
      else {
        const sink: Sink = { k: 'put', variable: held.id, ...(one === undefined ? {} : { of: textKey(one) }) };
        const name = at ?? { text: '', at: { line: 0, column: 0 } };
        this.keep({ id: this.useOf('put', name), sink, name, slots: [one === undefined ? undefined : [one], ways] });
      }
    }
  }

  /**
   * Everything the code puts into a variable of a class, and whether it can hold something else too: what each member of
   * its file does, and each call of a method of the file, in any file, that says what the method puts there. Where not
   * every call of the method is known, what it puts there counts too, with what the calls say left open.
   */
  private putsInto(variable: number): PutsInto {
    const held = this.heldById[variable];
    const unit = held?.member.owner.unit;
    if (unit === undefined) return { puts: [], open: true };
    if (held?.locatedBy !== undefined) return this.putsLocated(variable, held.locatedBy);
    if (held?.text === true) {
      let texts = this.textPuts.get(unit);
      if (texts === undefined) {
        const outer = this.gathering;
        this.gathering = true;
        texts = this.textsInto(unit);
        this.gathering = outer;
        this.textPuts.set(unit, texts);
      }
      return { ...(texts.get(variable) ?? { puts: [], open: true }), text: true };
    }
    let all = this.puts.get(unit);
    if (all === undefined) {
      all = this.putsOf(unit);
      this.puts.set(unit, all);
    }
    return all.get(variable) ?? { puts: [], open: true };
  }

  private putsOf(unit: UnitInfo): ReadonlyMap<number, { readonly puts: Put[]; open: boolean }> {
    const all = new Map<number, { readonly puts: Put[]; open: boolean }>();
    for (const { id, member, text } of this.heldVars.get(unit)?.values() ?? []) {
      if (text === true) continue;
      all.set(id, { puts: [], open: !Resolver.isStatic(member) && this.isOfJson(member.owner) });
    }
    const isStatic = (variable: number): boolean => this.isStaticHeld(variable);
    const queue = [...this.membersOf(unit)];
    const met = new Set<ComponentKey>();
    const ofTests = this.isOfTests(unit);
    for (const key of queue) {
      if (met.has(key) || (!ofTests && this.isTest(key))) continue;
      met.add(key);
      const worked = this.work(key);
      // A list of the object whose code runs, which code of a class that extends its class fills too, or of a class.
      const holder = this.members.get(key)?.holder;
      const isOwn = (variable: number): boolean => {
        const owner = this.heldById[variable]?.member.owner;
        return holder !== undefined && owner !== undefined && (holder.unit === unit || this.isKindOf(holder, owner));
      };
      const counts = (variable: number): boolean => all.has(variable) && (isOwn(variable) || isStatic(variable));
      const method = this.methods.get(key);
      // What a method that no code calls gives its object is of a call that is not known: no object has it of which the
      // code shows every call (decision record 0263).
      const isUncalled = method !== undefined && method.name !== '<init>' && this.callersIn(method, true).length === 0;
      for (const put of worked?.puts ?? []) {
        // What code of another file puts into the list of an object is told apart by the member (`putHere`).
        const isGiven = put.list.every((way) => conditionsOf(way).some((one) => one.putBy === true));
        const owner = this.heldById[put.variable]?.member.owner;
        if (!counts(put.variable) && !isGiven) continue;
        // What a class gives a list that it has from a class it extends is only of its own objects.
        const isBelow = owner !== undefined && holder !== undefined && holder !== owner && this.isKindOf(holder, owner);
        const isOfClass = isBelow && !isGiven && !isStatic(put.variable);
        const isOfNone = isUncalled && !isGiven && !isStatic(put.variable);
        const unknown = this.byUnknown(method, put.variable);
        const by = isOfClass ? givenByClass(holder.key, put.variable) : isOfNone ? unknown : undefined;
        all.get(put.variable)?.puts.push(by === undefined ? put : { ...put, list: asLists(under(put.list, [by])) });
      }
      // What a member of another file gives the list of an object of what its own callers say is not followed there:
      // the list holds something of that member that is not known (decision record 0261).
      for (const { sink, slots } of worked?.uses ?? []) {
        if (sink.k !== 'put' || counts(sink.variable) || !all.has(sink.variable)) continue;
        const [keys, ways = []] = slots;
        const given = ways.map((way) => conditionsOf(way).filter((one) => one.putBy === true || isPlace(one)));
        const held = all.get(sink.variable);
        if (held === undefined || given.length === 0 || given.some((one) => !one.some(({ putBy }) => putBy === true)))
          continue;
        if (keys !== undefined) held.open = true;
        else
          for (const one of given)
            held.puts.push({ variable: sink.variable, key: undefined, list: asLists(under([GIVEN_BY_PARAMS], one)) });
      }
      const uses = worked?.uses.filter(({ sink }) => sink.k === 'put' && counts(sink.variable)) ?? [];
      if (uses.length === 0 || method === undefined) continue;
      const callers = this.callersOf(method.name);
      queue.push(...callers);
      const isRun = ofTests || !callers.some((one) => this.isTest(one)) || this.callersIn(method).length > 0;
      const isCovered = isRun && this.covered(method);
      const asHeld: HeldLists = (one, of, _given, _at, other) =>
        of !== undefined && paramOfKey(of) !== undefined ? undefined : [heldList(one, of, other)];
      for (const { sink, name, slots } of uses) {
        if (sink.k !== 'put' || isCovered) continue;
        // What none of the calls that are known makes is put there by none (`asCalled`).
        const [keys, list = NOTHING] = slots.map((slot) =>
          slot === undefined
            ? undefined
            : usedAt(
                asCalled(slot, (param) => this.valuesGiven(method, param)),
                name.at,
                [],
                [],
                undefined,
                asHeld,
              ),
        );
        // What the calls say is told apart by them. What is left is of a call that is not known.
        const rest = isStatic(sink.variable) ? list : under(list, [this.byUnknown(method, sink.variable)]);
        for (const one of keys ?? [undefined])
          all.get(sink.variable)?.puts.push({ variable: sink.variable, key: one, list: rest });
      }
    }
    return all;
  }

  /**
   * Everything the code puts into the variables of the classes of a file that hold a text (decision record 0259): what
   * each is declared with, and what it is where a member of the file that gives it one ends, unless every call of that
   * member is one of the snapshot: then the callers go on with it. What a constructor or a method of another object makes
   * of it, its call says, in any file, and so does code of another file that gives it one by a dot. What a test gives a
   * class that is none is left out, since only a test runs with it.
   */
  private textsInto(unit: UnitInfo): ReadonlyMap<number, { readonly puts: Put[]; open: boolean }> {
    const all = new Map<number, { readonly puts: Put[]; open: boolean }>();
    const names = new Set<string>();
    for (const { id, member, text, objects } of this.heldVars.get(unit)?.values() ?? []) {
      if (text !== true) continue;
      const { modifiers = [], annotations = [] } = member.field ?? member.property ?? {};
      // Code outside the snapshot, a flow, a page or JSON can give it another text.
      const open =
        (objects !== true && this.isSetOnPage(member)) ||
        (objects === true && this.recordsOfClass(unit).open(member)) ||
        modifiers.includes('global') ||
        modifiers.includes('webservice') ||
        annotations.some((one) => one !== 'testvisible') ||
        (!Resolver.isStatic(member) && this.isOfJson(member.owner));
      all.set(id, { puts: [], open });
      if (modifiers.some((one) => one !== 'private' && ACCESS_MODIFIERS.has(one)))
        names.add(foldName(this.shortName(member)));
    }
    const queue = new Set([...this.membersOf(unit), ...[...names].flatMap((name) => this.giversOf(name))]);
    const asHeld: HeldLists = (one, of, _given, _at, other) =>
      of !== undefined && paramOfKey(of) !== undefined ? undefined : [heldList(one, of, other)];
    const ofTests = this.isOfTests(unit);
    // A set gives what is added to it while it is read.
    for (const key of queue) {
      if (!ofTests && this.isTest(key)) continue;
      const worked = this.work(key);
      if (worked === undefined) continue;
      const method = this.methods.get(key);
      const puts = worked.puts.filter((put) => all.has(put.variable));
      const uses = worked.uses.filter(({ sink }) => sink.k === 'put' && all.has(sink.variable));
      const isGiven = method !== undefined && [...this.givenIn(key)].some((held) => all.has(held.id));
      const callers = method === undefined || (!isGiven && uses.length === 0) ? [] : this.callersIn(method, ofTests);
      for (const one of callers) queue.add(one);
      const isCovered = method !== undefined && callers.length > 0 && this.covered(method);
      const open = (list: Texts): Texts =>
        method === undefined
          ? list
          : usedAt(
              asCalled(list, (param) => this.valuesGiven(method, param)),
              NOWHERE,
              [],
              [],
              undefined,
              asHeld,
            );
      // What code finds in a property that has a getter with code is what that gives back.
      const ofGetter = [...(this.heldVars.get(unit)?.values() ?? [])].find(
        ({ member }) => member.key === key && this.plainOf(member) === undefined,
      );
      if (ofGetter !== undefined && all.has(ofGetter.id)) {
        const gives = ofGetter.objects === true ? worked.objects : worked.gives;
        // What it makes of the text that the property holds is not known. Each object has the getter.
        const isOwn = (piece: Text[number]): boolean => piece.k === 'hole' && piece.variable === ofGetter.id;
        const made = gives?.map((text) =>
          text.length > 1 && text.some(isOwn)
            ? text.flatMap((piece) => (isOwn(piece) ? NOT_KNOWN.flat() : [piece]))
            : text,
        );
        const { member, id } = ofGetter;
        const ofEach = Resolver.isStatic(member) ? [] : [givenByClass(member.owner.key, id)];
        const list = made === undefined ? NOT_KNOWN : asLists(under(made, ofEach));
        all.get(id)?.puts.push({ variable: id, key: undefined, list });
      }
      for (const put of puts) {
        if (put.own === true && isCovered) continue;
        // What no method gives its object, an initialiser gives each.
        const owner = this.heldById[put.variable]?.member.owner.key ?? '';
        const by = method === undefined ? givenByClass(owner, put.variable) : this.byUnknown(method, put.variable);
        const list = put.own === true ? under(open(put.list), [by]) : put.list;
        all.get(put.variable)?.puts.push({ ...put, list });
      }
      if (isCovered) continue;
      for (const { sink, slots } of uses) {
        if (sink.k !== 'put') continue;
        all.get(sink.variable)?.puts.push({ variable: sink.variable, key: undefined, list: open(slots[1] ?? NOTHING) });
      }
    }
    return all;
  }

  /**
   * The condition that a call which is not known gives a variable of an object something in a method (`givenBy`), or none
   * where no code of the snapshot that is no test calls the method, and none outside it can (`outside`, `calledAs`).
   */
  private byUnknown(method: MethodInfo | undefined, variable: number): Condition {
    const isOfNone =
      method !== undefined &&
      this.callersIn(method).length === 0 &&
      !this.outside(method) &&
      !this.isOnPage(method) &&
      (method.name === '<init>' || this.calledAs(method) !== undefined);
    return givenBy(isOfNone ? BY_NO_CALL : '', variable);
  }

  /** Whether a member is of a test. */
  private isTest(key: ComponentKey): boolean {
    return this.members.get(key)?.part.attrs['test'] === true;
  }

  /** Whether a file is of a test class: then its tests are the code that fills its variables. */
  private isOfTests(unit: UnitInfo): boolean {
    return [...(this.heldVars.get(unit)?.values() ?? [])].some(({ member }) => this.isTest(member.key));
  }

  /** The members that call a method, as far as they are worked out: those that are no tests, or with `tests` all. */
  private callersIn(method: MethodInfo, tests = false): readonly ComponentKey[] {
    const { name, owner } = method;
    const named =
      name === '<init>'
        ? [...this.callersOf(`new ${foldName(this.nameOf(owner))}`), ...this.callersOf('<init>/this')]
        : this.callersOf(`${name}/${String(method.params.length)}`);
    return this.aside(() =>
      named.filter((key) => (tests || !this.isTest(key)) && this.work(key)?.calls.has(method) === true),
    );
  }

  /**
   * Where the code makes the object that an expression is, or which parameter of the member it is (`handedAs`), as it
   * stands or with methods called on it that give it back, where the member gives the parameter nothing else.
   */
  private whereIs(expr: Expr | undefined, object: ObjectReached | undefined): string | undefined {
    if (object?.made !== undefined || expr === undefined) return object?.made;
    const root = rootOfCalls(expr);
    const name = root.kind === 'name' ? foldName(root.name.text) : '';
    const local = name === '' ? undefined : this.lookup(name);
    const index = local === undefined ? undefined : this.context.params?.get(local);
    if (local?.type.k !== 'instance' || index === undefined || this.context.assigned.has(name)) return undefined;
    return this.givesItsObject(expr, local.type.cls) === 'always' ? handedAs(index) : undefined;
  }

  /** Notes which objects a call hands a method, for the parameters of a class of the snapshot. */
  private noteHanded(method: MethodInfo, args: readonly Expr[] | undefined, values: readonly Value[]): void {
    const { hands } = this.context;
    if (hands === undefined) return;
    const handed = hands.get(method) ?? new Map<number, Set<string | undefined>>();
    hands.set(method, handed);
    method.params.forEach((_, index) => {
      if (this.paramType(method, index).k !== 'instance') return;
      const value = values[index];
      const places = handed.get(index) ?? new Set();
      handed.set(index, places);
      if (value === undefined || !isNull(value.type)) places.add(this.whereIs(args?.[index], value?.object));
    });
  }

  /**
   * The places where the code makes the objects that calls give a parameter (decision record 0263), `undefined` where
   * one is not known, or a call that is not known here can run the method. Members can hand it on to each other.
   */
  private placesHanded(
    method: MethodInfo,
    index: number,
    asked: Set<string> = new Set<string>(),
  ): ReadonlySet<string> | undefined {
    const id = `${method.key} ${String(index)}`;
    if (asked.has(id)) return new Set();
    asked.add(id);
    if (!this.covered(method)) return undefined;
    const places = new Set<string>();
    for (const key of this.callersIn(method, this.isOfTests(method.owner.unit))) {
      const caller = this.methods.get(key);
      for (const place of this.aside(() => this.work(key))
        ?.hands.get(method)
        ?.get(index) ?? [undefined]) {
        if (place === undefined) return undefined;
        const param = paramHanded(place);
        if (param === undefined) {
          places.add(place);
          continue;
        }
        const more = caller === undefined ? undefined : this.placesHanded(caller, param, asked);
        if (more === undefined) return undefined;
        for (const one of more) places.add(one);
      }
    }
    return places;
  }

  /** The name of a class alone, without that of the class around it. */
  private nameOf(cls: ClassInfo): string {
    return nameOfKey(cls.key);
  }

  /** The members that are no tests and that give a variable of a name a value, by a dot or, of a class it is of, alone. */
  private giversOf(name: string): readonly ComponentKey[] {
    if (this.givers === undefined) {
      this.givers = new Map();
      for (const [key, member] of this.members) {
        const names = new Set<string>();
        for (const body of bodiesOf(member.part.syntax)) {
          eachExpr(body, (expr) => {
            const adds = expr.kind === 'call' && GIVES_A_LIST.has(foldName(expr.name.text));
            const to = expr.kind === 'assign' ? expr.left : adds ? heldOfExpr(expr.target) : undefined;
            if (to?.kind === 'name' || to?.kind === 'dot') names.add(foldName(to.name.text));
            for (const one of givenMore(givesMore(expr), this.secondNamesOf(member))) names.add(one.name);
          });
        }
        for (const one of names) this.givers.set(one, [...(this.givers.get(one) ?? []), key]);
      }
    }
    return this.givers.get(name) ?? [];
  }

  /** Notes what a call puts into the variables of classes that it is handed and that the method fills (`fill`). */
  private fillHeld(at: Name, run: ReadonlySet<MethodInfo>, values: readonly Value[], args: readonly Expr[]): void {
    args.forEach((arg, index) => {
      const held = values[index]?.held;
      if (held === undefined) return;
      if (held.objects === true) {
        this.fillRecords(held, at, run, values, args, index);
        return;
      }
      // No call changes the text that it is handed.
      if (held.text === true && held.entries !== true && held.adds !== true) return;
      this.context.filled.add(arg);
      if (this.context.puts === undefined) return;
      if (run.size === 0) this.putNotKnown(held, at);
      for (const one of run) {
        if (this.handling(one, index) === 'reads') continue;
        const worked = this.work(one.key);
        const left = this.looping.has(one.key) ? undefined : worked?.fills.get(index);
        const all = this.givenTo(one, values, args);
        for (const what of left === undefined ? [null] : [left.ended, left.stopped]) {
          if (what === undefined) continue;
          if (what === null) {
            this.putNotKnown(held, at);
            continue;
          }
          const made = (list: Texts, key?: string): Texts => this.leaves(list, key, at, [[]], { ...all, index });
          if ('list' in what) {
            this.put(held, undefined, made(what.list), at);
            continue;
          }
          for (const key of what.lists.keys()) {
            const ways = this.keyGiven(key, (param) => all.given[param]);
            const given = this.putInto(what, key, at, [[]], { ...all, index });
            if (ways === null) this.putNotKnown(held, at);
            else for (const way of ways) this.put(held, under([keyText(way.key)], way.under), given, at);
          }
        }
      }
    });
  }

  /** Notes what the methods that a call can run add to the list or the map of records of a class that it hands them. */
  private fillRecords(
    held: HeldVar,
    at: Name,
    run: ReadonlySet<MethodInfo>,
    values: readonly Value[],
    args: readonly Expr[],
    index: number,
  ): void {
    if (this.context.puts === undefined || held.adds !== true) return;
    for (const one of run) {
      if (this.handling(one, index) !== 'adds') continue;
      const added = this.looping.has(one.key) ? undefined : this.work(one.key)?.added.get(index);
      const { given, shown, stands } = this.givenTo(one, values, args, at.at);
      const texts = added === undefined ? undefined : usedAt(added, at.at, given, shown, stands, this.heldLists);
      this.put(held, undefined, this.putHere(held, texts), at);
    }
  }

  /** What methods make of a list of the member that each is handed. */
  private fillList(name: string, local: Local, at: Name, all: readonly Leaves[], alone: boolean): void {
    const { texts } = this.context;
    const before = texts.get(local);
    if (before === undefined) return;
    const made = all.map((one) =>
      'list' in one.what ? this.filledBy(name, local, one.what.list, undefined, at, before, one) : before,
    );
    const list = eitherText(alone ? made : [before, ...made]);
    if (isLong(list)) this.lose(local);
    else
      this.holdList(
        local,
        list.length === 0 ? before : list,
        !alone ||
          all.some(({ what, index }) => !('list' in what) || what.list.some((text) => startsAsGiven(text, index))),
      );
  }

  /**
   * What a method puts into the list of a key of a map it fills, as a call at `at` that gives it `all` makes it: without
   * the ways that leave the list as the call gives it, and with an empty list only where the call lets the method give
   * the key one. The list starts as `own`.
   */
  private putInto(
    { lists, made }: Extract<Leaves['what'], { lists: unknown }>,
    key: string,
    at: Name,
    own: Texts | null,
    all: Omit<Leaves, 'what'>,
  ): Texts {
    const changed = (lists.get(key) ?? []).filter((text) => text.length !== 1 || !startsAsGiven(text, all.index, key));
    const given = this.leaves(changed, key, at, own, all);
    if (given.every((text) => text.length > 0)) return given;
    const ways = this.leaves(made.get(key) ?? [], undefined, at, null, all);
    return ways.some((way) => canHold(conditionsOf(way))) ? given : given.filter((text) => text.length > 0);
  }

  /**
   * The keys under which a method can put a list into a map it is handed: not one that the map does not hold and under
   * which the method, as the call gives it its parameters, puts nothing.
   */
  private keysFilled(
    map: FollowedMap,
    ways: readonly KeyWay[] | null,
    at: Name,
    key: string,
    all: Leaves,
  ): readonly KeyWay[] | null {
    // A map that is a parameter can hold any key.
    if (ways === null || map.start !== undefined || !('lists' in all.what)) return ways;
    if (ways.every((way) => map.keys.has(way.key))) return ways;
    // A key that is a parameter can be any other one.
    if ([...map.keys.keys()].some((one) => paramOfKey(one) !== undefined)) return ways;
    if (map.keys.size > 0 && ways.some((way) => paramOfKey(way.key) !== undefined)) return ways;
    const given = this.putInto(all.what, key, at, null, all);
    return ways.filter(
      (way) => map.keys.has(way.key) || under(given, way.under).some((text) => canHold(conditionsOf(text))),
    );
  }

  /** What methods make of the lists of a map of the member that each is handed. */
  private fillMap(name: string, map: FollowedMap, at: Name, all: readonly Leaves[], alone: boolean): void {
    if (!isWhole(this.context.texts.get(map.whole))) return;
    const made = new Map<string, Texts[]>();
    const anew = new Set<string>();
    let stops = false;
    for (const one of all) {
      if (!('lists' in one.what)) continue;
      for (const [key, list] of one.what.lists) {
        const given = this.keyGiven(key, (param) => one.given[param]);
        const ways = this.keysIn(map, this.keysFilled(map, given, at, key, one));
        if (ways === null) {
          this.mapLost(map);
          return;
        }
        const starts = list.filter((text) => startsAsGiven(text, one.index, key));
        for (const way of ways) {
          this.madeKey(map, way.key, way.under);
          const before = this.listOfKey(map, way.key, true);
          const local = Resolver.listOf(map, way.key);
          const left = this.filledBy(name, local, list, key, at, before ?? null, one, way.under);
          const sure = alone && ways.length === 1 && way.under.length === 0 && left.length > 0;
          const kept = made.get(way.key) ?? (sure || before === undefined ? [] : [before]);
          stops ||= sure && !starts.some((text) => conditionsOf(text).length === 0);
          if (sure && starts.length === 0) anew.add(way.key);
          made.set(way.key, [...kept, left]);
        }
      }
    }
    // An exception can leave the method before it gives a key another list.
    if (stops) this.stopsHere();
    for (const [key, lists] of made) {
      const list = eitherText(lists);
      if (isLong(list)) {
        this.mapLost(map);
        return;
      }
      if (list.length > 0) this.holdList(Resolver.listOf(map, key), list, !anew.has(key));
    }
  }

  /**
   * What a call at `at` of a method that fills a list, `list`, makes of the one that a variable, or a key of the map
   * `name`, holds before it, `own`, under some conditions. In a loop, what the method makes by adding to the list is told
   * from what it gives in its place (`Rounds.grew`, decision record 0232).
   */
  private filledBy(
    name: string,
    local: Local,
    list: Texts,
    key: string | undefined,
    at: Name,
    own: Texts | null,
    all: Omit<Leaves, 'what'>,
    conditions: readonly Condition[] = [],
  ): Texts {
    const left = (of: Texts, before: Texts | null): Texts =>
      under(this.leaves(of, key, at, before, all), conditions).filter((text) => canHold(conditionsOf(text)));
    const loops = this.loopsOf(name, local);
    const adds = list.filter((text) => startsAsGiven(text, all.index, key));
    if (own !== null && loops.some((loop) => loop.later)) {
      const gives = list.filter((text) => !adds.includes(text));
      return eitherText([this.added(name, local, own, joined([OWN], left(adds, [[]]))), left(gives, own)]);
    }
    if (own !== null) for (const loop of loops) loop.of(local).rounds.grew(own, left(adds, own));
    return left(list, own);
  }

  /**
   * What a method leaves in a list, as a call at `at` that gives it `given` makes it. The list starts as `own`, what it
   * holds at the call. Where the method reads it to make an item, it is as the call gives it, which a loop around the
   * call can change.
   */
  private leaves(
    list: Texts,
    key: string | undefined,
    at: Name,
    own: Texts | null,
    { given, shown, stands, index }: Omit<Leaves, 'what'>,
  ): Texts {
    const start = given.length;
    const from = list.map((text): Text => {
      const [first, ...rest] = text;
      if (first?.k !== 'hole' || !startsAsGiven(text, index, key)) return text;
      return [{ ...first, param: start }, ...rest];
    });
    const all = [...given, () => own];
    const made = loosened(usedAt(from, at.at, all, shown, [...stands, true], this.heldLists));
    return this.context.quiet ? made : asCalled(made, (param) => this.valuesOfParam(param), this.ownHeld);
  }

  /**
   * Gives a variable a list, which `adds` to the one it held or not (`givenAnew`). One declared before a loop keeps what a
   * round gives it into the next (`assignText`).
   */
  private holdList(local: Local, list: Texts, adds: boolean): void {
    if (!adds) this.givenAnew(local);
    const from = this.context.loops?.[local.depth ?? 0];
    this.context.texts.set(local, from === undefined ? list : ofEveryRound(list, from));
  }

  /**
   * The texts a call gives a parameter. An empty text keeps a mark where the call gives it, an empty piece of
   * characters, so that a name the method makes of it is the caller's, as of any other text the call gives. What stands
   * at the call itself, `call`, stands at the argument (`movedTo`).
   */
  private static handed(texts: Texts, arg: Expr, call: Pos | undefined): Texts {
    const at = Resolver.placeOf(arg);
    if (at === undefined) return texts;
    const marked = texts.map((text): Text => (text.length === 0 ? [{ k: 'chars', text: '', at }] : text));
    return call === undefined ? marked : movedTo(marked, call, at);
  }

  /**
   * While a use is read again at a call: whether a part of a name that is not known stands at the call, where every
   * character and every part of the method that is called stands. The method says itself what it does not know.
   */
  private methodSays(at: Pos | undefined): boolean {
    const { replay } = this.context;
    return replay !== undefined && at !== undefined && samePlace(at, replay.at);
  }

  /**
   * While a use is read again at a call: whether the names a text holds are of the caller, where it holds characters
   * that the call gives, or `also`. The names of the method that is called stand at the call, and the method reports
   * them.
   */
  private own(text: Text, also = false, isName = true): void {
    const { replay, blocked } = this.context;
    if (replay !== undefined) replay.all = also || charsBeside(text, replay.at);
    // A name that holds a parameter and something else that is not known is not known whatever a call gives. What
    // stands at a call that reads a use again is of the method that is called, which says so itself.
    const place = blocked === undefined ? undefined : argBesideOther(text, replay?.at);
    // Of a whole text that is not read, what a variable of the object holds is still the calls' to read.
    if (place !== undefined && (isName || place.ofCalls !== true)) blocked?.add(placeKey(place));
  }

  /**
   * Whether nothing is said here of a text that is no name: the method that is called says it, or the text holds `null`
   * for a value and is known otherwise, which names nothing (decision record 0242).
   */
  private isUnsaid(one: { readonly unknown: Pos | undefined; readonly none?: true }): boolean {
    return one.none === true || this.methodSays(one.unknown);
  }

  /** A text of a query or a search, put together and read, where it can be read. */
  private parsedText(text: Text, kind: 'soql' | 'sosl'): ParsedText {
    const put = composed(text);
    const whole = text.every((piece) => piece.k === 'hole' || piece.none === true);
    if (whole) return { text, put, whole, read: undefined };
    const read = this.parsedAs(put, kind);
    const again = read === undefined ? withValues(put) : put;
    const readAgain = again === put ? undefined : this.parsedAs(again, kind);
    return readAgain === undefined ? { text, put, whole, read } : { text, put: again, whole, read: readAgain };
  }

  /** What the reader of a query or a search makes of a text that was put together. */
  private parsedAs({ source }: Composed, kind: 'soql' | 'sosl'): Query | Search | undefined {
    const { reader } = this;
    if (reader === undefined || isWithoutItsPart(source)) return undefined;
    // Of a text that stands for others, each call of the method reads the same ones again.
    const key = shortOf(`${kind} ${source}`);
    const known = this.parsed.get(key);
    if (known !== undefined || this.unparsed.has(key)) return known;
    const read = (one: string): Query | Search | undefined =>
      kind === 'soql' ? reader.parseQuery(one) : reader.parseSearch(one);
    const plain = withPlainAliases(source);
    const made = read(source) ?? (plain === source ? undefined : read(plain));
    if (made === undefined) {
      if (this.unparsed.size >= MOST_NO_QUERIES) this.unparsed.clear();
      this.unparsed.add(key);
      return undefined;
    }
    if (this.parsed.size >= MOST_PARSED || this.parsedChars + source.length > MOST_PARSED_CHARS) {
      this.parsed.clear();
      this.parsedChars = 0;
    }
    this.parsed.set(key, made);
    this.parsedChars += source.length;
    return made;
  }

  /** A text of a query that selects nothing, where it can be read with a field that is not known (`withAField`). */
  private withAField(one: ParsedText): ParsedText {
    const values = one.whole ? one.put : withValues(one.put);
    const put = withAField(values);
    const read = put.source === values.source ? undefined : this.parsedAs(put, 'soql');
    return read === undefined ? one : { ...one, put, read };
  }

  /**
   * The names of a text of a query or a search. `read` holds the places of the parts that are not known of each text
   * of the same value that was read, and is `undefined` where none was, and `objects` the objects that those name.
   */
  private readText(
    parsed: ParsedText,
    kind: 'soql' | 'sosl',
    binds: boolean,
    sink: Name,
    read: ReadonlySet<string> | undefined,
    objects: ReadonlySet<string>,
  ): Type {
    const { text, put, whole } = parsed;
    const records: Type = { k: 'record', object: undefined };
    const none: Type = kind === 'soql' ? { k: 'list', of: records } : { k: 'list', of: { k: 'list', of: records } };
    const first = text.find((piece) => piece.at !== undefined)?.at;
    // Read again at a call, a text that is not read as a query is the caller's where the call gives characters of
    // it. Of a query, everything is the caller's that the method does not say itself (decision record 0234).
    const { replay } = this.context;
    this.own(parsed.read === undefined ? text : [], false, false);
    if (replay !== undefined) {
      replay.unread = parsed.read === undefined;
      replay.ofCaller = replay.said?.more === true && Resolver.isObjectOfCaller(parsed, replay.at);
    }
    this.reading(text);
    // Of values that are `null` alone, no text is made that the code runs (decision record 0242).
    if (put.filled.length > 0 && whole && put.filled.every((one) => one.none)) return none;
    if (parsed.read === undefined) {
      // A text that is not read as a query: the object after `FROM`, where it is known, is read with what is not
      // known of it (decision record 0012). A text that the code can only put together where it holds no query,
      // such as `WHERE` without a condition, where it holds a query as each other text does, adds nothing: what is
      // not known of it is not known of a text that was read.
      const object = kind === 'soql' && !whole ? Resolver.objectAfterFrom(put) : undefined;
      // What stands for the texts that are left out is in no text that is read (decision record 0233).
      const isCovered = (one: Composed['filled'][number]): boolean =>
        one.none || (!one.others && one.at !== undefined && read?.has(placeKey(one.at)) === true);
      const covered = !whole && read !== undefined && put.filled.every(isCovered);
      // What is said stands at the first part that is not known, but not at the object, where a reference of another text
      // can stand, and at a parameter only where nothing else is not known and the calls do not say what they give
      // (decision record 0234).
      const open = put.filled.filter((one) => !isCovered(one) && one.at !== undefined && !this.methodSays(one.at));
      const left = open.find((one) => !one.given) ?? open.find((one) => one.at !== undefined && !this.silent(one.at));
      // A text that the method could not read either, whatever a call gives it: the method says so (`Said`).
      // A name that the call gives is the caller's to lose, and so is a part of it that is not known there.
      const isOfMethod =
        replay?.said?.what.has(NOT_READ) === true &&
        open.length === 0 &&
        namesIn(put).every(({ at }) => at === undefined || samePlace(at, replay.at));
      if (!covered) this.noteNotRead(put);
      if (object !== undefined) {
        // Of an object that a text which was read names, a text of which nothing more is not known adds nothing.
        const isNamed = isOfMethod
          ? samePlace(object.at, replay.at)
          : covered && left === undefined && objects.has(foldName(object.name));
        if (!isNamed) this.possible(left?.at ?? object.at, 'reads', object.name, left !== undefined);
        // The names in it are lost, and where the whole text is known, or no place of what is not known of it, nothing
        // else says so (decision records 0255 and 0266). What the calls give is theirs to say. What a text holds that no
        // other text of the value does is said by `namesNotRead`.
        const isOpen = put.filled.some((one) => !one.none && one.at !== undefined);
        const isLost =
          !isOpen || (left !== undefined && namesIn(put).some(({ word }) => word !== foldName(object.name)));
        if (read === undefined && isLost && !isOfMethod)
          this.textNotRead(
            left?.at ?? first,
            sink,
            kind,
            put.filled.some((one) => !one.none),
          );
        // The records are of that object, whatever else the text holds (decision record 0257).
        if (this.schema.isObject(object.name))
          return { k: 'list', of: { k: 'record', object: object.name, ofText: true } };
      } else if (whole) this.nameNotKnown(first, sink, kind === 'soql' ? 'query' : 'search');
      else if (!covered && !isOfMethod) {
        const part = put.filled.find((one) => !one.none);
        this.textNotRead(left?.at ?? part?.at ?? first, sink, kind, part !== undefined);
      }
      return none;
    }
    const { read: query } = parsed;
    // Each name stands where its first character stands in the code. A name for a part that is not known stands
    // where that part enters the text.
    const holes = put.filled.map((one) => (one.named ? { ...(one.at ?? sink.at) } : undefined));
    // A name that a part that is not known stands in, as `ns + '__Field__c'`, stands for that part.
    const out: Pos = { ...sink.at };
    const place = (at: Pos, length: number): Pos => {
      const offset = at.column - 1;
      // A name of a part that the code left out of the text is none of it (decision record 0255), nor is one of
      // another object (decision record 0259).
      if (isLeftOut(put, offset, length) || parsed.ofOthers?.has(offset) === true) return out;
      const isIn = (index: number): boolean => {
        const one = put.filled[index];
        return one !== undefined && offset < one.end && offset + length > one.start;
      };
      // Where a name holds a parameter and something else that is not known, no call gives the whole name.
      const parts = holes.flatMap((one, index) => (one !== undefined && isIn(index) ? [index] : []));
      const hole = parts.find((index) => put.filled[index]?.given !== true) ?? parts[0] ?? -1;
      // A name of which the call gives a part is the caller's, and stands where that part does.
      const given =
        replay === undefined
          ? undefined
          : put.places.slice(offset, offset + length).find((one) => one !== undefined && !samePlace(one, replay.at));
      return holes[hole] ?? given ?? put.places[offset] ?? sink.at;
    };
    const outer = {
      ...{ holes: this.holes, nones: this.nones, met: this.met },
      ...{ binds: this.textBinds, mark: this.modeMark, part: this.objectPart },
    };
    this.modeMark = query.mode === undefined ? undefined : put.marks.get(query.mode.at.column - 1);
    this.holes = new Set([out, ...holes.filter((one) => one !== undefined)]);
    this.nones = new Set([
      out,
      ...holes.flatMap((one, index) => (put.filled[index]?.none === true ? (one ?? []) : [])),
    ]);
    this.met = new Set();
    this.textBinds = binds;
    try {
      const moved = relocated(query, place) as Query | Search;
      const from = kind === 'soql' ? (moved as Query).from : [];
      const [object, ...more] = from;
      // Of an object whose name holds `null`, the query fails: nothing of it is read (decision record 0242).
      if (object !== undefined && this.nones.has(object.at)) return none;
      const written = kind === 'soql' ? (query as Query).from[0] : undefined;
      this.objectPart =
        object !== undefined && written !== undefined && this.holes.has(object.at)
          ? { at: object.at, text: partsBetween(text, put, written.at.column - 1, written.text.length) }
          : undefined;
      // The conditions of a query in a text say nothing of the records (decision record 0223): the text is one of
      // those the code can build, and not always every one, since what two rounds of a loop add stands in no text
      // together (decision record 0232), a part that is not known can hold a condition, or `OR` with one, and the text is
      // put on one line to be read.
      // How it runs is not known where a part that is not known follows `WITH`.
      const mode = isFilled(put, query.mode) ? undefined : moved.mode;
      const asked = { ...moved, mode, ...(kind === 'soql' ? { conditions: [], bound: [] } : {}) };
      const type = this.naming('text', () =>
        kind === 'soql' ? this.soql(asked as Query) : this.sosl(asked as Search),
      );
      // A part that is not known and that no name of the text stands for can name fields of the object.
      const known = object !== undefined && more.length === 0 && !this.holes.has(object.at) ? object.text : undefined;
      // Of an object that the calls of the member say, they say that themselves (`Piece.ofCalls`).
      const isOfCalls = object?.at.ofCalls === true && this.silent(object.at);
      for (const at of holes) {
        if (at === undefined || this.met.has(at)) continue;
        if (known !== undefined) this.possible(at, 'reads', known);
        else if (!isOfCalls) this.nameNotKnown(at, sink, 'field');
      }
      return type;
    } finally {
      this.holes = outer.holes;
      this.objectPart = outer.part;
      this.nones = outer.nones;
      this.met = outer.met;
      this.textBinds = outer.binds;
      this.modeMark = outer.mark;
    }
  }

  /**
   * The warning that a text the code shows, or a part of it, is not read as a query or a search: Salesforce would
   * refuse it as it is written, or the reader does not know it.
   */
  private textNotRead(at: Pos | undefined, sink: Name, kind: 'soql' | 'sosl', partly: boolean): void {
    const what = kind === 'soql' ? 'query' : 'search';
    const message = partly
      ? `the text of the ${what} is known only in part here, and it could not be read as a ${what} as far as it is known, so what it reads was not followed.`
      : `the text of the ${what} could not be read as a ${what}, so what it reads was not followed.`;
    this.naming('text', () =>
      this.warn({ text: '', at: at ?? sink.at }, 'PATH_NOT_FOLLOWED', message, {
        notFollowed: [],
        origin: 'parser:apex',
      }),
    );
  }

  /**
   * The object after `FROM` in the characters of a text that is not read as a query, at its place: the `FROM` outside
   * brackets, and not that of a subquery.
   */
  private static objectAfterFrom(put: Composed): { name: string; at: Pos } | undefined {
    for (const match of put.source.matchAll(/\bfrom\s+([A-Za-z][A-Za-z0-9_]*)/gi)) {
      const before = put.source.slice(0, match.index);
      if (before.split('(').length !== before.split(')').length) continue;
      const start = match.index + match[0].length - (match[1]?.length ?? 0);
      const length = match[1]?.length ?? 0;
      const filled = put.filled.some((one) => start < one.end && start + length > one.start);
      const at = put.places[start];
      if (!filled && !isLeftOut(put, start, length) && at !== undefined && match[1] !== undefined)
        return { name: match[1], at };
    }
    return undefined;
  }

  /**
   * Whether a text of a method, read again at a call at `at`, has a part that the method does not know there, and names
   * an object of which the call gives characters. The method says what it knows of the part, but not beside that object.
   * An object that is itself not known here is not one: a call of the caller can give it.
   */
  private static isObjectOfCaller({ text, put, read }: ParsedText, at: Pos): boolean {
    if (!text.some((piece) => piece.k === 'hole' && piece.at !== undefined && samePlace(piece.at, at))) return false;
    const isOfCaller = (start: number, { length }: string): boolean =>
      !put.filled.some((one) => start < one.end && start + length > one.start) &&
      put.places.slice(start, start + length).some((one) => one !== undefined && !samePlace(one, at));
    if (read !== undefined && 'returning' in read) {
      return read.returning.some(({ object }) => isOfCaller(object.at.column - 1, object.text));
    }
    return [...put.source.matchAll(/\bfrom\s+(\S+)/gi)].some(
      ({ index, 0: all, 1: name = '' }) =>
        !isOfCaller(index, 'from') && isOfCaller(index + all.length - name.length, name),
    );
  }

  /** Whether a name of a text that is read stands for a part of it that is not known. It is met then. */
  private isHole(name: Name): boolean {
    if (this.holes.size === 0 || !this.holes.has(name.at)) return false;
    this.met.add(name.at);
    return true;
  }

  // -------------------------------------------------------------- queries and searches

  /** Runs `run` with the fields and variables it names named as `via`. */
  private naming<T>(via: 'soql' | 'sosl' | 'text', run: () => T): T {
    const outer = this.named;
    this.named = via;
    try {
      return run();
    } finally {
      this.named = outer;
    }
  }

  /**
   * A query reads the object after `FROM`, also one nothing knows of, since what stands there is always an object.
   * Gives the type of what it gives: a list of records of its object, a list of `AggregateResult`, or a number.
   */
  private soql(query: Query): Type {
    const [from, ...more] = query.from;
    // What a query in brackets with an aggregate function, or that groups its rows, reads holds the place of its
    // object (decision record 0201). A query of a text is not marked: the texts it can be are not one query.
    const aggregate =
      from !== undefined && more.length === 0 && query.gives === 'aggregates' && this.named === 'soql'
        ? `${String(from.at.line)}:${String(from.at.column)}`
        : undefined;
    const read = (): Type => this.ofQuery(aggregate, () => this.soqlOf(query));
    // A query in the filter of another is of its statement.
    if (this.statement !== undefined) return read();
    const object = from !== undefined && more.length === 0 && !this.holes.has(from.at) ? from.text : undefined;
    const mode =
      this.withMode(query.mode) ??
      this.givenMode ??
      (from === undefined ? undefined : this.checkedMode(object, from.at));
    return this.running(mode, read);
  }

  /** Reads what a query names with the place of the object of the query of aggregates it is of, or of none. */
  private ofQuery<T>(aggregate: string | undefined, run: () => T): T {
    const outer = this.aggregateQuery;
    this.aggregateQuery = aggregate;
    try {
      return run();
    } finally {
      this.aggregateQuery = outer;
    }
  }

  /**
   * The mode the word after `WITH` of a query gives. Read again at a call, a word the method that is called writes
   * stands at the call, and is marked where the method writes it.
   */
  private withMode(word: Name | undefined): StatementMode | undefined {
    const named = word === undefined || this.holes.has(word.at) ? undefined : this.modeNamed(word);
    const { modeMark } = this;
    return named === undefined || modeMark === undefined ? named : { ...named, mark: modeMark.at, file: modeMark.file };
  }

  private soqlOf(query: Query): Type {
    const [from, ...more] = query.from;
    if (from !== undefined && this.isHole(from)) {
      // `'SELECT Name FROM ' + objectName`: the names of the query are of an object nothing says.
      this.warn(
        from,
        'PATH_NOT_FOLLOWED',
        'the object of the query is a text that is not known here, so the query was not followed.',
        { notFollowed: this.namesOfQuery(query), endsAt: 'object', origin: 'parser:apex' },
      );
      this.queried(query, undefined);
      if (query.gives === 'count') return OTHER;
      if (query.gives === 'aggregates') return { k: 'list', of: ROW_OF_AGGREGATES };
      // The records are of the object that a part of the text names, which a call can give (decision record 0257).
      const part = this.objectPart;
      const named = part !== undefined && samePlace(part.at, from.at) ? { named: [part.text] } : {};
      return { k: 'list', of: { k: 'record', object: undefined, ...named } };
    }
    const object = more.length === 0 ? from : undefined;
    if (object !== undefined) this.add(object, 'reads', this.schema.object(object.text), this.named);
    this.queried(query, object?.text);
    if (query.gives === 'count') return OTHER;
    if (query.gives === 'aggregates') return { k: 'list', of: ROW_OF_AGGREGATES };
    if (object === undefined) return { k: 'list', of: { k: 'record', object: undefined } };
    // The records of a query of a text are of the object only the text names (issue 173). Those of a custom metadata
    // type are the records of the snapshot that can meet the conditions of the query (decision records 0223 and 0230).
    const bound =
      this.schema.recordNames(object.text).length === 0
        ? []
        : query.bound.map(({ field, holds, bind, by }) => ({
            ...{ field: field.text, holds, to: this.boundBy(bind, holds, by) },
            ...(by === undefined ? {} : { by }),
          }));
    const records: Type = this.schema.isObject(object.text)
      ? {
          k: 'record',
          object: object.text,
          ...(this.named === 'text' ? { ofText: true } : {}),
          ...this.chosen(object.text, query.conditions, bound),
        }
      : { k: 'named', name: object.text };
    return { k: 'list', of: records };
  }

  /**
   * What a query names beside its object, which is `object`: the fields of every clause, the subqueries of the
   * select list through child relationships, `TYPEOF`, the subqueries of the filter and the expressions it binds,
   * which are read as code. Of a subquery whose object is not known, only what it binds and its subqueries of the
   * filter are read: the warning about its child relationship stands for the rest.
   */
  private queried(query: Query, object: string | undefined): void {
    // What a query binds and its subqueries through child relationships are no names of a query of aggregates, and
    // a subquery of its filter is a query of its own.
    if (this.textBinds) {
      this.keepingText(() => {
        this.outsideStatement(() => {
          this.ofQuery(undefined, () => {
            for (const bind of query.binds) this.ev(bind);
          });
        });
      });
    }
    for (const nested of query.nested) this.soql(nested);
    if (object === undefined) {
      this.ofQuery(undefined, () => {
        for (const child of query.children) this.queried(child, undefined);
      });
      return;
    }
    const prefixes = [query.alias, foldName(object)];
    for (const path of query.fields) this.fieldPath(object, Resolver.unprefixed(path, prefixes));
    for (const every of query.everyField) this.everyField(object, every);
    this.ofQuery(undefined, () => {
      for (const child of query.children) this.childQuery(object, child, prefixes);
    });
    for (const typeOf of query.typeOfs) this.typeOf(object, typeOf, prefixes);
  }

  /**
   * A path without the alias of its object or the name of its object in front: `a.Name` of `FROM Account a`, and
   * `Contact.Account.Name` of `FROM Contact`.
   */
  private static unprefixed(path: FieldPath, prefixes: readonly (string | undefined)[]): FieldPath {
    const [first] = path;
    return path.length > 1 && first !== undefined && prefixes.includes(foldName(first.text)) ? path.slice(1) : path;
  }

  /** A path from a record of `object`, as `Account__r.Tier__c`: each name but the last is a relationship. */
  private fieldPath(object: string, path: FieldPath): Value {
    let value: Value = { type: { k: 'record', object } };
    for (const [index, name] of path.entries()) {
      // `'SELECT Account__r.' + field + ' FROM Invoice__c'`: a field of the object the path leads to. An ending alone,
      // as `__c` where `name + '__c'` has no name, is no name of a field either (decision record 0255).
      if (this.isHole(name) || name.text.startsWith('__')) {
        const { type } = value;
        if (type.k === 'record' && type.object !== undefined) this.possible(name.at, 'reads', type.object);
        else this.nameNotKnown(name.at, name, 'field');
        return VALUE;
      }
      value = this.dot(value, name, 'read', index < path.length - 1);
    }
    return value;
  }

  /** The names of paths of a text that was read, without the parts of it that are not known. */
  private namesOutside(paths: readonly FieldPath[]): string[] {
    return namesOf(paths.filter((path) => !path.some((name) => this.holes.has(name.at))));
  }

  /**
   * The names a query of an object that is not known holds beside its object: its fields, the child relationship of
   * each subquery of its select list with what the subquery names, and each `TYPEOF` with what it names.
   */
  private namesOfQuery(query: Query): string[] {
    const paths: FieldPath[] = [];
    const visit = (one: Query): void => {
      paths.push(...one.fields);
      for (const child of one.children) {
        paths.push(child.from.slice(-1));
        visit(child);
      }
      for (const typeOf of one.typeOfs) {
        paths.push(typeOf.relationship, ...typeOf.whens.flatMap((when) => when.fields), ...typeOf.otherwise);
      }
    };
    visit(query);
    return this.namesOutside(paths);
  }

  /**
   * A subquery of the select list, through a child relationship of `parent`: the relationship refers to the lookup
   * field of the child object that defines it, and the subquery reads that object. Of a relationship that nothing
   * defines the lookup field can have any name, so a warning stands for the subquery.
   */
  private childQuery(parent: string, child: Query, prefixes: readonly (string | undefined)[]): void {
    const from = Resolver.unprefixed(child.from, prefixes);
    const name = from.at(-1);
    if (from.some((one) => this.isHole(one)) && name !== undefined) {
      this.warn(
        name,
        'PATH_NOT_FOLLOWED',
        `the child relationship of a subquery of "${cut(parent, 80)}" is a text that is not known here, so the subquery was not followed.`,
        { notFollowed: this.namesOutside(child.fields), origin: 'parser:apex' },
      );
      this.meet(child);
      this.queried(child, undefined);
      return;
    }
    const found = name === undefined || from.length > 1 ? null : this.schema.child(parent, name.text);
    if (name !== undefined && found !== null) {
      this.add(name, 'references', found.field, this.named, { object: found.object });
      this.notDescribed(name, found.field, found.object);
      this.add(name, 'reads', this.schema.object(found.object), this.named);
      this.queried(child, found.object);
      return;
    }
    if (name !== undefined) {
      this.warn(
        name,
        'PATH_NOT_FOLLOWED',
        `it is not known which object the child relationship "${cut(name.text, 80)}" of "${cut(parent, 80)}" leads to, so the subquery through it was not followed.`,
        { relationship: name.text, notFollowed: this.namesOutside(child.fields), origin: 'parser:apex' },
      );
      // A part of a text that is not known in the subquery is a field of the child: the warning stands for it.
      this.meet(child);
    }
    this.queried(child, undefined);
  }

  /** Meets each part that is not known of a text among the fields of a query and of its subqueries. */
  private meet(query: Query): void {
    for (const name of query.fields.flat()) this.isHole(name);
    for (const child of query.children) this.meet(child);
  }

  /**
   * `FIELDS(ALL)`, `FIELDS(CUSTOM)` and `FIELDS(STANDARD)` read fields of `object` that the query does not name. Which
   * they are is not read, so a warning that bears on every answer stands for them.
   */
  private everyField(object: string, every: Name): void {
    this.warn(
      every,
      'PATH_NOT_FOLLOWED',
      `"FIELDS(${cut(every.text, 20)})" reads fields of "${cut(object, 80)}" that the query does not name, so they were not followed.`,
      { object, notFollowed: [], origin: 'parser:apex' },
    );
  }

  /**
   * `TYPEOF` of a relationship of `object` that leads to several objects: the relationship refers to its lookup
   * field, and each object after `WHEN` is read with its fields. The fields after `ELSE` are of the other objects
   * the relationship leads to, which are not known, unless it leads to one object that no `WHEN` names. Where a
   * `WHEN` names the one object the analysis knows, the code says that the relationship leads to others too.
   */
  private typeOf(object: string, typeOf: TypeOf, prefixes: readonly (string | undefined)[]): void {
    // A part of a text that is not known stands for the relationship or an object: what is not known of the query
    // names fields of its object.
    const named = [...typeOf.relationship, ...typeOf.whens.map((when) => when.object)];
    if (this.holes.size > 0 && named.some((name) => this.holes.has(name.at))) return;
    const path = Resolver.unprefixed(typeOf.relationship, prefixes);
    let value: Value = { type: { k: 'record', object } };
    for (const name of path) value = this.dot(value, name, 'read', true);
    for (const when of typeOf.whens) {
      this.add(when.object, 'reads', this.schema.object(when.object.text), this.named);
      for (const field of when.fields) this.fieldPath(when.object.text, field);
    }
    const { type } = value;
    const one = type.k === 'record' ? type.object : undefined;
    if (one !== undefined && !typeOf.whens.some((when) => foldName(when.object.text) === foldName(one))) {
      for (const field of typeOf.otherwise) this.fieldPath(one, field);
      return;
    }
    const relationship = path.at(-1);
    const names = this.namesOutside(typeOf.otherwise);
    if (relationship === undefined || names.length === 0) return;
    this.warn(
      relationship,
      'PATH_NOT_FOLLOWED',
      `the fields after ELSE are of the objects that "${cut(relationship.text, 80)}" of "${cut(object, 80)}" leads to beside those after WHEN, which are not known, so "${cut(names.join(', '), 200)}" was not followed.`,
      { relationship: relationship.text, notFollowed: names, endsAt: 'field', origin: 'parser:apex' },
    );
  }

  /** A search reads each object it returns, with its fields. Gives lists of records of objects not known here. */
  private sosl(search: Search): Type {
    if (this.textBinds) {
      this.keepingText(() => {
        this.outsideStatement(() => {
          for (const bind of search.binds) this.ev(bind);
        });
      });
    }
    // What the search reads of each object runs as its `WITH` says, as the call it is given to says, or after a check
    // of that object.
    const written = this.withMode(search.mode);
    for (const { object, fields } of search.returning) {
      const mode =
        written ?? this.givenMode ?? this.checkedMode(this.holes.has(object.at) ? undefined : object.text, object.at);
      this.running(mode, () => {
        if (this.isHole(object)) {
          this.warn(
            object,
            'PATH_NOT_FOLLOWED',
            'an object the search returns is a text that is not known here, so what it reads of it was not followed.',
            { notFollowed: this.namesOutside(fields), endsAt: 'object', origin: 'parser:apex' },
          );
          for (const name of fields.flat()) this.isHole(name);
          return;
        }
        this.add(object, 'reads', this.schema.object(object.text), this.named);
        for (const path of fields) this.fieldPath(object.text, Resolver.unprefixed(path, [foldName(object.text)]));
      });
    }
    return { k: 'list', of: { k: 'list', of: { k: 'record', object: undefined } } };
  }
}

/**
 * The names of paths that were not followed, each once and at most `MOST_NAMES_SHOWN` of them, without `Id`, which
 * gives no reference where its object is known (decision record 0082).
 */
function namesOf(paths: readonly FieldPath[]): string[] {
  const names = new Map<string, string>();
  for (const name of paths.flat()) {
    const folded = foldName(name.text);
    if (folded !== 'id' && !names.has(folded)) names.set(folded, name.text);
  }
  return [...names.values()].slice(0, MOST_NAMES_SHOWN);
}

/** The name of the last part of a key: `Result` of `ApexClass:invoicebatch#inner:result`, folded. */
function nameOfKey(key: ComponentKey): string {
  const hash = key.indexOf('#');
  if (hash === -1) return key.slice(key.indexOf(':') + 1);
  const last =
    key
      .slice(hash + 1)
      .split('/')
      .at(-1) ?? '';
  return last.slice(last.indexOf(':') + 1);
}

const typeText = (type: TypeRef): string =>
  `${foldName(type.name.replace(/\s+/g, ''))}${type.args.length > 0 ? `<${type.args.map(typeText).join(',')}>` : ''}${'[]'.repeat(type.array)}`;

/** `Schema.getGlobalDescribe()`, also cast, copied, as a way of a choice or on a side of `??`. */
function isGlobalDescribe(expr: Expr | undefined): boolean {
  if (expr === undefined) return false;
  if (expr.kind === 'cast') return isGlobalDescribe(expr.expr);
  if (expr.kind === 'ternary') return isGlobalDescribe(expr.then) || isGlobalDescribe(expr.else);
  if (expr.kind === 'binary' && expr.op === '??') return isGlobalDescribe(expr.left) || isGlobalDescribe(expr.right);
  if (expr.kind !== 'call' || expr.args.length !== 0) return false;
  const method = foldName(expr.name.text);
  // A copy names the same objects (decision record 0240).
  if (method === 'clone' || method === 'deepclone') return isGlobalDescribe(expr.target);
  return method === 'getglobaldescribe' && expr.target?.kind === 'name' && foldName(expr.target.name.text) === 'schema';
}

/** The types of the parameters of a member, by folded name. */
const paramTypes = (syntax: ApexPart['syntax']): ReadonlyMap<string, TypeRef> =>
  new Map(syntax.kind === 'method' ? syntax.member.params.map((one) => [foldName(one.name.text), one.type]) : []);

/** What a method of a text is given: a text or a whole number each, `undefined` where the code does not show one of them. */
function argumentsKnown(values: readonly Value[]): readonly (string | number)[] | undefined {
  const args = values.map(({ type, texts }) => {
    const [only, more] = texts ?? [];
    const text = only === undefined || more !== undefined ? undefined : known(only);
    const isNumber = type.k === 'prim' && type.name === 'integer';
    return text !== undefined && isNumber ? (/^\d+$/.test(text) ? Number(text) : undefined) : text;
  });
  return args.includes(undefined) ? undefined : (args as readonly (string | number)[]);
}

/** Whether two readings of a member found the same texts for each of its variables. */
const sameTexts = (a: ReadonlyMap<string, Texts>, b: ReadonlyMap<string, Texts>): boolean =>
  a.size === b.size && [...a].every(([key, texts]) => JSON.stringify(b.get(key)) === JSON.stringify(texts));

/**
 * The name of the list, the set or the map that an expression is, or that it takes something from: `lists` of
 * `lists.get(key)`, `lists[0]` and `lists` (decision record 0257).
 */
function rootOf(expr: Expr | undefined): string | undefined {
  if (expr?.kind === 'name') return foldName(expr.name.text);
  if (expr?.kind === 'cast') return rootOf(expr.expr);
  if (expr?.kind === 'index') return rootOf(expr.target);
  return expr?.kind === 'call' && ['get', 'values'].includes(foldName(expr.name.text))
    ? rootOf(expr.target)
    : undefined;
}

/**
 * Whether an expression that starts with a variable of the type `type` (`rootOf`) is a list or a map: `lists[0]` of a list
 * of lists, and not `records[0]` of a list of records, whose `put` sets a field.
 */
function takesItems(type: Type, expr: Expr): boolean {
  const at = (one: Expr): Type | undefined => {
    if (one.kind === 'name') return type;
    if (one.kind === 'cast') return at(one.expr);
    const of = one.kind === 'index' || one.kind === 'call' ? one.target : undefined;
    const from = of === undefined ? undefined : at(of);
    if (one.kind === 'call' && foldName(one.name.text) === 'values')
      return from?.k === 'map' ? { k: 'list', of: from.value } : undefined;
    return from?.k === 'list' ? from.of : from?.k === 'map' ? from.value : undefined;
  };
  const found = at(expr);
  return found?.k === 'list' || found?.k === 'map';
}

/**
 * The code of a member in which each statement that calls a method on one of two expressions, as
 * `(isRed ? reds : others).add(name)` does, is the `if` that says the same (decision record 0259): each way is followed
 * under its condition, and what the call gives a list goes into that list.
 */
function withEachWay(syntax: ApexPart['syntax']): ApexPart['syntax'] {
  const by = new Map<unknown, unknown>();
  for (const body of bodiesOf(syntax)) {
    eachStmt(body, (stmt) => {
      if (stmt.kind !== 'expr' || stmt.expr.kind !== 'call' || stmt.expr.target?.kind !== 'ternary') return;
      const { expr } = stmt;
      const { cond, then, else: other } = stmt.expr.target;
      const on = (target: Expr): Stmt => ({ kind: 'expr', expr: { ...expr, target } });
      by.set(stmt, { kind: 'if', cond, then: on(then), else: on(other) } satisfies Stmt);
    });
  }
  return by.size === 0 ? syntax : replaced(syntax, by);
}

/** The code of a member: the body of a trigger, a method or an initialiser, the accessors of a property, a value. */
function bodiesOf(syntax: ApexPart['syntax']): readonly (Stmt | Expr | undefined)[] {
  switch (syntax.kind) {
    case 'trigger':
      return syntax.trigger.body;
    case 'method':
      return [syntax.member.body];
    case 'property':
      return syntax.member.accessors;
    case 'var':
      return [syntax.declarator.init];
    case 'init':
      return syntax.bodies;
    case 'type':
      return [];
  }
}

/**
 * The text that the code writes in an expression: of a literal its characters, and of `+` those of both sides, where a
 * value that is no literal is a word. Nothing where the expression holds no literal of its own.
 */
function writtenText(expr: Expr): string {
  if (expr.kind === 'string') return known(literalText(expr.at, expr.raw)) ?? '';
  if (expr.kind !== 'binary' || expr.op.trim() !== '+') return '';
  const side = (one: Expr): string => {
    const text = writtenText(one);
    return text === '' && one.kind !== 'string' ? ANY_WORD : text;
  };
  return side(expr.left) + side(expr.right);
}

/**
 * The aliases that a text of a query gives what the functions make that a query of records takes in its list, each with
 * the object that the text names after them, or none where it does not.
 */
const aliasesIn = (text: string): { readonly alias: string; readonly object: string | undefined }[] =>
  [...text.matchAll(/\b(?:toLabel|format|convertCurrency)\s*\([\w\0.\s(]*\)[)\s]*([a-z\0][\w\0]*)/gi)].flatMap(
    (match) => {
      const { 0: all, 1: alias = '', index } = match;
      // Of an alias that the code does not write at all nothing is known: it could be any name.
      if (/^(?:from|\0+)$/i.test(alias)) return [];
      const [, object] = /\bfrom\s+([\w\0]+)/i.exec(outsideBrackets(text.slice(index + all.length))) ?? [];
      return [{ alias, object: object?.includes(ANY_WORD) === true ? undefined : object }];
    },
  );
/** What `writtenText` writes for a value that is no literal: a character that no text of a query holds. */
const ANY_WORD = '\0';

/**
 * A text of a query where no alias is a path. Code that gives `name + 'Label'` for an alias only to some of its names
 * is read as one that gives each name one, also `Tile__r.Brim__c`, of which Apex would not make a query (decision
 * record 0264). Each character keeps its place.
 */
const withPlainAliases = (source: string): string =>
  source.replace(/\)\s*[A-Za-z]\w*(?:\.\w+)+/g, (found) => found.replaceAll('.', '_'));

/** The names of custom fields that are texts of the code, each once, whatever its letters. */
function literalsIn(bodies: readonly (Stmt | Expr | undefined)[]): string[] {
  const all = new Map<string, string>();
  for (const body of bodies) {
    eachExprAndBind(body, (expr) => {
      const text = expr.kind === 'string' ? known(literalText(expr.at, expr.raw)) : undefined;
      if (text !== undefined && /^\w+__c$/i.test(text) && !all.has(foldName(text))) all.set(foldName(text), text);
    });
  }
  return [...all.values()];
}

/** Whether a name is one that the code writes so, where each value that is no literal can be any part of a name. */
function isWrittenAs(name: string, written: string): boolean {
  if (!written.includes(ANY_WORD)) return name === written;
  const parts = written.split(ANY_WORD);
  const first = parts[0] ?? '';
  const last = parts.at(-1) ?? '';
  return name.length >= first.length + last.length && name.startsWith(first) && name.endsWith(last);
}

/**
 * Builds the resolver of the members of the classes and triggers of a snapshot. `types` knows every class of the
 * snapshot by name, also one whose code is not read.
 */
export function buildApexResolver(
  units: readonly ApexUnitInput[],
  schema: ApexSchema,
  types: ApexTypes,
  options: ResolverOptions = {},
): ApexResolver {
  return new Resolver(units, schema, types, options);
}

/** The name of a class, folded, without its namespace and the classes around it. */
export const lastNameOf = (name: string): string => foldName(/(?:^|__|[.:#/])((?:(?!__)\w)+)$/.exec(name)?.[1] ?? name);

/** What the first of the calls in a row is made on, as `new Query()` in `new Query().from('Case').build()`. */
const rootOfCalls = (expr: Expr, isMade: (expr: Expr) => boolean = () => false): Expr => {
  let at = expr;
  while (at.kind === 'call' && at.target !== undefined && !isMade(at)) at = at.target;
  return at;
};

/** What names an object that a member is handed, by the place of the parameter, among the places of others. */
const handedAs = (index: number): string => `parameter ${String(index)}`;

/** The place of the parameter that `handedAs` names, and `undefined` for a place where the code makes an object. */
const paramHanded = (place: string): number | undefined =>
  /^parameter \d+$/.test(place) ? Number(place.slice(place.indexOf(' ') + 1)) : undefined;

/** A place as a key of a set. */
const placeKey = (at: Pos): string =>
  `${String(at.line)}:${String(at.column)}${at.ofCalls === true ? ' of calls' : ''}`;

const isPos = (value: unknown): value is Pos =>
  typeof value === 'object' &&
  value !== null &&
  typeof (value as { line?: unknown }).line === 'number' &&
  typeof (value as { column?: unknown }).column === 'number';

/**
 * A query or a search that was read from a text, with each place of it moved to where it stands in the code. The
 * place of a name is moved with the number of its characters.
 */
function relocated(node: unknown, place: (at: Pos, length: number) => Pos): unknown {
  if (Array.isArray(node)) return node.map((one: unknown) => relocated(one, place));
  if (typeof node !== 'object' || node === null) return node;
  const { text } = node as { text?: unknown };
  const length = typeof text === 'string' ? Math.max(text.length, 1) : 1;
  const moved: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(node)) {
    moved[key] = key === 'at' && isPos(value) ? place(value, length) : relocated(value, place);
  }
  return moved;
}
