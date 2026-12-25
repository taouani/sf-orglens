/**
 * What is inside an object, its parts and a record of a custom metadata type (decision record 0243), read from files
 * that a test writes: the forms the fixture project does not have.
 */
import { describe, expect, it } from 'vitest';
import { showComponent } from '../src/engines/show.ts';
import { OWN_OF_VALUE } from '../src/engines/view-objects.ts';
import type { ComponentToShow, ComponentView, DescribedObject } from '../src/engines/view.ts';
import type { DescribedField } from '../src/sources/describe.ts';
import { elementsOf } from './helpers/library-types.ts';
import { entries, held, said, saying, snapshot } from './helpers/views.ts';
import { XMLNS, HEAD, xml } from './helpers/written-source.ts';

const field = (name: string, type: string, ...referenceTo: string[]): DescribedField => ({
  name,
  type,
  referenceTo,
  relationshipName: null,
});

/** Shows one component of a snapshot of the given files. The first of `components` is shown. */
const show = (
  files: Readonly<Record<string, string>>,
  components: readonly ComponentToShow[],
  described: readonly DescribedObject[] = [],
): ComponentView => {
  const [first] = components;
  if (first === undefined) throw new Error('nothing to show');
  return showComponent(first, snapshot(files, components, described), null);
};

const FIELD = 'objects/Stall__c/fields/Hatch__c.field-meta.xml';
const shownField = (...lines: string[]): ComponentView =>
  show({ [FIELD]: xml('CustomField', '<fullName>Hatch__c</fullName>', ...lines) }, [
    held('CustomField:Stall__c.Hatch__c', FIELD),
  ]);

