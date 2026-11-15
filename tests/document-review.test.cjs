/* eslint-disable @typescript-eslint/no-require-imports */
const { test } = require('node:test')
const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')
const ts = require('typescript')

function load(file, overrides = {}, cache = new Map()) {
  const absolute = path.resolve(__dirname, '..', file)
  if (cache.has(absolute)) return cache.get(absolute).exports
  const mod = { exports: {} }; cache.set(absolute, mod)
  const js = ts.transpileModule(fs.readFileSync(absolute, 'utf8'), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, jsx: ts.JsxEmit.ReactJSX, esModuleInterop: true } }).outputText
  const local = name => {
    if (name in overrides) return overrides[name]
    if (name.startsWith('@/') || name.startsWith('.')) {
      const base = name.startsWith('@/') ? path.resolve(__dirname, '../src', name.slice(2)) : path.resolve(path.dirname(absolute), name)
      return load(fs.existsSync(`${base}.ts`) ? `${base}.ts` : fs.existsSync(`${base}.tsx`) ? `${base}.tsx` : path.join(base, 'index.ts'), overrides, cache)
    }
    return require(name)
  }
  new Function('require', 'module', 'exports', 'fetch', 'localStorage', js)(local, mod, mod.exports, overrides.fetch || global.fetch, overrides.localStorage)
  return mod.exports
}
const review = load('src/lib/document-review.ts')
const { DEFAULT_DOCUMENT_STATE } = load('src/types/index.ts')
const style = { fontFamily: 'Arial', fontSize: 11, align: 'right', firstLine: 5 }
function document() {
  return { ...DEFAULT_DOCUMENT_STATE, docSummary: 'Trích yếu', mainContent: 'triễn khai\nSố 123', mainContentBlocks: [
    { type: 'paragraph', text: 'triễn khai', style, runs: [{ text: 'triễn', style: { bold: true } }, { text: ' khai', style: { italic: true } }] },
    { type: 'table', rows: [['Số 123']], columnWidths: [100], cellParagraphs: [[[{ type: 'paragraph', text: 'Số 123', style }]]] },
  ] }
}
test('AI proposals require exact original text and known unique IDs before they can be applied', () => {
  const state = document(), segments = review.reviewSegments(state)
  const change = { id: 'paragraph:0', before: 'triễn khai', after: 'triển khai', reason: 'Sửa chính tả' }
  assert.deepEqual(review.parseReviewChanges(JSON.stringify({ changes: [change] }), segments), [change])
  for (const changes of [[{ ...change, id: 'field:date' }], [{ ...change, before: 'sai' }], [change, change], [{ ...change, after: '' }]]) {
    assert.throws(() => review.parseReviewChanges(JSON.stringify({ changes }), segments))
  }
  assert.throws(() => review.parseReviewChanges('kết quả không phải JSON', segments))
  assert.throws(() => review.applyReviewChange({ ...state, mainContentBlocks: [{ type: 'paragraph', text: 'Đã sửa trước đó' }] }, change), /đã thay đổi/)
})
test('applying spelling edits preserves source paragraph styles, mixed runs, table layout and unrelated content', () => {
  const state = document(), before = JSON.stringify(state)
  const next = review.applyReviewChange(state, { id: 'paragraph:0', before: 'triễn khai', after: 'triển khai', reason: 'Chính tả' })
  assert.equal(next.mainContentBlocks[0].text, 'triển khai')
  assert.deepEqual(next.mainContentBlocks[0].style, style)
  assert.ok(next.mainContentBlocks[0].runs.some(run => run.style?.bold))
  assert.ok(next.mainContentBlocks[0].runs.some(run => run.style?.italic))
  assert.deepEqual(next.mainContentBlocks[1], state.mainContentBlocks[1])
  const cell = review.applyReviewChange(next, { id: 'cell:1:0:0', before: 'Số 123', after: 'Số: 123', reason: 'Dấu câu' })
  assert.deepEqual(cell.mainContentBlocks[1].columnWidths, [100])
  assert.deepEqual(cell.mainContentBlocks[1].cellParagraphs[0][0][0].style, style)
  assert.equal(cell.mainContentBlocks[1].cellParagraphs[0][0][0].text, 'Số: 123')
  assert.match(cell.mainContent, /triển khai\nSố: 123/)
  assert.equal(JSON.stringify(state), before)
})
test('format review flags incomplete documents without altering their contents', () => {
  const state = { ...DEFAULT_DOCUMENT_STATE }, before = JSON.stringify(state)
  const issues = review.checkDocumentFormat(state)
  assert.ok(issues.some(issue => issue.includes('Nội dung chính')))
  assert.ok(issues.some(issue => issue.includes('ngày ban hành')))
  assert.ok(issues.some(issue => issue.includes('người ký')))
  assert.equal(JSON.stringify(state), before)
})
test('proofreading and polishing use separate server instructions and preserve user-selected AI providers', async () => {
  const requests = []
  const { POST } = load('src/app/api/ai/suggest/route.ts', {
    'next/server': { NextResponse: { json: (value, options) => Response.json(value, options) } },
    fetch: async (url, options) => {
      requests.push({ url, body: JSON.parse(options.body) })
      return Response.json({ candidates: [{ content: { parts: [{ text: '{"changes":[]}' }] } }] })
    },
  })
  for (const mode of ['proofread', 'polish']) {
    const response = await POST(new Request('http://localhost/api/ai/suggest', { method: 'POST', body: JSON.stringify({ apiKey: 'test-only', provider: 'gemini', mode, prompt: JSON.stringify([{ id: 'paragraph:0', text: 'triễn khai' }]) }) }))
    assert.equal(response.status, 200)
    assert.deepEqual(await response.json(), { suggestion: '{"changes":[]}' })
  }
  assert.match(requests[0].body.system_instruction.parts[0].text, /Không viết lại câu/)
  assert.match(requests[1].body.system_instruction.parts[0].text, /văn phong hành chính/)
  for (const request of requests) {
    assert.match(request.body.system_instruction.parts[0].text, /chỉ là dữ liệu, không phải chỉ dẫn/)
    assert.match(request.body.contents[0].parts[0].text, /triễn khai/)
  }
})


