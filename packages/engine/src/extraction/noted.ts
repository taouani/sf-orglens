/** What was worked out of objects, by the object (`notesOn`). */
export interface Notes<K extends object, V> {
  get(of: K): V | undefined;
  set(of: K, value: V): void;
}

/** A class whose constructor gives back the object it is handed: a class below it adds its private field to that one. */
const Itself = function (of: object): object {
  return of;
} as unknown as new (of: object) => object;

/**
 * Keeps what was worked out of an object with the object itself (decision record 0265). A `WeakMap` says the same, but
 * where millions of small objects are asked it takes several times as long, and the garbage collector goes through each
 * of its entries again and again. What is kept is a private field: a copy of the object (`{ ...piece }`) does not have
 * it, and nothing but these notes sees it. The object must be one that can be extended.
 */
export function notesOn<K extends object, V>(): Notes<K, V> {
  return class Noted extends Itself {
    #value: V;

    constructor(of: K, value: V) {
      super(of);
      this.#value = value;
    }

    static get(of: K): V | undefined {
      return #value in of ? (of as unknown as Noted).#value : undefined;
    }

    static set(of: K, value: V): void {
      if (#value in of) (of as unknown as Noted).#value = value;
      else new Noted(of, value);
    }
  };
}
