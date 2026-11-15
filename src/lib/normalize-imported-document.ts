import type { DocumentState, MainContentBlock } from '@/types'
import { contentBlocksText, extractAdministrativeContent, repairImportedDocument } from './recognize-document'

/** Recognize editable sections without changing the source formatting or pagination. */
export function normalizeImportedDocument(input: DocumentState): DocumentState {
  if (input.sourceLayout) {
    let state = input
    {
      let blocks = state.mainContentBlocks || []
      let opening = input.sourceSections?.opening || []
      // Older snapshots moved BIÊN BẢN into the opening but left its lowercase
      // subtitle in the body. Recover it only while the summary is still empty
      // and unchanged by the user.
      if (opening.length && !input.docSummary && input.sourceSections?.baseline.docSummary === input.docSummary) {
        const combined = [...opening, ...blocks]
        const recovered = extractAdministrativeContent(combined)
        if (recovered.fields.docType === 'bien-ban' && /\nSố\s*[:：]/iu.test(recovered.fields.docSummary || '')) {
          blocks = combined
          opening = []
        }
      }
      const hints = new Set(blocks.flatMap(block => block.type === 'paragraph' && (block.style?.bold || block.runs?.every(run => run.style?.bold)) ? block.text.split('\n').map(text => text.trim()) : []))
      const result = extractAdministrativeContent(blocks, hints, input.docType)
      if (result.headerFound || result.titleFound || result.footerFound) {
        // Recognition drops typography, so map body boundaries to original blocks.
        const matches = (original: MainContentBlock, recognized: MainContentBlock) => original === recognized || (original.type === 'paragraph' && recognized.type === 'paragraph' && original.text.split('\n').some(line => line.trim() === recognized.text.trim()))
        const first = result.blocks[0], last = result.blocks.at(-1)
        const start = first ? blocks.findIndex(block => matches(block, first)) : blocks.length
        let end = blocks.length
        if (last) {
          end = 0
          for (let i = blocks.length - 1; i >= 0; i--) {
            if (matches(blocks[i], last)) { end = i + 1; break }
          }
        }
        // Ambiguous boundaries stay untouched rather than risking source text.
        if (start >= 0 && end >= start) {
          const recognizedFields = Object.fromEntries(Object.entries(result.fields).filter(([key]) => {
            const baseline = input.sourceSections?.baseline
            return !baseline || baseline[key] === undefined || String(input[key as keyof DocumentState] ?? '') === baseline[key]
          }))
          const fields = { ...input, ...recognizedFields }
          state = {
            ...fields,
            mainContentBlocks: blocks.slice(start, end),
            sourceSections: {
              opening: [...opening, ...blocks.slice(0, start)],
              closing: [...blocks.slice(end), ...(input.sourceSections?.closing || [])],
              baseline: { ...Object.fromEntries(Object.entries(fields).flatMap(([key, value]) => typeof value === 'string' ? [[key, value]] : [])), ...input.sourceSections?.baseline },
            },
          }
        }
      }
    }
    const blocks = state.mainContentBlocks || []
    return { ...state, mainContentBlocks: blocks, mainContent: contentBlocksText(blocks) }
  }

  // Text-only imports have no original Word layout to retain. Structured Drive
  // snapshots keep their existing fields, images and table formatting.
  const state = repairImportedDocument(input)
  const blocks = state.mainContentBlocks || state.mainContent.split('\n').map(text => ({ type: 'paragraph' as const, text }))
  return { ...state, mainContentBlocks: blocks, mainContent: contentBlocksText(blocks) }
}
