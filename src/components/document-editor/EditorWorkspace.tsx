'use client'

import { useState, type ReactNode } from 'react'
import type { DocumentState } from '@/types'
import PreviewPane from './PreviewPane'

const steps = [
  { id: 'format', label: 'Thể thức văn bản' },
  { id: 'content', label: 'Nội dung chính' },
  { id: 'finish', label: 'Kiểm tra & hoàn tất' },
] as const

export default function EditorWorkspace({ sidebar, children, state }: { sidebar: (stage: 'format' | 'finish') => ReactNode; children: ReactNode; state: DocumentState }) {
  const [step, setStep] = useState(0)
  const [view, setView] = useState<'split' | 'editor' | 'preview'>('split')
  const stage = steps[step].id

  function goToStep(index: number) {
    setStep(index)
    setView('split')
  }

  return <>
    <nav aria-label="Các bước soạn thảo" className="grid shrink-0 grid-cols-3 gap-2 border-b border-[#c8d0e8] bg-white px-3 py-3">
      {steps.map((item, index) => <button key={item.id} type="button" aria-current={step === index ? 'step' : undefined} onClick={() => goToStep(index)} className={`flex items-center justify-center gap-2 rounded-lg border px-2 py-3 text-xs font-semibold sm:text-sm ${step === index ? 'border-[#1a56b0] bg-[#1a56b0] text-white' : 'border-[#dde1ef] bg-[#f7f8fc] text-[#6b7597] hover:bg-blue-50'}`}>
        <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full border border-current">{index + 1}</span>
        {item.label}
      </button>)}
    </nav>
    <div className="flex shrink-0 flex-wrap items-center justify-between gap-2 border-b border-[#c8d0e8] bg-white px-3 py-2 text-xs text-[#1a1f36]">
      <p>Bước {step + 1}/3 · {steps[step].label}</p>
      <div className="flex gap-1" role="group" aria-label="Chế độ hiển thị">
        {([{ id: 'editor', label: stage === 'finish' ? 'Công cụ hoàn tất' : 'Nhập thông tin' }, { id: 'preview', label: 'Xem trước A4' }, { id: 'split', label: 'Song song A4' }] as const).map(item => <button key={item.id} type="button" aria-pressed={view === item.id} onClick={() => setView(item.id)} className={`rounded px-3 py-2 ${view === item.id ? 'bg-[#1a56b0] text-white' : 'bg-slate-100 hover:bg-blue-50'}`}>{item.label}</button>)}
      </div>
    </div>
    <main className="flex min-h-0 min-w-0 flex-1 flex-col overflow-hidden md:flex-row" style={{ background: 'radial-gradient(ellipse at 60% 40%, #d6ddf0 0%, #c8d0e8 100%)' }}>
      <div className={`${view === 'preview' ? 'hidden' : 'flex'} min-h-0 min-w-0 flex-1 flex-col overflow-hidden border-b border-[#c8d0e8] md:border-b-0 md:border-r ${view === 'split' ? 'basis-[55%] grow-0 md:basis-[42%]' : ''}`}>
        <div className={`${stage === 'content' ? 'hidden' : 'flex'} min-h-0 flex-1 flex-col`}>
          {sidebar(stage === 'finish' ? 'finish' : 'format')}
        </div>
        <div className={`${stage === 'content' ? 'flex' : 'hidden'} min-h-0 flex-1 flex-col overflow-hidden`}>
          {children}
        </div>
      </div>
      <div className={`${view === 'editor' ? 'hidden' : 'flex'} min-h-0 min-w-0 flex-1`}>
        <PreviewPane state={state} />
      </div>
    </main>
    <div className="flex shrink-0 items-center justify-between gap-3 border-t border-[#c8d0e8] bg-white px-4 py-3 text-sm">
      <button type="button" disabled={step === 0} onClick={() => goToStep(step - 1)} className="rounded-md border border-[#c8d0e8] px-4 py-2 font-semibold text-[#1a56b0] disabled:opacity-40">← Quay lại</button>
      {step < steps.length - 1 ? <button type="button" onClick={() => goToStep(step + 1)} className="rounded-md bg-[#1a56b0] px-4 py-2 font-semibold text-white hover:bg-blue-800">Tiếp: {steps[step + 1].label} →</button> : <span className="text-xs text-slate-500">Kiểm tra bản A4 trước khi xuất và lưu.</span>}
    </div>
  </>
}
