/**
 * What an email template says (decision record 0077): the names in its merge fields, the objects it is written
 * for, its letterhead and the documents it attaches. The merge fields stand in its subject, in the text version of
 * its body that the file of its metadata holds, and in its body. Salesforce keeps the body in a file of its own,
 * `Name.email`, which is no XML, beside `Name.email-meta.xml`.
 *
 * A template writes its merge fields in the way of its kind, and its first name means what that kind says:
 *
 * - A classic template, of the type `text`, `html` or `custom`, writes `{!Contact.FirstName}`. The first name is
 *   an object, and the names after it are a field of it. `User` is the user who sends the email, and so is
 *   `Sending_User`, `Receiving_User` the user who gets it, and `Organization` the org. `ApprovalRequest` is the
 *   request of an approval, which is no record. `{!Contact.Link}` is the link to the record, and no field. A
 *   lookup field of Salesforce is named by its relationship, `{!Case.Owner}`, and the owner's name, address and
 *   the like as fields of the record: `{!Case.OwnerEmail}` is of the field `OwnerId`.
 * - A Lightning template (`uiType` `SFX`, or `SFX_Sample` for one that Salesforce provides) writes
 *   `{{{Recipient.FirstName}}}`, with two braces `{{Recipient.FirstName}}`, and one made before Winter '19
 *   `{!Recipient.FirstName}`. `Recipient` is a contact, a lead or a user, and nothing says which: a field alone
 *   after it is the field of each of the three that a file or a description defines, at `possible`, and is not
 *   followed where none does, nor is a path through a relationship of it (decision record 0167). `Sender` is a user
 *   and `Organization` the org. The object `relatedEntityType` names is an object. Any other first name is one
 *   where the snapshot knows an object of that name, since most templates of a large org name no related record
 *   and write `{{{Case.Subject}}}` all the same: the model says it once every file was read (`ifObject`), and a
 *   name it knows no object of is not read, with a warning. No other form of a classic template is taken over:
 *   not `Sending_User` and the like, and not `OwnerEmail` or a lookup field named by its relationship (decision
 *   record 0229).
 * - A Visualforce template (type `visualforce`) writes `{!relatedTo.Name}` and `{!recipient.Name}`. The objects
 *   are the attributes `relatedToType` and `recipientType` of its markup. Where one is missing, nothing says
 *   which object the record is of. `{!relatedTo.Lines__r}` is a child relationship of the record. A tag
 *   `<c:Name>` of its markup refers to the Visualforce component of that name (decision record 0163).
 *
 * A merge field of the form `{!...}` that holds more than a name, such as `{!IF(ISBLANK(Case.Reason), ...)}`, is
 * read as a formula whose names start as the merge fields do. A first name that starts with `$` and that the kind
 * does not know is read as a global variable, as in a flow. Any other first name that a Visualforce template does
 * not know is not read, and a warning says so.
 *
 * The body of a template of any kind names an asset file by its address, `/file-asset/Name` or, for everyone,
 * `/file-asset-public/Name`, where the name ends with the address, or by its name where a retrieve wrote
 * `{[devName:Name]}` in the place of the address (decision record 0229).
 *
 * Only the reading is done here. The names are resolved against the model of all objects, which exists only
 * once every file was read (`raw-references.ts`).
 */
import { foldName } from '../core/keys.ts';
import { cut } from './analysed.ts';
import type { MergeStart } from './formula-names.ts';
import { readMarkup } from './markup.ts';
import type { MergeForm } from './merge-fields.ts';
import { standardLookupField } from './model.ts';
import { readMergeFields, type MergeFieldsReading, type StartOf } from './names-in-text.ts';
import { Reader, type ElementReading } from './objects.ts';
import { LONGEST_TEXT_SHOWN, type RawReference, type Unread } from './raw-references.ts';
import { placesIn, placesInText, textOf, valueOf, type NameAt } from './values.ts';
import { childOf, childrenOf, type TextDocument, type XmlDocument } from './xml.ts';

/** The elements of the file of the metadata that hold a text with merge fields. */
const TEXTS = ['subject', 'textOnly'] as const;

