import assert from 'node:assert/strict'
import test from 'node:test'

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