describe('what is inside a field', () => {
  it('says what it cannot read as a fact as the file writes it', () => {
    const view = shownField(
      '<length>many</length>',
      '<required>maybe</required>',
      '<label>One</label>',
      '<label>Two</label>',
      '<description></description>',
      '<precision>18</precision>',
      '<trackHistory>true</trackHistory>',
    );
    expect(saying(view.attributes)).toEqual({ precision: 18, from: ['file'] });
    expect(said(view.elements)).toEqual([
      'length=many',
      'required=maybe',
      'label=One',
      'label=Two',
      'description=',
      'trackHistory=true',
    ]);
  });

  it('gives each value of a picklist with everything its file says of it', () => {
    const view = shownField(
      '<type>Picklist</type>',
      '<valueSet>',
      '<controllingField>Latch__c</controllingField>',
      '<restricted>true</restricted>',
      '<valueSetDefinition><sorted>true</sorted>',
      '<value><fullName>Birch</fullName><color>#00FF00</color><default>true</default><isActive>false</isActive><label>Birch wood</label></value>',
      '<value><fullName>Timber</fullName><default>false</default></value>',
      '</valueSetDefinition>',
      '<valueSettings><controllingFieldValue>A</controllingFieldValue><controllingFieldValue>B</controllingFieldValue><valueName>Birch</valueName></valueSettings>',
      '<valueSettings><controllingFieldValue>C</controllingFieldValue><valueName>Birch</valueName></valueSettings>',
      '<valueSettings><controllingFieldValue>A</controllingFieldValue><valueName>Gone</valueName></valueSettings>',
      '</valueSet>',
    );
    expect(saying(view.attributes)).toEqual({
      type: 'Picklist',
      restricted: true,
      sorted: true,
      controllingField: 'Latch__c',
      from: ['file'],
    });
    expect(entries(view, 'values')).toEqual([
      {
        line: 9,
        name: 'Birch',
        label: 'Birch wood',
        default: true,
        isActive: false,
        controlledBy: ['A', 'B', 'C'],
        color: '#00FF00',
      },
      { line: 10, name: 'Timber', default: false },
    ]);
    // What a file says of a value that the field does not have is not lost.
    expect(said(view.elements)).toEqual(['valueSet(valueSettings(controllingFieldValue=A valueName=Gone))']);
  });

  it('keeps what a value writes under the name that says when it can be chosen', () => {
    const view = shownField(
      '<type>Picklist</type>',
      '<valueSet>',
      '<controllingField>Latch__c</controllingField>',
      '<valueSetDefinition>',
      '<value><fullName>Birch</fullName><controlledBy>hand</controlledBy></value>',
      '<value><fullName>Timber</fullName><controlledBy>hand</controlledBy></value>',
      '</valueSetDefinition>',
      '<valueSettings><controllingFieldValue>A</controllingFieldValue><valueName>Birch</valueName></valueSettings>',
      '</valueSet>',
    );
    expect(view.sections[0]?.items.map(({ name, attributes }) => [name, attributes])).toEqual([
      [
        'Birch',
        { label: null, default: null, isActive: null, controlledBy: ['A'], '(written)': { controlledBy: 'hand' } },
      ],
      // Nothing says when the second can be chosen, and what its entry writes does not say it either.
      [
        'Timber',
        { label: null, default: null, isActive: null, controlledBy: [], '(written)': { controlledBy: 'hand' } },
      ],
    ]);
    // The Metadata API has no element of that name in a value, so only a file of another form writes one.
    for (const [type, own] of [
      ['CustomValue', OWN_OF_VALUE.picklist],
      ['StandardValue', OWN_OF_VALUE.picklist],
      ['PicklistValue', OWN_OF_VALUE.picklist],
      ['CustomMetadataValue', OWN_OF_VALUE.record],
    ] as const) {
      const names = elementsOf(type).map((one) => one.name);
      expect(names.length, type).toBeGreaterThan(0);
      expect(
        names.filter((name) => (own as readonly string[]).includes(name)),
        type,
      ).toEqual([]);
    }
  });

  it('reads what says when a value can be chosen whole, or leaves it to what the file says', () => {
    const rule = (...inside: string[]): string => `<valueSettings>${inside.join('')}</valueSettings>`;
    const by = (value: string): string => `<controllingFieldValue>${value}</controllingFieldValue>`;
    const of = (name: string): string => `<valueName>${name}</valueName>`;
    const view = shownField(
      '<type>Picklist</type>',
      '<valueSet>',
      '<controllingField>Latch__c</controllingField>',
      '<valueSetDefinition>',
      '<value><fullName kind="odd">Birch</fullName></value>',
      '<value><fullName>Timber</fullName></value>',
      '<value><fullName>Crate</fullName></value>',
      '<value><fullName>Crate</fullName></value>',
      '<value><fullName>Shelf</fullName><controllingFieldValues>Z</controllingFieldValues></value>',
      '</valueSetDefinition>',
      rule(by('A'), of('Birch')),
      rule(by('A'), '<controllingFieldValue kind="odd">B</controllingFieldValue>', of('Timber')),
      rule(by('C'), of('Timber')),
      rule(by('D'), '<valueName kind="odd">Timber</valueName>'),
      rule(by('E'), of('Timber'), '<note>kept</note>'),
      rule(by('F'), of('Crate')),
      rule(by('G'), of('Timber'), of('Crate')),
      rule(by('H'), of('Shelf')),
      rule(of('Kiosk')),
      rule(by('I'), of('')),
      '</valueSet>',
    );
    expect(entries(view, 'values')).toEqual([
      // A value whose name is not understood has none, so no entry of the field is about it.
      { line: 8, name: '', fullName: { kind: 'odd', '(text)': 'Birch' } },
      { line: 9, name: 'Timber', controlledBy: ['C'] },
      // Two values of one name are a fault of the file, and what is said of the name is said of both.
      { line: 10, name: 'Crate', controlledBy: ['F'] },
      { line: 11, name: 'Crate', controlledBy: ['F'] },
      // What a file of an older form says beside a value comes first, then what the entries of the field say.
      { line: 12, name: 'Shelf', controlledBy: ['Z', 'H'] },
    ]);
    // An entry that is not read stays whole with what the file says: no part of it is said twice, and none is lost.
    expect(said(view.elements)).toEqual([
      `valueSet(${[
        'valueSettings(controllingFieldValue=A valueName=Birch)',
        'valueSettings(controllingFieldValue=A controllingFieldValue(kind=odd (text)=B) valueName=Timber)',
        'valueSettings(controllingFieldValue=D valueName(kind=odd (text)=Timber))',
        'valueSettings(controllingFieldValue=E valueName=Timber note=kept)',
        'valueSettings(controllingFieldValue=G valueName=Timber valueName=Crate)',
        // An entry for a value that the field does not define says nothing that an answer puts together.
        'valueSettings(valueName=Kiosk)',
        'valueSettings(controllingFieldValue=I valueName=)',
      ].join(' ')})`,
    ]);
  });

  it('keeps a name that its tag says more of, of the field and of the set of its values', () => {
    const files = { [FIELD]: xml('CustomField', '<fullName kind="odd">Hatch__c</fullName>', '<label>Hatch</label>') };
    const view = show(files, [held('CustomField:Stall__c.Hatch__c', FIELD)]);
    // The name of the component is no element of it only where its element says the name and nothing else.
    expect(saying(view.attributes)).toEqual({ label: 'Hatch', from: ['file'] });
    expect(said(view.elements)).toEqual(['fullName(kind=odd (text)=Hatch__c)']);

    // A set of values that is named in a form that is not understood is none that the answer looks for.
    const ofSet = shownField(
      '<type>Picklist</type>',
      '<valueSet><valueSetName kind="odd">Bench_Kind</valueSetName></valueSet>',
    );
    expect(ofSet.attributes['valueSetName']).toBeNull();
    expect(said(ofSet.elements)).toEqual(['valueSet(valueSetName(kind=odd (text)=Bench_Kind))']);
    expect(ofSet.notShown?.reason).toBe('values-not-known');
  });

  it('reads a value that very many values of the controlling field let choose', () => {
    // More than a call of a function takes as arguments.
    const count = 200_000;
    const view = shownField(
      '<type>Picklist</type>',
      '<valueSet><controllingField>Latch__c</controllingField>',
      '<valueSetDefinition><value><fullName>Birch</fullName></value></valueSetDefinition>',
      `<valueSettings>${'<controllingFieldValue>A</controllingFieldValue>'.repeat(count)}<valueName>Birch</valueName></valueSettings>`,
      '</valueSet>',
    );
    expect(view.sections[0]?.items[0]?.attributes['controlledBy']).toHaveLength(count);
  });

  it('takes the values of a global value set from its file, where the snapshot holds it', () => {
    const set = 'globalValueSets/Bench_Kind.globalValueSet-meta.xml';
    const files = {
      [FIELD]: xml(
        'CustomField',
        '<type>Picklist</type>',
        '<valueSet><valueSetName>Bench_Kind</valueSetName></valueSet>',
      ),
      [set]: xml('GlobalValueSet', '<customValue><fullName>Birch</fullName><default>false</default></customValue>'),
      'broken.xml': '<GlobalValueSet>',
    };
    const asked = held('CustomField:Stall__c.Hatch__c', FIELD);
    // The value stands in another file, so it has no line in that of the field.
    const view = show(files, [asked, held('GlobalValueSet:Bench_Kind', set)]);
    expect(entries(view, 'values')).toEqual([{ line: null, name: 'Birch', default: false }]);
    expect(view.attributes).toMatchObject({ valueSetName: 'Bench_Kind' });
    expect(view.notShown).toBeNull();
    // Values that are not known are not none.
    const without = 'Its values are those of the global value set Bench_Kind, which no file of the snapshot defines.';
    for (const beside of [[], [held('GlobalValueSet:Bench_Kind', null)]]) {
      const unknown = show(files, [asked, ...beside]);
      expect(entries(unknown, 'values')).toEqual([]);
      expect(unknown.notShown).toEqual({ reason: 'values-not-known', message: without });
    }
    const broken = show(files, [asked, held('GlobalValueSet:Bench_Kind', 'broken.xml')]);
    expect(entries(broken, 'values')).toEqual([]);
    expect(broken.notShown).toMatchObject({ reason: 'values-not-known' });
    expect(broken.notShown?.message).toMatch(
      /^Its values are those of the global value set Bench_Kind, which cannot be read\. broken\.xml, line 1: /,
    );
  });

  it('says that the values of a picklist are not known where its file does not say where they are', () => {
    const view = shownField('<type>Picklist</type>');
    expect(view.notShown).toMatchObject({ reason: 'values-not-known' });
    expect(view.notShown?.message).toMatch(/^It is a picklist, and its file does not say which values it has\./);
    expect(shownField('<type>Text</type>').notShown).toBeNull();
    // A set of values that is written and empty has none.
    const empty = shownField(
      '<type>Picklist</type>',
      '<valueSet><valueSetDefinition><sorted>false</sorted></valueSetDefinition></valueSet>',
    );
    expect(empty.notShown).toBeNull();
  });

  it('reads the picklist of a file of a version of the API before 38', () => {
    const view = shownField(
      '<type>Picklist</type>',
      '<picklist><controllingField>Awning__c</controllingField>',
      '<picklistValues><fullName>Birch</fullName><default>true</default></picklistValues>',
      '<picklistValues><fullName>Timber</fullName><controllingFieldValues>One</controllingFieldValues><controllingFieldValues>Two</controllingFieldValues><default>false</default></picklistValues>',
      '<sorted>true</sorted></picklist>',
    );
    expect(view.notShown).toBeNull();
    expect(view.attributes).toMatchObject({ controllingField: 'Awning__c', sorted: true });
    expect(entries(view, 'values')).toEqual([
      { line: 6, name: 'Birch', default: true },
      { line: 7, name: 'Timber', default: false, controlledBy: ['One', 'Two'] },
    ]);
    expect(view.elements).toEqual([]);
  });

  it('gives an object the names of the values of each picklist, or says that they are not known', () => {
    const set = 'globalValueSets/Bench_Kind.globalValueSet-meta.xml';
    const ofSet = (name: string): string => `<valueSet><valueSetName>${name}</valueSetName></valueSet>`;
    const entry = (name: string, ...lines: string[]): string =>
      `<fields><fullName>${name}</fullName>${lines.join('')}</fields>`;
    const files = {
      [WHOLE]: xml(
        'CustomObject',
        entry('A__c', '<type>Picklist</type>', ofSet('Bench_Kind')),
        entry('B__c', '<type>Picklist</type>', ofSet('Bench_Kind')),
        entry('C__c', '<type>Picklist</type>', ofSet('Nowhere')),
        entry('D__c', '<type>Picklist</type>'),
        entry('E__c', '<type>Text</type>'),
      ),
      [set]: xml('GlobalValueSet', '<customValue><fullName>Birch</fullName></customValue>'),
    };
    const fields = ['A__c', 'B__c', 'C__c', 'D__c', 'E__c'].map((name) => held(`CustomField:Stall__c.${name}`, WHOLE));
    const view = show(files, [held('CustomObject:Stall__c', WHOLE), ...fields, held('GlobalValueSet:Bench_Kind', set)]);
    expect(view.sections[0]?.items.map(({ attributes }) => attributes['values'])).toEqual([
      ['Birch'],
      ['Birch'],
      null,
      null,
      [],
    ]);
  });

  it('takes from the description of its object only what its file does not say', () => {
    const asked = held('CustomField:Stall__c.Hatch__c', FIELD);
    const described: DescribedObject = {
      by: 'org',
      name: 'Stall__c',
      fields: [field('Hatch__c', 'reference', 'Contact', 'Lead')],
    };
    const from = (...lines: string[]): unknown => {
      const {
        type,
        referenceTo,
        from: by,
      } = show({ [FIELD]: xml('CustomField', ...lines) }, [asked], [described]).attributes;
      return { type, referenceTo, by };
    };
    expect(from('<trackHistory>true</trackHistory>')).toEqual({
      type: 'reference',
      referenceTo: ['Contact', 'Lead'],
      by: ['file', 'org'],
    });
    expect(from('<type>Lookup</type>')).toEqual({
      type: 'Lookup',
      referenceTo: ['Contact', 'Lead'],
      by: ['file', 'org'],
    });
    expect(from('<type>Lookup</type>', '<referenceTo>Case</referenceTo>')).toEqual({
      type: 'Lookup',
      referenceTo: ['Case'],
      by: ['file'],
    });
    const none = show({}, [held('CustomField:Stall__c.Hatch__c', null)], [described]);
    expect(none.notShown).toEqual({
      reason: 'not-held',
      message: 'No file of the snapshot defines it. Its type and what it points at are as the org described them.',
    });
    expect(saying(none.attributes)).toEqual({ type: 'reference', referenceTo: ['Contact', 'Lead'], from: ['org'] });
    expect(show({}, [held('CustomField:Stall__c.Latch__c', null)], [described])).toMatchObject({
      notShown: { message: expect.stringContaining('from what refers to it') as string },
      attributes: { type: null, from: [] },
    });
  });
});

