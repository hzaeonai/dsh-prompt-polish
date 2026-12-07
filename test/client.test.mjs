import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'

const source = readFileSync(new URL('../client.js', import.meta.url), 'utf8')

const stubs = {
  react: { createElement: () => null, useState: () => [undefined, () => {}], useEffect: () => {}, useRef: () => ({ current: undefined }) },
  zod: { object: () => ({ optional: () => ({}) }), string: () => ({ optional: () => ({}) }), boolean: () => ({ optional: () => ({}) }), number: () => ({ optional: () => ({}) }) },
}

let spec
globalThis.window = { __ModuleLoader__: { load: (loaded) => { spec = loaded } } }
await import('../client.js')

test('the browser half registers one module and builds its API', () => {
  assert.equal(spec.id, '@local/dsh-prompt-polish')
  const api = spec.factory((name) => {
    assert.ok(Object.hasOwn(stubs, name), `unexpected module ${name}`)
    return stubs[name]
  })
  assert.deepEqual(api.inject, ['remote'])
  assert.equal(typeof api.apply, 'function')
})

// The browser half is one self-contained bundle, so its countdown window is
// checked at the source instead of being imported as a module.
test('offers undo for five seconds after a rewrite', () => {
  assert.match(source, /const UNDO_WINDOW_MS = 5000\b/)
  // The ring transition lasts exactly the window, so the countdown and the
  // button state change together.
  assert.match(source, /stroke-dashoffset \$\{UNDO_WINDOW_MS\}ms linear/)
  assert.match(source, /expireAt: Date\.now\(\) \+ UNDO_WINDOW_MS/)
})

test('the undo click restores the draft the rewrite replaced', () => {
  assert.match(source, /inputActions\.setDraft\(snapshot\.before\)/)
  assert.match(source, /if \(undo !== null\) \{\s*onUndo\(\)/)
})

test('sending the draft closes the undo window', () => {
  assert.match(source, /if \(phase !== 'plain'\) setUndo\(null\)/)
})