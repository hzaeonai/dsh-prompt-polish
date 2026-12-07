/**
 * Prompt polish browser half: mounts the Generated-Remote contribution and
 * registers one composer control beside the model selector.
 *
 * The contribution normally comes from the Typert generator; this plain
 * JavaScript plugin builds the same lazy shape itself.
 */
window.__ModuleLoader__.load({
  id: '@local/dsh-prompt-polish',
  factory(require) {
    const React = require('react')
    const zod = require('zod')
    const h = React.createElement
    const NS = 'promptPolish'

    /* ------------------------------------------------------------------ *
     * Remote contribution (port of createTypertRemoteInfo)               *
     * ------------------------------------------------------------------ */

    function createTypertRemoteInfo(spec, zodRuntime) {
      return new RemoteInfo(spec, zodRuntime)
    }

    class RemoteInfo {
      constructor(spec, zodRuntime) {
        this.spec = spec
        this.zod = zodRuntime
        this.index = undefined
      }

      get package() { return this.spec.package }

      get descriptors() { return this.resolve().descriptors }

      get methods() { return this.resolve().methods }

      resolve() {
        if (this.index !== undefined) return this.index
        const zodRuntime = this.zod
        const descriptors = []
        const methods = Object.create(null)
        for (const [endpoint, definition] of Object.entries(this.spec.methods)) {
          const separator = endpoint.indexOf('/')
          const namespace = endpoint.slice(0, separator)
          const method = endpoint.slice(separator + 1)
          const parameters = definition.parameters.map(parameter => ({
            ...parameter,
            wire: parameter.wire ?? parameter.name,
          }))
          const descriptor = {
            ...definition,
            id: `${this.spec.package}#${endpoint}`,
            namespace,
            method,
            parameters,
            result: definition.result.description === undefined
              ? definition.result
              : new ResultValue(definition.result),
          }
          if (definition.invocation.kind === 'direct') {
            const inputs = []
            const direct = Object.assign(descriptor, {
              input(options) {
                const strict = options?.strict === true
                if (inputs[strict ? 1 : 0] === undefined) {
                  inputs[strict ? 1 : 0] = new NamedInput(parameters, strict, zodRuntime)
                }
                return inputs[strict ? 1 : 0]
              },
              invoke(remote, input, signal) {
                const named = input
                const values = parameters.map(parameter => named[parameter.wire])
                if (definition.cancellation !== undefined) values.push(signal)
                const receiver = Reflect.get(remote, namespace)
                const call = Reflect.get(receiver, method)
                return call.apply(receiver, values)
              },
            })
            methods[endpoint] = direct
          }
          descriptors.push(descriptor)
        }
        this.index = { descriptors, methods: methods }
        return this.index
      }
    }

    class NamedInput {
      constructor(parameters, strict, zodRuntime) {
        this.parameters = parameters
        this.strict = strict
        this.zod = zodRuntime
        this.schema = undefined
        this.projection = undefined
        this.create = () => {
          if (this.schema === undefined) {
            this.schema = this.zod.strictObject(Object.fromEntries(this.parameters.map(parameter => {
              const value = this.codec(parameter).create()
              return [parameter.wire, optional(parameter) ? value.optional() : value.nonoptional()]
            })))
          }
          return this.schema
        }
      }

      codec(parameter) {
        return this.strict ? parameter.strictCodec : parameter.codec
      }

      get jsonSchema() { return this.project().jsonSchema }

      get jsonSchemaError() { return this.project().jsonSchemaError }

      project() {
        if (this.projection !== undefined) return this.projection
        const unavailable = this.parameters.find(parameter => this.codec(parameter).jsonSchema === undefined)
        if (unavailable !== undefined) {
          this.projection = {
            jsonSchemaError: this.codec(unavailable).jsonSchemaError ?? `No JSON Schema for parameter ${unavailable.wire}`,
          }
          return this.projection
        }
        this.projection = {
          jsonSchema: {
            type: 'object',
            properties: Object.fromEntries(this.parameters.map(parameter => [parameter.wire, {
              ...this.codec(parameter).jsonSchema,
              ...(parameter.description === undefined ? {} : { description: parameter.description }),
            }])),
            required: this.parameters.filter(parameter => !optional(parameter)).map(parameter => parameter.wire),
            additionalProperties: false,
          },
        }
        return this.projection
      }
    }

    class ResultValue {
      constructor(spec) {
        this.spec = spec
        this.projection = undefined
      }

      get mode() { return this.spec.mode }

      get typeSymbol() { return this.spec.typeSymbol }

      get create() { return this.spec.create }

      get decode() { return this.spec.decode }

      get encode() { return this.spec.encode }

      get description() { return this.spec.description }

      get jsonSchemaError() { return this.spec.jsonSchemaError }

      get jsonSchema() {
        if (this.projection === undefined) {
          const schema = this.spec.jsonSchema
          this.projection = { value: schema === undefined ? undefined : { ...schema, description: this.spec.description } }
        }
        return this.projection.value
      }
    }

    function optional(parameter) {
      return parameter.source === 'json' && parameter.acceptsUndefined === true
    }

    const requestSchema = () => zod.object({ text: zod.string() })
    const requestJson = { type: 'object', properties: { text: { type: 'string' } }, required: ['text'], additionalProperties: false }
    const requestCodec = (description) => ({
      mode: 'strict',
      typeSymbol: '@local/dsh-prompt-polish#PolishRequest',
      create: requestSchema,
      jsonSchema: requestJson,
    })

    const contribution = createTypertRemoteInfo({
      package: '@local/dsh-prompt-polish',
      methods: {
        'promptPolish/refine': {
          service: 'promptPolish',
          description: 'Rewrite one composer draft into a clearer prompt.',
          invocation: { kind: 'direct' },
          parameters: [
            {
              name: 'draft',
              description: 'draft text to rewrite.',
              source: 'json',
              codec: requestCodec(),
              strictCodec: requestCodec(),
            },
          ],
          cancellation: { parameter: 'signal' },
          result: {
            mode: 'strict',
            typeSymbol: '@local/dsh-prompt-polish#PolishResult',
            create: () => zod.object({ text: zod.string(), truncated: zod.boolean().optional() }),
            description: 'rewritten draft.',
            jsonSchema: {
              type: 'object',
              properties: { text: { type: 'string' }, truncated: { type: 'boolean' } },
              required: ['text'],
              additionalProperties: false,
            },
          },
        },
        'promptPolish/getConfig': {
          service: 'promptPolish',
          description: 'Read the stored polish route.',
          invocation: { kind: 'direct' },
          parameters: [],
          result: {
            mode: 'strict',
            typeSymbol: '@local/dsh-prompt-polish#PolishConfig',
            create: () => zod.object({
              entryId: zod.string(),
              provider: zod.string(),
              model: zod.string(),
              reasoningEffort: zod.string(),
            }),
            description: 'stored route and its settings namespace.',
            jsonSchema: {
              type: 'object',
              properties: {
                entryId: { type: 'string' },
                provider: { type: 'string' },
                model: { type: 'string' },
                reasoningEffort: { type: 'string' },
              },
              required: ['entryId', 'provider', 'model', 'reasoningEffort'],
              additionalProperties: false,
            },
          },
        },
      },
    }, zod)

    /* ------------------------------------------------------------------ *
     * Composer control                                                    *
     * ------------------------------------------------------------------ */

    const dictionaries = {
      en: {
        label: 'Polish prompt',
        busy: 'Polishing…',
        empty: 'Type a prompt first',
        locked: 'The draft is busy right now',
        blocked: 'Polish is unavailable while the draft holds references or a command',
        failed: 'Polish failed',
        emptyResult: 'The model returned no text',
        done: 'Prompt polished',
        undo: 'Undo polish',
        undoTip: 'to undo',
        tooLong: 'The draft is longer than 12000 characters. Shorten it, then polish.',
        truncated: 'The answer hit the model output limit. Switch model or shorten the draft.',
        timedOut: 'The polish request timed out. Try again or shorten the draft.',
        sectionTitle: 'Prompt polish',
        settingsIntro: 'Choose which model rewrites the composer draft. Follow the Session model by default.',
        modeSession: 'Follow the Session model',
        modeSessionHint: 'Each polish request uses whatever model the current conversation is set to.',
        modeCustom: 'Use a fixed model',
        modeCustomHint: 'Every polish request uses the model selected below, in every conversation.',
        providerLabel: 'Provider',
        modelLabel: 'Model',
        effortLabel: 'Reasoning effort',
        effortDefault: 'Model default',
        defaultRoute: 'Current default',
        save: 'Save',
        saving: 'Saving…',
        saved: 'Saved. The change applies to the next polish request.',
        saveFailed: 'Could not save the model',
        loadFailed: 'Could not load the prompt polish settings',
        customProviderHint: 'Custom providers are added in Settings → Models. Once added, they appear in the Provider list here.',
        noModels: 'No routable model is available yet.',
      },
      zh: {
        label: '润色提示词',
        busy: '正在润色…',
        empty: '先输入提示词',
        locked: '草稿当前不可编辑',
        blocked: '草稿包含引用或命令时无法润色',
        failed: '润色失败',
        emptyResult: '模型没有返回内容',
        done: '已润色',
        undo: '撤回润色',
        undoTip: '内可撤回',
        tooLong: '草稿超过 12000 字，请先缩短再润色',
        truncated: '输出达到模型输出上限被截断，换个模型或缩短草稿再试',
        timedOut: '润色请求超时，请重试或缩短草稿',
        sectionTitle: '提示词润色',
        settingsIntro: '选择用哪个模型改写输入框草稿。默认跟随当前会话的模型。',
        modeSession: '跟随当前会话模型',
        modeSessionHint: '每次润色都用当前对话正在使用的模型。',
        modeCustom: '固定使用指定模型',
        modeCustomHint: '所有对话的润色都使用下面选定的模型。',
        providerLabel: '供应商',
        modelLabel: '模型',
        effortLabel: '推理强度',
        effortDefault: '模型默认',
        defaultRoute: '当前默认',
        save: '保存',
        saving: '正在保存…',
        saved: '已保存，下次润色生效。',
        saveFailed: '无法保存模型设置',
        loadFailed: '无法读取提示词润色设置',
        customProviderHint: '自定义供应商请到「设置 → 模型」添加；添加后会出现在上面的供应商列表里。',
        noModels: '还没有可用的模型路由。',
      },
    }

    // Mirrors the Host guard: the same draft limit and the same wait before the
    // control gives up on a request the model never answers.
    const DRAFT_LIMIT = 12000
    const REQUEST_TIMEOUT_MS = 90000

    // After a rewrite the button turns into Undo for a moment, so a draft the
    // user does not like costs one click instead of a manual restore. The same
    // wait keeps the next polish from overwriting the result too eagerly.
    const UNDO_WINDOW_MS = 5000

    // Navigation-sized sparkle: runs to the viewBox edges so it reads at the
    // same weight as the other 16px settings glyphs (the composer mark's
    // smaller star plus companion dots collapses at that size).
    const SPARKLE_SMALL = 'M9.937 15.5A2 2 0 0 0 8.5 14.063l-6.135-1.582a.5.5 0 0 1 0-.962L8.5 9.936A2 2 0 0 0 9.937 8.5l1.582-6.135a.5.5 0 0 1 .963 0L14.063 8.5A2 2 0 0 0 15.5 9.937l6.135 1.581a.5.5 0 0 1 0 .964L15.5 14.063a2 2 0 0 0-1.437 1.437l-1.582 6.135a.5.5 0 0 1-.963 0z'

    // Composer mark: a gradient-filled sparkle with a satellite star. A 16px
    // monochrome outline disappears against the near-white composer, and the
    // gradient ties the control to the blue submit action beside it.
    const SPARKLE_FILL = 'M11.2 3.1c.36 0 .67.23.78.57l1.02 3.24a3.4 3.4 0 0 0 2.2 2.2l3.24 1.02a.79.79 0 0 1 0 1.52l-3.24 1.02a3.4 3.4 0 0 0-2.2 2.2l-1.02 3.24a.79.79 0 0 1-1.52 0l-1.02-3.24a3.4 3.4 0 0 0-2.2-2.2L4.2 11.65a.79.79 0 0 1 0-1.52l3.24-1.02a3.4 3.4 0 0 0 2.2-2.2l1.02-3.24a.79.79 0 0 1 .78-.57z'
    const SPARKLE_SATELLITE = 'M18.4 15.1c.23 0 .43.15.5.37l.5 1.6 1.6.5a.5.5 0 0 1 0 .95l-1.6.5-.5 1.6a.5.5 0 0 1-.95 0l-.5-1.6-1.6-.5a.5.5 0 0 1 0-.95l1.6-.5.5-1.6a.52.52 0 0 1 .45-.37z'
    const SPARKLE_GRADIENT_ID = 'dsh-prompt-polish-sparkle'

    /**
     * The polish mark. `live` adds the satellite twinkle used on hover only, so
     * the idle composer stays still; `flat` swaps the gradient for
     * `currentColor` so the error and success states keep their own colour.
     * @param size - rendered pixel size.
     * @param live - animate the satellite star.
     * @param flat - paint with currentColor instead of the gradient.
     * @returns the sparkle SVG.
     */
    function sparkleMark(size, live, flat) {
      const gradient = h('linearGradient', {
        id: SPARKLE_GRADIENT_ID, x1: '3', y1: '3', x2: '21', y2: '21', gradientUnits: 'userSpaceOnUse',
      },
      h('stop', { offset: '0', 'stop-color': '#4F8CFF' }),
      h('stop', { offset: '0.52', 'stop-color': '#7C5CFF' }),
      h('stop', { offset: '1', 'stop-color': '#C15CF0' }))
      const paint = flat === true ? 'currentColor' : `url(#${SPARKLE_GRADIENT_ID})`
      return h('svg', {
        width: size, height: size, viewBox: '0 0 24 24', fill: 'none',
        'aria-hidden': true, focusable: 'false', style: { display: 'block' },
      },
      flat === true ? null : h('defs', null, gradient),
      h('path', { d: SPARKLE_FILL, fill: paint }),
      h('path', { d: SPARKLE_SATELLITE, fill: paint, opacity: '0.9' },
        live ? h('animate', {
          attributeName: 'opacity', values: '0.45;1;0.45', dur: '2.4s', repeatCount: 'indefinite',
        }) : null))
    }

    // Undo caret plus a countdown ring: the ring empties over the window, so the
    // remaining time is visible without a permanent caption.
    const UNDO_ARROW = 'M9 14 4 9l5-5M4 9h10.5a5.5 5.5 0 0 1 0 11H9'

    /**
     * The undo mark with its countdown ring.
     *
     * The ring is driven by a CSS transition set one frame after mount. An
     * SMIL `animate` would not do: its default `begin="0s"` refers to the
     * document timeline, so an element inserted seconds later finishes the
     * animation immediately instead of counting down.
     * @param size - rendered pixel size.
     * @param running - whether the ring should already be emptying.
     * @returns the undo SVG.
     */
    function undoMark(size, running) {
      const circumference = 2 * Math.PI * 10.5
      return h('svg', {
        width: size, height: size, viewBox: '0 0 24 24', fill: 'none',
        stroke: 'currentColor', 'aria-hidden': true, focusable: 'false', style: { display: 'block' },
      },
      h('circle', {
        cx: 12, cy: 12, r: 10.5, strokeWidth: 1.25, opacity: 0.4,
        strokeDasharray: circumference,
        strokeDashoffset: running === true ? circumference : 0,
        style: { transition: running === true ? `stroke-dashoffset ${UNDO_WINDOW_MS}ms linear` : 'none' },
      }),
      h('path', {
        d: UNDO_ARROW, strokeWidth: 2, strokeLinecap: 'round', strokeLinejoin: 'round',
      }))
    }

    function spinner(size) {
      return h('svg', {
        width: size, height: size, viewBox: '0 0 24 24', fill: 'none',
        stroke: 'currentColor', strokeWidth: 2, strokeLinecap: 'round',
        'aria-hidden': true, focusable: 'false', style: { display: 'block' },
      },
      h('circle', { cx: 12, cy: 12, r: 8, strokeOpacity: 0.25 }),
      h('path', { d: 'M20 12a8 8 0 0 0-8-8' }, h('animateTransform', {
        attributeName: 'transform', type: 'rotate', from: '0 12 12', to: '360 12 12',
        dur: '0.9s', repeatCount: 'indefinite',
      })))
    }

    /**
     * One compact composer control: rewrite the draft, then replace it.
     * @param props - slot runtime props plus the injected Remote call.
     * @returns the control.
     */
    function PromptPolishControl({ useInput, useProjection, inputActions, t, refine }) {
      const draft = useInput(state => state.draft)
      const phase = useInput(state => state.phase)
      const occurrences = useInput(state => state.occurrences)
      // The Session's own selection: a pending switch wins over the recorded
      // one. The projection is absent before the Session loads any selection.
      const selection = useProjection('modelSelection', state =>
        state === undefined || state === null || state.next === undefined ? null : state.next)
      const [busy, setBusy] = React.useState(false)
      const [hover, setHover] = React.useState(false)
      const [message, setMessage] = React.useState('')
      const [undo, setUndo] = React.useState(null)
      const [undoLeft, setUndoLeft] = React.useState(0)
      const [ringRun, setRingRun] = React.useState(false)
      const [summary, setSummary] = React.useState('')
      const [elapsed, setElapsed] = React.useState(0)
      const active = React.useRef(undefined)

      React.useEffect(() => () => {
        const controller = active.current
        active.current = undefined
        controller?.abort()
      }, [])

      React.useEffect(() => {
        if (!busy) return undefined
        const startedAt = Date.now()
        setElapsed(0)
        const timer = setInterval(() => setElapsed(Math.round((Date.now() - startedAt) / 1000)), 1000)
        return () => clearInterval(timer)
      }, [busy])

      React.useEffect(() => {
        if (message === '') return undefined
        const timer = setTimeout(() => setMessage(''), 6000)
        return () => clearTimeout(timer)
      }, [message])

      // Sending or queueing the draft ends the window: restoring the old text
      // into a composer that is already busy would fight the send.
      React.useEffect(() => {
        if (phase !== 'plain') setUndo(null)
      }, [phase])

      // Paint the full ring first, then let the transition empty it, so the
      // countdown starts from a visible circle instead of jumping.
      React.useEffect(() => {
        if (undo === null) {
          setRingRun(false)
          return undefined
        }
        const frame = requestAnimationFrame(() => setRingRun(true))
        return () => cancelAnimationFrame(frame)
      }, [undo])

      React.useEffect(() => {
        if (undo === null) {
          setUndoLeft(0)
          return undefined
        }
        const tick = () => {
          const left = Math.max(0, Math.ceil((undo.expireAt - Date.now()) / 1000))
          setUndoLeft(left)
          if (left <= 0) setUndo(null)
        }
        tick()
        const timer = setInterval(tick, 250)
        return () => clearInterval(timer)
      }, [undo])

      const blocked = Array.isArray(occurrences) && occurrences.length > 0
      const disabled = undo === null && (busy || blocked || phase !== 'plain' || draft.trim() === '')

      // Undo simply restores the draft this button replaced; the window is
      // short enough that no confirmation step is warranted.
      const onUndo = () => {
        const snapshot = undo
        setUndo(null)
        if (snapshot === null) return
        inputActions.setDraft(snapshot.before)
        setSummary('')
        setMessage('')
      }

      const onClick = async () => {
        if (undo !== null) {
          onUndo()
          return
        }
        if (disabled) return
        if (draft.length > DRAFT_LIMIT) {
          setMessage(t('tooLong'))
          return
        }
        const controller = new AbortController()
        active.current = controller
        const before = draft
        let timedOut = false
        const timeout = setTimeout(() => {
          timedOut = true
          controller.abort()
        }, REQUEST_TIMEOUT_MS)
        setBusy(true)
        setMessage('')
        setUndo(null)
        setSummary('')
        try {
          const result = await refine({ text: before, selection }, controller.signal)
          if (timedOut) {
            setMessage(t('timedOut'))
            return
          }
          if (controller.signal.aborted) return
          if (result === undefined || result === null || result.ok !== true) {
            setMessage(result?.error?.message ?? t('failed'))
            return
          }
          const text = result.value?.text
          if (typeof text !== 'string' || text.trim() === '') {
            setMessage(t('emptyResult'))
            return
          }
          if (result.value?.truncated === true) {
            setMessage(t('truncated'))
            return
          }
          inputActions.setDraft(text)
          setSummary(`${t('done')} · ${before.length} → ${text.length}`)
          setUndo({ before, after: text, expireAt: Date.now() + UNDO_WINDOW_MS })
        } catch (error) {
          if (timedOut) setMessage(t('timedOut'))
          else if (!controller.signal.aborted) setMessage(error?.message ?? t('failed'))
        } finally {
          clearTimeout(timeout)
          if (active.current === controller) active.current = undefined
          setBusy(false)
        }
      }

      const tooltip = busy ? `${t('busy')}${elapsed > 0 ? ` ${elapsed}s` : ''}` : message !== ''
        ? `${t('failed')}: ${message}`
        : undo !== null ? `${summary} · ${undoLeft}s ${t('undoTip')}`
        : draft.trim() === '' ? t('empty') : blocked ? t('blocked') : phase !== 'plain' ? t('locked') : t('label')

      const color = message !== ''
        ? 'var(--dsw-alias-state-error-primary)'
        : undo !== null ? 'var(--dsw-alias-state-success-primary)'
        : busy ? 'var(--dsw-alias-label-primary)'
        : disabled ? 'var(--dsw-alias-state-idle-primary)'
        : hover ? 'var(--dsw-alias-brand-primary)' : 'var(--dsw-alias-label-primary)'

      // The idle mark keeps the shipped idle colour as flat paint: a muted
      // gradient reads as a smudge, and an empty draft is the common state.
      const flatMark = disabled || message !== ''

      // The composer row already spaces its cells by 12px. The mark belongs to
      // the model selector it rewrites through, so it takes back most of that
      // gap and leaves a 4px seam without overlapping the next hit area.
      return h('span', { style: { display: 'inline-flex', alignItems: 'center', flex: '0 0 auto', marginRight: -8 } },
        h('button', {
          type: 'button',
          title: tooltip,
          'aria-label': undo !== null ? t('undo') : t('label'),
          'aria-busy': busy ? 'true' : undefined,
          disabled,
          onClick,
          onMouseEnter: () => setHover(true),
          onMouseLeave: () => setHover(false),
          onFocus: () => setHover(true),
          onBlur: () => setHover(false),
          style: {
            display: 'inline-flex',
            alignItems: 'center',
            justifyContent: 'center',
            width: 26,
            height: 26,
            padding: 0,
            border: 'none',
            borderRadius: 7,
            background: hover && !disabled ? 'var(--dsw-alias-interactive-bg-hover)' : 'transparent',
            color,
            cursor: disabled ? 'default' : 'pointer',
            // Undo already carries the success colour and a countdown ring; the
            // violet halo belongs to the sparkle only.
            filter: hover && !disabled && undo === null ? 'drop-shadow(0 0 5px rgba(124, 92, 255, 0.45))' : 'none',
            transform: hover && !disabled ? 'scale(1.06)' : 'none',
            transition: 'background 120ms ease, color 120ms ease, filter 160ms ease, transform 160ms ease',
          },
        }, undo !== null ? undoMark(18, ringRun) : busy ? spinner(18) : sparkleMark(18, hover && !disabled, flatMark)))
    }

    /* ------------------------------------------------------------------ *
     * Settings page                                                       *
     * ------------------------------------------------------------------ */

    const hintStyle = {
      margin: 0,
      fontSize: 12,
      lineHeight: 1.7,
      color: 'var(--dsw-alias-label-secondary)',
    }

    const selectStyle = {
      width: '100%',
      maxWidth: 320,
      padding: '7px 9px',
      borderRadius: 8,
      border: '1px solid var(--dsw-alias-border-l1)',
      background: 'var(--dsw-alias-bg-layer-1)',
      color: 'var(--dsw-alias-label-primary)',
      font: 'inherit',
      fontSize: 13,
    }

    const radioRowStyle = { display: 'flex', alignItems: 'center', gap: 8, fontSize: 13, color: 'var(--dsw-alias-label-primary)' }

    function groupsOf(catalog) {
      return Array.isArray(catalog?.groups) ? catalog.groups : []
    }

    function modelsOf(groups, providerId) {
      const group = groups.find(item => item.id === providerId)
      return Array.isArray(group?.models) ? group.models : []
    }

    function effortsOf(groups, providerId, modelId) {
      const entry = modelsOf(groups, providerId).find(item => item.id === modelId)
      const efforts = entry?.reasoning?.efforts
      return Array.isArray(efforts) ? efforts : []
    }

    // The catalog only changes when the profile does, so one answered request
    // serves every later visit to this Settings page.
    let catalogCache

    async function loadCatalogOnce(loadCatalog) {
      if (catalogCache !== undefined) return catalogCache
      const result = await loadCatalog()
      if (result !== undefined && result !== null && result.ok === true) catalogCache = result
      return result
    }

    /**
     * The plugin's Settings page: follow the Session model or pin one route.
     * @param props - locale, the three Host calls, and the Settings shell's close.
     * @returns the page.
     */
    function PromptPolishSettings({ t, loadConfig, saveConfig, loadCatalog }) {
      const [status, setStatus] = React.useState('loading')
      const [error, setError] = React.useState('')
      const [entryId, setEntryId] = React.useState('')
      const [mode, setMode] = React.useState('session')
      const [provider, setProvider] = React.useState('')
      const [model, setModel] = React.useState('')
      const [effort, setEffort] = React.useState('')
      const [groups, setGroups] = React.useState([])
      const [defaultRoute, setDefaultRoute] = React.useState(null)
      const [saving, setSaving] = React.useState(false)
      const [notice, setNotice] = React.useState('')

      React.useEffect(() => {
        let cancelled = false
        ;(async () => {
          try {
            const [config, catalog] = await Promise.all([
              loadConfig(),
              loadCatalogOnce(loadCatalog).catch(() => null),
            ])
            if (cancelled) return
            if (config === undefined || config === null || config.ok !== true) {
              throw new Error(config?.error?.message ?? t('loadFailed'))
            }
            const value = config.value ?? {}
            const catalogValue = catalog !== undefined && catalog !== null && catalog.ok === true ? (catalog.value ?? {}) : {}
            const nextGroups = groupsOf(catalogValue)
            const fallback = catalogValue.default ?? null
            const storedProvider = typeof value.provider === 'string' ? value.provider : ''
            const storedModel = typeof value.model === 'string' ? value.model : ''
            const custom = storedProvider !== '' && storedModel !== ''
            setEntryId(typeof value.entryId === 'string' ? value.entryId : '')
            setGroups(nextGroups)
            setDefaultRoute(fallback)
            setMode(custom ? 'custom' : 'session')
            setProvider(custom ? storedProvider : (fallback?.provider ?? nextGroups[0]?.id ?? ''))
            setModel(custom ? storedModel : (fallback?.model ?? nextGroups[0]?.models?.[0]?.id ?? ''))
            setEffort(typeof value.reasoningEffort === 'string' ? value.reasoningEffort : '')
            setStatus('ready')
          } catch (cause) {
            if (cancelled) return
            setError(cause instanceof Error ? cause.message : String(cause))
            setStatus('error')
          }
        })()
        return () => { cancelled = true }
      }, [])

      const chooseProvider = (nextProvider) => {
        setProvider(nextProvider)
        const models = modelsOf(groups, nextProvider)
        if (!models.some(item => item.id === model)) setModel(models[0]?.id ?? '')
        setEffort('')
      }

      const save = async () => {
        if (saving || status !== 'ready') return
        if (entryId === '') {
          setError(t('saveFailed'))
          return
        }
        setSaving(true)
        setError('')
        setNotice('')
        try {
          const patch = mode === 'custom'
            ? { provider, model, reasoningEffort: effort }
            : { provider: '', model: '', reasoningEffort: '' }
          const result = await saveConfig(entryId, patch)
          if (result === undefined || result === null || result.ok !== true) {
            throw new Error(result?.error?.message ?? t('saveFailed'))
          }
          setNotice(t('saved'))
        } catch (cause) {
          setError(cause instanceof Error ? cause.message : String(cause))
        } finally {
          setSaving(false)
        }
      }

      const models = modelsOf(groups, provider)
      const efforts = effortsOf(groups, provider, model)
      const defaultCaption = defaultRoute !== null && defaultRoute !== undefined
        ? `${t('defaultRoute')}: ${defaultRoute.provider} / ${defaultRoute.model}`
        : ''

      const customSelects = h('div', { style: { display: 'grid', gap: 12, marginLeft: 24 } },
        h('label', { style: { display: 'grid', gap: 6, fontSize: 12, color: 'var(--dsw-alias-label-secondary)' } },
          t('providerLabel'),
          h('select', {
            style: selectStyle, value: provider, disabled: groups.length === 0,
            onChange: event => chooseProvider(event.target.value),
          }, groups.map(group => h('option', { key: group.id, value: group.id }, group.name)))),
        h('label', { style: { display: 'grid', gap: 6, fontSize: 12, color: 'var(--dsw-alias-label-secondary)' } },
          t('modelLabel'),
          h('select', {
            style: selectStyle, value: model, disabled: models.length === 0,
            onChange: event => { setModel(event.target.value); setEffort('') },
          }, models.map(entry => h('option', { key: entry.id, value: entry.id }, entry.name)))),
        efforts.length === 0 ? null : h('label', { style: { display: 'grid', gap: 6, fontSize: 12, color: 'var(--dsw-alias-label-secondary)' } },
          t('effortLabel'),
          h('select', {
            style: selectStyle, value: effort,
            onChange: event => setEffort(event.target.value),
          },
          [h('option', { key: '__default', value: '' }, t('effortDefault'))].concat(
            efforts.map(item => h('option', { key: item.id, value: item.id }, item.name))))))

      const body = status === 'ready'
        ? h('div', { style: { display: 'grid', gap: 14 } },
            h('div', { style: { display: 'grid', gap: 6 } },
              h('label', { style: radioRowStyle },
                h('input', {
                  type: 'radio', name: 'prompt-polish-mode', checked: mode === 'session',
                  onChange: () => setMode('session'),
                }),
                h('span', null, t('modeSession'))),
              mode === 'session'
                ? h('p', { style: { ...hintStyle, marginLeft: 24 } }, defaultCaption === '' ? t('modeSessionHint') : `${t('modeSessionHint')} (${defaultCaption})`)
                : null),
            h('div', { style: { display: 'grid', gap: 6 } },
              h('label', { style: radioRowStyle },
                h('input', {
                  type: 'radio', name: 'prompt-polish-mode', checked: mode === 'custom',
                  onChange: () => setMode('custom'),
                }),
                h('span', null, t('modeCustom'))),
              mode === 'custom'
                ? h('div', { style: { display: 'grid', gap: 10 } },
                    h('p', { style: { ...hintStyle, marginLeft: 24 } }, t('modeCustomHint')),
                    groups.length === 0
                      ? h('p', { style: { ...hintStyle, marginLeft: 24 } }, t('noModels'))
                      : customSelects)
                : null),
            h('div', { style: { display: 'flex', alignItems: 'center', gap: 12 } },
              h('button', {
                type: 'button',
                onClick: save,
                disabled: saving,
                style: {
                  padding: '7px 16px', borderRadius: 8, border: 'none',
                  background: 'var(--dsw-alias-brand-primary)', color: 'var(--dsw-alias-label-primary-foreground)',
                  font: 'inherit', fontSize: 13, cursor: saving ? 'default' : 'pointer',
                  opacity: saving ? 0.6 : 1,
                },
              }, saving ? t('saving') : t('save')),
              notice !== '' ? h('span', { style: { fontSize: 12, color: 'var(--dsw-alias-state-success-primary)' } }, notice) : null))
        : null

      return h('div', { style: { display: 'grid', gap: 18, maxWidth: 560, padding: '8px 0' } },
        h('div', { style: { display: 'grid', gap: 6 } },
          h('h2', { style: { margin: 0, fontSize: 15, fontWeight: 600, color: 'var(--dsw-alias-label-primary)' } }, t('sectionTitle')),
          h('p', { style: hintStyle }, t('settingsIntro'))),
        status === 'loading' ? h('p', { style: hintStyle }, '…') : null,
        status === 'error'
          ? h('p', { style: { ...hintStyle, color: 'var(--dsw-alias-state-error-primary)' } }, error)
          : null,
        body,
        error !== '' && status === 'ready'
          ? h('p', { style: { ...hintStyle, color: 'var(--dsw-alias-state-error-primary)' } }, error)
          : null,
        h('p', { style: hintStyle }, t('customProviderHint')))
    }

    /**
     * Navigation glyph for this plugin's Settings section: the same sparkle
     * mark the composer button uses, so both entry points read as one feature.
     * @param props - requested square edge and the navigation's selected state.
     * @returns the sparkle mark.
     */
    function PromptPolishSectionIcon({ size }) {
      const edge = typeof size === 'number' && size > 0 ? size : 16
      return h('svg', {
        width: edge, height: edge, viewBox: '0 0 24 24', fill: 'none',
        stroke: 'currentColor', strokeWidth: 1.5, strokeLinecap: 'round', strokeLinejoin: 'round',
        'aria-hidden': true, focusable: 'false', style: { display: 'block' },
      }, h('path', { d: SPARKLE_SMALL }))
    }

    /* ------------------------------------------------------------------ *
     * Plugin lifecycle                                                    *
     * ------------------------------------------------------------------ */

    async function apply(ctx) {
      const disposeRemote = await ctx.remote.$mount(contribution)
      ctx.effect(() => () => { void disposeRemote() }, 'prompt-polish: remote contribution')
      // Dictionaries first, so every later slot registration can translate.
      ctx.inject(['locale'], (scope) => {
        scope.effect(() => scope.locale.register(NS, dictionaries), 'prompt-polish: dictionaries')
      })
      // The mounted namespace is a declared dependency, so the control only
      // appears once the Remote contribution answers.
      ctx.inject(['remote.promptPolish', 'slots', 'locale'], (scope) => {
        scope.slots.inject('conversation.input.right', () => scope.slots.register({
          name: 'conversation.input.right',
          id: 'prompt-polish',
          order: 10,
          locale: NS,
          inject: () => ({
            refine: (draft, signal) => scope.remote.promptPolish.refine(draft, signal),
          }),
        }, PromptPolishControl))
      })
      // Settings page: the Settings and Session Remote namespaces supply the
      // stored route and the model catalog.
      ctx.inject(['remote.promptPolish', 'remote.settings', 'remote.session', 'slots', 'locale'], (scope) => {
        const translate = scope.locale.bind(NS)
        scope.slots.inject('settings.section', () => scope.slots.register({
          name: 'settings.section',
          id: 'prompt-polish',
          order: 90,
          label: () => translate('sectionTitle'),
          locale: NS,
          inject: () => ({
            loadConfig: () => scope.remote.promptPolish.getConfig(),
            loadCatalog: () => scope.remote.session.modelCatalog(),
            saveConfig: (ns, patch) => scope.remote.settings.update(ns, patch, undefined),
          }),
        }, PromptPolishSettings))
        scope.slots.inject('settings.section.icon', () => scope.slots.register({
          name: 'settings.section.icon',
          id: 'prompt-polish',
        }, PromptPolishSectionIcon))
      })
    }

    return { inject: ['remote'], apply }
  },
})
