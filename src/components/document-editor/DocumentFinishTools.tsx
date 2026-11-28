'use client'

import { useEffect, useRef, useState } from 'react'
import type { DocumentState } from '@/types'
import { AI_PROVIDERS, readAIConfig } from '@/lib/ai-config'
import { applyAllReviewChanges, checkDocumentFormat, combineReviewChanges, describeFormatChange, parseFormatReviewResult, parseReviewResult, rebaseFormatChanges, reviewSegments, type FormatChange, type ReviewChange } from '@/lib/document-review'
import { formatReviewBatches, mergeReviewParts, textReviewBatches } from '@/lib/document-review-batches'

export default function DocumentFinishTools({ state, onChange, onExportDocx }: { state: DocumentState; onChange: (state: DocumentState) => void; onExportDocx: () => Promise<void> }) {
  const [panel, setPanel] = useState<'format' | 'proofread' | 'polish' | null>(null)
  const [issues, setIssues] = useState<string[]>([])
  const [aiIssues, setAiIssues] = useState<string[]>([])
  const [changes, setChanges] = useState<ReviewChange[]>([])
  const [formatChanges, setFormatChanges] = useState<FormatChange[]>([])
  const [success, setSuccess] = useState('')
  const [loading, setLoading] = useState(false)
  const [finished, setFinished] = useState(false)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const [progress, setProgress] = useState('')
  const [warning, setWarning] = useState('')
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
    setPanel(mode); setError(''); setChanges([]); setFormatChanges([]); setSuccess(''); setAiIssues([]); setFinished(false); setNotice(''); setWarning(''); setProgress('')
    if (mode === 'format') setIssues(checkDocumentFormat(state))
    const segments = reviewSegments(state)
    if (mode !== 'format' && !segments.length) { setError('Hãy nhập nội dung văn bản trước khi dùng AI.'); return }
    setLoading(true)
    const controller = new AbortController()
    controllerRef.current = controller
    try {
      const config = readAIConfig()
      setNotice(`Đang sử dụng ${AI_PROVIDERS.find(provider => provider.value === config.provider)?.label || 'nhà cung cấp AI đã chọn'}${config.model ? ` · ${config.model}` : ''}.`)
      const batches = textReviewBatches(segments)
      const inputs = mode === 'format' ? formatReviewBatches(state) : batches.map(batch => JSON.stringify(batch.map(({ id, text }) => ({ id, text }))))
      const collected: ReviewChange[] = [], foundIssues = new Set<string>()
      let formatText: ReviewChange[] = []
      const formatting: FormatChange[] = []
      let rejected = 0
      for (let index = 0; index < inputs.length; index++) {
        controller.signal.throwIfAborted()
        setProgress(`Đang kiểm tra phần ${index + 1}/${inputs.length}…`)
        const response = await fetch('/api/ai/suggest', {
          method: 'POST', headers: { 'Content-Type': 'application/json' }, signal: AbortSignal.any([controller.signal, AbortSignal.timeout(120000)]),
          body: JSON.stringify({ ...config, mode, prompt: inputs[index] }),
        })
        let data
        try { data = await response.json() }
        catch { throw new Error('Máy chủ chưa trả kết quả AI hợp lệ. Vui lòng thử lại.') }
        if (!response.ok) throw new Error(data.error || 'Không gọi được AI. Hãy kiểm tra cấu hình trong Hồ sơ người dùng.')
        if (typeof data.suggestion !== 'string') throw new Error('AI chưa trả được đề xuất. Hãy thử lại.')
        if (mode === 'format') {
          const result = parseFormatReviewResult(data.suggestion, state)
          result.issues.forEach(issue => foundIssues.add(issue))
          setAiIssues([...foundIssues])
          const merged = combineReviewChanges(formatText, result.changes)
          formatText = merged.changes
          rejected += result.rejected + merged.rejected
          for (const change of result.formatChanges) {
            const existing = formatting.find(item => item.id === change.id)
            if (!existing) formatting.push(change)
            else if (Object.entries(change.after).some(([key, value]) => key in existing.after && existing.after[key as keyof typeof existing.after] !== value)) rejected++
            else existing.after = { ...existing.after, ...change.after }
          }
          setChanges(formatText)
          setFormatChanges([...formatting])
        } else {
          const result = parseReviewResult(data.suggestion, batches[index])
          collected.push(...result.changes)
          rejected += result.rejected
          setChanges(mergeReviewParts(segments, batches.flat(), collected))
        }
        if (rejected) setWarning(`Đã bỏ qua ${rejected} đề xuất không xác định chính xác hoặc mâu thuẫn với đề xuất khác. Các đề xuất hợp lệ vẫn được hiển thị; bạn có thể chạy lại để rà soát phần còn lại.`)
        setProgress(`Đã kiểm tra ${index + 1}/${inputs.length} phần.`)
      }
      setFinished(true)
    } catch (error) { setError(error instanceof Error && (error.name === 'AbortError' || error.name === 'TimeoutError') ? 'AI phản hồi quá lâu ở phần đang kiểm tra. Kết quả các phần đã hoàn tất được giữ lại; hãy thử lại để kiểm tra toàn bộ.' : error instanceof Error ? error.message : 'Không kiểm tra được văn bản.') }
    finally { setLoading(false); controllerRef.current = null }
  }

  function applySelected(selected: ReviewChange[], formatting: FormatChange[] = []) {
    if (loading || !selected.length && !formatting.length) return
    try {
      const next = applyAllReviewChanges(state, selected, formatting)
      onChange(next)
      setChanges(current => current.filter(change => !selected.some(item => item.id === change.id)))
      setFormatChanges(current => rebaseFormatChanges(state, next, current.filter(change => !formatting.some(item => item.id === change.id))))
      if (panel === 'format') setIssues(checkDocumentFormat(next))
      setSuccess(`Đã áp dụng ${selected.length + formatting.length} đề xuất chỉnh sửa. Bản xem trước A4 đã được cập nhật.`)
      setError('')
    } catch (error) { setError(error instanceof Error ? error.message : 'Không áp dụng được đề xuất.') }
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
          {progress && <p role="status">{progress}</p>}
          {warning && <p role="status" className="text-amber-700">{warning}</p>}
          {success && <p role="status" className="text-green-700">{success}</p>}
          <div className="space-y-2 rounded-lg border border-blue-200 bg-blue-50 p-3">
            <button type="button" disabled={loading || !changes.length && !formatChanges.length} onClick={() => applySelected(changes, formatChanges)} className="w-full rounded-md bg-blue-700 px-4 py-2 font-semibold text-white hover:bg-blue-800 disabled:opacity-50">Áp dụng tất cả đề xuất chỉnh sửa</button>
            <p className="text-xs text-slate-600">{changes.length + formatChanges.length} đề xuất có thể áp dụng{panel === 'format' ? '. Các mục thiếu dữ liệu cần được bổ sung thủ công. Sau khi áp dụng, hãy kiểm tra lại để cập nhật nhận xét.' : '.'}</p>
          </div>
          {panel === 'format' ? <>
            <p>AI rà soát thể thức theo loại văn bản, thông tin đã nhập và bố cục được gửi. Đối chiếu các đề xuất với bản A4 trước khi chỉnh sửa.</p>
            <h3 className="font-semibold">Kiểm tra thông tin cơ bản</h3>
            {issues.length ? <ul className="list-disc space-y-2 pl-5">{issues.map(issue => <li key={issue}>{issue}</li>)}</ul> : <p className="text-green-700">Chưa phát hiện thiếu thông tin cơ bản.</p>}
            {(finished || aiIssues.length > 0) && <>
              <h3 className="font-semibold">Kết quả kiểm tra thể thức bằng AI</h3>
              {aiIssues.length ? <ul className="list-disc space-y-2 pl-5">{aiIssues.map(issue => <li key={issue}>{issue}</li>)}</ul> : <p role="status" className="text-green-700">AI chưa phát hiện vấn đề thể thức trong dữ liệu được kiểm tra.</p>}
            </>}
          </> : <>
            <p>Kiểm tra các trường thông tin, nội dung chính và chữ trong bảng. Xem từng đề xuất trước khi áp dụng; nội dung gốc và bố cục được giữ cho tới khi bạn chọn sửa.</p>
            {finished && !warning && !changes.length && <p role="status" className="text-green-700">Không còn đề xuất cần áp dụng.</p>}
          </>}
            {changes.map(change => <article key={change.id} className="space-y-2 rounded-lg border p-3">
              <p className="text-xs font-semibold text-slate-500">{change.reason}</p>
              <div className="whitespace-pre-wrap rounded bg-red-50 p-2">{change.before}</div>
              <div className="whitespace-pre-wrap rounded bg-green-50 p-2">{change.after}</div>
              <div className="flex gap-2">
                <button type="button" disabled={loading} onClick={() => applySelected([change])} className="rounded bg-blue-700 px-3 py-1 text-white disabled:opacity-50">Áp dụng đề xuất</button>
                <button type="button" disabled={loading} onClick={() => setChanges(current => current.filter(item => item.id !== change.id))} className="rounded border px-3 py-1 disabled:opacity-50">Bỏ qua</button>
              </div>
            </article>)}
            {formatChanges.map(change => <article key={`format:${change.id}`} className="space-y-2 rounded-lg border p-3">
              <p className="text-xs font-semibold text-slate-500">{change.reason}</p>
              <p className="rounded bg-green-50 p-2">{describeFormatChange(change)}</p>
              <div className="flex gap-2">
                <button type="button" disabled={loading} onClick={() => applySelected([], [change])} className="rounded bg-blue-700 px-3 py-1 text-white disabled:opacity-50">Áp dụng định dạng</button>
                <button type="button" disabled={loading} onClick={() => setFormatChanges(current => current.filter(item => item.id !== change.id))} className="rounded border px-3 py-1 disabled:opacity-50">Bỏ qua</button>
              </div>
            </article>)}
          {error && <p role="alert" className="text-red-700">{error}</p>}
        </div>
      </section>
    </div>}
  </>
}
