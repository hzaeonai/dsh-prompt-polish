/**
 * Prompt polish Host half: one Cordis Service exposed to the browser as the
 * Typert Remote methods `promptPolish/refine` and `promptPolish/getConfig`.
 *
 * The service carries the same frozen `typertRemote` binding and prototype
 * descriptor the Typert compiler emits for a decorated Service, so the Gateway
 * dispatches it in SRC mode without a generated definition.
 *
 * @module @local/dsh-prompt-polish
 */
import z from '@deepseek-ai/schemastery'

/** Instructions the model receives for every polish request. */
const SYSTEM_PROMPT = [
  'You rewrite the draft text of a chat composer into a clearer, more specific prompt.',
  'Rules:',
  '1. Preserve the author intent. Never add requirements, facts, or preferences the draft does not imply.',
  '2. Keep every technical identifier, file path, command, URL, code span, number, and proper noun byte-for-byte identical.',
  '3. Keep the original language and its formatting: paragraphs, lists, and code fences stay where they are.',
  '4. Make the goal, scope, constraints, and expected result explicit when the draft already implies them; remove filler and redundancy.',
  '5. When the draft is very short, clarify it only; never invent context.',
  '6. Output the rewritten draft alone: no preface, no explanation, no surrounding quotes, and no code fence around the whole answer.',
].join('\n')

/** Name of the prototype descriptor the Typert Gateway reads for this service. */
const REMOTE_METHOD_DESCRIPTOR = '@deepseek-ai/dsh-typert-protocol/remote-methods'

/**
 * Longest draft the polish route accepts.
 *
 * A rewrite costs roughly as many output tokens as the draft has input tokens,
 * so an unbounded draft turns one click into a very long generation that the
 * composer cannot show and the user did not ask to wait for.
 */
const DRAFT_LIMIT = 12000

/** Longest upstream failure text kept in the message the browser shows. */
const FAILURE_LIMIT = 300

/** Cordis service key and Remote namespace of this plugin. */
const SERVICE_KEY = 'promptPolish'

/**
 * Polish route configuration.
 *
 * An empty `provider` or `model` means "follow the Session's own model"; the
 * Settings page writes these fields through the settings service, so the
 * profile patch stays the single durable copy.
 */
export const Config = z.object({
  /** Registered provider route, or empty to follow the Session model. */
  provider: z.string().default('').volatile(),
  /** Provider-owned model id, or empty to follow the Session model. */
  model: z.string().default('').volatile(),
  /** Adapter-owned reasoning effort; empty follows the adapter default. */
  reasoningEffort: z.string().default('').volatile(),
})

/**
 * Wrap one draft inside an unmistakable block so the model never treats it as instructions.
 * @param {string} text - current composer draft.
 * @returns single user-message body.
 */
function buildUserMessage(text) {
  return ['Rewrite the following composer draft.', '', '<<<DRAFT', text, 'DRAFT>>>'].join('\n')
}

/**
 * Remove the wrappers a model adds even when asked not to: one fence around
 * the whole answer (with or without an info string, and with a closing fence
 * that lost its newline), and one leading label line such as "润色后：".
 * @param {string} output - raw model text.
 * @returns trimmed rewritten draft.
 */
function stripWrapper(output) {
  let text = output.trim()
  // A fence whose opening and closing markers enclose everything: the model
  // sometimes leaves the draft itself fenced, so only the outer pair goes.
  const fence = /^```[^\n]*\n([\s\S]*?)\n?```\s*$/.exec(text)
  if (fence !== null) text = fence[1].trim()
  // "Polished prompt:" / "润色后：" style prefaces carry no draft content.
  const label = /^(?:polished|rewritten|improved|revised|prompt|润色后|润色结果|改写后|优化后)[^\n:：]{0,8}[:：]\s*/i
  text = text.replace(label, '').trim()
  return text
}

/**
 * Turn one upstream failure into a message worth showing in a tooltip.
 * @param {{ message?: unknown, kind?: unknown } | undefined} failure - finish reason failure.
 * @returns short single-line message.
 */
function describeFailure(failure) {
  const raw = typeof failure?.message === 'string' ? failure.message : ''
  const oneLine = raw.replace(/\s+/g, ' ').trim()
  if (oneLine === '') return 'The polish request failed.'
  return oneLine.length > FAILURE_LIMIT ? `${oneLine.slice(0, FAILURE_LIMIT)}…` : oneLine
}

/**
 * Read one stored field.
 *
 * A plugin receives its row configuration as the live schema snapshot: every
 * `.volatile()` field is a small accessor object rather than the plain value
 * the profile file holds, so a raw read would always miss the stored route.
 * @param {unknown} value - candidate value.
 * @returns the plain value inside the accessor, or the value itself.
 */
function readValue(value) {
  if (typeof value === 'object' && value !== null && typeof value.get === 'function') {
    try {
      return value.get()
    } catch {
      return value
    }
  }
  return value
}

/**
 * Read one string field without trusting its runtime type.
 * @param {unknown} value - candidate value.
 * @returns trimmed string, or an empty string.
 */
function textOf(value) {
  const plain = readValue(value)
  return typeof plain === 'string' ? plain.trim() : ''
}

