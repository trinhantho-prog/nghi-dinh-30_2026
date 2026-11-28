import type { DocumentState, SourcePageLayout, SourceTextStyle } from '@/types'
import { getEffectiveMainContentBlocks, blocksToPlainText } from '@/components/document-editor/mainContentBlocks'
import { editSourceParagraph } from './source-format'
import { sourceDocumentBlocks } from './source-administrative'

const reviewFields = ['agencyUpper', 'agencyMain', 'location', 'docSummary', 'recipient', 'legalBasis', 'issueStatement', 'conclusion', 'signPosition', 'signAuthority', 'signName', 'recipientsCc', 'partyAUnit', 'partyAPosition', 'partyAName', 'partyBUnit', 'partyBPosition', 'partyBName'] as const
export type ReviewChange = { id: string; before: string; after: string; reason: string }
export type FormatChange = { id: string; kind: 'page' | 'paragraph'; before: string; after: Partial<SourcePageLayout> | SourceTextStyle; reason: string }

function parseReviewJson(response: string) {
  try {
    return JSON.parse(response.trim().replace(/^<think>[\s\S]*?<\/think>\s*/i, '').replace(/^```(?:json)?\s*/i, '').replace(/\s*```$/, ''))
  } catch { throw new Error('AI trả kết quả JSON không hợp lệ hoặc chưa đầy đủ. Hãy thử lại với văn bản ngắn hơn.') }
}

export function formatReviewInput(state: DocumentState) {
  const body = getEffectiveMainContentBlocks(state)
  const blocks = state.sourceLayout ? sourceDocumentBlocks(state) : body
  return {
    docType: state.docType,
    fields: Object.fromEntries(([...reviewFields, 'docNumber', 'docSymbol', 'date', 'dateText'] as const).map(key => [key, state[key]])),
    page: state.sourceLayout || { width: 210 * 72 / 25.4, height: 297 * 72 / 25.4, top: 20 * 72 / 25.4, bottom: 20 * 72 / 25.4, left: 30 * 72 / 25.4, right: (state.docType === 'bien-ban' ? 20 : 15) * 72 / 25.4 },
    pageUnit: 'pt',
    pageEditable: Boolean(state.sourceLayout),
    pageNumbering: state.pageNumbering,
    blocks: blocks.map(block => {
      const index = body.indexOf(block)
      const target = { editableIndex: index >= 0 ? index : undefined, editableId: index >= 0 && block.type === 'paragraph' ? `paragraph:${index}` : undefined }
      return block.type === 'image' ? { type: 'image' as const, alt: block.alt, width: block.width, height: block.height, ...target } : { ...block, ...target }
    }),
  }
}

export function parseFormatReview(response: string): string[] {
  const data = parseReviewJson(response)
  if (!data || !Array.isArray(data.issues) || data.issues.length > 100 || data.issues.some((issue: unknown) => typeof issue !== 'string' || !issue.trim() || issue.length > 3000)) throw new Error('AI trả kết quả kiểm tra thể thức không đúng định dạng. Hãy thử lại.')
  return [...new Set<string>(data.issues.map((issue: string) => issue.trim()))]
}