/** An object in the form of the Metadata API: one file with everything in it. */
const WHOLE = 'objects/Stall__c.object';
const STALL = xml(
  'CustomObject',
  '<actionOverrides><actionName>View</actionName><comment>ours</comment><content>Stall_Page</content><type>Flexipage</type></actionOverrides>',
  '<actionOverrides><actionName>New</actionName><type>Default</type></actionOverrides>',
  '<enableFeeds>false</enableFeeds>',
  '<fields><fullName>Hatch__c</fullName><trackHistory>true</trackHistory><type>Text</type><length>12</length></fields>',
  '<fields><fullName>Nowhere__c</fullName><type>Text</type></fields>',
  '<label>Stall</label>',
  '<listViews><fullName>All</fullName><filterScope>Everything</filterScope><label>All stalls</label></listViews>',
  '<nameField><label>Stall Name</label><trackHistory>false</trackHistory><type>Text</type></nameField>',
  '<validationRules><fullName>Hatch_Is_Shut</fullName><active>false</active><errorMessage>Shut it.</errorMessage></validationRules>',
  '<webLinks><fullName>Print</fullName><masterLabel>Print it</masterLabel></webLinks>',
);

describe('what is inside an object', () => {
  const parts = [
    held('CustomObject:Stall__c', WHOLE),
    held('CustomField:Stall__c.Hatch__c', WHOLE),
    held('ListView:Stall__c.All', WHOLE),
    held('ValidationRule:Stall__c.Hatch_Is_Shut', WHOLE),
    held('WebLink:Stall__c.Print', WHOLE),
  ];

  it('gives the parts that stand in its own file with their lines, and keeps what no part of the snapshot is', () => {
    const view = show({ [WHOLE]: STALL }, parts);
    expect(view).toMatchObject({ file: WHOLE, line: 2, files: [WHOLE], notShown: null });
    expect(saying(view.attributes)).toEqual({
      kind: 'custom-object',
      label: 'Stall',
      nameField: { label: 'Stall Name', trackHistory: false, type: 'Text' },
    });
    expect(entries(view, 'fields')).toEqual([{ line: 6, name: 'Hatch__c', type: 'Text', length: 12, from: ['file'] }]);
    expect(entries(view, 'validationRules')).toEqual([
      { line: 11, name: 'Hatch_Is_Shut', active: false, errorMessage: 'Shut it.' },
    ]);
    expect(entries(view, 'listViews')).toEqual([{ line: 9, name: 'All', label: 'All stalls' }]);
    expect(entries(view, 'webLinks')).toEqual([{ line: 12, name: 'Print', label: 'Print it' }]);
    expect(entries(view, 'actionOverrides')).toEqual([
      { line: 3, name: 'View', type: 'Flexipage', content: 'Stall_Page', comment: 'ours' },
      { line: 4, name: 'New', type: 'Default' },
    ]);
    expect(said(view.elements)).toEqual(['enableFeeds=false', 'fields(fullName=Nowhere__c type=Text)']);
    // A part alone has everything its entry says.
    const alone = show({ [WHOLE]: STALL }, [held('CustomField:Stall__c.Hatch__c', WHOLE)]);
    expect(alone).toMatchObject({ file: WHOLE, line: 6, attributes: { type: 'Text', length: 12 } });
    expect(said(alone.elements)).toEqual(['trackHistory=true']);
  });

  it('names what kind of object it is', () => {
    const kind = (name: string, ...lines: string[]): unknown =>
      show({ 'one.object': xml('CustomObject', ...lines) }, [held(`CustomObject:${name}`, 'one.object')]).attributes[
        'kind'
      ];
    expect(
      ['Stall__c', 'Stall__mdt', 'Stall__e', 'Stall__x', 'Stall__b', 'Stall__kav', 'kiln__Stall__c', 'Case'].map(
        (name) => kind(name),
      ),
    ).toEqual([
      'custom-object',
      'custom-metadata-type',
      'platform-event',
      'external-object',
      'big-object',
      'knowledge-object',
      'custom-object',
      'standard-object',
    ]);
    expect(kind('Stall__c', '<customSettingsType>List</customSettingsType>')).toBe('custom-setting');
    // Without its file, an object with the ending of a custom one can be a custom setting.
    const without = (name: string): unknown => show({}, [held(`CustomObject:${name}`, null)]).attributes['kind'];
    expect(['Stall__c', 'Stall__mdt', 'Stall__zz', 'Case'].map(without)).toEqual([
      null,
      'custom-metadata-type',
      null,
      'standard-object',
    ]);
  });

  it('puts the fields only a description knows among those of the files', () => {
    const files = {
      [WHOLE]: xml('CustomObject', '<label>Stall</label>'),
      [FIELD]: xml('CustomField', '<fullName>Hatch__c</fullName>', '<type>Text</type>'),
    };
    const view = show(
      files,
      [
        held('CustomObject:Stall__c', WHOLE),
        held('CustomField:Stall__c.Hatch__c', FIELD),
        held('CustomField:Stall__c.Name', null),
        held('CustomField:Stall__c.Gone__c', null),
      ],
      [
        {
          by: 'org',
          name: 'Stall__c',
          fields: [
            field('Id', 'id'),
            field('Name', 'string'),
            field('hatch__C', 'string'),
            field('AwningId', 'reference', 'Awning'),
          ],
        },
      ],
    );
    expect(view.notShown).toBeNull();
    const fields = view.sections[0]?.items ?? [];
    expect(fields.map((one) => [one.key, one.name, one.attributes['type'], one.attributes['from']])).toEqual([
      [null, 'AwningId', 'reference', ['org']],
      // Something in the snapshot names it, and neither a file nor the org knows it.
      ['CustomField:stall__c.gone__c', 'gone__c', null, []],
      ['CustomField:stall__c.hatch__c', 'Hatch__c', 'Text', ['file']],
      [null, 'Id', 'id', ['org']],
      ['CustomField:stall__c.name', 'Name', 'string', ['org']],
    ]);
  });

  it('says which of its parts cannot be read, and shows the others', () => {
    const files = {
      [WHOLE]: xml('CustomObject', '<label>Stall</label>'),
      'one.xml': '<CustomField>',
      'two.xml': '<RecordType',
      'three.xml': xml('ValidationRule', '<active>true</active>'),
    };
    const components = [
      held('CustomObject:Stall__c', WHOLE),
      held('CustomField:Stall__c.Hatch__c', 'one.xml'),
      held('RecordType:Stall__c.Birch', 'two.xml'),
      held('ValidationRule:Stall__c.Timber', 'three.xml'),
    ];
    const view = show(files, components);
    expect(view.notShown).toEqual({
      reason: 'not-read',
      message: expect.stringMatching(
        /^2 of its parts cannot be read: Hatch__c, Birch\. The first: one\.xml, line \d+: /,
      ) as string,
    });
    expect(entries(view, 'fields')).toEqual([{ line: null, name: 'Hatch__c', from: ['unread-file'] }]);
    expect(entries(view, 'recordTypes')).toEqual([{ line: null, name: 'Birch' }]);
    expect(entries(view, 'validationRules')).toEqual([{ line: null, name: 'Timber', active: true }]);
    expect(show(files, components.slice(0, 2)).notShown?.message).toMatch(
      /^One of its parts cannot be read: Hatch__c\. /,
    );
  });

  it('keeps what its file says of a part that was read in another place', () => {
    // The first of two fields of one name is read, and a field that has a file of its own is read there.
    const files = {
      [WHOLE]: xml(
        'CustomObject',
        '<fields><fullName>Plank__c</fullName><type>Text</type></fields>',
        '<fields><fullName>Plank__c</fullName><type>Number</type></fields>',
        '<fields><fullName>Hatch__c</fullName><type>Date</type></fields>',
      ),
      [FIELD]: xml('CustomField', '<fullName>Hatch__c</fullName>', '<type>Text</type>'),
    };
    const view = show(files, [
      held('CustomObject:Stall__c', WHOLE),
      held('CustomField:Stall__c.Hatch__c', FIELD),
      held('CustomField:Stall__c.Plank__c', WHOLE),
    ]);
    expect(view.sections[0]?.items.map(({ name, line, attributes }) => [name, line, attributes['type']])).toEqual([
      ['Hatch__c', null, 'Text'],
      ['Plank__c', 3, 'Text'],
    ]);
    expect(said(view.elements)).toEqual([
      'fields(fullName=Plank__c type=Number)',
      'fields(fullName=Hatch__c type=Date)',
    ]);
  });
});

