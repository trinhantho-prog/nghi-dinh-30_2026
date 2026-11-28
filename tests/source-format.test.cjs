/* eslint-disable @typescript-eslint/no-require-imports */
const { test } = require('node:test')
const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')
const ts = require('typescript')
const JSZip = require('jszip')
const { JSDOM } = require('jsdom')
const dom = new JSDOM('')
function harness(decodeImage, reactOverride) {
  const cache = new Map()
  function load(file) {
    const absolute = path.resolve(__dirname, '..', file)
    if (cache.has(absolute)) return cache.get(absolute).exports
    const compiledModule = { exports: {} }
    cache.set(absolute, compiledModule)
    const source = ts.transpileModule(fs.readFileSync(absolute, 'utf8'), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, jsx: ts.JsxEmit.ReactJSX, esModuleInterop: true } }).outputText
    const localRequire = name => {
      if (name === 'react' && reactOverride) return reactOverride
      if (name.startsWith('@/') || name.startsWith('.')) {
        const base = name.startsWith('@/') ? path.resolve(__dirname, '../src', name.slice(2)) : path.resolve(path.dirname(absolute), name)
        if (base.endsWith(`${path.sep}document-image`) && decodeImage) return { ...load(`${base}.ts`), clipboardImageBlock: decodeImage }
        return load(fs.existsSync(`${base}.ts`) ? `${base}.ts` : fs.existsSync(`${base}.tsx`) ? `${base}.tsx` : path.join(base, 'index.ts'))
      }
      return require(name)
    }
    new Function('require', 'module', 'exports', 'DOMParser', source)(localRequire, compiledModule, compiledModule.exports, dom.window.DOMParser)
    return compiledModule.exports
  }
  return { load }
}
const p = (text, size = 26, props = '', run = '') => `<w:p><w:pPr>${props}</w:pPr><w:r><w:rPr><w:sz w:val="${size}"/>${run}</w:rPr><w:t xml:space="preserve">${text}</w:t></w:r></w:p>`
const cell = (text, span = 1, merge = '') => `<w:tc><w:tcPr><w:gridSpan w:val="${span}"/>${merge}</w:tcPr>${p(text, 18, '<w:jc w:val="center"/>', '<w:b/>')}</w:tc>`
async function fixture() {
  const zip = new JSZip()
  const header = `<w:tbl><w:tblPr><w:tblBorders><w:top w:val="nil"/><w:bottom w:val="nil"/></w:tblBorders></w:tblPr><w:tblGrid><w:gridCol w:w="4500"/><w:gridCol w:w="4500"/></w:tblGrid><w:tr><w:tc>${p('BẢO HIỂM XÃ HỘI TỈNH ĐỒNG THÁP')}${p('BẢO HIỂM XÃ HỘI CƠ SỞ CAO LÃNH',26,'','<w:b/>')}${p('V/v cảnh báo chi phí KCB BHYT',24)}${p('tăng cao 9 tháng đầu năm 2026',24)}</w:tc><w:tc>${p('CỘNG HÒA XÃ HỘI CHỦ NGHĨA VIỆT NAM',26,'','<w:b/>')}</w:tc></w:tr></w:tbl>`
  const table = `<w:tbl><w:tblPr><w:tblBorders><w:top w:val="single"/><w:bottom w:val="single"/><w:insideH w:val="single"/></w:tblBorders></w:tblPr><w:tblGrid>${[2200,1400,1300,1300,2800].map(w => `<w:gridCol w:w="${w}"/>`).join('')}</w:tblGrid><w:tr>${cell('Tên CSKCB',1,'<w:vMerge w:val="restart"/>')}${cell('Tại CSKCB',2)}${cell('CPBQ tại CSKCB',2)}</w:tr><w:tr>${cell('',1,'<w:vMerge/>')}${cell('Số lượt KCB')}${cell('Tổng chi BHYT')}${cell('09T2025')}${cell('09T2026')}</w:tr><w:tr>${cell('Ttyt Khu Vực Cao Lãnh 2')}${cell('91.244')}${cell('19,90')}${cell('183.108')}${cell('218.141')}</w:tr></w:tbl>`
  zip.file('word/document.xml', `<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body>${header}${p('Kính gửi: Trung tâm Y tế Khu vực Cao Lãnh 2.',26,'<w:jc w:val="center"/><w:spacing w:before="240" w:after="120" w:line="300" w:lineRule="auto"/>')}${p('Thực hiện quy định tại Điều 13 Thông tư số 12/2026/TT-BTC.',26,'<w:jc w:val="both"/><w:ind w:firstLine="720"/><w:spacing w:before="0" w:after="120" w:line="280" w:lineRule="exact"/>')}${p('Đơn vị tính: tỷ đồng',22,'<w:jc w:val="right"/>')}${table}<w:sectPr><w:pgSz w:w="11906" w:h="16838"/><w:pgMar w:top="1134" w:bottom="1134" w:left="1440" w:right="720"/></w:sectPr></w:body></w:document>`)
  zip.file('word/styles.xml','<w:styles xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:docDefaults><w:rPrDefault><w:rPr><w:rFonts w:ascii="Times New Roman"/><w:sz w:val="26"/></w:rPr></w:rPrDefault></w:docDefaults></w:styles>')
  return zip.generateAsync({ type: 'arraybuffer' })
}

test('local DOCX preserves original body typography, opening, tables and page geometry', async () => {
  const { load } = harness()
  const bytes = await fixture()
  const state = await load('src/lib/local-file.ts').importLocalFile(new File([bytes], 'Cảnh báo.docx'))
  const source = await load('src/lib/import-docx.ts').importDocx(bytes, 'Cảnh báo.docx')
  assert.deepEqual(state.sourceLayout, source.sourceLayout)
  assert.deepEqual(state.mainContentBlocks, source.mainContentBlocks)
  assert.deepEqual(state.sourceHeader, source.sourceHeader)
  assert.deepEqual(state.sourceFooter, source.sourceFooter)
  assert.deepEqual(state.sourceSections, source.sourceSections)
  assert.equal(state.agencyMain, 'BẢO HIỂM XÃ HỘI CƠ SỞ CAO LÃNH')
  assert.equal(state.docSummary, 'cảnh báo chi phí KCB BHYT\ntăng cao 9 tháng đầu năm 2026')
  assert.equal(state.recipient, 'Trung tâm Y tế Khu vực Cao Lãnh 2')
  assert.ok(!state.mainContent.includes('CỘNG HÒA'))
  assert.ok(!state.mainContent.includes('Kính gửi:'))
  assert.ok(state.mainContent.includes('Thực hiện quy định'))
  const table = state.mainContentBlocks.find(block => block.type === 'table')
  assert.deepEqual(table, source.mainContentBlocks.find(block => block.type === 'table'))
  assert.equal(table.cellStyles[0][0].fontSize, 9)
  const body = state.mainContentBlocks.find(block => block.text?.startsWith('Thực hiện'))
  assert.equal(body.style.fontSize, 13)
  assert.equal(body.runs[0].style.fontSize, 13)
  assert.equal(body.style.line, 14)
  assert.deepEqual(state.mainContentBlocks.find(block => block.text?.startsWith('Đơn vị')), source.mainContentBlocks.find(block => block.text?.startsWith('Đơn vị')))
  assert.deepEqual(table.merges[0], { row: 0, column: 0, colSpan: 1, rowSpan: 2 })
  const normalize = load('src/lib/normalize-imported-document.ts').normalizeImportedDocument
  assert.deepEqual(normalize(state), state, 'reopening a normalized Drive snapshot is stable')
  const React = require('react')
  const preview = require('react-dom/server').renderToStaticMarkup(React.createElement(load('src/components/document-editor/A4Preview.tsx').default, { state }))
  assert.match(preview, /font-size:9pt/)
  assert.match(preview, /font-size:13pt/)
  const blob = await load('src/components/document-editor/exportDocx.ts').createDocxBlob(state)
  const zip = await JSZip.loadAsync(await blob.arrayBuffer())
  const xml = await zip.file('word/document.xml').async('string')
  const doc = new dom.window.DOMParser().parseFromString(xml, 'application/xml')
  const margins = doc.getElementsByTagName('w:pgMar')[0]
  const freshBlob = await load('src/components/document-editor/exportDocx.ts').createDocxBlob(source)
  const freshZip = await JSZip.loadAsync(await freshBlob.arrayBuffer())
  const freshDoc = new dom.window.DOMParser().parseFromString(await freshZip.file('word/document.xml').async('string'), 'application/xml')
  assert.equal(margins.outerHTML, freshDoc.getElementsByTagName('w:pgMar')[0].outerHTML)
  assert.equal(doc.getElementsByTagName('w:pgSz')[0].outerHTML, freshDoc.getElementsByTagName('w:pgSz')[0].outerHTML)
  assert.match(xml, /Times New Roman/)
})

test('source documents show original formatting instead of the type selector; new documents keep template choices', async () => {
  const React = require('react')
  const { load } = harness(undefined, { ...React, useState: initial => [initial, () => {}], useRef: () => ({ current: null }), useEffect: () => {} })
  const state = await load('src/lib/local-file.ts').importLocalFile(new File([await fixture()], 'Original.docx'))
  const Sidebar = load('src/components/document-editor/Sidebar.tsx').default
  const render = state => require('react-dom/server').renderToStaticMarkup(React.createElement(Sidebar, {
    state, dispatch() {}, agencies: [], signers: [], versions: [], documentCount: 0, isSaving: false,
  }))
  const imported = render(state)
  assert.match(imported, /Giữ định dạng file gốc/)
  assert.ok(!imported.includes('value="cong-van"'))
  const fresh = render(load('src/types/index.ts').DEFAULT_DOCUMENT_STATE)
  assert.match(fresh, /<select/)
  assert.match(fresh, /Công Văn/)
})

test('centered body paragraphs retain direct and inherited formatting through local import, Drive reopening, preview and DOCX export', async () => {
  const { load } = harness()
  const zip = await JSZip.loadAsync(await fixture())
  const styles = await zip.file('word/styles.xml').async('string')
  zip.file('word/styles.xml', styles.replace('</w:styles>', '<w:style w:type="paragraph" w:styleId="Centered"><w:pPr><w:jc w:val="center"/><w:spacing w:before="160" w:after="200"/><w:ind w:firstLine="0"/></w:pPr></w:style></w:styles>'))
  const xml = await zip.file('word/document.xml').async('string')
  const texts = ['Nội dung căn giữa trực tiếp', 'Nội dung căn giữa theo kiểu']
  zip.file('word/document.xml', xml.replace('<w:sectPr>', p(texts[0], 30, '<w:jc w:val="center"/><w:ind w:firstLine="0"/><w:spacing w:before="80" w:after="100"/>', '<w:b/><w:i/>') + p(texts[1], 24, '<w:pStyle w:val="Centered"/>') + '<w:sectPr>'))
  const bytes = await zip.generateAsync({ type: 'arraybuffer' })
  const original = await load('src/lib/import-docx.ts').importDocx(bytes, 'Centered.docx')
  const local = await load('src/lib/local-file.ts').importLocalFile(new File([bytes], 'Centered.docx'))
  const normalize = load('src/lib/normalize-imported-document.ts').normalizeImportedDocument
  const drive = normalize(load('src/lib/drive-document.ts').validateDriveDocument(local))
  for (const state of [local, drive]) {
    for (const text of texts) {
      const paragraph = state.mainContentBlocks.find(block => block.text === text)
      assert.deepEqual(paragraph, original.mainContentBlocks.find(block => block.text === text))
      assert.equal(paragraph.style.align, 'center')
      assert.equal(paragraph.style.firstLine, 0)
    }
    const React = require('react')
    const preview = require('react-dom/server').renderToStaticMarkup(React.createElement(load('src/components/document-editor/A4Preview.tsx').default, { state }))
    assert.match(preview, /text-align:center[^>]*>.*Nội dung căn giữa/s)
    const blob = await load('src/components/document-editor/exportDocx.ts').createDocxBlob(state)
    const exported = await JSZip.loadAsync(await blob.arrayBuffer())
    const document = new dom.window.DOMParser().parseFromString(await exported.file('word/document.xml').async('string'), 'application/xml')
    for (const text of texts) {
      const paragraph = [...document.getElementsByTagName('w:p')].find(p => p.textContent === text)
      assert.equal(paragraph.getElementsByTagName('w:jc')[0].getAttribute('w:val'), 'center')
    }
    assert.deepEqual(normalize(state), state)
  }
})