/** The first names of a classic template that are no object, by folded name, and what each stands for. */
const CLASSIC_STARTS: ReadonlyMap<string, MergeStart> = new Map([
  ['organization', { object: 'Organization' }],
  ['user', { object: 'User' }],
  ['sending_user', { object: 'User' }],
  ['receiving_user', { object: 'User' }],
  ['approvalrequest', { object: null }],
]);

/** A record of which nothing says the object. */
const NOT_KNOWN: MergeStart = { object: null, notKnown: 'record' };

/**
 * The recipient of a Lightning template: a contact, a lead or a user, and nothing says which. A field after it is
 * that of each of the three that defines it, at `possible` (decision record 0167).
 */
const RECIPIENT: MergeStart = { ...NOT_KNOWN, oneOf: ['Contact', 'Lead', 'User'] };

/** A name of an object, as an attribute of the markup of a Visualforce template holds it. */
const NAME = /^[A-Za-z][A-Za-z0-9_]*$/;

/** The opening tag of a Visualforce email template. The value of an attribute can hold a `>`. */
const TEMPLATE_TAG = /<messaging:emailTemplate\b(?:[^>"']|"[^"]*"|'[^']*')*>/i;
/** An attribute of a tag and its value, in quotes. */
const ATTRIBUTE = /([A-Za-z_:][-A-Za-z0-9_:.]*)\s*=\s*(?:"([^"]*)"|'([^']*)')/dg;

/**
 * The names of the fields of the owner of a record that a classic template writes as fields of the record, by
 * their folded name: `{!Case.OwnerEmail}`. Only these: a standard field such as `OwnerExpirationNotice` of a
 * contract starts with `Owner` too.
 */
const OWNER_FIELDS: ReadonlySet<string> = new Set(
  ['FullName', 'FirstName', 'LastName', 'Email', 'Phone', 'Title', 'Alias'].map(
    (field) => `owner${field.toLowerCase()}`,
  ),
);

/**
 * The namespaces of the components of Visualforce that Salesforce provides, by folded name: a tag of them names
 * nothing of the project (decision record 0163).
 */
export const OF_SALESFORCE: ReadonlySet<string> = new Set([
  'analytics',
  'apex',
  'chatter',
  'chatteranswers',
  'flow',
  'ideas',
  'knowledge',
  'liveagent',
  'messaging',
  'site',
  'social',
  'support',
  'topics',
  'wave',
]);

/** The name of a Visualforce component after its namespace. */
const COMPONENT_NAME = /^[A-Za-z][A-Za-z0-9_]*$/;

/**
 * The Visualforce components the markup of the body of a Visualforce template holds: a tag `<c:Name>` refers to the
 * component of the project of that name (decision record 0163). A tag of a namespace of Salesforce gives nothing, and
 * one of another namespace, or of a name of a form not known here, is not read. Where the reader of markup cannot read
 * the body to its end, in a comment or a tag that is not closed, a tag after that place is not read either, and the
 * warning shows the line where it starts.
 */
function componentsInMarkup(body: TextDocument): { references: RawReference[]; unread: Unread[] } {
  const place = placesInText(body);
  const references: RawReference[] = [];
  const unread: Unread[] = [];
  const read = readMarkup(body.text);
  for (const element of read.elements) {
    const colon = element.name.indexOf(':');
    if (colon <= 0) continue;
    const namespace = foldName(element.name.slice(0, colon));
    const local = element.name.slice(colon + 1);
    if (namespace === 'c' && COMPONENT_NAME.test(local)) {
      const from = element.start + colon + 1;
      references.push({ form: 'component', type: 'ApexComponent', at: place(from, from + local.length), via: 'tag' });
    } else if (namespace === 'c' || !OF_SALESFORCE.has(namespace)) {
      const { line, column } = place(element.start, element.start);
      unread.push({
        element: '',
        text: cut(element.name, LONGEST_TEXT_SHOWN),
        line,
        column,
        why: 'tag',
      });
    }
  }
  if (read.stop !== null) {
    const { line, column } = place(read.stop.at, read.stop.at);
    unread.push({
      element: '',
      text: cut(/^[^\r\n]*/.exec(body.text.slice(read.stop.at))?.[0] ?? '', LONGEST_TEXT_SHOWN),
      line,
      column,
      why: 'markup',
    });
  }
  return { references, unread };
}

/** A relationship of a custom object, as a Visualforce template names one: `Lines__r` or `Account__r`. */
const RELATIONSHIP = /__r$/i;

/** The object an attribute of the opening tag of a Visualforce template names, with its place in the body. */
function objectInMarkup(body: TextDocument, attribute: string): NameAt | null {
  const tag = TEMPLATE_TAG.exec(body.text);
  if (tag === null) return null;
  for (const match of tag[0].matchAll(ATTRIBUTE)) {
    if (foldName(match[1] ?? '') !== foldName(attribute)) continue;
    const span = match.indices?.[2] ?? match.indices?.[3];
    const raw = match[2] ?? match[3] ?? '';
    const value = raw.trim();
    if (span === undefined || !NAME.test(value)) return null;
    const from = tag.index + span[0] + raw.indexOf(value);
    return placesInText(body)(from, from + value.length);
  }
  return null;
}

/**
 * The address of an asset file: `/file-asset/Name`, which a user of the org can open, and `/file-asset-public/Name`,
 * which everyone can. The name ends where the address does: at the end of the text, at a `?`, a `#`, a quote, a white
 * space, a `<`, a `>`, a `)` or a backslash, or at the entity of a quote, a `<` or a `>`, by its name or its number,
 * as markup that is written as text holds them. A name that goes on with anything else, a dot, a hyphen, an `&` that
 * starts no such entity, a letter that no name holds or another part of the path, is none that is known here: the
 * address is found, and holds no name.
 */
const ASSET_ADDRESS =
  /\/file-asset(?:-public)?\/(?:([A-Za-z][A-Za-z0-9_]*)(?=$|[?#"'\s<>)\\]|&(?:quot|apos|lt|gt|#34|#39|#60|#62);))?/dg;
/**
 * An asset file by its name alone, as a retrieve writes the address of an image of a template: `{[devName:Name]}`.
 * Where anything else follows `{[devName:`, the form is found, and holds no name.
 */
const ASSET_NAME = /\{\[devName:(?:([A-Za-z][A-Za-z0-9_]*)\]\})?/dg;
/** What is shown of an address that is not read: up to the first character that ends any address. */
const ADDRESS_SHOWN = /^[^\s"'<>]*/;

/**
 * The asset files that the body of a template names (decision record 0229): by an address, or by the name a retrieve
 * writes in the place of one. An address says the name of the asset and not the org it is of, and the host in front
 * of it can be that of another org. The other form says a name and not what it is the name of. So both are
 * `probable`. An address or a name in a form that is not known here is not read, and a warning says so: the body
 * names an asset file, and nothing says which.
 */
function assetsInBody(body: TextDocument): { references: RawReference[]; unread: Unread[] } {
  const place = placesInText(body);
  const found: { from: number; to: number }[] = [];
  const notRead: number[] = [];
  for (const pattern of [ASSET_ADDRESS, ASSET_NAME]) {
    for (const match of body.text.matchAll(pattern)) {
      const span = match.indices?.[1];
      if (span === undefined) notRead.push(match.index);
      else found.push({ from: span[0], to: span[1] });
    }
  }
  const references = found
    .sort((a, b) => a.from - b.from)
    .map(({ from, to }): RawReference => ({
      form: 'component',
      type: 'ContentAsset',
      at: place(from, to),
      via: 'address',
      tier: 'probable',
    }));
  const unread = notRead
    .sort((a, b) => a - b)
    .map((at): Unread => {
      const { line, column } = place(at, at);
      const shown = ADDRESS_SHOWN.exec(body.text.slice(at))?.[0] ?? '';
      return { element: '', text: cut(shown, LONGEST_TEXT_SHOWN), line, column, why: 'address' };
    });
  return { references, unread };
}

/** How a template writes its merge fields, what their first names are, and what else its kind names. */
interface Kind {
  /** The forms of merge fields its texts hold. A merge field of the form `{!...}` can hold a formula. */
  readonly forms: readonly MergeForm[];
  readonly startOf: StartOf;
  /** What a reference of a merge field is in this kind: the same, another one, or none. */
  readonly adjust: (reference: RawReference) => RawReference | null;
  /** The objects the markup of its body names, by the index of the body. */
  readonly objects: readonly { readonly body: number; readonly at: NameAt }[];
  /** Whether the markup of its bodies holds components of Visualforce: a Visualforce template. */
  readonly markup: boolean;
}

/** The last name of a path of one name or more, where the path is a reference of that form. */
const lastOf = (reference: RawReference): (NameAt & { resolveAs?: string }) | null =>
  reference.form === 'path' ? (reference.names.at(-1) ?? null) : null;

/** No reference for the link to a record that a template names as a field of its object: `{!Contact.Link}`. */
const withoutLink = (reference: RawReference): RawReference | null =>
  reference.form === 'path' && reference.names.length === 1 && foldName(lastOf(reference)?.name ?? '') === 'link'
    ? null
    : reference;

/**
 * A reference of a classic template, where its last name is a lookup field of Salesforce named by its
 * relationship, or a field of the owner: the reference goes to the lookup field.
 */
function classicAdjusted(reference: RawReference): RawReference | null {
  const kept = withoutLink(reference);
  const last = kept === null ? null : lastOf(kept);
  if (kept?.form !== 'path' || last === null || last.resolveAs !== undefined) return kept;
  const field = standardLookupField(last.name) ?? (OWNER_FIELDS.has(foldName(last.name)) ? 'OwnerId' : undefined);
  if (field === undefined) return kept;
  return { ...kept, names: [...kept.names.slice(0, -1), { ...last, resolveAs: field }] };
}

/**
 * A reference of a Visualforce template whose first name after the record is a relationship of a custom object:
 * a child relationship, `{!relatedTo.Lines__r}`, or one to a parent, `{!relatedTo.Account__r.Tier__c}`. Which of
 * the two is known only once every file was read, so it is a join that is followed as the path where the name is
 * a lookup field (`raw-references.ts`).
 */
function visualforceAdjusted(reference: RawReference): RawReference | null {
  if (reference.form !== 'path') return reference;
  const [first, ...rest] = reference.names;
  if (first === undefined || !RELATIONSHIP.test(first.name)) return reference;
  // A relationship to a parent that stands alone is its lookup field.
  const names =
    rest.length === 0 ? [{ ...first, resolveAs: first.name.replace(RELATIONSHIP, '__c') }] : reference.names;
  const { line, column, name } = first;
  return {
    form: 'join',
    start: reference.start,
    joins: [],
    at: { name, line, column },
    orPath: names,
    via: reference.via,
  };
}

/** The kind of a template, from what the file of its metadata says and from the markup of its body. */
function kindOf(meta: XmlDocument, bodies: readonly TextDocument[]): Kind {
  const type = foldName(textOf(childOf(meta.root, 'type')) ?? '');
  const uiType = foldName(textOf(childOf(meta.root, 'uiType')) ?? '');
  if (uiType === 'sfx' || uiType === 'sfx_sample') {
    const related = textOf(childOf(meta.root, 'relatedEntityType'));
    const ofRelated = related !== null && NAME.test(related) ? related : null;
    return {
      forms: ['lightning', 'classic'],
      startOf: (first) => {
        const folded = foldName(first);
        if (folded === 'recipient') return RECIPIENT;
        if (folded === 'sender') return { object: 'User' };
        if (folded === 'organization') return { object: 'Organization' };
        if (ofRelated !== null && folded === foldName(ofRelated)) return { object: ofRelated };
        // Any other name is an object where the snapshot knows one of that name, whatever the related record is of
        // (decision record 0229).
        return first.startsWith('$') ? undefined : { object: first, ifObject: true };
      },
      adjust: withoutLink,
      objects: [],
      markup: false,
    };
  }
  if (type === 'visualforce') {
    const starts = new Map<string, MergeStart>();
    const objects: { body: number; at: NameAt }[] = [];
    // The body whose markup opens the template.
    const index = bodies.findIndex((body) => TEMPLATE_TAG.test(body.text));
    const body = bodies[index];
    for (const [first, attribute] of [
      ['relatedto', 'relatedToType'],
      ['recipient', 'recipientType'],
    ] as const) {
      const at = body === undefined ? null : objectInMarkup(body, attribute);
      if (at !== null) objects.push({ body: index, at });
      starts.set(first, at === null ? NOT_KNOWN : { object: at.name });
    }
    return {
      forms: ['classic'],
      startOf: (first) => starts.get(foldName(first)),
      adjust: visualforceAdjusted,
      objects,
      markup: true,
    };
  }
  return {
    forms: ['classic'],
    startOf: (first) =>
      first.startsWith('$') ? undefined : (CLASSIC_STARTS.get(foldName(first)) ?? { object: first }),
    adjust: classicAdjusted,
    objects: [],
    markup: false,
  };
}

/**
 * Reads an email template: the file of its metadata, and the files of its body, each as text. Gives a reading of
 * each, in the same order.
 */
export function readEmailTemplate(
  meta: XmlDocument,
  bodies: readonly TextDocument[],
): { readonly meta: ElementReading; readonly bodies: readonly ElementReading[] } {
  const { forms, startOf, adjust, objects, markup } = kindOf(meta, bodies);
  /** The merge fields of a text, in each form the kind writes them. */
  const mergeFields = (text: string, element: string, at: ReturnType<typeof placesInText>): MergeFieldsReading[] =>
    forms.map((form) => {
      const read = readMergeFields(
        text,
        startOf,
        element,
        at,
        undefined,
        form,
        form === 'classic' ? 'formula' : undefined,
      );
      return { ...read, references: read.references.flatMap((one) => adjust(one) ?? []) };
    });

  // What the file of the metadata names: the object of a Lightning template, its letterhead and its documents.
  const reader = new Reader(meta);
  if (forms.includes('lightning')) {
    reader.name(childOf(meta.root, 'relatedEntityType'), (at) => ({ form: 'object', at, via: 'object' }));
  }
  reader.name(childOf(meta.root, 'letterhead'), (at) => ({
    form: 'component',
    type: 'Letterhead',
    at,
    via: 'template',
  }));
  // A document is named with the ending of its file, `Assets/Terms.pdf`, and its key without it (record 0071).
  for (const document of childrenOf(meta.root, 'attachedDocuments')) {
    reader.wholeName(document, (at) => {
      const slash = at.name.lastIndexOf('/');
      const dot = at.name.indexOf('.', slash + 1);
      const fullName = dot === -1 ? at.name : at.name.slice(0, dot);
      return { form: 'component', type: 'Document', at, fullName, via: 'attachment' };
    });
  }
  const texts: MergeFieldsReading[] = [];
  for (const local of TEXTS) {
    const value = valueOf(childOf(meta.root, local));
    if (value !== null) texts.push(...mergeFields(value.value, local, placesIn(meta, value)));
  }
  const ofMeta: ElementReading = {
    attrs: {},
    facts: null,
    references: reader.references,
    unread: reader.unread,
    formulas: [],
    texts,
  };

  // The body is no XML, so a merge field in it stands in no element.
  const ofBodies = bodies.map((body, index): ElementReading => {
    const components = markup ? componentsInMarkup(body) : { references: [], unread: [] };
    const assets = assetsInBody(body);
    return {
      attrs: {},
      facts: null,
      references: [
        ...objects
          .filter((one) => one.body === index)
          .map(({ at }): RawReference => ({ form: 'object', at, via: 'object' })),
        ...components.references,
        ...assets.references,
      ],
      unread: [...components.unread, ...assets.unread],
      formulas: [],
      texts: mergeFields(body.text, '', placesInText(body)),
    };
  });
  return { meta: ofMeta, bodies: ofBodies };
}
