import type { DocumentState } from '@/types'
import { getEffectiveMainContentBlocks, blocksToPlainText } from '@/components/document-editor/mainContentBlocks'
import { editSourceParagraph } from './source-format'
import { sourceDocumentBlocks } from './source-administrative'

const reviewFields = ['agencyUpper', 'agencyMain', 'location', 'docSummary', 'recipient', 'legalBasis', 'issueStatement', 'conclusion', 'signPosition', 'signAuthority', 'signName', 'recipientsCc', 'partyAUnit', 'partyAPosition', 'partyAName', 'partyBUnit', 'partyBPosition', 'partyBName'] as const
export type ReviewChange = { id: string; before: string; after: string; reason: string }

function parseReviewJson(response: string) {
  try {
    return JSON.parse(response.trim().replace(/^<think>[\s\S]*?<\/think>\s*/i, '').replace(/^```(?:json)?\s*/i, '').replace(/\s*```$/, ''))
  } catch { throw new Error('AI trả kết quả JSON không hợp lệ hoặc chưa đầy đủ. Hãy thử lại với văn bản ngắn hơn.') }
}

export function formatReviewInput(state: DocumentState) {
  const blocks = state.sourceLayout ? sourceDocumentBlocks(state) : getEffectiveMainContentBlocks(state)
  return {
    docType: state.docType,
    fields: Object.fromEntries(([...reviewFields, 'docNumber', 'docSymbol', 'date', 'dateText'] as const).map(key => [key, state[key]])),
    page: state.sourceLayout || { width: 210 * 72 / 25.4, height: 297 * 72 / 25.4, top: 20 * 72 / 25.4, bottom: 20 * 72 / 25.4, left: 30 * 72 / 25.4, right: (state.docType === 'bien-ban' ? 20 : 15) * 72 / 25.4 },
    pageUnit: 'pt',
    pageNumbering: state.pageNumbering,
    blocks: blocks.map(block => block.type === 'image' ? { type: 'image', alt: block.alt, width: block.width, height: block.height } : block),
  }
}

export function parseFormatReview(response: string): string[] {
  const data = parseReviewJson(response)
  if (!data || !Array.isArray(data.issues) || data.issues.length > 100 || data.issues.some((issue: unknown) => typeof issue !== 'string' || !issue.trim() || issue.length > 3000)) throw new Error('AI trả kết quả kiểm tra thể thức không đúng định dạng. Hãy thử lại.')
  return [...new Set<string>(data.issues.map((issue: string) => issue.trim()))]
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
  const data = parseReviewJson(response)
  if (!data || !Array.isArray(data.changes) || data.changes.length > 200) throw new Error('AI trả kết quả không đúng định dạng. Hãy thử lại.')
  const originals = new Map(segments.map(item => [item.id, item.text]))
  const seen = new Set<string>()
  return data.changes.map((change: ReviewChange) => {
    if (!change || typeof change.id !== 'string' || seen.has(change.id) || !originals.has(change.id) || change.before !== originals.get(change.id) || typeof change.after !== 'string' || !change.after.trim() || change.after.length > 50000 || typeof change.reason !== 'string') throw new Error('Đề xuất AI không khớp nội dung gốc. Hãy chạy kiểm tra lại.')
    seen.add(change.id)
    return { id: change.id, before: change.before, after: change.after, reason: change.reason }
  }).filter((change: ReviewChange) => change.before !== change.after)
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