test('normalizing an older Drive snapshot keeps edits, images and structured fields', async () => {
  const { load } = harness()
  const source = await load('src/lib/import-docx.ts').importDocx(await fixture(), 'Drive.docx')
  source.agencyMain = 'CƠ QUAN ĐÃ SỬA'
  source.recipient = 'ĐƠN VỊ ĐÃ SỬA'
  const image = { type: 'image', src: 'data:image/png;base64,AAAA', width: 100, height: 50, alt: 'Biểu đồ' }
  source.mainContentBlocks.push(image)
  source.sourceFooter = [{ type: 'paragraph', text: '1', runs: [{ text: '1', field: 'PAGE' }] }]
  const normalize = load('src/lib/normalize-imported-document.ts').normalizeImportedDocument
  const state = normalize(source)
  assert.equal(state.agencyMain, 'CƠ QUAN ĐÃ SỬA')
  assert.equal(state.recipient, 'ĐƠN VỊ ĐÃ SỬA')
  assert.deepEqual(state.mainContentBlocks.at(-1), image)
  assert.deepEqual(state.sourceFooter, source.sourceFooter, 'footer page numbering stays in its original location')
  const structured = { ...state, legalBasis: 'Căn cứ được giữ nguyên', conclusion: 'Kết luận riêng./.', docType: 'bien-ban' }
  const reopened = normalize(structured)
  assert.equal(reopened.legalBasis, structured.legalBasis)
  assert.equal(reopened.conclusion, structured.conclusion)
  assert.deepEqual(reopened.mainContentBlocks.find(block => block.type === 'table'), source.mainContentBlocks.find(block => block.type === 'table'))
})

test('both table and paragraph signature layouts retain original typography through normalization and export', async () => {
  for (const tableSignature of [true, false]) {
    const { load } = harness()
    const zip = await JSZip.loadAsync(await fixture())
    const recipient = p('Nơi nhận:', 22, '<w:jc w:val="left"/>', '<w:b/><w:i/>') + p('- Như trên;', 22) + p('- Giám đốc BHXH cơ sở;', 22) + p('- Lưu: VT, CĐBHYT.', 22)
    const signer = p('GIÁM ĐỐC', 26, '<w:jc w:val="center"/>', '<w:b/>') + p('', 26) + p('Đoàn Văn Đồng', 26, '<w:jc w:val="center"/>', '<w:b/>')
    const footer = tableSignature ? `<w:tbl><w:tblGrid><w:gridCol w:w="4500"/><w:gridCol w:w="4500"/></w:tblGrid><w:tr><w:tc>${recipient}</w:tc><w:tc>${signer}</w:tc></w:tr></w:tbl>` : recipient + signer
    zip.file('word/document.xml', (await zip.file('word/document.xml').async('string')).replace('<w:sectPr>', `${footer}<w:sectPr>`))
    const original = await load('src/lib/import-docx.ts').importDocx(await zip.generateAsync({ type: 'arraybuffer' }), 'Giữ định dạng.docx')
    const normalize = load('src/lib/normalize-imported-document.ts').normalizeImportedDocument
    const normalized = normalize(original)
    const sourceBlocks = load('src/lib/source-administrative.ts').sourceDocumentBlocks
    const protectedBlocks = blocks => blocks.filter(block => block.type === 'table' || (block.type === 'paragraph' && /^(?:Nơi nhận:|- |GIÁM ĐỐC|Đoàn Văn Đồng)/u.test(block.text)))
    assert.deepEqual(protectedBlocks(sourceBlocks(normalized)), protectedBlocks(sourceBlocks(original)))
    assert.deepEqual(normalize(normalized), normalized)
    const exported = await load('src/components/document-editor/exportDocx.ts').createDocxBlob(normalized)
    const reopened = await load('src/lib/import-docx.ts').importDocx(await exported.arrayBuffer(), 'Đã lưu.docx')
    const allText = sourceBlocks(reopened).map(block => block.type === 'table' ? block.rows.flat().join('\n') : block.text || '').join('\n')
    assert.equal((allText.match(/Nơi nhận:/g) || []).length, 1)
    assert.equal((allText.match(/Đoàn Văn Đồng/g) || []).length, 1)
    assert.equal(reopened.signName, 'Đoàn Văn Đồng')
  }
})

test('opening Word preserves the closing paragraph indentation and does not add page numbering', async () => {
  const { load } = harness()
  const zip = await JSZip.loadAsync(await fixture())
  const conclusion = 'Bảo hiểm xã hội cơ sở Cao Lãnh gửi thông tin cảnh báo đến Trung tâm Y tế Khu vực Cao Lãnh 2./.'
  const footer = `<w:tbl><w:tblGrid><w:gridCol w:w="4500"/><w:gridCol w:w="4500"/></w:tblGrid><w:tr><w:tc>${p('Nơi nhận:',22,'','<w:b/><w:i/>')}${p('- Như trên;',22)}</w:tc><w:tc>${p('GIÁM ĐỐC',26,'<w:jc w:val="center"/>','<w:b/>')}${p('Đoàn Văn Đồng',26,'<w:jc w:val="center"/>','<w:b/>')}</w:tc></w:tr></w:tbl>`
  zip.file('word/document.xml', (await zip.file('word/document.xml').async('string')).replace('<w:sectPr>', `${p(conclusion,26,'<w:ind w:firstLine="0"/>')}${footer}<w:sectPr>`))
  const original = await load('src/lib/import-docx.ts').importDocx(await zip.generateAsync({type:'arraybuffer'}), 'Đoạn kết.docx')
  assert.equal(original.sourceSections.closing.find(block => block.text === conclusion).style.firstLine, 0)
  const normalize = load('src/lib/normalize-imported-document.ts').normalizeImportedDocument
  const state = normalize(original)
  assert.equal(state.sourceSections.closing.find(block => block.text === conclusion).style.firstLine, 0)
  assert.deepEqual(state.sourceSections.closing.find(block => block.type === 'table'), original.sourceSections.closing.find(block => block.type === 'table'))
  assert.deepEqual(normalize(state), state)
  const React = require('react')
  const html = require('react-dom/server').renderToStaticMarkup(React.createElement(load('src/components/document-editor/A4Preview.tsx').default, {state}))
  assert.match(html, /text-indent:0pt/)
  const blob = await load('src/components/document-editor/exportDocx.ts').createDocxBlob(state)
  const output = await JSZip.loadAsync(await blob.arrayBuffer())
  const parse = xml => new dom.window.DOMParser().parseFromString(xml, 'application/xml')
  const doc = parse(await output.file('word/document.xml').async('string'))
  assert.notEqual(doc.getElementsByTagName('w:titlePg')[0]?.getAttribute('w:val'), 'true')
  const closing = Array.from(doc.getElementsByTagName('w:p')).find(node => node.textContent === conclusion)
  assert.equal(closing.getElementsByTagName('w:ind')[0].getAttribute('w:firstLine'), '0')
  assert.equal(doc.getElementsByTagName('w:pgNumType')[0]?.getAttribute('w:start') ?? null, null)
  assert.deepEqual(state.sourceHeader, original.sourceHeader)
  assert.deepEqual(state.sourceFooter, original.sourceFooter)
})

test('reopening and editing source paragraphs retains formatting without applying a template', async () => {
  let current, reduce
  const { load } = harness(undefined, { useReducer(reducer, initial, initialize) { reduce = reducer; current = initialize(initial); return [current, () => {}] } })
  const state = await load('src/lib/import-docx.ts').importDocx(await fixture(), 'Saved.docx')
  load('src/components/document-editor/useDocumentReducer.ts').useDocumentReducer(state)
  assert.deepEqual(current.sourceLayout, state.sourceLayout)
  const updated = reduce(current, { type: 'SET_CONTENT_BLOCKS', blocks: [...current.mainContentBlocks, {type:'paragraph',text:'Đoạn mới được thêm sau khi mở file'}] })
  assert.equal(updated.mainContentBlocks.at(-1).style, undefined)
  assert.deepEqual(updated.mainContentBlocks.slice(0, -1), current.mainContentBlocks)
  const body = current.mainContentBlocks.find(block => block.type === 'paragraph' && block.text.startsWith('Thực hiện'))
  const editedBody = { ...body, style: { ...body.style, fontFamily: 'Arial', fontSize: 10, align: 'right', line: 17, firstLine: 0 } }
  const edited = reduce(current, { type: 'SET_CONTENT_BLOCKS', blocks: current.mainContentBlocks.map(block => block === body ? editedBody : block) })
  assert.deepEqual(edited.mainContentBlocks.find(block => block.text === body.text), editedBody)
  const loaded = reduce(current, { type: 'LOAD', state: edited })
  assert.deepEqual(loaded.mainContentBlocks, edited.mainContentBlocks)
  assert.deepEqual(updated.mainContentBlocks.find(block => block.type === 'table'), state.mainContentBlocks.find(block => block.type === 'table'))
})

