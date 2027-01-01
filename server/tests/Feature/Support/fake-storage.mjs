/** The browser's two storages for a page started under `node`: what `localStorage` and `sessionStorage` answer, and nothing kept. */

export class FakeStorage {
    #held = new Map();

    getItem(key) { return this.#held.get(key) ?? null; }

    setItem(key, text) { this.#held.set(key, String(text)); }
}

/** Both put behind the globals a page reads. Defined, not assigned: `node` has accessors of its own by those names. */
export function openStorages() {
    for (const name of ['localStorage', 'sessionStorage']) {
        Object.defineProperty(globalThis, name, { value: new FakeStorage(), configurable: true });
    }
}
