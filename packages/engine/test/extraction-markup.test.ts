/**
 * The reader of the markup of a Lightning component (decision records 0094 and 0095): the elements of a template,
 * their attributes and the element around each, the texts between the tags, and how it steps over what holds no
 * element. That it reads every template and every file of markup of an Aura component of the public codebases without
 * stopping is held by `extraction-corpora.test.ts`.
 */
import { describe, expect, it } from 'vitest';
import { readMarkup, type MarkupReading } from '../src/extraction/markup.ts';

/** Each element as `name<parent` with its attributes as `name=value`, `name` alone where it has no value. */
const shown = (reading: MarkupReading): string[] =>
  reading.elements.map((element) => {
    const parent = element.parent === -1 ? '' : `<${reading.elements[element.parent]?.name ?? '?'}`;
    const attributes = element.attributes.map((one) => (one.value === null ? one.name : `${one.name}=${one.value}`));
    return [`${element.name}${parent}`, ...attributes].join(' ');
  });

describe('the reader of markup', () => {
  it('reads each element with its attributes, written in quotes, in braces, bare or without a value', () => {
    const text = [
      '<template>',
      '    <lightning-card title="Invoices" icon-name=\'standard:account\'>',
      '        <c-invoice-badge status={status} onselect={handle} hidden data-id=one></c-invoice-badge>',
      '        <input value = "a b" disabled/>',
      '        <p class="x">a < b, and a > b</p>',
      "        <c-five 'odd'></c-five>",
      '    </lightning-card>',
      '</template>',
      '',
    ].join('\n');
    const reading = readMarkup(text);
    expect(reading.stop).toBeNull();
    expect(shown(reading)).toEqual([
      'template',
      'lightning-card<template title=Invoices icon-name=standard:account',
      'c-invoice-badge<lightning-card status={status} onselect={handle} hidden data-id=one',
      'input<lightning-card value=a b disabled',
      'p<lightning-card class=x',
      "c-five<lightning-card ' odd '",
    ]);
    // Each place is that of the first character of the name, or of the value after its quote.
    for (const element of reading.elements) {
      expect(text.slice(element.start, element.start + element.name.length)).toBe(element.name);
      for (const attribute of element.attributes) {
        expect(text.slice(attribute.start, attribute.start + attribute.name.length)).toBe(attribute.name);
        const value = attribute.value ?? attribute.name;
        expect(text.slice(attribute.valueStart, attribute.valueStart + value.length)).toBe(value);
      }
    }
  });

  it('opens no element that has no end tag, or that closes itself, and closes those an end tag leaves open', () => {
    const text = [
      '<div><BR><img src=a/><img src="b"><c-one/><span>',
      '<c-two></c-two>',
      '</div>',
      '<C-Three></c-THREE>',
      '</nothing>',
      '<c-four></c-four>',
    ].join('\n');
    expect(shown(readMarkup(text))).toEqual([
      'div',
      'BR<div',
      'img<div src=a',
      'img<div src=b',
      'c-one<div',
      'span<div',
      'c-two<span',
      'C-Three',
      'c-four',
    ]);
  });

  it('steps over comments, declarations, the content of a script or a style, and a brace that holds a space', () => {
    const text = [
      '<?xml version="1.0" encoding="UTF-8"?>',
      '<?instruction a > <c-in-instruction> ?>',
      '<!DOCTYPE html>',
      '<!-- a > b <c-in-comment></c-in-comment> -->',
      '<![CDATA[ a > b <c-in-data> ]]>',
      '<script>if (a <c-in-script) {}</SCRIPT>',
      '<STYLE>p::after { content: "<c-in-style>"; }</style>',
      '<c-after value={a > b ? one : two} label="</c-x>"></c-after>',
    ].join('\n');
    const reading = readMarkup(text);
    expect(shown(reading)).toEqual(['script', 'STYLE', 'c-after value={a > b ? one : two} label=</c-x>']);
    expect(reading.stop).toBeNull();
  });

  it('stops at what is not closed, says where and in what, and keeps what it read before', () => {
    const cases: [string, string, 'comment' | 'tag'][] = [
      ['<c-one></c-one>\n<!-- open\n<c-two></c-two>', '<!--', 'comment'],
      ['<c-one></c-one>\n<![CDATA[ open\n<c-two></c-two>', '<![CDATA[', 'comment'],
      ['<c-one></c-one>\n<!DOCTYPE html\n', '<!DOCTYPE', 'tag'],
      ['<c-one></c-one>\n<c-two value="open></c-two>', '<c-two', 'tag'],
      ['<c-one></c-one>\n<c-two value={open></c-two>', '<c-two', 'tag'],
      ['<c-one></c-one>\n<c-two label', '<c-two', 'tag'],
      ['<c-one></c-one>\n</c-one', '</c-one', 'tag'],
    ];
    for (const [text, at, what] of cases) {
      const reading = readMarkup(text);
      expect(reading.elements.map((one) => one.name)).toEqual(['c-one']);
      expect(reading.stop).toEqual({ at: text.lastIndexOf(at), what });
    }
  });

  it('ends after the start tag of the first element where it is asked for that one only', () => {
    const text = '<?xml version="1.0"?>\n<!-- <b> -->\ntext <a one="1" two>\n  <b/>\n  <!-- open\n';
    const reading = readMarkup(text, 'first-element');
    expect(reading.elements.map((one) => [one.name, one.attributes.map((each) => each.name)])).toEqual([
      ['a', ['one', 'two']],
    ]);
    // What is not closed after it stops nothing, and the whole file still stops at it.
    expect(reading.stop).toBeNull();
    expect(readMarkup(text).stop).toEqual({ at: text.indexOf('<!-- open'), what: 'comment' });
    expect(readMarkup(text, 'end')).toEqual(readMarkup(text));
    // It stops as the whole file does where the first start tag does not end, or a comment before it.
    for (const broken of ['<a one="1', '<a one="1" ', '<!-- open\n<a/>', '<?xml <a/>']) {
      expect(readMarkup(broken, 'first-element'), broken).toEqual(readMarkup(broken));
      expect(readMarkup(broken).stop, broken).not.toBeNull();
    }
    expect(readMarkup('no element', 'first-element')).toEqual(readMarkup('no element'));
  });

  it('gives the texts between the tags, each at its place, and none of what is no text', () => {
    const text = [
      '<aura:component>',
      '    Before {!v.a < v.b} and </ > after',
      '    <p>inside<br/>next</p><!-- a comment -->tail<![CDATA[ data ]]><?instruction ?><!DOCTYPE html>',
      '    <script>var a = "{!v.script}";</script><style>.a {}</style>',
      '    <b></b>',
      '</aura:component>',
      'end',
    ].join('\n');
    const reading = readMarkup(text);
    expect(reading.stop).toBeNull();
    expect(reading.texts.map((one) => one.text.trim()).filter((one) => one !== '')).toEqual([
      // A `<` that starts no tag is text, and does not end the text.
      'Before {!v.a < v.b} and </ > after',
      'inside',
      'next',
      'tail',
      'end',
    ]);
    // Each text stands at its place, they are in the order of the file, and no two overlap.
    let before = 0;
    for (const one of reading.texts) {
      expect(one.text).not.toBe('');
      expect(text.slice(one.start, one.start + one.text.length)).toBe(one.text);
      expect(one.start).toBeGreaterThanOrEqual(before);
      before = one.start + one.text.length;
    }
    // A text alone, and a file that ends in a text.
    expect(readMarkup('only a < b').texts).toEqual([{ start: 0, text: 'only a < b' }]);
    expect(readMarkup('<p>a</p>b').texts).toEqual([
      { start: 3, text: 'a' },
      { start: 8, text: 'b' },
    ]);
    expect(readMarkup('').texts).toEqual([]);
  });

  it('keeps the texts before the place where it stops, and none after it', () => {
    const cases: [string, string[]][] = [
      ['one<p>two</p>three<!-- open four', ['one', 'two', 'three']],
      ['one<p title="open>two', ['one']],
      ['one<p>two<![CDATA[ open', ['one', 'two']],
      ['one<p>two</p', ['one', 'two']],
    ];
    for (const [text, texts] of cases) {
      const reading = readMarkup(text);
      expect(reading.stop).not.toBeNull();
      expect(reading.texts.map((one) => one.text)).toEqual(texts);
    }
  });
});
