import { describe, expect, it } from 'vitest';
import { notesOn } from '../src/extraction/noted.ts';

describe('notes on objects', () => {
  it('give back what was set for an object, and the last of it', () => {
    const notes = notesOn<object, string>();
    const [first, second] = [{ text: 'a' }, { text: 'a' }];
    expect(notes.get(first)).toBeUndefined();
    notes.set(first, 'of the first');
    expect(notes.get(first)).toBe('of the first');
    expect(notes.get(second)).toBeUndefined();
    notes.set(first, 'again');
    expect(notes.get(first)).toBe('again');
  });

  it('are not on a copy of the object, and change nothing of it that other code sees', () => {
    const notes = notesOn<object, number>();
    const one = { text: 'a', at: { line: 1, column: 2 } };
    const list = ['a', 'b'];
    notes.set(one, 1);
    notes.set(list, 2);
    expect(notes.get({ ...one })).toBeUndefined();
    expect(notes.get([...list])).toBeUndefined();
    expect(Reflect.ownKeys(one)).toEqual(['text', 'at']);
    expect(JSON.stringify([one, list])).toBe('[{"text":"a","at":{"line":1,"column":2}},["a","b"]]');
    expect(one).toEqual({ text: 'a', at: { line: 1, column: 2 } });
  });

  it('of two kinds on one object do not mix', () => {
    const [names, sizes] = [notesOn<object, string>(), notesOn<object, number>()];
    const one = {};
    names.set(one, 'one');
    expect(sizes.get(one)).toBeUndefined();
    sizes.set(one, 1);
    expect([names.get(one), sizes.get(one)]).toEqual(['one', 1]);
  });

  it('keep a value that is `false` as it is', () => {
    const notes = notesOn<object, boolean>();
    const one = {};
    notes.set(one, false);
    expect(notes.get(one)).toBe(false);
  });
});