describe('what is inside a record of a custom metadata type', () => {
  const record = 'customMetadata/Lantern.Birch.md-meta.xml';
  const shownRecord = (...lines: string[]): ComponentView => {
    const root = `<CustomMetadata xmlns="${XMLNS}" xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance" xmlns:xsd="http://www.w3.org/2001/XMLSchema">`;
    return show({ [record]: [HEAD, root, ...lines, '</CustomMetadata>'].join('\n') }, [
      held('CustomMetadata:Lantern.Birch', record),
    ]);
  };

  it('gives every field with its value as the file writes it', () => {
    const view = shownRecord(
      '<label>Birch</label>',
      '<values><field>Note__c</field><value xsi:type="xsd:string">  two\n lines</value></values>',
      '<values><field>Empty__c</field><value xsi:type="xsd:string"></value></values>',
      '<values><field>None__c</field><value xsi:nil="true"/></values>',
      '<values><field>Bare__c</field></values>',
      '<values><field>On__c</field><value xsi:type="xsd:boolean">true</value></values>',
    );
    expect(view.sections[0]?.items.map(({ name, attributes }) => [name, attributes])).toEqual([
      ['Note__c', { type: 'string', value: '  two\n lines' }],
      ['Empty__c', { type: 'string', value: '' }],
      ['None__c', { type: null, value: null }],
      ['Bare__c', { type: null, value: null }],
      ['On__c', { type: 'boolean', value: 'true' }],
    ]);
    expect(view.elements).toEqual([]);
  });

  it('keeps what an entry writes under the name of the type, and a value whose tag says more', () => {
    const view = shownRecord(
      '<values><field>Note__c</field><value xsi:type="xsd:string">two</value><type>odd</type></values>',
      '<values><field>Kind__c</field><value xsi:type="xsd:string" grip="firm">oak</value></values>',
      '<values><field>Rate__c</field><value xsi:type="xsd:double">1</value><value xsi:type="xsd:double">2</value></values>',
      '<values><field>Due__c</field><value>soon</value><type>odd</type></values>',
    );
    expect(view.sections[0]?.items.map(({ name, attributes }) => [name, attributes])).toEqual([
      ['Note__c', { type: 'string', value: 'two', '(written)': { type: 'odd' } }],
      // A value that is not understood is as the file writes it, and its type is not known.
      ['Kind__c', { type: null, value: { 'xsi:type': 'xsd:string', grip: 'firm', '(text)': 'oak' } }],
      [
        'Rate__c',
        {
          type: null,
          value: [
            { 'xsi:type': 'xsd:double', '(text)': '1' },
            { 'xsi:type': 'xsd:double', '(text)': '2' },
          ],
        },
      ],
      // A value whose tag names no type has none, also where the entry writes an element of that name.
      ['Due__c', { type: null, value: 'soon', '(written)': { type: 'odd' } }],
    ]);
    expect(view.elements).toEqual([]);
  });

  it('keeps the text of a value that says it has none', () => {
    const view = shownRecord(
      '<values><field>Note__c</field><value xsi:nil="true">kept</value></values>',
      '<values><field>Kind__c</field><value xsi:nil="true" xsi:type="xsd:string">oak</value></values>',
      '<values><field>None__c</field><value xsi:nil="true" xsi:type="xsd:string"/></values>',
      '<values><field>Api_Token__c</field><value xsi:nil="true">abc123</value></values>',
      '<values><field>Rate__c</field><value xsi:nil="maybe" xsi:type="xsd:string">firm</value></values>',
      '<values><field>Due__c</field><value xsi:nil="false" xsi:type="xsd:string">soon</value></values>',
    );
    // A tag that says the value is none around a text says two things that do not go together. Both are shown.
    expect(view.sections[0]?.items.map(({ name, attributes }) => [name, attributes])).toEqual([
      ['Note__c', { type: null, value: { 'xsi:nil': 'true', '(text)': 'kept' } }],
      ['Kind__c', { type: null, value: { 'xsi:nil': 'true', 'xsi:type': 'xsd:string', '(text)': 'oak' } }],
      // A value that is none and holds nothing is none, of the type its tag names.
      ['None__c', { type: 'string', value: null }],
      ['Api_Token__c', { type: null, value: { 'xsi:nil': 'true', '(text)': '[REDACTED]' } }],
      // A tag that says neither that the value is none nor that it is one says something that is not understood, and
      // one that says the value is one says what goes without saying.
      ['Rate__c', { type: null, value: { 'xsi:nil': 'maybe', 'xsi:type': 'xsd:string', '(text)': 'firm' } }],
      ['Due__c', { type: 'string', value: 'soon' }],
    ]);
    expect(view.elements).toEqual([]);
  });

  it('masks a value whose field says that it is a secret', () => {
    const view = shownRecord(
      '<values><field>Api_Token__c</field><value xsi:type="xsd:string">abc123</value></values>',
      '<values><field>Shop_Password__c</field><value xsi:type="xsd:double">12.0</value></values>',
    );
    expect(entries(view, 'values')).toEqual([
      { line: 3, name: 'Api_Token__c', type: 'string', value: '[REDACTED]' },
      { line: 4, name: 'Shop_Password__c', type: 'double', value: '12.0' },
    ]);
  });
});