export function parseFormatReviewResult(response: string, state: DocumentState) {
  const data = parseReviewJson(response)
  const issues = parseFormatReview(response)
  const text = parseReviewResult(JSON.stringify({ changes: data.changes || [] }), reviewSegments(state))
  const formatChanges: FormatChange[] = []
  let rejected = text.rejected
  const blocks = getEffectiveMainContentBlocks(state)
  if (data.formatChanges !== undefined && (!Array.isArray(data.formatChanges) || data.formatChanges.length > 100)) throw new Error('AI trả đề xuất định dạng không hợp lệ.')
  for (const change of data.formatChanges || []) {
    if (!change || typeof change.id !== 'string' || typeof change.reason !== 'string') { rejected++; continue }
    if (change.id === 'page' && state.sourceLayout && change.page && typeof change.page === 'object') {
      const keys = ['width', 'height', 'top', 'bottom', 'left', 'right'] as const
      const after: Partial<SourcePageLayout> = {}
      let valid = true
      for (const key of Object.keys(change.page)) {
        if (!keys.includes(key as typeof keys[number]) || typeof change.page[key] !== 'number' || !Number.isFinite(change.page[key]) || change.page[key] < 0 || change.page[key] > 2000) { valid = false; break }
        after[key as typeof keys[number]] = change.page[key]
      }
      const page = { ...state.sourceLayout, ...after }
      if (!valid || page.width <= page.left + page.right || page.height <= page.top + page.bottom) { rejected++; continue }
      if (Object.keys(after).some(key => after[key as keyof SourcePageLayout] !== state.sourceLayout![key as keyof SourcePageLayout])) formatChanges.push({ id: 'page', kind: 'page', before: JSON.stringify(state.sourceLayout), after, reason: change.reason })
      continue
    }
    const match = /^paragraph:(\d+)$/.exec(change.id)
    const block = match ? blocks[Number(match[1])] : undefined
    if (block?.type !== 'paragraph' || !change.style || typeof change.style !== 'object' || Array.isArray(change.style)) { rejected++; continue }
    const after: SourceTextStyle = {}
    let valid = true
    for (const [key, value] of Object.entries(change.style)) {
      if (key === 'fontFamily' && typeof value === 'string' && ['Times New Roman', 'Arial', 'Tahoma'].includes(value)) after.fontFamily = value
      else if (key === 'fontSize' && typeof value === 'number' && Number.isFinite(value) && value >= 8 && value <= 36) after.fontSize = value
      else if (key === 'align' && ['left', 'center', 'right', 'justify'].includes(String(value))) after.align = value as SourceTextStyle['align']
      else if (['bold', 'italic', 'underline'].includes(key) && typeof value === 'boolean') (after as Record<string, unknown>)[key] = value
      else { valid = false; break }
    }
    if (!valid || !Object.keys(after).length) { rejected++; continue }
    formatChanges.push({ id: change.id, kind: 'paragraph', before: JSON.stringify(block), after, reason: change.reason })
  }
  return { issues, changes: text.changes, formatChanges, rejected }
}

export function applyAllReviewChanges(state: DocumentState, changes: ReviewChange[], formatChanges: FormatChange[] = []): DocumentState {
  // Validate the complete selection first so a stale proposal cannot cause a partial update.
  const originals = new Map(reviewSegments(state).map(segment => [segment.id, segment.text]))
  const blocks = getEffectiveMainContentBlocks(state)
  for (const change of changes) if (originals.get(change.id) !== change.before) throw new Error('Nội dung đã thay đổi. Hãy chạy kiểm tra lại trước khi áp dụng tất cả.')
  for (const change of formatChanges) {
    const target = change.kind === 'page' ? state.sourceLayout : blocks[Number(change.id.split(':')[1])]
    if (JSON.stringify(target) !== change.before) throw new Error('Định dạng đã thay đổi. Hãy chạy kiểm tra lại trước khi áp dụng tất cả.')
  }
  if (state.sourceLayout) {
    const page = formatChanges.filter(change => change.kind === 'page').reduce((current, change) => ({ ...current, ...change.after }), state.sourceLayout) as SourcePageLayout
    if (page.width <= page.left + page.right || page.height <= page.top + page.bottom) throw new Error('Các đề xuất lề trang không tương thích. Hãy kiểm tra lại trước khi áp dụng.')
  }
  let next = state
  for (const change of formatChanges) {
    if (change.kind === 'page') next = { ...next, sourceLayout: { ...next.sourceLayout!, ...change.after } as SourcePageLayout }
    else next = { ...next, mainContentBlocks: getEffectiveMainContentBlocks(next).map((block, index) => {
      if (block.type !== 'paragraph' || index !== Number(change.id.split(':')[1])) return block
      const style = change.after as SourceTextStyle
      const runStyle = { ...style }
      delete runStyle.align
      return { ...block, style: { ...block.style, ...style }, ...(block.runs ? { runs: block.runs.map(run => ({ ...run, style: { ...run.style, ...runStyle } })) } : {}) }
    }) }
  }
  for (const change of changes) next = applyReviewChange(next, change)
  return next
}

export function rebaseFormatChanges(previous: DocumentState, next: DocumentState, changes: FormatChange[]): FormatChange[] {
  const before = getEffectiveMainContentBlocks(previous), after = getEffectiveMainContentBlocks(next)
  return changes.map(change => {
    const index = Number(change.id.split(':')[1])
    if (change.kind !== 'paragraph' || change.before !== JSON.stringify(before[index])) return change
    return { ...change, before: JSON.stringify(after[index]) }
  })
}