test('minutes retain original title, body formatting and page number start', async () => {
  for (const splitTitle of [false, true]) {
    const { load } = harness()
    const zip = await JSZip.loadAsync(await fixture())
    const centered = '<w:jc w:val="center"/><w:ind w:firstLine="0"/><w:spacing w:before="0" w:after="0" w:line="240"/>'
    const title = splitTitle ? p('BIÊN BẢN',28,centered,'<w:b/>') + p('LÀM VIỆC',28,centered,'<w:b/>') : p('BIÊN BẢN LÀM VIỆC',28,centered,'<w:b/>')
    const opening = p('CỘNG HÒA XÃ HỘI CHỦ NGHĨA VIỆT NAM',28,centered,'<w:b/>') + p('Độc lập - Tự do - Hạnh phúc',28,centered,'<w:b/><w:u w:val="single"/>') + title + p('Số: 02/BB',28,centered,'<w:b/>')
    const body = p('Hôm nay, chúng tôi tiến hành làm việc về nội dung sau đây.',24,'<w:jc w:val="left"/><w:ind w:firstLine="0"/>','<w:b/>')
    zip.file('word/document.xml', `<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body>${opening}${body}<w:sectPr><w:pgNumType w:start="2"/><w:pgSz w:w="11906" w:h="16838"/><w:pgMar w:top="1134" w:bottom="1134" w:left="1440" w:right="720"/></w:sectPr></w:body></w:document>`)
    const original = await load('src/lib/import-docx.ts').importDocx(await zip.generateAsync({type:'arraybuffer'}), 'Biên bản làm việc.docx')
    const state = load('src/lib/normalize-imported-document.ts').normalizeImportedDocument(original)
    assert.equal(state.docType, 'bien-ban')
    assert.equal(state.docNumber, '02')
    assert.equal(state.docSymbol, 'BB')
    assert.deepEqual(state.sourceSections.opening, original.mainContentBlocks.slice(0, -1))
    assert.equal(state.mainContentBlocks.length, 1, 'title and document number stay outside body normalization')
    assert.equal(state.mainContentBlocks[0].style.firstLine, 0)
    assert.deepEqual(state.mainContentBlocks[0], original.mainContentBlocks.at(-1))
    assert.equal(state.mainContentBlocks[0].runs[0].style.fontSize, 12)
    assert.deepEqual(load('src/lib/normalize-imported-document.ts').normalizeImportedDocument(state), state)
    const blob = await load('src/components/document-editor/exportDocx.ts').createDocxBlob(state)
    const output = await JSZip.loadAsync(await blob.arrayBuffer())
    const xml = new dom.window.DOMParser().parseFromString(await output.file('word/document.xml').async('string'), 'application/xml')
    const paragraphs = Array.from(xml.getElementsByTagName('w:p'))
    for (const text of ['CỘNG HÒA XÃ HỘI CHỦ NGHĨA VIỆT NAM', 'Độc lập - Tự do - Hạnh phúc', ...(splitTitle ? ['BIÊN BẢN','LÀM VIỆC'] : ['BIÊN BẢN LÀM VIỆC']), 'Số: 02/BB']) {
      const matches = paragraphs.filter(node => node.textContent === text)
      assert.equal(matches.length, 1)
      assert.equal(matches[0].getElementsByTagName('w:jc')[0].getAttribute('w:val'), 'center')
      assert.equal(matches[0].getElementsByTagName('w:ind')[0].getAttribute('w:firstLine'), '0')
    }
    assert.notEqual(xml.getElementsByTagName('w:titlePg')[0]?.getAttribute('w:val'), 'true', 'source has no special first-page header')
    assert.equal(xml.getElementsByTagName('w:pgNumType')[0].getAttribute('w:start'), '2', 'source page numbering start is preserved')
    const React = require('react')
    const html = require('react-dom/server').renderToStaticMarkup(React.createElement(load('src/components/document-editor/A4Preview.tsx').default, {state}))
    assert.ok(!html.includes('<header'), 'preview hides the page number on page one')
  }
})

test('minutes DOCX without a national header fills type and sentence-case summary while retaining centered source text', async () => {
  const { load } = harness()
  const zip = await JSZip.loadAsync(await fixture())
  const description = 'xác định số vượt dự kiến chi khám chữa bệnh được quỹ Bảo hiểm y tế thanh toán năm 2024 của Trung tâm Y tế khu vực Cao Lãnh 2, (Mã cơ sở KCB: 87003)'
  const centered = '<w:jc w:val="center"/><w:ind w:firstLine="0"/>'
  const opening = p('BIÊN BẢN',28,centered,'<w:b/>') + p(description,26,centered) + p('Số: 01_2024/BB',26,centered,'<w:b/>')
  const body = 'Hôm nay, chúng tôi tiến hành xác định số vượt dự kiến chi.'
  zip.file('word/document.xml', `<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body>${opening}${p(body,26)}<w:sectPr><w:pgSz w:w="11906" w:h="16838"/><w:pgMar w:top="1134" w:bottom="1134" w:left="1440" w:right="720"/></w:sectPr></w:body></w:document>`)
  const original = await load('src/lib/import-docx.ts').importDocx(await zip.generateAsync({type:'arraybuffer'}), '87003.docx')
  assert.equal(original.docType, 'bien-ban')
  const normalize = load('src/lib/normalize-imported-document.ts').normalizeImportedDocument
  const state = normalize(original)
  assert.equal(state.docType, 'bien-ban')
  assert.equal(state.docSummary, `${description}\nSố: 01_2024/BB`)
  assert.equal(state.mainContent, body)
  assert.deepEqual(state.sourceSections.opening, original.mainContentBlocks.slice(0, 3))
  assert.deepEqual(normalize(state), state)
  const legacy = {
    ...state, docSummary: '',
    mainContentBlocks: original.mainContentBlocks.slice(1),
    sourceSections: { ...state.sourceSections, opening: original.mainContentBlocks.slice(0, 1), baseline: { ...state.sourceSections.baseline, docSummary: '' } },
  }
  const repaired = normalize(legacy)
  assert.equal(repaired.docSummary, state.docSummary)
  assert.equal(repaired.mainContent, body)
  assert.deepEqual(repaired.sourceSections.opening, state.sourceSections.opening)
  assert.equal(normalize({ ...legacy, docSummary: 'Trích yếu người dùng đã sửa' }).docSummary, 'Trích yếu người dùng đã sửa')
  const restored = load('src/lib/drive-document.ts').validateDriveDocument(JSON.parse(JSON.stringify(state)))
  assert.equal(restored.docType, 'bien-ban')
  assert.equal(restored.docSummary, state.docSummary)
  const blob = await load('src/components/document-editor/exportDocx.ts').createDocxBlob(restored)
  const output = await JSZip.loadAsync(await blob.arrayBuffer())
  const xml = new dom.window.DOMParser().parseFromString(await output.file('word/document.xml').async('string'), 'application/xml')
  const paragraphs = Array.from(xml.getElementsByTagName('w:p'))
  for (const text of ['BIÊN BẢN', description, 'Số: 01_2024/BB']) {
    const matches = paragraphs.filter(node => node.textContent === text)
    assert.equal(matches.length, 1)
    assert.equal(matches[0].getElementsByTagName('w:jc')[0].getAttribute('w:val'), 'center')
  }
})

test('cell fonts apply to selected merged cells and survive Drive validation, preview and both Word export paths', async () => {
  const { load } = harness()
  const { formatTableCellFont } = load('src/lib/table-layout.ts')
  const source = await load('src/lib/import-docx.ts').importDocx(await fixture(), 'Fonts.docx')
  const original = source.mainContentBlocks.find(block => block.type === 'table')
  const table = formatTableCellFont(original, {top:0,bottom:0,left:1,right:1}, {fontFamily:'Arial',fontSize:16})
  assert.equal(table.cellStyles[0][1].fontFamily, 'Arial')
  assert.equal(table.cellStyles[0][2].fontSize, 16, 'the selection expands across merged cells')
  assert.deepEqual(table.cellStyles[2][0], original.cellStyles[2][0])
  assert.equal(table.cellParagraphs[0][1][0].style.fontFamily, 'Arial')
  assert.equal(table.cellParagraphs[0][1][0].runs[0].style.fontSize, 16)
  assert.deepEqual(table.rows, original.rows)
  assert.deepEqual(table.merges, original.merges)
  assert.equal(formatTableCellFont(original, {top:0,bottom:0,left:0,right:0}, {fontSize:NaN,fontFamily:'Arial; color:red'}), original)
  const validator = load('src/lib/drive-document.ts').validateDriveDocument
  const state = validator({...source,mainContentBlocks:[table]})
  assert.equal(state.mainContentBlocks[0].cellStyles[0][1].fontFamily, 'Arial')
  const React = require('react')
  for (const sourceLayout of [source.sourceLayout, undefined]) {
    const current = {...state,sourceLayout,sourceSections:undefined}
    const html = require('react-dom/server').renderToStaticMarkup(React.createElement(load('src/components/document-editor/A4Preview.tsx').default, {state:current}))
    assert.match(html,/font-family:Arial/)
    const blob = await load('src/components/document-editor/exportDocx.ts').createDocxBlob(current)
    const output = await JSZip.loadAsync(await blob.arrayBuffer())
    const xml = await output.file('word/document.xml').async('string')
    assert.match(xml,/w:ascii="Arial"/)
    if (sourceLayout) {
      assert.match(xml,/w:sz w:val="32"/)
      const reopened = await load('src/lib/import-docx.ts').importDocx(await blob.arrayBuffer(),'Saved.docx')
      assert.equal(reopened.mainContentBlocks[0].cellStyles[0][1].fontFamily,'Arial')
      assert.equal(reopened.mainContentBlocks[0].cellStyles[0][1].fontSize,16)
    }
  }
  const blank = {type:'table',rows:[['A','B'],['C','D']]}
  const styled = formatTableCellFont(blank,{top:0,bottom:1,left:0,right:1},{fontFamily:'Tahoma',fontSize:12})
  assert.ok(styled.cellStyles.flat().every(style=>style.fontFamily==='Tahoma'&&style.fontSize===12))
  const resized = formatTableCellFont(styled,{top:1,bottom:1,left:1,right:1},{fontSize:14})
  assert.equal(resized.cellStyles[1][1].fontFamily,'Tahoma','changing size preserves the chosen family')
  assert.equal(resized.cellStyles[0][0].fontSize,12)
})

test('imported documents allow deleting empty paragraphs, including the final one, and adding a paragraph again', async () => {
  const React = require('react')
  const { load } = harness(undefined, {
    ...React,
    useMemo: callback => callback(), useRef: current => ({ current }),
    useState: initial => [initial, () => {}], useEffect: () => {},
  })
  const { DEFAULT_DOCUMENT_STATE } = load('src/types/index.ts')
  const normalize = load('src/lib/normalize-imported-document.ts').normalizeImportedDocument
  const source = await load('src/lib/import-docx.ts').importDocx(await fixture(), 'Delete.docx')
  const table = source.mainContentBlocks.find(block => block.type === 'table')
  let state = normalize({ ...DEFAULT_DOCUMENT_STATE, sourceLayout: source.sourceLayout, mainContentBlocks: [{ type: 'paragraph', text: '' }, table, { type: 'paragraph', text: '' }] })
  function elements(node) {
    if (!React.isValidElement(node)) return []
    return [node, ...React.Children.toArray(node.props.children).flatMap(elements)]
  }
  const render = () => elements(load('src/components/document-editor/MainContentEditor.tsx').default({ state, editorRef: { current: null }, onChange: blocks => { state = normalize({ ...state, mainContentBlocks: blocks, mainContent: load('src/lib/recognize-document.ts').contentBlocksText(blocks) }) } }))
  render().find(node => node.props['aria-label'] === 'Xóa đoạn văn 1').props.onClick()
  assert.equal(state.mainContentBlocks.length, 2)
  assert.deepEqual(state.mainContentBlocks[0], table)
  render().find(node => node.props['aria-label'] === 'Xóa đoạn văn 2').props.onClick()
  assert.deepEqual(state.mainContentBlocks, [table])
  assert.equal(render().filter(node => node.type === 'textarea' && node.props['data-paragraph'] !== undefined).length, 0)
  state = { ...state, mainContentBlocks: [{ type: 'paragraph', text: '' }], mainContent: '' }
  render().find(node => node.props['aria-label'] === 'Xóa đoạn văn 1').props.onClick()
  assert.deepEqual(state.mainContentBlocks, [])
  assert.equal(render().filter(node => node.type === 'textarea' && node.props['data-paragraph'] !== undefined).length, 0)
  render().find(node => node.type === 'button' && node.props.children === '+ Thêm đoạn văn').props.onClick()
  assert.equal(state.mainContentBlocks.length, 1)
  assert.equal(state.mainContentBlocks[0].text, '')
})

