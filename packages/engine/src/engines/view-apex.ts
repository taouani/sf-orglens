/**
 * What is inside a class or a trigger, and what is known of one of its members (decision record 0243).
 *
 * The code is parsed again, with the reader of the analysis, and its members get their keys as the analysis gives
 * them (`readApexUnit`). What the analysis does not keep, such as the names of parameters, the type a method returns
 * and the modifiers, is read from the same syntax.
 */
import { EngineError } from '../core/errors.ts';
import { buildKey, parseKey, type ComponentKey } from '../core/keys.ts';
import { HIDDEN_CODE } from '../extraction/analyse.ts';
import type { ApexReader } from '../extraction/apex-syntax.ts';
import type { Declared, Pos, TypeDecl, TypeRef } from '../extraction/apex-syntax.ts';
import { readApexUnit, type ApexPart } from '../extraction/apex.ts';
import { textOf } from '../extraction/values.ts';
import { childOf } from '../extraction/xml.ts';
import {
  documentOf,
  elementsOf,
  nothingOf,
  type ComponentView,
  type NotShown,
  type ShownAttributes,
  type ShownItem,
  type ShownSection,
  type SnapshotFiles,
} from './view.ts';

const META = '-meta.xml';

/** A class, a trigger or a member of one, with the file that defines it and the files of the class or the trigger. */
interface ApexToShow {
  readonly key: ComponentKey;
  readonly type: 'ApexClass' | 'ApexTrigger';
  readonly name: string;
  readonly path: string;
  readonly files: readonly string[];
}

/** The words that say who can use a declaration. */
const ACCESS: ReadonlySet<string> = new Set(['global', 'private', 'protected', 'public']);
const SHARING = ' sharing';

/** The sections of a class or a trigger, each with the members it lists by the last part of their keys. */
const SECTIONS: readonly (readonly [name: string, kind: string])[] = [
  ['variables', 'var'],
  ['properties', 'prop'],
  ['constructors', 'ctor'],
  ['methods', 'method'],
  ['initializers', 'init'],
  ['types', 'inner'],
];

/** A type as a person writes it: `Map<String, List<Invoice__c>>`. */
function shownType(type: TypeRef): string {
  const args = type.args.length === 0 ? '' : `<${type.args.map(shownType).join(', ')}>`;
  return `${type.name.replace(/\s+/g, '')}${args}${'[]'.repeat(type.array)}`;
}

/** The text of a file with the places of its lines, to read what the syntax does not keep. */
class Source {
  readonly text: string;
  readonly #starts: readonly number[];

  constructor(text: string) {
    this.text = text;
    const starts = [0];
    for (let at = text.indexOf('\n'); at !== -1; at = text.indexOf('\n', at + 1)) starts.push(at + 1);
    this.#starts = starts;
  }

  offset({ line, column }: Pos): number {
    return (this.#starts[line - 1] ?? this.text.length) + column - 1;
  }

  /** Just after the comment, the text or the white space that starts at `at`, or `at` where none of them does. */
  #after(at: number): number {
    const { text } = this;
    const two = text.slice(at, at + 2);
    if (two === '//') {
      const end = text.indexOf('\n', at);
      return end < 0 ? text.length : end;
    }
    if (two === '/*') {
      const end = text.indexOf('*/', at + 2);
      return end < 0 ? text.length : end + 2;
    }
    if (text.startsWith("'''", at)) {
      const end = text.indexOf("'''", at + 3);
      return end < 0 ? text.length : end + 3;
    }
    if (text[at] === "'") {
      let end = at + 1;
      while (end < text.length && text[end] !== "'") end += text[end] === '\\' ? 2 : 1;
      return end + 1;
    }
    let end = at;
    while (end < text.length && /\s/.test(text[end] ?? '')) end += 1;
    return end;
  }