export function describeFormatChange(change: FormatChange): string {
  const labels: Record<string, string> = { width: 'Chiều rộng trang', height: 'Chiều cao trang', top: 'Lề trên', bottom: 'Lề dưới', left: 'Lề trái', right: 'Lề phải', fontFamily: 'Phông chữ', fontSize: 'Cỡ chữ', align: 'Căn đoạn', bold: 'In đậm', italic: 'In nghiêng', underline: 'Gạch chân' }
  const values: Record<string, string> = { left: 'trái', right: 'phải', center: 'giữa', justify: 'đều hai bên' }
  return Object.entries(change.after).map(([key, value]) => `${labels[key] || key}: ${change.kind === 'page' ? `${Math.round(Number(value) * 25.4 / 72 * 10) / 10} mm` : typeof value === 'boolean' ? value ? 'bật' : 'tắt' : key === 'fontSize' ? `${value} pt` : values[String(value)] || value}`).join('; ')
}

export function combineReviewChanges(existing: ReviewChange[], incoming: ReviewChange[]) {
  const changes = [...existing]
  let rejected = 0
  const edit = (change: ReviewChange) => {
    let start = 0, end = change.before.length, afterEnd = change.after.length
    while (start < end && start < afterEnd && change.before[start] === change.after[start]) start++
    while (end > start && afterEnd > start && change.before[end - 1] === change.after[afterEnd - 1]) { end--; afterEnd-- }
    return { start, end, text: change.after.slice(start, afterEnd) }
  }
  for (const change of incoming) {
    const index = changes.findIndex(item => item.id === change.id)
    if (index < 0) { changes.push(change); continue }
    const current = changes[index]
    if (current.before === change.before && current.after === change.after) continue
    const a = edit(current), b = edit(change)
    if (current.before !== change.before || !(a.end <= b.start || b.end <= a.start) || a.start === b.start) { rejected++; continue }
    let after = change.before
    for (const part of [a, b].sort((left, right) => right.start - left.start)) after = after.slice(0, part.start) + part.text + after.slice(part.end)
    changes[index] = { ...current, after, reason: `${current.reason}; ${change.reason}` }
  }
  return { changes, rejected }
}

export function reviewSegments(state: DocumentState) {
  const segments: { id: string; text: string }[] = reviewFields.flatMap(key => state[key]?.trim() ? [{ id: `field:${key}`, text: state[key]! }] : [])
  getEffectiveMainContentBlocks(state).forEach((block, b) => {
    if (block.type === 'paragraph' && block.text.trim()) segments.push({ id: `paragraph:${b}`, text: block.text })
    if (block.type === 'table') block.rows.forEach((row, r) => row.forEach((text, c) => {
      if (text.trim()) segments.push({ id: `cell:${b}:${r}:${c}`, text })
    }))
  })
  return segments
}

export function parseReviewChanges(response: string, segments: ReturnType<typeof reviewSegments>): ReviewChange[] {
  const result = parseReviewResult(response, segments, false)
  if (result.rejected) throw new Error('Đề xuất AI không khớp nội dung gốc. Hãy chạy kiểm tra lại.')
  return result.changes
}