describe('a field whose name says that it is a secret', () => {
  it('is shown without its default value, alone and in the list of its object', () => {
    const whole = 'objects/Stall__c.object';
    const text = xml(
      'CustomObject',
      '<fields><fullName>Api_Token__c</fullName><defaultValue>&quot;abc123&quot;</defaultValue><type>Text</type></fields>',
      '<fields><fullName>Password_Age__c</fullName><defaultValue>90</defaultValue><type>Number</type></fields>',
    );
    const parts = [
      held('CustomField:Stall__c.Api_Token__c', whole),
      held('CustomField:Stall__c.Password_Age__c', whole),
    ];
    const files = snapshot({ [whole]: text }, parts);
    const list = showComponent(held('CustomObject:Stall__c', whole), files, null).sections[0]?.items;
    expect(list?.map(({ attributes }) => attributes['defaultValue'])).toEqual(['[REDACTED]', '90']);
    expect(parts.map((part) => showComponent(part, files, null).attributes['defaultValue'])).toEqual([
      '[REDACTED]',
      '90',
    ]);
    // The file of a field need not say its name.
    const path = 'objects/Stall__c/fields/Api_Token__c.field-meta.xml';
    const nameless = snapshot({ [path]: xml('CustomField', '<defaultValue>&quot;abc123&quot;</defaultValue>') });
    const shown = showComponent(held('CustomField:Stall__c.Api_Token__c', path), nameless, null);
    expect(shown.attributes['defaultValue']).toBe('[REDACTED]');
  });
});

