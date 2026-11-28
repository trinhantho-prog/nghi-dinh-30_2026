'use client'

import { useEffect, useRef, useState } from 'react'
import type { DocumentState } from '@/types'
import { AI_PROVIDERS, readAIConfig } from '@/lib/ai-config'
import { applyReviewChange, checkDocumentFormat, formatReviewInput, parseFormatReview, parseReviewChanges, reviewSegments, type ReviewChange } from '@/lib/document-review'

export default function DocumentFinishTools({ state, onChange, onExportDocx }: { state: DocumentState; onChange: (state: DocumentState) => void; onExportDocx: () => Promise<void> }) {
  const [panel, setPanel] = useState<'format' | 'proofread' | 'polish' | null>(null)
  const [issues, setIssues] = useState<string[]>([])
  const [aiIssues, setAiIssues] = useState<string[]>([])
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

  async function review(mode: 'format' | 'proofread' | 'polish') {
    if (loading) return
    setPanel(mode); setError(''); setChanges([]); setAiIssues([]); setFinished(false); setNotice('')
    if (mode === 'format') setIssues(checkDocumentFormat(state))
    const segments = reviewSegments(state)
    if (mode !== 'format' && !segments.length) { setError('Hãy nhập nội dung văn bản trước khi dùng AI.'); return }
    const input = JSON.stringify(mode === 'format' ? formatReviewInput(state) : segments)
    if (input.length > 45000) { setError('Văn bản quá dài để kiểm tra trong một lượt (tối đa 45.000 ký tự). Hãy dùng AI nâng cấp nội dung để kiểm tra từng phần.'); return }
    setLoading(true)
    const controller = new AbortController()
    controllerRef.current = controller
    const timeout = setTimeout(() => controller.abort(), 120000)
    try {
      const config = readAIConfig()
      setNotice(`Đang sử dụng ${AI_PROVIDERS.find(provider => provider.value === config.provider)?.label || 'nhà cung cấp AI đã chọn'}${config.model ? ` · ${config.model}` : ''}.`)
      const response = await fetch('/api/ai/suggest', {
        method: 'POST', headers: { 'Content-Type': 'application/json' }, signal: controller.signal,
        body: JSON.stringify({ ...config, mode, prompt: input }),
      })
      let data
      try { data = await response.json() }
      catch { throw new Error('Máy chủ chưa trả kết quả AI hợp lệ. Vui lòng thử lại.') }
      if (!response.ok) throw new Error(data.error || 'Không gọi được AI. Hãy kiểm tra cấu hình trong Hồ sơ người dùng.')
      if (typeof data.suggestion !== 'string') throw new Error('AI chưa trả được đề xuất. Hãy thử lại.')
      if (mode === 'format') setAiIssues(parseFormatReview(data.suggestion))
      else setChanges(parseReviewChanges(data.suggestion, segments))
      setFinished(true)
    } catch (error) { setError(error instanceof Error && error.name === 'AbortError' ? 'AI phản hồi quá lâu. Hãy thử lại.' : error instanceof Error ? error.message : 'Không kiểm tra được văn bản.') }
    finally { clearTimeout(timeout); setLoading(false); controllerRef.current = null }
  }

  async function exportFile() {
    setError(''); setNotice('')
    try {
      await onExportDocx()
    } catch (error) { setError(error instanceof Error ? error.message : 'Không xuất được văn bản.') }
  }

  const button = 'w-full rounded-md border bg-white px-3 py-2 text-sm font-medium disabled:opacity-50'
  return <>
    <button type="button" disabled={loading} onClick={() => { void review('format') }} className={`${button} border-red-500 text-red-600`}>✓ Kiểm tra thể thức</button>
    <button type="button" disabled={loading} onClick={() => { void review('polish') }} className={`${button} border-[#c8d0e8] text-[#1a56b0]`}>AI chuẩn hóa câu chữ</button>
    <button type="button" disabled={loading} onClick={() => { void review('proofread') }} className={`${button} border-[#c8d0e8] text-[#1a56b0]`}>AI kiểm tra chính tả</button>
    <p className="text-center text-[10px] text-[#7b8abf]">Khi dùng AI, nội dung được gửi tới nhà cung cấp trong cấu hình AI của bạn.</p>
    <button type="button" onClick={() => { void exportFile() }} className="w-full rounded-md bg-blue-600 px-3 py-2 text-sm font-semibold text-white hover:bg-blue-700">Xuất DOCX</button>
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
          {notice && <p className="text-xs text-slate-500">{notice}</p>}
          {loading && <p role="status">Đang kiểm tra văn bản…</p>}
          {panel === 'format' ? <>
            <p>AI rà soát thể thức theo loại văn bản, thông tin đã nhập và bố cục được gửi. Đối chiếu các đề xuất với bản A4 trước khi chỉnh sửa.</p>
            <h3 className="font-semibold">Kiểm tra thông tin cơ bản</h3>
            {issues.length ? <ul className="list-disc space-y-2 pl-5">{issues.map(issue => <li key={issue}>{issue}</li>)}</ul> : <p className="text-green-700">Chưa phát hiện thiếu thông tin cơ bản.</p>}
            {finished && <>
              <h3 className="font-semibold">Kết quả kiểm tra thể thức bằng AI</h3>
              {aiIssues.length ? <ul className="list-disc space-y-2 pl-5">{aiIssues.map(issue => <li key={issue}>{issue}</li>)}</ul> : <p role="status" className="text-green-700">AI chưa phát hiện vấn đề thể thức trong dữ liệu được kiểm tra.</p>}
            </>}
          </> : <>
            <p>Kiểm tra các trường thông tin, nội dung chính và chữ trong bảng. Xem từng đề xuất trước khi áp dụng; nội dung gốc và bố cục được giữ cho tới khi bạn chọn sửa.</p>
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