test('sidebar fields on imported minutes update the preview, Drive state and exported Word', async () => {
  const { load } = harness()
  const { DEFAULT_DOCUMENT_STATE } = load('src/types/index.ts')
  const source = await load('src/lib/import-docx.ts').importDocx(await fixture(), 'Minutes.docx')
  const normalize = load('src/lib/normalize-imported-document.ts').normalizeImportedDocument
  const summary = 'Nội dung biên bản ban đầu'
  const original = normalize({ ...DEFAULT_DOCUMENT_STATE, sourceLayout: source.sourceLayout, mainContentBlocks: [
    { type: 'paragraph', text: 'BIÊN BẢN', style: { align: 'center', bold: true } },
    { type: 'paragraph', text: summary, style: { align: 'center' } },
    { type: 'paragraph', text: 'Số: 01_2024/BB', style: { align: 'center', bold: true } },
    { type: 'paragraph', text: 'Hôm nay, chúng tôi tiến hành làm việc.' },
  ] })
  const values = { docSummary: 'Trích yếu chỉnh sửa\nSố: 01_2024/BB', recipient: 'Trung tâm Y tế khu vực Cao Lãnh 2', legalBasis: 'Căn cứ pháp lý thứ nhất;\nCăn cứ pháp lý thứ hai;', issueStatement: 'Hai bên thống nhất nội dung sau:', conclusion: 'Kết luận và yêu cầu thực hiện.', partyAUnit: 'Đơn vị bên A', partyAPosition: 'Giám đốc bên A', partyAName: 'Nguyễn Văn A', partyBUnit: 'Đơn vị bên B', partyBPosition: 'Giám đốc bên B', partyBName: 'Trần Văn B' }
  const edited = { ...original, ...values }
  const state = load('src/lib/drive-document.ts').validateDriveDocument(JSON.parse(JSON.stringify(edited)))
  const { sourceDocumentBlocks, contentBlocksText } = { ...load('src/lib/source-administrative.ts'), ...load('src/lib/recognize-document.ts') }
  const text = contentBlocksText(sourceDocumentBlocks(state))
  for (const value of Object.values(values)) for (const line of value.split('\n')) assert.equal(text.split(line).length - 1, 1, line)
  assert.ok(!text.includes(summary))
  assert.ok(text.indexOf(values.legalBasis.split('\n')[0]) < text.indexOf('Hôm nay'))
  assert.ok(text.indexOf(values.conclusion) > text.indexOf('Hôm nay'))
  assert.deepEqual(JSON.parse(JSON.stringify(sourceDocumentBlocks(normalize(state)))), JSON.parse(JSON.stringify(sourceDocumentBlocks(state))))
  const html = require('react-dom/server').renderToStaticMarkup(require('react').createElement(load('src/components/document-editor/A4Preview.tsx').default, { state }))
  for (const value of Object.values(values)) for (const line of value.split('\n')) assert.ok(html.includes(line), line)
  const blob = await load('src/components/document-editor/exportDocx.ts').createDocxBlob(state)
  const output = await JSZip.loadAsync(await blob.arrayBuffer())
  const xml = new dom.window.DOMParser().parseFromString(await output.file('word/document.xml').async('string'), 'application/xml')
  for (const value of Object.values(values)) for (const line of value.split('\n')) assert.equal(xml.documentElement.textContent.split(line).length - 1, 1, line)
  const cleared = sourceDocumentBlocks({ ...state, recipient: '', legalBasis: '', issueStatement: '', conclusion: '', partyAUnit: '', partyAPosition: '', partyAName: '', partyBUnit: '', partyBPosition: '', partyBName: '' })
  const clearedText = contentBlocksText(cleared)
  assert.ok(!clearedText.includes(values.legalBasis.split('\n')[0]))
  assert.ok(!clearedText.includes(values.partyAName))
})

test('DOCX keeps the conclusion and all signature rows together for new documents and imported multi-party minutes', async () => {
  const { load } = harness()
  const defaults = load('src/types/index.ts').DEFAULT_DOCUMENT_STATE
  const conclusion = 'Biên bản được lập thành 02 bản có nội dung và giá trị pháp lý như nhau./.'
  const parse = xml => new dom.window.DOMParser().parseFromString(xml,'application/xml')
  for (const docType of ['cong-van','bien-ban']) {
    const state = {...defaults,docType,mainContent:'Nội dung chính',conclusion,partyAUnit:'TỔ GIÁM ĐỊNH SỐ 2',partyBUnit:'CƠ SỞ KHÁM BỆNH, CHỮA BỆNH',partyAName:'Trần Thị Xuân Mỹ\nTrần Trí Nhân',partyBName:'Dương Quốc Định',signName:'Đoàn Văn Đồng'}
    const blob = await load('src/components/document-editor/exportDocx.ts').createDocxBlob(state)
    const zip = await JSZip.loadAsync(await blob.arrayBuffer())
    const doc = parse(await zip.file('word/document.xml').async('string'))
    const p = Array.from(doc.getElementsByTagName('w:p')).find(node=>node.textContent===conclusion)
    assert.equal(p.getElementsByTagName('w:keepNext').length,1)
    assert.equal(p.getElementsByTagName('w:keepLines').length,1)
    const tables = Array.from(doc.getElementsByTagName('w:tbl'))
    const signature = tables.at(-1)
    for (const row of signature.getElementsByTagName('w:tr')) assert.equal(row.getElementsByTagName('w:cantSplit').length,1)
    for (const paragraph of signature.getElementsByTagName('w:p')) assert.equal(paragraph.getElementsByTagName('w:keepNext').length,1)
  }
  const source = await load('src/lib/import-docx.ts').importDocx(await fixture(),'Source.docx')
  const business = source.mainContentBlocks.find(block=>block.type==='table')
  const signature = {
    type:'table',borderless:true,rows:[['TỔ GIÁM ĐỊNH SỐ 2','CƠ SỞ KHÁM BỆNH, CHỮA BỆNH'],['',''],['Trần Thị Xuân Mỹ\nTrần Trí Nhân','Dương Quốc Định']],
    cellParagraphs:[
      [[{type:'paragraph',text:'TỔ GIÁM ĐỊNH SỐ 2',style:{align:'center',bold:true}}],[{type:'paragraph',text:'CƠ SỞ KHÁM BỆNH, CHỮA BỆNH',style:{align:'center',bold:true}}]],
      [[{type:'paragraph',text:'',style:{after:72}}],[{type:'paragraph',text:'',style:{after:72}}]],
      [[{type:'paragraph',text:'Trần Thị Xuân Mỹ\nTrần Trí Nhân',style:{align:'center',pageBreakBefore:true}}],[{type:'paragraph',text:'Dương Quốc Định',style:{align:'center'}}]],
    ],
  }
  const end = [{type:'paragraph',text:'Buổi làm việc kết thúc vào hồi 16 giờ 45 phút ngày 21/10/2026.'},{type:'paragraph',text:conclusion},{type:'paragraph',text:''},signature]
  const state = {...source,docType:'bien-ban',sourceSections:undefined,mainContentBlocks:[business,...end],conclusion}
  const original = JSON.stringify(state)
  const blob = await load('src/components/document-editor/exportDocx.ts').createDocxBlob(state)
  assert.equal(JSON.stringify(state),original,'pagination must not mutate imported data or table geometry')
  const zip = await JSZip.loadAsync(await blob.arrayBuffer())
  const doc = parse(await zip.file('word/document.xml').async('string'))
  const tables = Array.from(doc.getElementsByTagName('w:tbl'))
  assert.equal(tables[0].getElementsByTagName('w:cantSplit').length,0,'business tables keep normal pagination')
  const footer = tables[1]
  assert.equal(footer.getElementsByTagName('w:cantSplit').length,3)
  const rows = Array.from(footer.getElementsByTagName('w:tr'))
  for (const row of rows.slice(0,-1)) for (const paragraph of row.getElementsByTagName('w:p')) assert.equal(paragraph.getElementsByTagName('w:keepNext').length,1)
  for (const paragraph of footer.getElementsByTagName('w:p')) assert.equal(paragraph.getElementsByTagName('w:keepLines').length,1)
  const names = Array.from(footer.getElementsByTagName('w:p')).find(node=>node.textContent.includes('Trần Thị Xuân Mỹ'))
  assert.ok(!Array.from(names.getElementsByTagName('w:pageBreakBefore')).some(node=>!['false','0','off'].includes(node.getAttribute('w:val'))),'a forced source break cannot split the signature')
  const closeParagraph = Array.from(doc.getElementsByTagName('w:p')).find(node=>node.textContent===conclusion)
  assert.equal(closeParagraph.getElementsByTagName('w:keepNext').length,1)
})

test('Google Docs HTML uses the same administrative template without duplicating its header', async () => {
  const { load } = harness()
  const imported = await load('src/lib/drive-document.ts').importedHtmlToDocument('<p>ỦY BAN NHÂN DÂN</p><p>CỘNG HÒA XÃ HỘI CHỦ NGHĨA VIỆT NAM</p><p>Độc lập - Tự do - Hạnh phúc</p><h1>BÁO CÁO</h1><h2>Về kết quả thực hiện</h2><p>Nội dung báo cáo</p>', 'Drive')
  const state = load('src/lib/normalize-imported-document.ts').normalizeImportedDocument(imported)
  assert.equal(state.docType, 'bao-cao')
  assert.equal(state.docSummary, 'Về kết quả thực hiện')
  assert.equal(state.mainContent, 'Nội dung báo cáo')
  assert.equal(state.sourceLayout, undefined)
})

test('imports source header, both summary lines, page margins and compact merged tables', async () => {
  const { load } = harness()
  const state = await load('src/lib/import-docx.ts').importDocx(await fixture(), 'Cảnh báo.docx')
  assert.equal(state.sourceLayout.left, 72)
  assert.equal(state.sourceLayout.right, 36)
  assert.equal(load('src/lib/source-administrative.ts').sourceDocumentBlocks(state)[0].borderless, true)
  assert.match(load('src/lib/source-administrative.ts').sourceDocumentBlocks(state)[0].rows[0][0], /tăng cao 9 tháng đầu năm 2026/)
  assert.equal(load('src/lib/source-administrative.ts').sourceDocumentBlocks(state)[0].cellParagraphs[0][0][0].runs[0].style.bold, undefined)
  assert.equal(load('src/lib/source-administrative.ts').sourceDocumentBlocks(state)[0].cellParagraphs[0][0][1].runs[0].style.bold, true)
  const body = state.mainContentBlocks.find(block => block.text?.startsWith('Thực hiện'))
  assert.equal(body.style.firstLine, 36)
  assert.equal(body.style.line, 14)
  assert.equal(body.style.after, 6)
  const table = state.mainContentBlocks.at(-1)
  assert.deepEqual(table.columnWidths, [2200,1400,1300,1300,2800].map(n => n / 9000 * 100))
  assert.equal(table.cellStyles[0][0].fontSize, 9)
  assert.equal(table.cellParagraphs[0][0][0].runs[0].style.fontSize, 9)
  assert.deepEqual(table.merges[0], { row: 0, column: 0, colSpan: 1, rowSpan: 2 })
  assert.equal(load('src/lib/recognize-document.ts').repairImportedDocument(state), state)
})