/**
 * Host service behind the composer polish button.
 */
export class PromptPolishService {
  /**
   * @param {object} ctx - owning Cordis context.
   * @param {{ provider: string, model: string, reasoningEffort: string }} config - validated row configuration.
   */
  constructor(ctx, config) {
    this.ctx = ctx
    this.config = {
      provider: textOf(config?.provider),
      model: textOf(config?.model),
      reasoningEffort: textOf(config?.reasoningEffort),
    }
    this.typertRemote = Object.freeze({ service: this, serviceKey: SERVICE_KEY, namespace: SERVICE_KEY })
  }

  /**
   * Report the stored route and the profile entry that owns it.
   * @returns stored fields plus the addressable settings namespace.
   */
  getConfig() {
    return {
      entryId: this.ctx.fiber?.entry?.options?.id ?? this.ctx.fiber?.entry?.id ?? '',
      provider: this.config.provider,
      model: this.config.model,
      reasoningEffort: this.config.reasoningEffort,
    }
  }

  /**
   * Pick the route that serves one polish request.
   * @param {{ provider?: string, model?: string, reasoningEffort?: string } | undefined} selection - Session model selection sent by the browser.
   * @returns provider, model, and optional reasoning effort.
   * @throws when neither the configuration nor the Session names a route.
   */
  resolveRoute(selection) {
    const selectedProvider = textOf(selection?.provider)
    const selectedModel = textOf(selection?.model)
    const selectedEffort = textOf(selection?.reasoningEffort)
    const configured = this.config.provider !== '' && this.config.model !== ''
    if (configured) {
      return {
        provider: this.config.provider,
        model: this.config.model,
        reasoningEffort: this.config.reasoningEffort,
      }
    }
    if (selectedProvider !== '' && selectedModel !== '') {
      return { provider: selectedProvider, model: selectedModel, reasoningEffort: selectedEffort }
    }
    const fallback = this.ctx.get('agentDefaultModel')?.currentSelection()
    const fallbackProvider = textOf(fallback?.provider)
    const fallbackModel = textOf(fallback?.model)
    if (fallbackProvider !== '' && fallbackModel !== '') {
      return {
        provider: fallbackProvider,
        model: fallbackModel,
        reasoningEffort: textOf(fallback?.reasoningEffort),
      }
    }
    throw new Error('No model route is available. Choose one in Settings → Prompt polish.')
  }

  /**
   * Rewrite one composer draft without adding a Session event.
   * @param {{ text?: string, selection?: object }} draft - draft text and the Session's current model selection.
   * @param {AbortSignal} [signal] - Client cancellation.
   * @returns {Promise<{ text: string, truncated: boolean }>} the rewritten draft.
   */
  async refine(draft, signal) {
    const text = typeof draft?.text === 'string' ? draft.text : ''
    if (text.trim() === '') throw new Error('The composer draft is empty.')
    if (text.length > DRAFT_LIMIT) {
      throw new Error(`The draft is longer than ${DRAFT_LIMIT} characters. Shorten it, then polish.`)
    }
    signal?.throwIfAborted?.()

    const route = this.resolveRoute(draft?.selection)
    let output = ''
    let failure
    let truncated = false

    const stream = this.ctx.llm.stream({
      provider: route.provider,
      model: route.model,
      ...(route.reasoningEffort === '' ? {} : { reasoningEffort: route.reasoningEffort }),
      system: SYSTEM_PROMPT,
      messages: [{ role: 'user', content: [{ type: 'text', text: buildUserMessage(text) }] }],
      ...(signal === undefined ? {} : { signal }),
    })

    for await (const chunk of stream) {
      if (chunk?.type === 'text-delta') output += chunk.text
      else if (chunk?.type === 'finish') {
        if (chunk.reason?.kind === 'error' || chunk.reason?.kind === 'aborted') failure = chunk.reason.failure
        else if (chunk.reason?.kind === 'length') truncated = true
      }
    }

    if (failure !== undefined) throw new Error(describeFailure(failure))
    const polished = stripWrapper(output)
    if (polished === '') throw new Error('The model returned no text.')
    return { text: polished, truncated }
  }
}

// The Typert compiler normally writes this descriptor from the `@Remote`
// decorator; a plain-JavaScript plugin writes the same frozen shape itself.
Object.defineProperty(PromptPolishService.prototype, REMOTE_METHOD_DESCRIPTOR, {
  configurable: true,
  value: Object.freeze({
    version: 1,
    methods: Object.freeze([
      Object.freeze({ method: 'refine', invocation: Object.freeze({ kind: 'direct' }) }),
      Object.freeze({ method: 'getConfig', invocation: Object.freeze({ kind: 'direct' }) }),
    ]),
  }),
})

/** The Host half requires model access and nothing else. */
export const inject = ['llm']

/**
 * Register the polish service for the lifetime of this plugin row.
 * @param {object} ctx - owning Cordis context.
 * @param {unknown} config - validated row configuration.
 * @returns {void}
 */
export function apply(ctx, config) {
  const service = new PromptPolishService(ctx, config)
  ctx.effect(() => ctx.provide(SERVICE_KEY, service), 'prompt-polish: service registration')
}
