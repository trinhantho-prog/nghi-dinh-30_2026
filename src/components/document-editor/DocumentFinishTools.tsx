'use client'

import { useEffect, useRef, useState } from 'react'
import type { DocumentState } from '@/types'
import { AI_PROVIDERS, readAIConfig } from '@/lib/ai-config'
import { applyReviewChange, checkDocumentFormat, parseReviewChanges, reviewSegments, type ReviewChange } from '@/lib/document-review'
import { printDocumentPdf } from './exportPdf'

export default function DocumentFinishTools({ state, onChange, onExportDocx }: { state: DocumentState; onChange: (state: DocumentState) => void; onExportDocx: () => Promise<void> }) {
  const [panel, setPanel] = useState<'format' | 'proofread' | 'polish' | null>(null)
  const [issues, setIssues] = useState<string[]>([])
  const [changes, setChanges] = useState<ReviewChange[]>([])
  const [loading, setLoading] = useState(false)
  const [finished, setFinished] = useState(false)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const closeRef = useRef<HTMLButtonElement>(null)
  const controllerRef = useRef<AbortController | null>(null)

  useEffect(() => {
    if (!panel) return
    const previous = document.activeElement as HTMLElement | null
    closeRef.current?.focus()
    const escape = (event: KeyboardEvent) => { if (event.key === 'Escape') setPanel(null) }
    document.addEventListener('keydown', escape)
    return () => { document.removeEventListener('keydown', escape); previous?.focus() }
  }, [panel])
  useEffect(() => () => controllerRef.current?.abort(), [])

  async function review(mode: 'proofread' | 'polish') {
    if (loading) return
    setPanel(mode); setError(''); setChanges([]); setFinished(false); setNotice('')
    const segments = reviewSegments(state)
    if (!segments.length) { setError('Hãy nhập nội dung văn bản trước khi dùng AI.'); return }
    const input = JSON.stringify(segments)
    if (input.length > 45000) { setError('Văn bản quá dài để kiểm tra trong một lượt (tối đa 45.000 ký tự). Hãy dùng AI nâng cấp nội dung để kiểm tra từng phần.'); return }
    setLoading(true)
    const controller = new AbortController()
    controllerRef.current = controller
    const timeout = setTimeout(() => controller.abort(), 120000)
    try {
      const config = readAIConfig()
      setNotice(`Nội dung được gửi tới ${AI_PROVIDERS.find(provider => provider.value === config.provider)?.label || 'nhà cung cấp AI đã chọn'} để xử lý.`)
      const response = await fetch('/api/ai/suggest', {
        method: 'POST', headers: { 'Content-Type': 'application/json' }, signal: controller.signal,
        body: JSON.stringify({ ...config, mode, prompt: input }),
      })
      const data = await response.json()
      if (!response.ok) throw new Error(data.error || 'Không gọi được AI. Hãy kiểm tra cấu hình trong Hồ sơ người dùng.')
      if (typeof data.suggestion !== 'string') throw new Error('AI chưa trả được đề xuất. Hãy thử lại.')
      setChanges(parseReviewChanges(data.suggestion, segments)); setFinished(true)
    } catch (error) { setError(error instanceof Error && error.name === 'AbortError' ? 'AI phản hồi quá lâu. Hãy thử lại.' : error instanceof Error ? error.message : 'Không kiểm tra được văn bản.') }
    finally { clearTimeout(timeout); setLoading(false); controllerRef.current = null }
  }

  async function exportFile(type: 'docx' | 'pdf') {
    setError(''); setNotice('')
    try {
      if (type === 'docx') await onExportDocx()
      else {
        await printDocumentPdf(state)
        setNotice('Trong hộp thoại in, chọn “Lưu dưới dạng PDF”. Tắt đầu trang và chân trang của trình duyệt để không in URL/ngày giờ.')
      }
    } catch (error) { setError(error instanceof Error ? error.message : 'Không xuất được văn bản.') }
  }

  const button = 'w-full rounded-md border bg-white px-3 py-2 text-sm font-medium disabled:opacity-50'
  return <>
    <button type="button" onClick={() => { setPanel('format'); setIssues(checkDocumentFormat(state)); setError('') }} className={`${button} border-red-500 text-red-600`}>✓ Kiểm tra thể thức</button>
    <button type="button" disabled={loading} onClick={() => { void review('polish') }} className={`${button} border-[#c8d0e8] text-[#1a56b0]`}>AI chuẩn hóa câu chữ</button>
    <button type="button" disabled={loading} onClick={() => { void review('proofread') }} className={`${button} border-[#c8d0e8] text-[#1a56b0]`}>AI kiểm tra chính tả</button>
    <p className="text-center text-[10px] text-[#7b8abf]">Khi dùng AI, nội dung được gửi tới nhà cung cấp trong cấu hình AI của bạn.</p>
    <div className="flex gap-2">
      <button type="button" onClick={() => { void exportFile('docx') }} className="flex-1 rounded-md bg-blue-600 px-3 py-2 text-sm font-semibold text-white hover:bg-blue-700">Xuất DOCX</button>
      <button type="button" onClick={() => { void exportFile('pdf') }} className="flex-1 rounded-md bg-red-700 px-3 py-2 text-sm font-semibold text-white hover:bg-red-800">Xuất PDF</button>
    </div>
    <p className="text-center text-[10px] text-[#7b8abf]">PDF: chọn “Lưu dưới dạng PDF” trong hộp thoại in.</p>
    {!panel && error && <p role="alert" className="text-xs text-red-700">{error}</p>}
    {!panel && notice && <p role="status" className="text-xs text-slate-600">{notice}</p>}
    {panel && <div className="fixed inset-0 z-[80] flex items-center justify-center bg-black/40 p-4" onClick={event => { if (event.target === event.currentTarget) setPanel(null) }}>
      <section role="dialog" aria-modal="true" aria-labelledby="finish-tools-title" className="flex max-h-[85dvh] w-full max-w-3xl flex-col rounded-xl bg-white text-slate-900 shadow-xl" onKeyDown={event => {
        if (event.key !== 'Tab') return
        const buttons = [...event.currentTarget.querySelectorAll<HTMLButtonElement>('button:not(:disabled)')]
        const first = buttons[0], last = buttons.at(-1)
        if (event.shiftKey && document.activeElement === first) { event.preventDefault(); last?.focus() }
        if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first?.focus() }
      }}>
        <div className="flex items-center justify-between border-b p-4">
          <h2 id="finish-tools-title" className="font-semibold">{panel === 'format' ? 'Kiểm tra thể thức' : panel === 'proofread' ? 'AI kiểm tra chính tả' : 'AI chuẩn hóa câu chữ'}</h2>
          <button ref={closeRef} type="button" onClick={() => setPanel(null)} className="rounded border px-3 py-1 text-sm">Đóng</button>
        </div>
        <div className="space-y-4 overflow-y-auto p-4 text-sm">
          {panel === 'format' ? <>
            <p>Rà soát thông tin và bố cục cơ bản, không tự sửa định dạng. Kết quả cần được đối chiếu với loại văn bản và quy định áp dụng.</p>
            {issues.length ? <ul className="list-disc space-y-2 pl-5">{issues.map(issue => <li key={issue}>{issue}</li>)}</ul> : <p className="text-green-700">Chưa phát hiện thiếu sót trong các mục được kiểm tra.</p>}
          </> : <>
            <p>Kiểm tra các trường thông tin, nội dung chính và chữ trong bảng. Xem từng đề xuất trước khi áp dụng; nội dung gốc và bố cục được giữ cho tới khi bạn chọn sửa.</p>
            {notice && <p className="text-xs text-slate-500">{notice}</p>}
            {loading && <p role="status">Đang kiểm tra văn bản…</p>}
            {finished && !changes.length && <p role="status" className="text-green-700">Không còn đề xuất cần áp dụng.</p>}
            {changes.map(change => <article key={change.id} className="space-y-2 rounded-lg border p-3">
              <p className="text-xs font-semibold text-slate-500">{change.reason}</p>
              <div className="whitespace-pre-wrap rounded bg-red-50 p-2">{change.before}</div>
              <div className="whitespace-pre-wrap rounded bg-green-50 p-2">{change.after}</div>
              <div className="flex gap-2">
                <button type="button" onClick={() => {
                  try { onChange(applyReviewChange(state, change)); setChanges(current => current.filter(item => item.id !== change.id)); setError('') }
                  catch (error) { setError(error instanceof Error ? error.message : 'Không áp dụng được đề xuất.') }
                }} className="rounded bg-blue-700 px-3 py-1 text-white">Áp dụng đề xuất</button>
                <button type="button" onClick={() => setChanges(current => current.filter(item => item.id !== change.id))} className="rounded border px-3 py-1">Bỏ qua</button>
              </div>
            </article>)}
          </>}
          {error && <p role="alert" className="text-red-700">{error}</p>}
        </div>
      </section>
    </div>}
  </>
}
