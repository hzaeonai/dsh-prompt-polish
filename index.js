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
 * Remove a fence the model may still wrap the whole answer in.
 * @param {string} output - raw model text.
 * @returns trimmed rewritten draft.
 */
function stripWrapper(output) {
  let text = output.trim()
  const fence = /^```[^\n]*\n([\s\S]*?)\n```$/.exec(text)
  if (fence !== null) text = fence[1].trim()
  return text
}

/**
 * Read one string field without trusting its runtime type.
 * @param {unknown} value - candidate value.
 * @returns trimmed string, or an empty string.
 */
function textOf(value) {
  return typeof value === 'string' ? value.trim() : ''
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
   * @returns {Promise<{ text: string }>} the rewritten draft.
   */
  async refine(draft, signal) {
    const text = typeof draft?.text === 'string' ? draft.text : ''
    if (text.trim() === '') throw new Error('The composer draft is empty.')
    signal?.throwIfAborted?.()

    const route = this.resolveRoute(draft?.selection)
    let output = ''
    let failure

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
      else if (chunk?.type === 'finish' && (chunk.reason?.kind === 'error' || chunk.reason?.kind === 'aborted')) {
        failure = chunk.reason.failure
      }
    }

    if (failure !== undefined) throw new Error(failure.message)
    const polished = stripWrapper(output)
    if (polished === '') throw new Error('The model returned no text.')
    return { text: polished }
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