  /** The place after the bracket that closes the one at `at`, whatever comments and texts hold. */
  #closing(at: number, open: string, close: string): number {
    let depth = 0;
    let next = at;
    while (next < this.text.length) {
      const after = this.#after(next);
      if (after > next) {
        next = after;
        continue;
      }
      if (this.text[next] === open) depth += 1;
      if (this.text[next] === close) depth -= 1;
      next += 1;
      if (depth === 0) return next;
    }
    return next;
  }

  /** A part of the text on one line, with one space for each white space and each comment in it. */
  #onOneLine(from: number, to: number): string {
    let out = '';
    for (let at = from; at < to;) {
      const after = this.#after(at);
      if (after === at) {
        out += this.text[at] ?? '';
        at += 1;
      } else {
        out += this.text[at] === "'" ? this.text.slice(at, after) : ' ';
        at = after;
      }
    }
    return out.replace(/\s+/g, ' ').trim();
  }

  /** The annotations of a declaration as written, with their arguments: `@AuraEnabled(cacheable=true)`. */
  annotations({ annotations, span }: Declared): string[] {
    const found: string[] = [];
    const end = this.offset(span.end);
    let at = this.offset(span.start);
    while (found.length < annotations.length && at < end) {
      const after = this.#after(at);
      if (after > at) {
        at = after;
        continue;
      }
      if (this.text[at] !== '@') {
        at += 1;
        continue;
      }
      const start = at;
      at += 1;
      while (/\w/.test(this.text[at] ?? '')) at += 1;
      // The arguments can stand behind white space and comments.
      let next = at;
      for (let skipped = this.#after(next); skipped > next; skipped = this.#after(next)) next = skipped;
      if (this.text[next] === '(') at = this.#closing(next, '(', ')');
      found.push(this.#onOneLine(start, at));
    }
    return found;
  }

  /** The accessors of a property without their code, in small letters, with their modifiers: `get`, `private set`. */
  accessors(from: Pos, to: Pos): string[] {
    const end = this.offset(to);
    let at = this.offset(from);
    while (at < end && this.text[at] !== '{') at = Math.max(this.#after(at), at + 1);
    const found: string[] = [];
    let start = at + 1;
    for (at = start; at < end && this.text[at] !== '}';) {
      const after = this.#after(at);
      if (after > at) {
        at = after;
        continue;
      }
      const char = this.text[at];
      if (char !== ';' && char !== '{') {
        at += 1;
        continue;
      }
      found.push(this.#onOneLine(start, at).toLowerCase());
      at = char === '{' ? this.#closing(at, '{', '}') : at + 1;
      start = at;
    }
    return found.filter((one) => one !== '');
  }
}

/** Who can use a declaration, as it says it, and its other modifiers. A declaration that says nothing has `null`. */
function modifiersOf({ modifiers }: Declared): { access: string | null; modifiers: string[] } {
  return {
    access: modifiers.find((modifier) => ACCESS.has(modifier)) ?? null,
    modifiers: modifiers.filter((modifier) => !ACCESS.has(modifier) && !modifier.endsWith(SHARING)),
  };
}

/** The attributes of a class, an interface or an enum, inner ones included. */
function typeAttributes(decl: TypeDecl, sharing: unknown, source: Source): ShownAttributes {
  return {
    kind: decl.kind,
    ...modifiersOf(decl),
    sharing: typeof sharing === 'string' ? sharing : null,
    // An interface can extend several, and a class one.
    extends: decl.extends.map(shownType),
    implements: decl.implements.map(shownType),
    annotations: source.annotations(decl),
    ...(decl.kind === 'enum' ? { values: decl.values.map((value) => value.text) } : {}),
  };
}

/** The attributes of a class or a trigger whose code is not read: the same ones, and none of them known. */
const UNKNOWN: Readonly<Record<ApexToShow['type'], ShownAttributes>> = {
  ApexClass: {
    kind: null,
    access: null,
    modifiers: [],
    sharing: null,
    extends: [],
    implements: [],
    annotations: [],
  },
  ApexTrigger: { object: null, events: [] },
};

/** What a class, a trigger or an inner class holds of each section, as counts. */
const countsOf = (sections: readonly ShownSection[]): ShownAttributes =>
  Object.fromEntries(sections.map((section) => [section.name, section.items.length]));

/** Shows a class, a trigger or a member of one. */
export function viewOfApex(component: ApexToShow, snapshot: SnapshotFiles, apex: ApexReader | null): ComponentView {
  const { key, type, path, files } = component;
  if (apex === null) throw new EngineError('INTERNAL', 'A class or a trigger is shown with the reader of Apex.');
  const { subs } = parseKey(key);
  const what = type === 'ApexTrigger' ? 'trigger' : 'class';
  const whole = subs.length === 0;

  // The file of metadata of the class or the trigger itself: the version of its API, whether it is active, and the rest.
  const meta = files.find((file) => file.endsWith(META));
  const said = !whole || meta === undefined ? null : documentOf(meta, snapshot.read(meta));
  const document = said !== null && 'document' in said ? said.document : null;
  const ofMeta = !whole
    ? {}
    : {
        apiVersion: document === null ? null : textOf(childOf(document.root, 'apiVersion')),
        status: document === null ? null : textOf(childOf(document.root, 'status')),
      };
  const elements = document === null ? [] : elementsOf(document, document.root, new Set(['apiVersion', 'status']));
  // Its file of metadata is read apart from the code, so that either is shown where the other cannot be.
  const metaNotShown = said !== null && 'notShown' in said ? said.notShown : null;
  const without = ({ reason, message }: NotShown, line: number | null = null): ComponentView => ({
    ...nothingOf(code ?? path, files, {
      reason,
      message: metaNotShown === null ? message : `${message} ${metaNotShown.message}`,
    }),
    line,
    attributes: whole ? { ...UNKNOWN[type], ...ofMeta } : {},
    sections: whole ? SECTIONS.map(([name]) => ({ name, items: [] })) : [],
    elements,
  });

  const code = files.find((file) => !file.endsWith(META));
  if (code === undefined) {
    return without({
      reason: 'code-missing',
      message: `The snapshot holds ${path} and no file with the code of the ${what}.`,
    });
  }
  const bytes = snapshot.read(code);
  let text: string;
  try {
    text = new TextDecoder('utf-8', { fatal: true }).decode(bytes);
  } catch {
    return without({ reason: 'not-read', message: `${code} is not text in UTF-8.` });
  }
  if (text.trim() === HIDDEN_CODE) {
    return without({
      reason: 'code-hidden',
      message: `Salesforce hides the code of this ${what}, as it does for a managed package: ${code} holds "${HIDDEN_CODE}" in its place.`,
    });
  }
  const unit = apex.parseUnit(text, what);
  const [problem] = unit.problems;
  if (problem !== undefined) {
    const { line, column } = problem.at;
    return without(
      {
        reason: 'not-read',
        message: `${code}, line ${String(line)}, column ${String(column)}: ${problem.message} The parser of Apex cannot read the file.`,
      },
      line,
    );
  }

  const source = new Source(text);
  // A signature names an inner type behind its class, whose name a member has in front.
  const className = whole ? component.name : component.name.slice(0, component.name.indexOf('.'));
  const { parts } = readApexUnit(unit, className);
  const keyOf = (part: ApexPart): ComponentKey =>
    buildKey({ type, fullName: className, ...(part.subs.length === 0 ? {} : { subs: part.subs }) });
  const held = parts.map((part) => ({ part, key: keyOf(part) }));

  /** The members that stand directly in a part, by section. */
  const sectionsOf = (outer: ApexPart): ShownSection[] => {
    const depth = outer.subs.length;
    const inside = held.filter(
      ({ part }) =>
        part.subs.length === depth + 1 &&
        outer.subs.every((sub, at) => sub.kind === part.subs[at]?.kind && sub.name === part.subs[at].name),
    );
    return SECTIONS.map(([name, kind]) => ({
      name,
      items: inside
        .filter(({ part }) => part.subs[depth]?.kind === kind)
        .map(({ part, key: member }) => itemOf(part, member)),
    }));
  };

  const itemOf = (part: ApexPart, member: ComponentKey): ShownItem => {
    const { syntax } = part;
    const lines = (at: Pos): { line: number } => ({ line: at.line });
    const lastLine = part.spans.at(-1)?.end.line ?? null;
    if (syntax.kind === 'method') {
      const { member: method } = syntax;
      const name = method.name.text;
      return {
        key: member,
        name,
        ...lines(method.name.at),
        attributes: {
          ...modifiersOf(method),
          ...(method.ctor ? {} : { returns: method.returns === undefined ? 'void' : shownType(method.returns) }),
          parameters: method.params.map((param) => ({ type: shownType(param.type), name: param.name.text })),
          annotations: source.annotations(method),
          lastLine,
        },
      };
    }
    if (syntax.kind === 'property') {
      const { member: property } = syntax;
      return {
        key: member,
        name: property.name.text,
        ...lines(property.name.at),
        attributes: {
          ...modifiersOf(property),
          type: shownType(property.type),
          accessors: source.accessors(property.name.at, property.span.end),
          annotations: source.annotations(property),
          lastLine,
        },
      };
    }
    if (syntax.kind === 'var') {
      const { member: field, declarator } = syntax;
      return {
        key: member,
        name: declarator.name.text,
        ...lines(declarator.name.at),
        attributes: {
          ...modifiersOf(field),
          type: shownType(field.type),
          annotations: source.annotations(field),
          lastLine,
        },
      };
    }
    if (syntax.kind === 'type') {
      const { decl } = syntax;
      return {
        key: member,
        name: decl.name.text,
        ...lines(decl.name.at),
        attributes: {
          ...typeAttributes(decl, part.attrs['sharing'], source),
          holds: countsOf(sectionsOf(part)),
          lastLine,
        },
      };
    }
    const [first] = part.spans;
    const isStatic = part.subs.at(-1)?.name === 'static';
    return {
      key: member,
      name: isStatic ? 'static {}' : '{}',
      line: first?.start.line ?? null,
      attributes: { modifiers: isStatic ? ['static'] : [], blocks: part.spans.length, lastLine },
    };
  };

  const shown = held.find((one) => one.key === key);
  if (shown === undefined) {
    return without({ reason: 'not-found', message: `${code} holds no member of the key ${key}.` });
  }
  const { part } = shown;
  const { syntax } = part;
  if (syntax.kind === 'trigger') {
    const { trigger } = syntax;
    return {
      file: code,
      line: trigger.name.at.line,
      files,
      notShown: metaNotShown,
      attributes: { object: trigger.object.text, events: [...trigger.events], ...ofMeta },
      sections: sectionsOf(part),
      elements,
    };
  }
  if (whole && syntax.kind === 'type') {
    const { decl } = syntax;
    return {
      file: code,
      line: decl.name.at.line,
      files,
      notShown: metaNotShown,
      attributes: { ...typeAttributes(decl, part.attrs['sharing'], source), ...ofMeta },
      sections: sectionsOf(part),
      elements,
    };
  }
  // A member, or an inner class with its members, which are listed and not counted.
  const { line, attributes } = itemOf(part, key);
  return {
    file: code,
    line,
    files,
    notShown: null,
    attributes: Object.fromEntries(Object.entries(attributes).filter(([name]) => name !== 'holds')),
    sections: syntax.kind === 'type' ? sectionsOf(part) : [],
    elements: [],
  };
}
