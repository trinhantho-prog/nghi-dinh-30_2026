/* eslint-disable @typescript-eslint/no-require-imports */
const { test } = require('node:test')
const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')
const ts = require('typescript')
const React = require('react')
const { JSDOM } = require('jsdom')

function load(file, overrides = {}) {
  const mod = { exports: {} }
  const js = ts.transpileModule(fs.readFileSync(path.resolve(__dirname, '..', file), 'utf8'), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, jsx: ts.JsxEmit.ReactJSX, esModuleInterop: true },
  }).outputText
  new Function('require', 'module', 'exports', js)(name => name in overrides ? overrides[name] : require(name), mod, mod.exports)
  return mod.exports
}

test('three-step editor keeps A4 alongside each step, retains content and offers finish actions only at the last step', async () => {
  const dom = new JSDOM('<div id="root"></div>', { url: 'http://localhost' })
  const previousWindow = global.window, previousDocument = global.document, previousAct = global.IS_REACT_ACT_ENVIRONMENT
  global.window = dom.window
  global.document = dom.window.document
  global.IS_REACT_ACT_ENVIRONMENT = true
  const { createRoot } = require('react-dom/client')
  const root = createRoot(document.getElementById('root'))
  try {
    const Sidebar = load('src/components/document-editor/Sidebar.tsx').default
    const Workspace = load('src/components/document-editor/EditorWorkspace.tsx', {
      './PreviewPane': { __esModule: true, default: ({ state }) => React.createElement('section', { 'aria-label': 'Xem trước A4' }, state.mainContent) },
    }).default
    const { DEFAULT_DOCUMENT_STATE } = load('src/types/index.ts')
    let updateDocument
    let saves = 0
    function Editor() {
      const [state, setState] = React.useState(DEFAULT_DOCUMENT_STATE)
      updateDocument = setState
      return React.createElement(Workspace, {
        state,
        sidebar: stage => React.createElement(Sidebar, {
          stage, state, dispatch() {}, agencies: [], signers: [], versions: [], documentCount: 1, isSaving: false,
          onSave: () => { saves++ }, onNewDocument() {}, onLoadVersion() {}, onDeleteVersion() {},
          finishTools: React.createElement('div', null, ['Kiểm tra thể thức', 'AI kiểm tra chính tả', 'Xuất DOCX'].map(label => React.createElement('button', { key: label }, label))),
        }),
      }, React.createElement('textarea', { 'aria-label': 'Nội dung chính', value: state.mainContent, onChange: () => {} }))
    }
    const click = async label => {
      const button = [...document.querySelectorAll('button')].find(node => node.textContent.includes(label))
      assert.ok(button, label)
      await React.act(async () => button.click())
    }
    const visible = node => {
      for (let current = node; current; current = current.parentElement) if (current.classList.contains('hidden')) return false
      return true
    }
    const assertA4 = () => assert.ok(visible(document.querySelector('[aria-label="Xem trước A4"]')))
    await React.act(async () => root.render(React.createElement(Editor)))
    assertA4()
    assert.ok(visible(document.querySelector('aside')))
    assert.equal(document.querySelector('footer'), null)
    assert.equal(visible(document.querySelector('textarea[aria-label="Nội dung chính"]')), false)
    await click('Tiếp: Nội dung chính')
    assertA4()
    const input = document.querySelector('textarea[aria-label="Nội dung chính"]')
    assert.ok(visible(input))
    assert.equal(visible(document.querySelector('aside')), false)
    await React.act(async () => updateDocument(state => ({ ...state, mainContent: 'Nội dung đã nhập' })))
    assert.equal(document.querySelector('[aria-label="Xem trước A4"]').textContent, 'Nội dung đã nhập')
    await click('Tiếp: Kiểm tra & hoàn tất')
    assertA4()
    assert.ok(visible(document.querySelector('footer')))
    for (const label of ['Kiểm tra thể thức', 'AI kiểm tra chính tả', 'Xuất DOCX', 'Lưu phiên bản']) {
      assert.ok([...document.querySelectorAll('button')].some(node => node.textContent.includes(label) && visible(node)))
    }
    await click('Lưu phiên bản')
    assert.equal(saves, 1)
    await click('Quay lại')
    assert.strictEqual(document.querySelector('textarea[aria-label="Nội dung chính"]'), input)
    assert.equal(input.value, 'Nội dung đã nhập')
    await click('Xem trước A4')
    assert.equal(visible(input), false)
    await click('1Thể thức văn bản')
    assertA4()
    assert.ok(visible(document.querySelector('aside')))
    assert.equal(document.querySelector('footer'), null)
  } finally {
    await React.act(async () => root.unmount())
    dom.window.close()
    global.window = previousWindow
    global.document = previousDocument
    global.IS_REACT_ACT_ENVIRONMENT = previousAct
  }
})
