'use client'

import { createRoot } from 'react-dom/client'
import { flushSync } from 'react-dom'
import type { DocumentState } from '@/types'
import A4Preview from './A4Preview'

export async function printDocumentPdf(state: DocumentState) {
  const popup = window.open('', '_blank')
  if (!popup) throw new Error('Trình duyệt đã chặn cửa sổ PDF. Hãy cho phép cửa sổ bật lên cho trang này rồi thử lại.')
  const doc = popup.document
  doc.title = state.docSummary || 'Văn bản'
  doc.documentElement.lang = 'vi'
  const styles: Promise<void>[] = []
  for (const node of document.querySelectorAll('style, link[rel="stylesheet"]')) {
    const clone = node.cloneNode(true) as HTMLElement
    if (clone.tagName === 'LINK') styles.push(new Promise<void>((resolve, reject) => {
      const timeout = setTimeout(() => reject(new Error('Chưa tải xong định dạng bản in. Hãy thử xuất PDF lại.')), 15000)
      clone.addEventListener('load', () => { clearTimeout(timeout); resolve() }, { once: true })
      clone.addEventListener('error', () => { clearTimeout(timeout); reject(new Error('Không tải được định dạng bản in.')) }, { once: true })
    }))
    doc.head.appendChild(clone)
  }
  const layout = state.sourceLayout
  const width = layout ? `${layout.width}pt` : '210mm'
  const height = layout ? `${layout.height}pt` : '297mm'
  const margins = layout ? `${layout.top}pt ${layout.right}pt ${layout.bottom}pt ${layout.left}pt` : `20mm ${state.docType === 'bien-ban' ? 20 : 15}mm 20mm 30mm`
  const css = doc.createElement('style')
  css.textContent = `
    html, body { margin: 0; background: white; color: black; }
    #print-document { margin: 0 auto; }
    @page { size: ${width} ${height}; margin: ${margins}; ${!layout || state.pageNumbering === 'from-second-page' ? '@top-center { content: counter(page); font: 14pt "Times New Roman"; }' : ''} }
    @page :first { @top-center { content: none; } }
    @media print {
      #print-document > div { width: auto !important; min-height: 0 !important; padding: 0 !important; box-shadow: none !important; border-radius: 0 !important; }
      * { print-color-adjust: exact; -webkit-print-color-adjust: exact; }
      tr, img { break-inside: avoid; }
    }
  `
  doc.head.appendChild(css)
  const container = doc.createElement('main')
  container.id = 'print-document'
  doc.body.appendChild(container)
  const root = createRoot(container)
  popup.addEventListener('beforeunload', () => root.unmount(), { once: true })
  try {
    flushSync(() => root.render(<A4Preview state={state} />))
    await Promise.all(styles)
    await doc.fonts.ready
    await Promise.all([...doc.images].map(image => image.decode().catch(() => {})))
    if (popup.closed) return
    await new Promise<void>(resolve => popup.requestAnimationFrame(() => resolve()))
    popup.focus()
    popup.print()
  } catch (error) { popup.close(); throw error }
}
