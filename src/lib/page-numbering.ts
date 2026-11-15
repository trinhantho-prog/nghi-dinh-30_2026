import type { DocumentState, MainContentBlock, MainContentParagraphBlock } from '@/types'

/** Remove existing page fields while retaining unrelated header/footer content. */
export function withoutPageNumbers(blocks: MainContentBlock[] = []): MainContentBlock[] {
  return blocks.flatMap<MainContentBlock>(block => {
    if (block.type === 'table' && block.cellParagraphs) {
      const cellParagraphs = block.cellParagraphs.map((row, r) => row.map((paragraphs, c) => paragraphs.map(p => p.text).join('\n') === block.rows[r][c] ? withoutPageNumbers(paragraphs) as MainContentParagraphBlock[] : paragraphs))
      return [{ ...block, cellParagraphs, rows: block.rows.map((row, r) => row.map((text, c) => cellParagraphs[r][c] === block.cellParagraphs![r][c] ? text : cellParagraphs[r][c].map(p => p.text).join('\n'))) }]
    }
    if (block.type !== 'paragraph' || !block.runs?.some(run => run.field) || block.runs.map(run => run.text).join('') !== block.text) return [block]
    const runs = block.runs.filter(run => !run.field)
    const text = runs.map(run => run.text).join('')
    return text.trim() ? [{ ...block, text, runs }] : []
  })
}

/** Apply only at render/export time, so turning the option off restores the source. */
export function withPageNumbering(state: DocumentState): DocumentState {
  if (!state.sourceLayout || state.pageNumbering !== 'from-second-page') return state
  const style = { fontFamily: 'Times New Roman', fontSize: 14, align: 'center' as const, before: 0, after: 0, lineMultiple: 1, firstLine: 0 }
  return {
    ...state,
    sourceLayout: { ...state.sourceLayout, differentFirstPage: true, pageNumberStart: 1 },
    sourceHeader: [{ type: 'paragraph', text: '1', style, runs: [{ text: '1', field: 'PAGE', style }] }, ...withoutPageNumbers(state.sourceHeader)],
    sourceFooter: withoutPageNumbers(state.sourceFooter),
  }
}