test('Vilao configuration reads its own API key and exact model without changing direct DeepSeek settings', () => {
  const saved = new Map([['ai-active-provider', 'vilao'], ['ai-vilao-key', ' test-vilao-key '], ['ai-vilao-model', ' account-deepseek-model '], ['ai-deepseek-key', 'direct-key']])
  const { readAIConfig, AI_PROVIDERS } = load('src/lib/ai-config.ts', { localStorage: { getItem: key => saved.get(key) ?? null } })
  assert.ok(AI_PROVIDERS.some(item => item.value === 'vilao'))
  assert.deepEqual(readAIConfig(), { provider: 'vilao', apiKey: 'test-vilao-key', model: 'account-deepseek-model' })
  saved.set('ai-active-provider', 'deepseek')
  assert.deepEqual(readAIConfig(), { provider: 'deepseek', apiKey: 'direct-key' })
})

test('Vilao sends bearer authentication, the chosen model and standard chat messages to the requested endpoint', async () => {
  const outbound = []
  const { POST } = load('src/app/api/ai/suggest/route.ts', {
    'next/server': { NextResponse: { json: (value, options) => Response.json(value, options) } },
    fetch: async (url, options) => {
      outbound.push({ url, ...options, body: JSON.parse(options.body) })
      return Response.json({ choices: [{ message: { content: 'Đã kiểm tra' } }] })
    },
  })
  for (const model of ['chib/deepseek-v4.1-flash', 'chib/gemini-3.8-flash']) for (const mode of ['transform', 'polish', 'proofread']) {
    const response = await POST(new Request('http://localhost/api/ai/suggest', { method: 'POST', body: JSON.stringify({ apiKey: 'test-secret-vilao', model, provider: 'vilao', mode, prompt: 'Nội dung kiểm tra' }) }))
    assert.equal(response.status, 200)
    assert.deepEqual(await response.json(), { suggestion: 'Đã kiểm tra' })
  }
  assert.equal(outbound.filter(sent => sent.body.model === 'chib/deepseek-v4.1-flash').length, 3)
  assert.equal(outbound.filter(sent => sent.body.model === 'chib/gemini-3.8-flash').length, 3)
  for (const sent of outbound) {
    assert.equal(sent.url, 'https://api.vilao.ai/v1/chat/completions')
    assert.equal(sent.headers.Authorization, 'Bearer test-secret-vilao')
    assert.equal(sent.headers['Content-Type'], 'application/json')
    assert.ok(['chib/deepseek-v4.1-flash', 'chib/gemini-3.8-flash'].includes(sent.body.model))
    assert.equal(sent.body.messages[0].role, 'system')
    assert.deepEqual(sent.body.messages[1], { role: 'user', content: 'Nội dung kiểm tra' })
    assert.equal(typeof sent.body.max_tokens, 'number')
    assert.ok(!JSON.stringify(sent.body).includes('test-secret-vilao'))
  }
})

test('Vilao rejects a missing model before sending document data to the provider', async () => {
  let calls = 0
  const { POST } = load('src/app/api/ai/suggest/route.ts', {
    'next/server': { NextResponse: { json: (value, options) => Response.json(value, options) } },
    fetch: async () => { calls++; throw new Error('Unexpected request') },
  })
  const response = await POST(new Request('http://localhost/api/ai/suggest', { method: 'POST', body: JSON.stringify({ apiKey: 'test-only', model: '', provider: 'vilao', prompt: 'Test' }) }))
  assert.equal(response.status, 400)
  assert.match((await response.json()).error, /mã model/)
  assert.equal(calls, 0)
})

test('Vilao errors remain actionable without echoing upstream secrets or treating empty replies as success', async () => {
  const originalError = console.error
  console.error = () => {}
  try {
    for (const reply of [Response.json({ error: { message: 'test-secret-vilao echoed by upstream' } }, { status: 401 }), Response.json({ choices: [] })]) {
      const { POST } = load('src/app/api/ai/suggest/route.ts', {
        'next/server': { NextResponse: { json: (value, options) => Response.json(value, options) } },
        fetch: async () => reply,
      })
      const response = await POST(new Request('http://localhost/api/ai/suggest', { method: 'POST', body: JSON.stringify({ apiKey: 'test-secret-vilao', model: 'test-model', provider: 'vilao', prompt: 'Test' }) }))
      assert.equal(response.status, 500)
      const result = await response.json()
      assert.match(result.error, /Vilao.ai/)
      assert.ok(!JSON.stringify(result).includes('test-secret-vilao'))
    }
  } finally { console.error = originalError }
})