describe('what is inside a record type and a field set', () => {
  it('keeps what an entry says beside the facts of a view', () => {
    const type = show(
      {
        'one.xml': xml(
          'RecordType',
          '<active>true</active>',
          '<picklistValues><picklist>Hatch__c</picklist><values><fullName>Birch</fullName><default>true</default></values><values><fullName>Timber</fullName><default>false</default><label>Wood</label></values></picklistValues>',
        ),
      },
      [held('RecordType:Stall__c.Birch', 'one.xml')],
    );
    expect(entries(type, 'picklistValues')).toEqual([
      { line: 4, name: 'Hatch__c', values: ['Birch', 'Timber'], default: ['Birch'] },
    ]);
    expect(said(type.elements)).toEqual(['picklistValues(values(label=Wood))']);

    // Salesforce encodes a character such as a slash in the name of a value here, and nowhere else.
    const values = ['In%2FOut', '50%'].map((name) => `<values><fullName>${name}</fullName></values>`).join('');
    const encoded = show(
      { 'one.xml': xml('RecordType', `<picklistValues><picklist>Hatch__c</picklist>${values}</picklistValues>`) },
      [held('RecordType:Stall__c.Birch', 'one.xml')],
    );
    expect(entries(encoded, 'picklistValues')).toEqual([{ line: 3, name: 'Hatch__c', values: ['In/Out', '50%'] }]);

    const set = show(
      {
        'two.xml': xml(
          'FieldSet',
          '<displayedFields><field>Hatch__c</field><isRequired>true</isRequired><note>x</note></displayedFields>',
        ),
      },
      [held('FieldSet:Stall__c.Front', 'two.xml')],
    );
    expect(entries(set, 'displayedFields')).toEqual([{ line: 3, name: 'Hatch__c', isRequired: true, note: 'x' }]);
    expect(entries(set, 'availableFields')).toEqual([]);
  });
});