test('preview and DOCX export preserve source formatting without generated headers or signatures', async () => {
  const { load } = harness()
  const state = await load('src/lib/import-docx.ts').importDocx(await fixture(), 'Cảnh báo.docx')
  const React = require('react')
  const html = require('react-dom/server').renderToStaticMarkup(React.createElement(load('src/components/document-editor/SourceDocumentPreview.tsx').default, { state }))
  assert.match(html, /font-size:9pt/)
  assert.match(html, /text-align:right/)
  assert.match(html, /border:none/)
  assert.equal((html.match(/BẢO HIỂM XÃ HỘI TỈNH ĐỒNG THÁP/g) || []).length, 1)
  const blob = await load('src/components/document-editor/exportSourceDocx.ts').exportSourceDocx(state)
  const zip = await JSZip.loadAsync(await blob.arrayBuffer())
  const xml = await zip.file('word/document.xml').async('string')
  assert.match(xml, /w:sz w:val="18"/)
  assert.match(xml, /w:gridCol w:w="2200"/)
  assert.match(xml, /w:jc w:val="right"/)
  assert.match(xml, /w:left="1440"/)
  assert.equal((xml.match(/BẢO HIỂM XÃ HỘI TỈNH ĐỒNG THÁP/g) || []).length, 1)
  assert.ok(!xml.includes('Nơi nhận:'))
  const reopened = await load('src/lib/import-docx.ts').importDocx(await blob.arrayBuffer(), 'Reopened.docx')
  assert.equal(reopened.mainContentBlocks.at(-1).cellStyles[0][0].fontSize, 9)
})

test('editing paragraph text keeps unaffected bold and italic runs', () => {
  const { editSourceParagraph } = harness().load('src/lib/source-format.ts')
  const block = { type: 'paragraph', text: 'Hello World', style: { align: 'right' }, runs: [{ text: 'Hello ', style: { bold: true } }, { text: 'World', style: { italic: true } }] }
  const edited = editSourceParagraph(block, 'Hi World')
  assert.equal(edited.runs.map(run => run.text).join(''), 'Hi World')
  assert.equal(edited.runs.at(-1).style.italic, true)
  assert.equal(edited.style.align, 'right')
})

test('header/footer parts and automatic numbering survive importing and exporting', async () => {
  const { load } = harness()
  const zip = await JSZip.loadAsync(await fixture())
  let xml = await zip.file('word/document.xml').async('string')
  xml = xml.replace('<w:document ', '<w:document xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" ').replace('<w:sectPr>', '<w:sectPr><w:headerReference w:type="default" r:id="header1"/><w:footerReference w:type="default" r:id="footer1"/>').replace('</w:body>', `${p('Mục đánh số',26,'<w:numPr><w:ilvl w:val="0"/><w:numId w:val="7"/></w:numPr>')}</w:body>`)
  zip.file('word/document.xml', xml)
  zip.file('word/_rels/document.xml.rels','<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="header1" Target="header1.xml"/><Relationship Id="footer1" Target="footer1.xml"/></Relationships>')
  zip.file('word/header1.xml', `<w:hdr xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">${p('Header nguồn')}</w:hdr>`)
  zip.file('word/footer1.xml', `<w:ftr xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">${p('Footer nguồn')}</w:ftr>`)
  zip.file('word/numbering.xml','<w:numbering xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:abstractNum w:abstractNumId="1"><w:lvl w:ilvl="0"><w:start w:val="1"/><w:numFmt w:val="decimal"/><w:lvlText w:val="%1."/></w:lvl></w:abstractNum><w:num w:numId="7"><w:abstractNumId w:val="1"/></w:num></w:numbering>')
  const state = await load('src/lib/import-docx.ts').importDocx(await zip.generateAsync({type:'arraybuffer'}), 'Numbered.docx')
  assert.equal(state.sourceHeader[0].text, 'Header nguồn')
  assert.equal(state.sourceFooter[0].text, 'Footer nguồn')
  assert.equal(state.mainContentBlocks.at(-1).text, '1.\tMục đánh số')
  const output = await load('src/components/document-editor/exportDocx.ts').createDocxBlob(state)
  const reopened = await load('src/lib/import-docx.ts').importDocx(await output.arrayBuffer(), 'Reopened.docx')
  assert.equal(reopened.sourceHeader[0].text, 'Header nguồn')
  assert.equal(reopened.sourceFooter[0].text, 'Footer nguồn')
})

test('adding a row or pasting into a source table keeps its state valid for Drive autosave', async () => {
  const { load } = harness()
  const state = await load('src/lib/import-docx.ts').importDocx(await fixture(), 'Table.docx')
  const { changeTableStructure, pasteTableInto } = load('src/lib/table-layout.ts')
  const { validateDriveDocument } = load('src/lib/drive-document.ts')
  const table = state.mainContentBlocks.at(-1)
  const expanded = changeTableStructure(table, 'row', 3, false)
  assert.equal(expanded.cellParagraphs.length, expanded.rows.length)
  assert.doesNotThrow(() => validateDriveDocument({ ...state, mainContentBlocks: [expanded] }))
  const pasted = pasteTableInto(table, { type:'table', rows:[['Mới']], fontSize:9 }, 3, 0)
  assert.doesNotThrow(() => validateDriveDocument({ ...state, mainContentBlocks: [pasted] }))
  assert.equal(pasted.cellParagraphs[0][0][0].runs[0].style.fontSize, 9)
})

test('87003 regression: header textbox PAGE field and body line shapes are not treated as images', async () => {
  const { load } = harness()
  const zip = await JSZip.loadAsync(await fixture())
  const header = fs.readFileSync(path.join(__dirname, 'fixtures/page-number-textbox-header.xml'), 'utf8')
  const line = fs.readFileSync(path.join(__dirname, 'fixtures/word-horizontal-rule.xml'), 'utf8')
  let xml = await zip.file('word/document.xml').async('string')
  xml = xml.replace('<w:document ', '<w:document xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" ').replace('<w:sectPr>', '<w:sectPr><w:titlePg/><w:headerReference w:type="default" r:id="header1"/>').replace('</w:r></w:p>', `</w:r><w:r>${line}</w:r></w:p>`)
  zip.file('word/document.xml', xml)
  zip.file('word/header1.xml', header)
  zip.file('word/_rels/document.xml.rels','<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="header1" Target="header1.xml"/></Relationships>')
  const state = await load('src/lib/import-docx.ts').importDocx(await zip.generateAsync({ type:'arraybuffer' }), '87003.docx')
  assert.equal(state.sourceLayout.differentFirstPage, true)
  assert.equal(state.sourceHeader.length, 1, 'the VML fallback must not duplicate the textbox')
  assert.equal(state.sourceHeader[0].runs[0].field, 'PAGE')
  assert.equal(state.sourceHeader[0].style.align, 'center')
  assert.ok(load('src/lib/source-administrative.ts').sourceDocumentBlocks(state)[0].cellParagraphs[0][0][0].rules[0].width > 90)
  const React = require('react')
  const preview = require('react-dom/server').renderToStaticMarkup(React.createElement(load('src/components/document-editor/SourceDocumentPreview.tsx').default, { state }))
  assert.ok(!preview.includes('<header'), 'first page must not display the default header')
  const blob = await load('src/components/document-editor/exportSourceDocx.ts').exportSourceDocx(state)
  const exported = await JSZip.loadAsync(await blob.arrayBuffer())
  assert.match(await exported.file('word/header1.xml').async('string'), /PAGE/)
  assert.match(await exported.file('word/document.xml').async('string'), /w:titlePg/)
  assert.match(await exported.file('word/document.xml').async('string'), /prst="line"/)
  const outputXml = await exported.file('word/document.xml').async('string')
  assert.ok(!outputXml.includes('<undefined'), 'generated drawings must not have a nameless XML wrapper')
  const outputDocument = new dom.window.DOMParser().parseFromString(outputXml, 'application/xml')
  for (const drawing of outputDocument.getElementsByTagName('w:drawing')) {
    assert.equal(drawing.parentElement.tagName, 'mc:Choice')
    assert.equal(drawing.parentElement.getAttribute('Requires'), 'wps')
    const alternate = drawing.parentElement.parentElement
    assert.equal(alternate.parentElement.tagName, 'w:r', 'alternate drawing representations belong inside a Word run')
    const fallback = alternate.getElementsByTagName('v:line')[0]
    assert.ok(fallback, 'renderers without Word 2010 shape support need a VML line')
    assert.equal(fallback.getAttribute('strokecolor'), '#000000')
    assert.ok(fallback.getAttribute('to').endsWith('pt,0'))
  }
  for (const cell of outputDocument.getElementsByTagName('w:tc')) assert.ok(Array.from(cell.children).some(node => node.localName === 'p' || node.localName === 'tbl'), 'every Word cell must have block content')
  const reopened = await load('src/lib/import-docx.ts').importDocx(await blob.arrayBuffer(), 'Saved.docx')
  assert.equal(reopened.sourceHeader[0].runs[0].field, 'PAGE')
  assert.equal(load('src/lib/source-administrative.ts').sourceDocumentBlocks(reopened)[0].cellParagraphs[0][0][0].rules.length, 1, 'a compatibility fallback must not duplicate the line on import')
})

