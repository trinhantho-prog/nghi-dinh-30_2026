import type { DocumentState } from '@/types'
import { formatReviewInput, type reviewSegments, type ReviewChange } from './document-review'

type Segment = ReturnType<typeof reviewSegments>[number]
export type ReviewPart = Segment & { originalId: string; start: number }
const PART_SIZE = 1800
const BATCH_SIZE = 9000

function splitText(text: string) {
  const parts: { text: string; start: number }[] = []
  for (let start = 0; start < text.length;) {
    let end = Math.min(text.length, start + PART_SIZE)
    if (end < text.length) {
      const boundary = Math.max(text.lastIndexOf('\n', end - 1), text.lastIndexOf(' ', end - 1))
      if (boundary > start + PART_SIZE / 2) end = boundary + 1
      if (text.charCodeAt(end - 1) >= 0xd800 && text.charCodeAt(end - 1) <= 0xdbff) end--
    }
    parts.push({ text: text.slice(start, end), start })
    start = end
  }
  return parts
}

function pack<T>(items: T[], size: (items: T[]) => number): T[][] {
  const batches: T[][] = []
  let batch: T[] = []
  for (const item of items) {
    if (batch.length && size([...batch, item]) > BATCH_SIZE) { batches.push(batch); batch = [] }
    batch.push(item)
  }
  if (batch.length) batches.push(batch)
  return batches
}

export function textReviewBatches(segments: Segment[]): ReviewPart[][] {
  const parts = segments.flatMap(segment => {
    const pieces = splitText(segment.text)
    return pieces.map((part, index) => ({ ...part, originalId: segment.id, id: pieces.length === 1 ? segment.id : `${segment.id}:part:${index}` }))
  })
  return pack(parts, batch => JSON.stringify(batch.map(({ id, text }) => ({ id, text }))).length)
}

export function mergeReviewParts(segments: Segment[], parts: ReviewPart[], changes: ReviewChange[]): ReviewChange[] {
  const locations = new Map(parts.map(part => [part.id, part]))
  return segments.flatMap(segment => {
    const edits = changes.flatMap(change => {
      const part = locations.get(change.id)
      return part?.originalId === segment.id ? [{ ...change, start: part.start }] : []
    }).sort((a, b) => b.start - a.start)
    if (!edits.length) return []
    let after = segment.text
    for (const edit of edits) after = after.slice(0, edit.start) + edit.after + after.slice(edit.start + edit.before.length)
    return [{ id: segment.id, before: segment.text, after, reason: [...new Set(edits.map(edit => edit.reason))].join('; ') }]
  })
}

export function formatReviewBatches(state: DocumentState): string[] {
  const input = formatReviewInput(state)
  // Text is already present in rows/paragraphs; run and cellParagraph text duplicates it.
  const blocks = input.blocks.map(block => {
    if (block.type === 'paragraph') return { type: block.type, text: block.text, style: block.style, editableId: block.editableId, editableIndex: block.editableIndex, runStyles: [...new Set(block.runs?.map(run => JSON.stringify(run.style)) || [])].slice(0, 20) }
    if (block.type === 'table') return { ...block, cellParagraphs: undefined, cellStyles: undefined, styles: [...new Set([...(block.cellStyles?.flat() || []), ...(block.cellParagraphs?.flat(2).flatMap(p => [p.style, ...(p.runs?.map(run => run.style) || [])]) || [])].filter(Boolean).map(style => JSON.stringify(style)))].slice(0, 20) }
    return block
  })
  const compact = { ...input, blocks }
  if (JSON.stringify(compact).length <= BATCH_SIZE) return [JSON.stringify(compact)]
  const fields = Object.fromEntries(Object.entries(input.fields).filter(([, value]) => !value || value.length <= 160))
  const base = { ...input, fields, blocks: undefined, fieldPresence: Object.fromEntries(Object.entries(input.fields).map(([key, value]) => [key, Boolean(value?.trim())])), partialDocument: true, totalBlocks: blocks.length }
  const pieces: unknown[] = Object.entries(input.fields).flatMap(([field, value]) => value && value.length > 160 ? splitText(value).map(part => ({ type: 'field', field, ...part })) : [])
  blocks.forEach((block, index) => {
    if (block.type === 'paragraph') pieces.push(...splitText(block.text).map(part => ({ ...block, ...part, index })))
    else if (block.type === 'table') {
      const { rows, ...table } = block
      rows.forEach((row, r) => row.forEach((text, column) => {
        const parts = splitText(text)
        if (!parts.length) parts.push({ text: '', start: 0 })
        pieces.push(...parts.map(part => ({ type: 'table-cell', table: { ...table, styles: table.styles.slice(0, 20) }, index, row: r, column, rowCount: rows.length, columnCount: row.length, ...part })))
      }))
    } else pieces.push({ ...block, index })
  })
  const groups = pack(pieces, batch => JSON.stringify({ ...base, blocks: batch }).length)
  return (groups.length ? groups : [[]]).map((batch, index, all) => JSON.stringify({ ...base, blocks: batch, batch: index + 1, totalBatches: all.length }))
}