export function parseReviewResult(response: string, segments: ReturnType<typeof reviewSegments>, recoverIds = true): { changes: ReviewChange[]; rejected: number } {
  const data = parseReviewJson(response)
  if (!data || !Array.isArray(data.changes) || data.changes.length > 200) throw new Error('AI trả kết quả không đúng định dạng. Hãy thử lại.')
  const originals = new Map(segments.map(item => [item.id, item.text]))
  const seen = new Set<string>()
  const changes: ReviewChange[] = []
  let rejected = 0
  for (const change of data.changes) {
    if (!change || typeof change.id !== 'string' || typeof change.before !== 'string' || !change.before.trim() || typeof change.after !== 'string' || !change.after.trim() || change.after.length > 50000 || typeof change.reason !== 'string') { rejected++; continue }
    let id = change.id
    if (recoverIds && !originals.has(id)) {
      const candidates = segments.filter(segment => {
        const start = segment.text.indexOf(change.before)
        return start >= 0 && segment.text.indexOf(change.before, start + 1) < 0
      })
      if (candidates.length === 1) id = candidates[0].id
    }
    const original = originals.get(id)
    if (seen.has(id) || original === undefined) { rejected++; continue }
    let after = change.after
    if (change.before !== original) {
      // Models sometimes quote only the misspelled phrase rather than the full paragraph.
      // Accept it only when that exact phrase identifies one unambiguous location.
      const start = original.indexOf(change.before)
      if (start >= 0 && original.indexOf(change.before, start + 1) < 0) after = original.slice(0, start) + change.after + original.slice(start + change.before.length)
      else if (change.before.normalize('NFC').replace(/\r\n?/g, '\n').replace(/\u00a0/g, ' ').trim() === original.normalize('NFC').replace(/\r\n?/g, '\n').replace(/\u00a0/g, ' ').trim()) after = (original.match(/^\s*/)?.[0] || '') + change.after.trim() + (original.match(/\s*$/)?.[0] || '')
      else { rejected++; continue }
    }
    seen.add(id)
    if (original !== after) changes.push({ id, before: original, after, reason: change.reason })
  }
  return { changes, rejected }
}

export function applyReviewChange(state: DocumentState, change: ReviewChange): DocumentState {
  if (!reviewSegments(state).some(item => item.id === change.id && item.text === change.before)) throw new Error('Đoạn này đã thay đổi. Hãy kiểm tra AI lại trước khi áp dụng.')
  const [kind, index, row, column] = change.id.split(':')
  if (kind === 'field') return { ...state, [index]: change.after }
  const blocks = getEffectiveMainContentBlocks(state).map((block, b) => {
    if (b !== Number(index)) return block
    if (kind === 'paragraph' && block.type === 'paragraph') return editSourceParagraph(block, change.after)
    if (kind === 'cell' && block.type === 'table') {
      const r = Number(row), c = Number(column)
      const cellParagraphs = block.cellParagraphs?.map((cells, ri) => cells.map((paragraphs, ci) => ri === r && ci === c ? change.after.split('\n').map((text, i) => editSourceParagraph(paragraphs[i] || { type: 'paragraph', text: '', style: paragraphs[0]?.style }, text)) : paragraphs))
      return { ...block, rows: block.rows.map((cells, ri) => cells.map((text, ci) => ri === r && ci === c ? change.after : text)), ...(cellParagraphs ? { cellParagraphs } : {}) }
    }
    return block
  })
  return { ...state, mainContentBlocks: blocks, mainContent: blocksToPlainText(blocks) }
}

export function checkDocumentFormat(state: DocumentState): string[] {
  const issues: string[] = []
  const text = state.sourceLayout ? blocksToPlainText(sourceDocumentBlocks(state)) : ''
  if (!state.agencyMain.trim() && !/CỘNG HÒA|Độc lập/iu.test(text)) issues.push('Chưa có tên cơ quan ban hành; hãy kiểm tra phần đầu văn bản.')
  if (!state.docSummary.trim()) issues.push('Chưa có trích yếu nội dung.')
  if (!getEffectiveMainContentBlocks(state).some(block => block.type === 'paragraph' ? block.text.trim() : block.type === 'table' ? block.rows.some(row => row.some(text => text.trim())) : true)) issues.push('Nội dung chính đang trống.')
  if (!state.date && !state.dateText && !/ngày.+tháng.+năm/iu.test(text)) issues.push('Chưa có ngày ban hành; hãy đối chiếu với văn bản dự kiến ký.')
  if (state.docType === 'bien-ban') {
    if (!state.partyAName.trim() && !state.partyBName.trim() && !state.signName.trim()) issues.push('Chưa nhận diện được tên người ký hoặc đại diện các bên; kiểm tra phần chữ ký.')
  } else if (!state.signName.trim()) issues.push('Chưa có họ tên người ký; hãy kiểm tra phần chữ ký.')
  if (state.sourceLayout) {
    const page = state.sourceLayout
    if (page.width <= page.left + page.right || page.height <= page.top + page.bottom) issues.push('Lề trang vượt khổ giấy; cần điều chỉnh trước khi xuất.')
  }
  return issues
}