test('motto borders survive opening, editing, Drive validation and re-exporting Word templates', async () => {
  for (const docType of ['bien-ban', 'cong-van']) {
    const { load } = harness()
    const { DEFAULT_DOCUMENT_STATE } = load('src/types/index.ts')
    const exportDocx = load('src/components/document-editor/exportDocx.ts').createDocxBlob
    const importDocx = load('src/lib/import-docx.ts').importDocx
    const normalize = load('src/lib/normalize-imported-document.ts').normalizeImportedDocument
    const blocksFor = load('src/lib/source-administrative.ts').sourceDocumentBlocks
    const original = await exportDocx({ ...DEFAULT_DOCUMENT_STATE, docType, agencyMain: 'CƠ QUAN', docSummary: 'Về nội dung kiểm thử', mainContent: 'Nội dung văn bản trước khi chỉnh sửa.' })
    const state = normalize(await importDocx(await original.arrayBuffer(), 'Document.docx'))
    const borders = blocks => blocks.flatMap(block => block.type === 'paragraph' ? block.bottomBorder ? [block.bottomBorder] : [] : block.type === 'table' ? borders(block.cellParagraphs.flat(2)) : [])
    const before = borders(blocksFor(state))
    assert.ok(before.length > 0, 'the paragraph border below the motto must be imported')
    if (docType === 'cong-van') {
      const header = blocksFor(state)[0]
      assert.ok(header.sourceWidth > 500, 'a 100% header table must retain page width instead of the placeholder grid width')
      assert.deepEqual(header.columnWidths, [48, 52])
    }
    const edited = { ...state, mainContentBlocks: [{ type: 'paragraph', text: 'Nội dung văn bản đã chỉnh sửa.' }] }
    const restored = load('src/lib/drive-document.ts').validateDriveDocument(JSON.parse(JSON.stringify(edited)))
    assert.deepEqual(borders(blocksFor(restored)), before)
    const html = require('react-dom/server').renderToStaticMarkup(require('react').createElement(load('src/components/document-editor/SourceDocumentPreview.tsx').default, { state: restored }))
    assert.match(html, /border-top:0.75pt solid #000000/)
    const saved = await exportDocx(restored)
    const zip = await JSZip.loadAsync(await saved.arrayBuffer())
    const xml = await zip.file('word/document.xml').async('string')
    assert.match(xml, /<w:pBdr><w:bottom[^>]*w:val="single"/)
    const reopened = normalize(await importDocx(await saved.arrayBuffer(), 'Saved.docx'))
    assert.deepEqual(borders(blocksFor(reopened)), before)
    assert.ok(reopened.mainContent.includes('đã chỉnh sửa'))
  }
})

test('embedded header images resolve against header relationships rather than body relationships', async () => {
  const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+/l9sAAAAASUVORK5CYII=', 'base64')
  let calls = 0
  const { load } = harness(async blob => {
    calls++
    assert.equal(blob.type, 'image/png')
    assert.deepEqual(Buffer.from(await blob.arrayBuffer()), png)
    return { type:'image', src:`data:image/png;base64,${png.toString('base64')}`, width:1, height:1, widthPercent:100, align:'center', alt:'Header logo' }
  })
  const zip = await JSZip.loadAsync(await fixture())
  let xml = await zip.file('word/document.xml').async('string')
  xml = xml.replace('<w:document ', '<w:document xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" ').replace('<w:sectPr>', '<w:sectPr><w:headerReference w:type="default" r:id="header1"/>')
  zip.file('word/document.xml', xml)
  zip.file('word/_rels/document.xml.rels','<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="header1" Target="header1.xml"/><Relationship Id="picture1" Target="media/wrong.png"/></Relationships>')
  zip.file('word/header1.xml','<w:hdr xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main" xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><w:p><w:r><w:drawing><a:blip r:embed="picture1"/></w:drawing></w:r></w:p></w:hdr>')
  zip.file('word/_rels/header1.xml.rels','<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="picture1" Target="media/right.png"/></Relationships>')
  zip.file('word/media/right.png', png)
  const state = await load('src/lib/import-docx.ts').importDocx(await zip.generateAsync({type:'arraybuffer'}),'Header image.docx')
  assert.equal(calls, 1)
  assert.equal(state.sourceHeader[0].type, 'image')
})

test('centered source tables wider than text margins and condensed header text keep their geometry', async () => {
  const { load } = harness()
  const zip = await JSZip.loadAsync(await fixture())
  let xml = await zip.file('word/document.xml').async('string')
  xml = xml.replace('<w:tblPr>', '<w:tblPr><w:jc w:val="center"/>').replace('<w:gridCol w:w="4500"/><w:gridCol w:w="4500"/>', '<w:gridCol w:w="4820"/><w:gridCol w:w="5103"/>').replace('<w:sz w:val="26"/>', '<w:spacing w:val="-22"/><w:sz w:val="26"/>')
  zip.file('word/document.xml', xml)
  const state = await load('src/lib/import-docx.ts').importDocx(await zip.generateAsync({type:'arraybuffer'}),'Header.docx')
  const header = load('src/lib/source-administrative.ts').sourceDocumentBlocks(state)[0]
  assert.equal(header.tableAlign, 'center')
  assert.equal(header.cellParagraphs[0][0][0].runs[0].style.characterSpacing, -1.1)
  const output = await load('src/components/document-editor/exportSourceDocx.ts').exportSourceDocx(state)
  const saved = await JSZip.loadAsync(await output.arrayBuffer())
  const body = await saved.file('word/document.xml').async('string')
  assert.match(body, /w:gridCol w:w="4820"/)
  assert.match(body, /w:gridCol w:w="5103"/)
  assert.match(body, /w:spacing w:val="-22"/)
})

test('administrative header and signature populate sections 1, 2, 5 while main content contains only business tables', async () => {
  const { load } = harness()
  const zip = await JSZip.loadAsync(await fixture())
  const tc = text => `<w:tc>${text.split('\n').map(line => p(line)).join('')}</w:tc>`
  const header = `<w:tbl><w:tblGrid><w:gridCol w:w="4500"/><w:gridCol w:w="4500"/></w:tblGrid><w:tr>${tc('BẢO HIỂM XÃ HỘI TỈNH ĐỒNG THÁP\nBẢO HIỂM XÃ HỘI CƠ SỞ CAO LÃNH')}${tc('CỘNG HÒA XÃ HỘI CHỦ NGHĨA VIỆT NAM\nĐộc lập - Tự do - Hạnh phúc')}</w:tr><w:tr>${tc('Số: /BHXH-CL')}${tc('Cao Lãnh, ngày ... tháng 10 năm 2026')}</w:tr><w:tr>${tc('V/v cảnh báo chi phí KCB BHYT\ntăng cao 9 tháng đầu năm 2026')}${tc('')}</w:tr></w:tbl>`
  const footer = `<w:tbl><w:tblGrid><w:gridCol w:w="3500"/><w:gridCol w:w="1000"/><w:gridCol w:w="4500"/></w:tblGrid><w:tr>${tc('Nơi nhận:')}${tc('')}${tc('GIÁM ĐỐC')}</w:tr><w:tr>${tc('- Như trên;\n- Lưu: VT.')}${tc('')}${tc('\n\nNguyễn Văn A')}</w:tr></w:tbl>`
  let xml = await zip.file('word/document.xml').async('string')
  const start = xml.indexOf('<w:tbl>'), end = xml.indexOf('</w:tbl>') + '</w:tbl>'.length
  xml = xml.slice(0,start) + header + xml.slice(end)
  xml = xml.replace('<w:sectPr>', `${p('Đề nghị đơn vị rà soát./.')}${footer}<w:sectPr>`)
  zip.file('word/document.xml',xml)
  const state = await load('src/lib/import-docx.ts').importDocx(await zip.generateAsync({type:'arraybuffer'}),'Notice.docx')
  assert.equal(state.mainContentBlocks.filter(block => block.type === 'table').length,1)
  assert.ok(!state.mainContent.includes('Nơi nhận:'))
  assert.ok(!state.mainContent.includes('CỘNG HÒA'))
  assert.ok(!state.mainContent.includes('Kính gửi'))
  assert.equal(state.agencyMain,'BẢO HIỂM XÃ HỘI CƠ SỞ CAO LÃNH')
  assert.match(state.docSummary,/tăng cao 9 tháng đầu năm 2026/)
  assert.equal(state.signName,'Nguyễn Văn A')
  assert.equal(state.conclusion,'Đề nghị đơn vị rà soát./.')
  const valid = load('src/lib/drive-document.ts').validateDriveDocument(JSON.parse(JSON.stringify(state)))
  assert.deepEqual(valid.sourceSections,state.sourceSections)
  const edited = { ...state, agencyMain:'CƠ QUAN MỚI', docNumber:'123', docSymbol:'VB', location:'Đồng Tháp', date:'2026-11-02', docSummary:'Trích yếu mới', recipient:'Đơn vị mới', signName:'Trần Văn B', signPosition:'PHÓ GIÁM ĐỐC', signAuthority:'KT. GIÁM ĐỐC', recipientsCc:'- Đơn vị mới;\n- Lưu: VT.', conclusion:'Nội dung kết luận mới./.' }
  const blocks = load('src/lib/source-administrative.ts').sourceDocumentBlocks(edited)
  const text = load('src/lib/recognize-document.ts').contentBlocksText(blocks)
  for (const expected of ['CƠ QUAN MỚI','Số: 123/VB','ngày 02 tháng 11 năm 2026','V/v Trích yếu mới','Kính gửi: Đơn vị mới','Trần Văn B','PHÓ GIÁM ĐỐC','KT. GIÁM ĐỐC','- Đơn vị mới;','Nội dung kết luận mới./.']) assert.ok(text.includes(expected),expected)
  assert.ok(!text.includes('Nguyễn Văn A'))
  assert.equal((text.match(/CỘNG HÒA/g)||[]).length,1)
  assert.equal((text.match(/Nơi nhận:/g)||[]).length,1)
  const blob = await load('src/components/document-editor/exportSourceDocx.ts').exportSourceDocx(edited)
  const reopened = await load('src/lib/import-docx.ts').importDocx(await blob.arrayBuffer(),'Edited.docx')
  assert.equal(reopened.mainContentBlocks.filter(block => block.type === 'table').length,1)
  assert.equal(reopened.signName,'Trần Văn B')
  assert.equal(reopened.docNumber,'123')
  assert.equal(reopened.mainContentBlocks.at(-1).cellStyles[0][0].fontSize,9)
})

test('Word cell-level borders are visible in preview and survive export while administrative tables stay borderless', async () => {
  const { load } = harness()
  const zip = await JSZip.loadAsync(await fixture())
  const xml = (await zip.file('word/document.xml').async('string')).replace(/<w:tblBorders>[\s\S]*?<\/w:tblBorders>/g, '').replaceAll('<w:tcPr>', '<w:tcPr><w:tcBorders><w:top w:val="single" w:sz="4"/><w:bottom w:val="single" w:sz="4"/><w:left w:val="single" w:sz="4"/><w:right w:val="single" w:sz="4"/></w:tcBorders>')
  zip.file('word/document.xml',xml)
  const state = await load('src/lib/import-docx.ts').importDocx(await zip.generateAsync({type:'arraybuffer'}),'Borders.docx')
  assert.equal(state.mainContentBlocks.at(-1).borderless,false)
  assert.equal(state.sourceSections.opening[0].borderless,true)
  const React = require('react')
  const preview = require('react-dom/server').renderToStaticMarkup(React.createElement(load('src/components/document-editor/SourceDocumentPreview.tsx').default,{state}))
  assert.match(preview,/0.5pt solid black/)
  const output = await load('src/components/document-editor/exportSourceDocx.ts').exportSourceDocx(state)
  const reopened = await load('src/lib/import-docx.ts').importDocx(await output.arrayBuffer(),'Saved.docx')
  assert.equal(reopened.mainContentBlocks.at(-1).borderless,false)
})

test('centering selected source cells updates paragraph alignment, preserves text and survives Drive and DOCX round trips', async () => {
  const { load } = harness()
  const state = await load('src/lib/import-docx.ts').importDocx(await fixture(),'Alignment.docx')
  const block = state.mainContentBlocks.at(-1)
  block.cellStyles[2].forEach(style => { style.align = 'left' })
  block.cellParagraphs[2].forEach(paras => paras.forEach(p => { p.style.align = 'left' }))
  const align = load('src/lib/table-layout.ts').alignTableCells
  const selected = align(block,{top:2,bottom:2,left:0,right:0},{align:'center',verticalAlign:'middle'})
  assert.equal(selected.cellStyles[2][0].align,'center')
  assert.equal(selected.cellStyles[2][0].verticalAlign,'middle')
  assert.equal(selected.cellParagraphs[2][0][0].style.align,'center')
  assert.equal(selected.cellStyles[2][1].align,'left')
  assert.deepEqual(selected.rows,block.rows)
  const merged = align(block,{top:1,bottom:1,left:0,right:0},{align:'center'})
  assert.equal(merged.cellParagraphs[0][0][0].style.align,'center')
  const next = load('src/lib/drive-document.ts').validateDriveDocument({...state,mainContentBlocks:[selected]})
  const output = await load('src/components/document-editor/exportSourceDocx.ts').exportSourceDocx(next)
  const reopened = await load('src/lib/import-docx.ts').importDocx(await output.arrayBuffer(),'Saved.docx')
  const saved = reopened.mainContentBlocks.at(-1)
  assert.equal(saved.cellStyles[2][0].align,'center')
  assert.equal(saved.cellStyles[2][0].verticalAlign,'middle')
  assert.equal(saved.cellStyles[2][1].align,'left')
})


test('optional numbering survives Drive validation and exports a blank first-page number with page two numbered 2', async () => {
  const { load } = harness()
  const original = await load('src/lib/import-docx.ts').importDocx(await fixture(), 'Numbered.docx')
  const pageField = { type: 'paragraph', text: '9', runs: [{ text: '9', field: 'PAGE' }] }
  const source = {
    ...original,
    sourceLayout: { ...original.sourceLayout, pageNumberStart: 9 },
    sourceHeader: [{ type: 'paragraph', text: 'Đầu trang gốc' }, pageField],
    sourceFooter: [{ type: 'paragraph', text: 'Chân trang gốc' }, pageField],
    mainContentBlocks: [...original.mainContentBlocks, { type: 'paragraph', text: 'Nội dung trang hai', style: { pageBreakBefore: true } }],
  }
  const snapshot = JSON.stringify(source)
  const state = load('src/lib/drive-document.ts').validateDriveDocument(JSON.parse(JSON.stringify({ ...source, pageNumbering: 'from-second-page' })))
  assert.equal(state.pageNumbering, 'from-second-page')
  for (const exportFile of [load('src/components/document-editor/exportDocx.ts').createDocxBlob, load('src/components/document-editor/exportSourceDocx.ts').exportSourceDocx]) {
    const blob = await exportFile(state)
    const zip = await JSZip.loadAsync(await blob.arrayBuffer())
    const parse = xml => new dom.window.DOMParser().parseFromString(xml, 'application/xml')
    const doc = parse(await zip.file('word/document.xml').async('string'))
    assert.equal(doc.getElementsByTagName('w:titlePg').length, 1)
    assert.notEqual(doc.getElementsByTagName('w:titlePg')[0].getAttribute('w:val'), 'false')
    assert.equal(doc.getElementsByTagName('w:pgNumType')[0].getAttribute('w:start'), '1', 'the invisible first page still counts as 1')
    assert.equal(doc.getElementsByTagName('w:pageBreakBefore').length, 1)
    const rels = parse(await zip.file('word/_rels/document.xml.rels').async('string'))
    for (const kind of ['header', 'footer']) {
      const refs = [...doc.getElementsByTagName(`w:${kind}Reference`)]
      assert.equal(refs.length, 2)
      for (const ref of refs) {
        const rel = [...rels.documentElement.children].find(node => node.getAttribute('Id') === ref.getAttribute('r:id'))
        const xml = await zip.file(`word/${rel.getAttribute('Target')}`).async('string')
        const part = parse(xml)
        const fields = [...part.getElementsByTagName('w:instrText')].filter(node => node.textContent.trim() === 'PAGE')
        assert.equal(fields.length, kind === 'header' && ref.getAttribute('w:type') === 'default' ? 1 : 0)
        assert.ok(xml.includes(kind === 'header' ? 'Đầu trang gốc' : 'Chân trang gốc'))
      }
    }
  }
  assert.equal(JSON.stringify(source), snapshot, 'exporting must not overwrite the original numbering')
  const restored = { ...state, pageNumbering: 'source' }
  const output = await load('src/components/document-editor/exportSourceDocx.ts').exportSourceDocx(restored)
  const zip = await JSZip.loadAsync(await output.arrayBuffer())
  assert.match(await zip.file('word/document.xml').async('string'), /w:start="9"/)
  assert.deepEqual(JSON.parse(JSON.stringify(restored.sourceHeader)), source.sourceHeader)
  assert.deepEqual(JSON.parse(JSON.stringify(restored.sourceFooter)), source.sourceFooter)
})

test('local and Drive files offer a numbering checkbox that updates the saved document option', () => {
  const React = require('react')
  const { load } = harness(undefined, { ...React, useState: initial => [initial, () => {}], useRef: () => ({ current: null }), useEffect: () => {} })
  const Sidebar = load('src/components/document-editor/Sidebar.tsx').default
  const state = load('src/types/index.ts').DEFAULT_DOCUMENT_STATE
  const elements = node => !React.isValidElement(node) ? [] : [node, ...React.Children.toArray(node.props.children).flatMap(elements)]
  for (const origin of ['isLocalDocument', 'isDriveDocument']) {
    const changes = []
    const render = state => elements(Sidebar({ state, dispatch: action => changes.push(action), agencies: [], signers: [], versions: [], [origin]: true }))
    const checkbox = render(state).find(node => node.type === 'input' && node.props.type === 'checkbox')
    assert.equal(checkbox.props.checked, false)
    checkbox.props.onChange({ target: { checked: true } })
    assert.deepEqual(changes.at(-1), { type: 'SET_FIELD', field: 'pageNumbering', value: 'from-second-page' })
    const enabled = render({ ...state, pageNumbering: 'from-second-page' }).find(node => node.type === 'input' && node.props.type === 'checkbox')
    assert.equal(enabled.props.checked, true)
    enabled.props.onChange({ target: { checked: false } })
    assert.equal(changes.at(-1).value, 'source')
  }
})

test('uppercase Vietnamese paragraphs become lowercase while mixed case, numbers and spacing remain intact', () => {
  const { lowercaseUppercaseParagraphs } = harness().load('src/lib/paragraph-case.ts')
  assert.equal(lowercaseUppercaseParagraphs('  ĐỀ NGHỊ TRIỂN KHAI.  \nNội dung của UBND\n123 / 2026\nĐA\u0302Y LA\u0300 ĐOA\u0323N VA\u0306N'), '  đề nghị triển khai.  \nNội dung của UBND\n123 / 2026\nđa\u0302y la\u0300 đoa\u0323n va\u0306n')
  assert.equal(lowercaseUppercaseParagraphs(''), '')
})

test('paragraph typing converts on blur and plain uppercase paste preserves surrounding text and formatting', () => {
  const React = require('react')
  const { load } = harness(undefined, { ...React, useMemo: fn => fn(), useRef: current => ({ current }), useState: initial => [initial, () => {}], useEffect: () => {} })
  const initial = load('src/types/index.ts').DEFAULT_DOCUMENT_STATE
  let state = { ...initial, sourceLayout: { width: 595, height: 842, left: 60, right: 40, top: 40, bottom: 40 }, mainContentBlocks: [{ type: 'paragraph', text: 'ĐỀ NGHỊ THỰC HIỆN', style: { fontFamily: 'Arial', fontSize: 13, bold: true } }] }
  const elements = node => !React.isValidElement(node) ? [] : [node, ...React.Children.toArray(node.props.children).flatMap(elements)]
  const render = () => elements(load('src/components/document-editor/MainContentEditor.tsx').default({ state, editorRef: { current: null }, onChange: blocks => { state = { ...state, mainContentBlocks: blocks } } }))
  const paragraph = render().find(node => node.props['data-paragraph'] === 0).props
  paragraph.onBlur({ currentTarget: { value: 'ĐỀ NGHỊ THỰC HIỆN' } })
  assert.equal(state.mainContentBlocks[0].text, 'ĐỀ NGHỊ THỰC HIỆN', 'opening existing uppercase content does not modify it')
  paragraph.onChange({ target: { value: 'ĐỀ NGHỊ THỰC HIỆN' } })
  paragraph.onBlur({ currentTarget: { value: 'ĐỀ NGHỊ THỰC HIỆN' } })
  assert.equal(state.mainContentBlocks[0].text, 'đề nghị thực hiện')
  assert.deepEqual(state.mainContentBlocks[0].style, { fontFamily: 'Arial', fontSize: 13, bold: true })
  state.mainContentBlocks[0].text = 'Trước  sau'
  let prevented = false, caret
  const previousFrame = global.requestAnimationFrame
  global.requestAnimationFrame = fn => fn()
  try {
    render().find(node => node.props['data-paragraph'] === 0).props.onPaste({
      clipboardData: { getData: type => type === 'text/plain' ? 'NỘI DUNG' : '' },
      currentTarget: { selectionStart: 6, selectionEnd: 6, setSelectionRange: start => { caret = start } },
      preventDefault: () => { prevented = true },
    })
  } finally { global.requestAnimationFrame = previousFrame }
  assert.ok(prevented)
  assert.equal(state.mainContentBlocks[0].text, 'Trước nội dung sau')
  assert.equal(caret, 14)
})

test('right table edge supports dragging, cancellation, keyboard sizing and resetting without changing cells or column proportions', () => {
  const React = require('react')
  const { load } = harness(undefined, { ...React, useMemo: fn => fn(), useRef: current => ({ current }), useState: initial => [initial, () => {}], useEffect: () => {} })
  const table = { type: 'table', rows: [['A', 'B']], columnWidths: [30, 70] }
  let state = { ...load('src/types/index.ts').DEFAULT_DOCUMENT_STATE, mainContentBlocks: [table] }
  const elements = node => !React.isValidElement(node) ? [] : [node, ...React.Children.toArray(node.props.children).flatMap(elements)]
  const handle = () => elements(load('src/components/document-editor/MainContentEditor.tsx').default({ state, editorRef: { current: null }, onChange: blocks => { state = { ...state, mainContentBlocks: blocks } } })).find(node => node.props['aria-label'] === 'Độ rộng bảng 1').props
  const start = handle()
  start.onPointerDown({ button: 0, clientX: 500, pointerId: 1, preventDefault() {}, currentTarget: { focus() {}, setPointerCapture() {}, parentElement: { getBoundingClientRect: () => ({ width: 500 }), parentElement: { getBoundingClientRect: () => ({ width: 500 }) } } } })
  start.onPointerMove({ clientX: 300 })
  assert.equal(state.mainContentBlocks[0].widthPercent, 60)
  assert.deepEqual(state.mainContentBlocks[0].rows, table.rows)
  assert.deepEqual(state.mainContentBlocks[0].columnWidths, [30, 70])
  start.onPointerMove({ clientX: -100 })
  assert.equal(state.mainContentBlocks[0].widthPercent, 20)
  start.onPointerCancel()
  assert.equal(state.mainContentBlocks[0].widthPercent, undefined)
  handle().onKeyDown({ key: 'ArrowLeft', shiftKey: true, preventDefault() {} })
  assert.equal(state.mainContentBlocks[0].widthPercent, 95)
  handle().onDoubleClick()
  assert.equal(state.mainContentBlocks[0].widthPercent, 100)
})

test('resized table widths survive Drive saving, A4 preview and both Word export paths', async () => {
  const { load } = harness()
  const React = require('react')
  const initial = load('src/types/index.ts').DEFAULT_DOCUMENT_STATE
  for (const sourceLayout of [undefined, { width: 595, height: 842, left: 60, right: 40, top: 40, bottom: 40 }]) {
    const state = load('src/lib/drive-document.ts').validateDriveDocument({ ...initial, sourceLayout, mainContentBlocks: [{ type: 'table', widthPercent: 60, rows: [['Cột A', 'Cột B']], columnWidths: [30, 70] }] })
    assert.equal(state.mainContentBlocks[0].widthPercent, 60)
    const html = require('react-dom/server').renderToStaticMarkup(React.createElement(load('src/components/document-editor/A4Preview.tsx').default, { state }))
    assert.match(html, sourceLayout ? /width:297pt/ : /width:60%/)
    const zip = await JSZip.loadAsync(await (await load('src/components/document-editor/exportDocx.ts').createDocxBlob(state)).arrayBuffer())
    const xml = new dom.window.DOMParser().parseFromString(await zip.file('word/document.xml').async('string'), 'application/xml')
    const table = [...xml.getElementsByTagName('w:tbl')].find(node => node.textContent.includes('Cột A'))
    const width = table.getElementsByTagName('w:tblW')[0]
    assert.equal(width.getAttribute('w:type'), sourceLayout ? 'dxa' : 'pct')
    const rawWidth = width.getAttribute('w:w')
    assert.equal(rawWidth.endsWith('%') ? parseFloat(rawWidth) * 50 : Number(rawWidth), sourceLayout ? 5940 : 3000)
    const columns = [...table.getElementsByTagName('w:gridCol')].map(node => Number(node.getAttribute('w:w')))
    assert.ok(Math.abs(columns[0] / columns[1] - 3 / 7) < 0.001)
  }
})

for (const imported of [false, true]) {
  test(`${imported ? 'imported' : 'new'} document: insert and remove adjacent paragraphs, preserve independent blocks and focus the inserted paragraph`, () => {
    const React = require('react')
    const refs = [], effects = []
    let cursor = 0
    const { load } = harness(undefined, {
      ...React, useMemo: fn => fn(), useState: initial => [initial, () => {}],
      useRef: current => { const index = cursor++; return refs[index] || (refs[index] = { current }) },
      useEffect: effect => { effects.push(effect) },
    })
    const initial = load('src/types/index.ts').DEFAULT_DOCUMENT_STATE
    const first = { type: 'paragraph', text: 'Đoạn đầu' }
    const middle = { type: 'paragraph', text: 'Đoạn giữa', style: { fontFamily: 'Arial', fontSize: 13, firstLine: 18, pageBreakBefore: true }, runs: [{ text: 'Đoạn giữa', style: { bold: true } }] }
    const last = { type: 'paragraph', text: 'Đoạn cuối' }
    const table = { type: 'table', rows: [['Giữ nguyên bảng']], widthPercent: 60 }
    const image = { type: 'image', src: 'data:image/png;base64,AA==', alt: 'Giữ nguyên ảnh', width: 100, height: 100 }
    let state = { ...initial, ...(imported ? { sourceLayout: { width: 595, height: 842, left: 60, right: 40, top: 40, bottom: 40 } } : {}), mainContentBlocks: [first, middle, last, table, image, { type: 'paragraph', text: 'Sau ảnh' }] }
    let focused, caret
    const editorRef = { current: { querySelector: selector => ({ focus: () => { focused = selector }, setSelectionRange: (...value) => { caret = value } }) } }
    const elements = node => !React.isValidElement(node) ? [] : [node, ...React.Children.toArray(node.props.children).flatMap(elements)]
    const render = () => {
      cursor = 0
      const nodes = elements(load('src/components/document-editor/MainContentEditor.tsx').default({ state, editorRef, onChange: blocks => { state = { ...state, mainContentBlocks: blocks, mainContent: load('src/components/document-editor/mainContentBlocks.ts').blocksToPlainText(blocks) } } }))
      effects.splice(0).forEach(effect => effect())
      return nodes
    }
    const button = label => {
      const node = render().find(node => node.props['aria-label'] === label)
      assert.ok(node, label)
      return node.props
    }
    assert.equal(render().filter(node => node.props['data-paragraph'] !== undefined).length, 4)
    assert.equal(button('Xóa đoạn văn phía trên đoạn 1').disabled, true)
    button('Thêm đoạn văn phía trên đoạn 2').onClick()
    render()
    assert.equal(focused, '[data-paragraph="1"]')
    assert.deepEqual(caret, [0, 0])
    assert.deepEqual(state.mainContentBlocks.map(block => block.type === 'paragraph' ? block.text : block.type), ['Đoạn đầu', '', 'Đoạn giữa', 'Đoạn cuối', 'table', 'image', 'Sau ảnh'])
    assert.deepEqual(state.mainContentBlocks[1].style, { ...middle.style, pageBreakBefore: false })
    assert.strictEqual(state.mainContentBlocks[2], middle)
    button('Thêm đoạn văn phía dưới đoạn 3').onClick()
    render()
    assert.equal(focused, '[data-paragraph="3"]')
    assert.equal(render().filter(node => node.props['data-paragraph'] !== undefined).length, 6, 'adjacent blank paragraphs remain separate after rendering')
    button('Xóa đoạn văn phía trên đoạn 3').onClick()
    render()
    assert.equal(focused, '[data-paragraph="1"]')
    button('Xóa đoạn văn phía dưới đoạn 2').onClick()
    render()
    assert.strictEqual(state.mainContentBlocks[1], middle)
    assert.equal(state.mainContentBlocks.length, 6)
    const aboveTable = button('Xóa đoạn văn phía dưới đoạn 3')
    assert.equal(aboveTable.disabled, true)
    aboveTable.onClick()
    assert.strictEqual(state.mainContentBlocks[3], table)
    const belowImage = button('Xóa đoạn văn phía trên đoạn 6')
    assert.equal(belowImage.disabled, true)
    belowImage.onClick()
    assert.strictEqual(state.mainContentBlocks[4], image)
    assert.equal(button('Xóa đoạn văn phía dưới đoạn 6').disabled, true)
    button('Thêm đoạn văn phía dưới đoạn 6').onClick()
    render()
    assert.equal(focused, '[data-paragraph="6"]')
    assert.equal(state.mainContentBlocks.at(-1).text, '')
    button('Xóa đoạn văn 7').onClick()
    render()
    assert.equal(state.mainContentBlocks.length, 6)
    assert.strictEqual(state.mainContentBlocks[3], table)
    assert.strictEqual(state.mainContentBlocks[4], image)
  })
}

test('left table edge keeps the right edge fixed, clamps to page limits, cancels and supports keyboard and reset', () => {
  const React = require('react')
  const { load } = harness(undefined, { ...React, useMemo: fn => fn(), useRef: current => ({ current }), useState: initial => [initial, () => {}], useEffect: () => {} })
  const table = { type: 'table', rows: [['A', 'B']], columnWidths: [30, 70], cellStyles: [[{ bold: true }, {}]] }
  let state = { ...load('src/types/index.ts').DEFAULT_DOCUMENT_STATE, mainContentBlocks: [table] }
  const elements = node => !React.isValidElement(node) ? [] : [node, ...React.Children.toArray(node.props.children).flatMap(elements)]
  const handle = label => elements(load('src/components/document-editor/MainContentEditor.tsx').default({ state, editorRef: { current: null }, onChange: blocks => { state = { ...state, mainContentBlocks: blocks } } })).find(node => node.props['aria-label'] === label).props
  const start = handle('Cạnh trái bảng 1')
  start.onPointerDown({ button: 0, clientX: 0, pointerId: 1, preventDefault() {}, currentTarget: { focus() {}, setPointerCapture() {}, parentElement: { getBoundingClientRect: () => ({ width: 500 }), parentElement: { getBoundingClientRect: () => ({ width: 500 }) } } } })
  start.onPointerMove({ clientX: 100 })
  assert.equal(state.mainContentBlocks[0].leftPercent, 20)
  assert.equal(state.mainContentBlocks[0].widthPercent, 80)
  assert.deepEqual(state.mainContentBlocks[0].rows, table.rows)
  assert.deepEqual(state.mainContentBlocks[0].columnWidths, table.columnWidths)
  assert.deepEqual(state.mainContentBlocks[0].cellStyles, table.cellStyles)
  start.onPointerMove({ clientX: 800 })
  assert.equal(state.mainContentBlocks[0].leftPercent, 80)
  assert.equal(state.mainContentBlocks[0].widthPercent, 20)
  start.onPointerMove({ clientX: -100 })
  assert.equal(state.mainContentBlocks[0].leftPercent, 0)
  assert.equal(state.mainContentBlocks[0].widthPercent, 100)
  start.onPointerCancel()
  assert.equal(state.mainContentBlocks[0].leftPercent, undefined)
  assert.equal(state.mainContentBlocks[0].widthPercent, undefined)
  handle('Cạnh trái bảng 1').onKeyDown({ key: 'ArrowRight', shiftKey: true, preventDefault() {} })
  assert.equal(state.mainContentBlocks[0].leftPercent, 5)
  assert.equal(state.mainContentBlocks[0].widthPercent, 95)
  handle('Độ rộng bảng 1').onKeyDown({ key: 'ArrowRight', shiftKey: true, preventDefault() {} })
  assert.equal(state.mainContentBlocks[0].leftPercent, 5)
  assert.equal(state.mainContentBlocks[0].widthPercent, 95, 'right edge cannot cross the page boundary')
  handle('Cạnh trái bảng 1').onDoubleClick()
  assert.equal(state.mainContentBlocks[0].leftPercent, 0)
  assert.equal(state.mainContentBlocks[0].widthPercent, 100)
})

test('table left offset survives Drive validation, both A4 previews and both Word exports', async () => {
  const { load } = harness()
  const React = require('react')
  const initial = load('src/types/index.ts').DEFAULT_DOCUMENT_STATE
  for (const sourceLayout of [undefined, { width: 595, height: 842, left: 60, right: 40, top: 40, bottom: 40 }]) {
    const state = load('src/lib/drive-document.ts').validateDriveDocument({ ...initial, sourceLayout, mainContentBlocks: [{ type: 'table', widthPercent: 60, leftPercent: 20, tableAlign: 'center', rows: [['Cạnh trái', 'Giữ nguyên']], columnWidths: [30, 70] }] })
    assert.equal(state.mainContentBlocks[0].leftPercent, 20)
    const preview = require('react-dom/server').renderToStaticMarkup(React.createElement(load('src/components/document-editor/A4Preview.tsx').default, { state }))
    assert.match(preview, sourceLayout ? /margin-left:99pt/ : /margin-left:20%/)
    const zip = await JSZip.loadAsync(await (await load('src/components/document-editor/exportDocx.ts').createDocxBlob(state)).arrayBuffer())
    const xml = new dom.window.DOMParser().parseFromString(await zip.file('word/document.xml').async('string'), 'application/xml')
    const table = [...xml.getElementsByTagName('w:tbl')].find(node => node.textContent.includes('Cạnh trái'))
    const indent = table.getElementsByTagName('w:tblInd')[0]
    assert.ok(indent)
    assert.equal(indent.getAttribute('w:type'), 'dxa')
    assert.ok(Number(indent.getAttribute('w:w')) > 0)
    if (sourceLayout) assert.equal(Number(indent.getAttribute('w:w')), 1980)
    assert.equal(table.getElementsByTagName('w:jc')[0].getAttribute('w:val'), 'left')
  }
  const validate = load('src/lib/drive-document.ts').validateDriveDocument
  for (const invalid of [-1, 99, Infinity]) {
    const state = validate({ ...initial, mainContentBlocks: [{ type: 'table', rows: [['A']], widthPercent: 60, leftPercent: invalid }] })
    assert.equal(state.mainContentBlocks[0].leftPercent, undefined)
  }
})
