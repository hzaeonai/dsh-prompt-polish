import assert from 'node:assert/strict'
import test from 'node:test'
import { Config, PromptPolishService } from '../index.js'

/** Build a service whose model stream yields the given chunks. */
function serviceWith(chunks, config = { provider: 'test-provider', model: 'test-model' }) {
  const calls = { stream: undefined }
  const ctx = {
    fiber: { entry: { options: { id: 'prompt-polish' } } },
    get: () => undefined,
    llm: {
      stream(options) {
        calls.stream = options
        return (async function* generate() {
          for (const chunk of chunks) yield chunk
        })()
      },
    },
  }
  return { service: new PromptPolishService(ctx, Config(config)), calls }
}

const delta = text => ({ type: 'text-delta', text })
const finish = kind => ({ type: 'finish', reason: { kind } })

test('leaves the output budget to the model route', async () => {
  // The plugin must not pin its own budget: the provider model owns it, so the
  // request carries whatever Settings → Models configured for that route.
  const { service, calls } = serviceWith([delta('clear draft'), finish('stop')])
  const result = await service.refine({ text: 'vague draft' })
  assert.equal('maxTokens' in calls.stream, false)
  assert.equal(result.text, 'clear draft')
  assert.equal(result.truncated, false)
})

test('strips one wrapping fence and a label preface', async () => {
  const fenced = serviceWith([delta('```markdown\nfix the parser\n```'), finish('stop')])
  assert.equal((await fenced.service.refine({ text: 'draft' })).text, 'fix the parser')

  const labelled = serviceWith([delta('润色后：fix the parser'), finish('stop')])
  assert.equal((await labelled.service.refine({ text: 'draft' })).text, 'fix the parser')
})

test('keeps a fence that belongs to the draft itself', async () => {
  const { service } = serviceWith([delta('Use this:\n\n```js\nconst a = 1\n```'), finish('stop')])
  assert.equal((await service.refine({ text: 'draft' })).text, 'Use this:\n\n```js\nconst a = 1\n```')
})

test('reports a truncated answer instead of pretending it is complete', async () => {
  const { service } = serviceWith([delta('half of the dr'), finish('length')])
  const result = await service.refine({ text: 'draft' })
  assert.equal(result.truncated, true)
})

test('collapses an upstream failure into one short line', async () => {
  const failure = { type: 'finish', reason: { kind: 'error', failure: { message: `429 too many\nrequests  ${'x'.repeat(600)}` } } }
  const { service } = serviceWith([failure])
  await assert.rejects(service.refine({ text: 'draft' }), (error) => {
    assert.ok(!error.message.includes('\n'))
    assert.ok(error.message.length <= 301)
    assert.ok(error.message.startsWith('429 too many requests'))
    return true
  })
})

test('rejects an oversized draft before calling the model', async () => {
  const { service, calls } = serviceWith([delta('never'), finish('stop')])
  await assert.rejects(service.refine({ text: 'a'.repeat(12001) }), /12000/)
  assert.equal(calls.stream, undefined)
})

test('rejects an empty draft and an empty answer', async () => {
  const empty = serviceWith([finish('stop')])
  await assert.rejects(empty.service.refine({ text: '   ' }), /empty/)
  const silent = serviceWith([delta('   '), finish('stop')])
  await assert.rejects(silent.service.refine({ text: 'draft' }), /no text/)
})

test('honours a cancelled request', async () => {
  const controller = new AbortController()
  controller.abort()
  const { service } = serviceWith([delta('x'), finish('stop')])
  await assert.rejects(service.refine({ text: 'draft' }, controller.signal))
})
