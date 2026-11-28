'use client'

import { DocumentState } from '@/types'
import { getEffectiveMainContentBlocks } from './mainContentBlocks'
import { normalizeColumnWidths } from './tableSizing'
import { signatureAuthorityLines } from '@/lib/document-signature'
import { tableCellLayout, tableFontScale } from '@/lib/table-layout'
import { documentImageSize } from '@/lib/document-image'
import SourceDocumentPreview from './SourceDocumentPreview'

const DOC_TYPE_TITLES: Record<string, string> = {
  'bao-cao': 'BÁO CÁO',
  'thong-bao': 'THÔNG BÁO',
  'ke-hoach': 'KẾ HOẠCH',
  'bien-ban': 'BIÊN BẢN',
}

const addPunctuation = (line: string): string => {
  const stripped = line.replace(/[;,]\s*$/, '')
  return `${stripped};`
}

const stripEndingPunctuation = (line: string): string => line.trim().replace(/[.;:,]+\s*$/, '')

const isHeadingLine = (line: string): boolean => {
  const trimmed = line.trim()
  const isRoman = /^(IX|VIII|VII|VI|V|IV|III|II|I)(?!\w)([.)\s/\\-]|$)/i.test(trimmed)
  const isArabic = /^[1-9](?!\d)(?!\.\d)([.)\s/\\-]|$)/.test(trimmed)
  return isRoman || isArabic
}

// Mục La Mã I-IX và mục số 1-9 → không có dấu ở cuối câu. Đoạn văn thường → dấu "."
const normalizeBodyText = (text: string): string => {
  const stripped = stripEndingPunctuation(text)
  if (isHeadingLine(text)) {
    return stripped
  }
  return `${stripped}.`
}

// Chuẩn hóa đoạn văn tự do (trích yếu, kết luận, câu đặt vấn đề): nếu là heading thì không dấu ở cuối, ngược lại luôn kết thúc bằng dấu "."
const normalizeFreeText = (text: string): string => {
  const stripped = stripEndingPunctuation(text)
  if (isHeadingLine(text)) {
    return stripped
  }
  return stripped ? `${stripped}.` : text
}

// Chuẩn hóa đoạn văn kết luận: tự động kết thúc bằng dấu "./." ở cuối
const normalizeConclusion = (text: string): string => {
  if (!text || !text.trim()) return text
  const lines = text.split('\n')
  return lines
    .map((line, idx) => {
      const trimmed = line.trim()
      if (!trimmed) return ''
      if (isHeadingLine(trimmed)) {
        return trimmed.replace(/([.;:/]|\.\/\.)+\s*$/, '').trim()
      }
      const isLastLine = idx === lines.length - 1
      const cleaned = trimmed.replace(/([.;:/]|\.\/\.)+\s*$/, '').trim()
      if (!cleaned) return ''
      return isLastLine ? `${cleaned}./.` : `${cleaned}.`
    })
    .filter(Boolean)
    .join('\n')
}

const parseRecipient = (recipient: string) => {
  if (!recipient || !recipient.trim()) {
    return { isMultiLine: false, firstLine: '', lines: [] }
  }
  const rawLines = recipient.split('\n').map(l => l.trim()).filter(Boolean)
  if (rawLines.length <= 1) {
    let text = rawLines[0] || ''
    if (/^kính gửi:\s*/i.test(text)) {
      text = text.replace(/^kính gửi:\s*/i, '').trim()
    } else if (/^kính gửi\s*/i.test(text)) {
      text = text.replace(/^kính gửi\s*/i, '').trim()
    }
    return { isMultiLine: false, firstLine: text, lines: [] }
  }
  const contentLines = [...rawLines]
  if (/^kính gửi:?$/i.test(contentLines[0])) {
    contentLines.shift()
  } else if (/^kính gửi:\s*/i.test(contentLines[0])) {
    contentLines[0] = contentLines[0].replace(/^kính gửi:\s*/i, '').trim()
  }
  if (contentLines.length === 1) {
    return { isMultiLine: false, firstLine: contentLines[0], lines: [] }
  }
  const formattedLines = contentLines.map((line, idx) => {
    let text = line.trim()
    text = text.replace(/^[-\u2013\u2014•]\s*/, '')
    text = text.replace(/[;,.]\s*$/, '')
    const isLast = idx === contentLines.length - 1
    const punc = isLast ? '.' : ';'
    return `- ${text}${punc}`
  })
  return { isMultiLine: true, firstLine: '', lines: formattedLines }
}

interface A4PreviewProps {
  state: DocumentState
  highlightWords?: string[]
  onWordDoubleClick?: (word: string) => void
}

function renderHighlighted(text: string, words: string[], onDoubleClick?: (word: string) => void): React.ReactNode {
  if (!words.length) return text
  const escaped = words.map(w => w.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'))
  const regex = new RegExp(`(${escaped.join('|')})`, 'g')
  const parts = text.split(regex)
  return (
    <>
      {parts.map((part, i) =>
        words.includes(part)
          ? <mark key={i} onDoubleClick={() => onDoubleClick?.(part)} style={{ background: '#fef08a', color: '#b91c1c', borderRadius: '2px', padding: '0 1px', cursor: 'pointer' }}>{part}</mark>
          : part
      )}
    </>
  )
}

export default function A4Preview({ state, highlightWords = [], onWordDoubleClick }: A4PreviewProps) {
  if (state.sourceLayout) return <SourceDocumentPreview state={state} />
  const isCongVan = state.docType === 'cong-van'
  const isBienBan = state.docType === 'bien-ban'
  const docTypeTitle = DOC_TYPE_TITLES[state.docType]
  const authorityLines = signatureAuthorityLines(state)
  const mainContentBlocks = getEffectiveMainContentBlocks(state)

  const formattedDate = state.date
    ? (() => {
        const d = new Date(state.date + 'T00:00:00')
        const day = String(d.getDate()).padStart(2, '0')
        const month = String(d.getMonth() + 1).padStart(2, '0')
        return `${state.location}, ngày ${day} tháng ${month} năm ${d.getFullYear()}`
      })()
    : `${state.location}, ${state.dateText || 'ngày ... tháng ... năm ...'}`

  const legalBasisLines = state.legalBasis
    .split('\n')
    .map(l => l.trim())
    .filter(Boolean)

  const parseRecipientsCcLines = (text: string): string[] => {
    if (!text || !text.trim()) return []
    const rawLines = text.split('\n').map(l => l.trim()).filter(Boolean)
    return rawLines.map((line, idx) => {
      let t = line.trim()
      if (!/^[-\u2013\u2014•]\s*/.test(t)) {
        t = `- ${t}`
      }
      const stripped = t.replace(/[;,.]\s*$/, '').trim()
      const isLast = idx === rawLines.length - 1
      return isLast ? `${stripped}.` : `${stripped};`
    })
  }

  const recipientsCcLines = parseRecipientsCcLines(state.recipientsCc)

  const bodyStyle: React.CSSProperties = {
    marginTop: '6pt',
    marginBottom: '6pt',
    lineHeight: '18pt',
    textIndent: '1.27cm',
    textAlign: 'justify',
  }

  return (
    <div
      style={{
        width: '210mm',
        minHeight: '297mm',
        background: 'white',
        boxShadow: '0 20px 50px rgba(0,0,0,0.18), 0 4px 12px rgba(0,0,0,0.08)',
        padding: isBienBan ? '20mm 20mm 20mm 30mm' : '20mm 15mm 20mm 30mm',
        fontFamily: '"Times New Roman", Times, serif',
        fontSize: isBienBan ? '13pt' : '14pt',
        lineHeight: '1.35',
        color: '#000',
        borderRadius: '2px',
        overflowWrap: 'break-word',
        wordBreak: 'break-word',
      }}
    >
      {isBienBan ? (
        <div style={{ textAlign: 'center', marginBottom: '1.8rem' }}>
          <div style={{ fontSize: '12pt', fontWeight: 'bold', textTransform: 'uppercase', whiteSpace: 'nowrap' }}>
            CỘNG HÒA XÃ HỘI CHỦ NGHĨA VIỆT NAM
          </div>
          <div style={{ fontSize: '13pt', fontWeight: 'bold', lineHeight: '1.1' }}>
            Độc lập - Tự do - Hạnh phúc
          </div>
          {/* Dòng kẻ 5.7cm căn giữa */}
          <div style={{ height: '1px', background: '#000', width: '5.7cm', margin: '2px auto 0' }} />
        </div>
      ) : (
        <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: '1.8rem' }}>
          <div style={{ width: '48%', textAlign: 'center' }}>
            <div style={{ fontSize: '12pt', fontWeight: 'bold', textTransform: 'uppercase' }}>{state.agencyUpper}</div>
            <div style={{ fontSize: '12pt', fontWeight: 'bold', textTransform: 'uppercase', letterSpacing: '-0.5px' }}>
              {state.agencyMain}
            </div>
            <div style={{ width: '45%', height: '1px', background: 'black', margin: '3px auto 5px' }} />
            <div style={{ fontSize: '13pt' }}>
              Số: {state.docSymbol
                ? `${state.docNumber || '   '}/${state.docSymbol}`
                : (state.docNumber || '...')}
            </div>
            {isCongVan && (
              <div style={{ fontSize: '13pt', textAlign: 'center', marginTop: '4pt' }}>
                V/v {state.docSummary || '...'}
              </div>
            )}
          </div>

          <div style={{ width: '48%', textAlign: 'center' }}>
            <div style={{ fontSize: '12pt', fontWeight: 'bold', textTransform: 'uppercase', whiteSpace: 'nowrap' }}>
              CỘNG HÒA XÃ HỘI CHỦ NGHĨA VIỆT NAM
            </div>
            <div style={{ fontSize: '13pt', fontWeight: 'bold', lineHeight: '1.1' }}>
              Độc lập - Tự do - Hạnh phúc
            </div>
            <div style={{ height: '1px', background: 'black', width: '5.7cm', margin: '2px auto 0' }} />
            <div style={{ fontSize: '13pt', fontStyle: 'italic', marginTop: '4pt' }}>
              {formattedDate}
            </div>
          </div>
        </div>
      )}

      <div style={{ marginBottom: '0.9rem' }}>
        {isCongVan ? (
          (() => {
            const parsed = parseRecipient(state.recipient)
            if (parsed.isMultiLine) {
              return (
                <div style={{ fontSize: '14pt', textAlign: 'left', lineHeight: '1.45', paddingLeft: '5.5cm' }}>
                  <div style={{ marginBottom: '2pt' }}>Kính gửi:</div>
                  <div style={{ paddingLeft: '2.2cm' }}>
                    {parsed.lines.map((line, i) => (
                      <div key={i} style={{ textIndent: '-0.5cm', paddingLeft: '0.5cm', whiteSpace: 'pre-wrap' }}>
                        {line}
                      </div>
                    ))}
                  </div>
                </div>
              )
            }
            return (
              <div style={{ fontSize: '14pt', textAlign: 'left', paddingLeft: '5.5cm' }}>
                Kính gửi: {parsed.firstLine || '...'}
              </div>
            )
          })()
        ) : (
          <div style={{ textAlign: 'center' }}>
            <div style={{ fontSize: '16pt', fontWeight: 'bold', textTransform: 'uppercase', letterSpacing: '1px' }}>
              {docTypeTitle}
            </div>
            {/* Trích yếu nội dung: font 13pt, Times New Roman, KHÔNG có dấu chấm cuối câu */}
            <div style={{ fontSize: '13pt', marginTop: '4pt', whiteSpace: 'pre-wrap', wordWrap: 'break-word', fontWeight: isBienBan ? 'normal' : undefined, fontStyle: 'normal', fontFamily: '"Times New Roman", Times, serif' }}>
              {state.docSummary ? stripEndingPunctuation(state.docSummary) : ''}
            </div>
            {state.docSummary && (
              <div style={{ height: '1px', background: '#000', width: '4cm', margin: '3pt auto 0' }} />
            )}
          </div>
        )}
      </div>

      <div style={{ minHeight: '80mm', lineHeight: '1.5' }}>
        {legalBasisLines.length > 0 && (
          <div style={{ marginBottom: '0.5rem' }}>
            {legalBasisLines.map((line, i) => (
              <div key={i} style={bodyStyle}>
                {renderHighlighted(addPunctuation(line), highlightWords, onWordDoubleClick)}
              </div>
            ))}
          </div>
        )}

        {/* Câu đặt vấn đề: ngay sát nội dung chính, không có khoảng cách thêm */}
        {state.issueStatement && (
          <div style={{ ...bodyStyle, ...(isHeadingLine(state.issueStatement) ? { fontWeight: 'bold' } : {}) }}>
            {renderHighlighted(normalizeFreeText(state.issueStatement), highlightWords, onWordDoubleClick)}
          </div>
        )}

        {mainContentBlocks.length > 0 && (
          <div>
            {mainContentBlocks.map((block, i) =>
              block.type === 'image' ? (
                <div key={i} style={{ margin: '6pt 0', textAlign: block.align || 'center', textIndent: 0 }}>
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={block.src} alt={block.alt} style={{ width: `${documentImageSize(block, (isBienBan ? 160 : 165) * 96 / 25.4).width}px`, maxWidth: '100%', height: 'auto', display: 'inline-block', verticalAlign: 'middle' }} />
                </div>
              ) : block.type === 'table' ? (
                // Bảng từ Excel: không có khoảng trống trên/dưới (margin=0)
                <table
                  key={i}
                  style={{ width: `${block.widthPercent ?? 100}%`, tableLayout: 'fixed', borderCollapse: 'collapse', margin: '0', marginLeft: block.leftPercent === undefined ? undefined : `${block.leftPercent}%`, textIndent: 0 }}
                >
                  <colgroup>{normalizeColumnWidths(block.columnWidths, block.rows[0]?.length || 0).map((width, column) => <col key={column} style={{ width: `${width}%` }} />)}</colgroup>
                  <tbody>
                    {block.rows.map((row, rowIndex) => (
                      <tr key={rowIndex}>
                        {row.map((cell, cellIndex) => {
                          const layout = tableCellLayout(block, rowIndex, cellIndex)
                          if (layout.hidden) return null
                          const scale = tableFontScale(block, (isBienBan ? 160 : 165) * 96 / 25.4)
                          return (
                          <td
                            key={cellIndex}
                            rowSpan={layout.rowSpan} colSpan={layout.colSpan}
                            style={{ border: block.borderless ? 'none' : '1px solid #000', padding: block.fontSize ? '1pt 2pt' : '4pt 6pt', verticalAlign: layout.style.verticalAlign || (block.fontSize ? 'middle' : 'top'), textAlign: layout.style.align || 'left', whiteSpace: 'pre-wrap', fontFamily: layout.style.fontFamily || 'Times New Roman', fontSize: `${Math.max(6, (layout.style.fontSize || block.fontSize || (isBienBan ? 13 : 14)) * scale)}pt`, lineHeight: 1.15, fontWeight: layout.style.bold ? 'bold' : 'normal', backgroundColor: layout.style.background, color: layout.style.color, wordBreak: 'normal', overflowWrap: 'anywhere' }}
                          >
                            {renderHighlighted(cell, highlightWords, onWordDoubleClick)}
                          </td>
                        )})}
                      </tr>
                    ))}
                  </tbody>
                </table>
              ) : (
                <div key={i}>
                  {block.text.split('\n').map((line, lineIndex) => line.trim() ? (
                    <div key={lineIndex} style={{ ...bodyStyle, ...(isHeadingLine(line) ? { fontWeight: 'bold' } : {}) }}>
                      {renderHighlighted(normalizeBodyText(line), highlightWords, onWordDoubleClick)}
                    </div>
                  ) : null)}
                </div>
              )
            )}
          </div>
        )}

        {/* Kết luận/Yêu cầu: luôn tự động kết thúc bằng dấu "./." */}
        {state.conclusion && (
          <div style={{ ...bodyStyle, whiteSpace: 'pre-line', ...(isHeadingLine(state.conclusion) ? { fontWeight: 'bold' } : {}) }}>
            {renderHighlighted(normalizeConclusion(state.conclusion), highlightWords, onWordDoubleClick)}
          </div>
        )}
      </div>

      {isBienBan ? (
        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', columnGap: '8%', marginTop: '1rem', textAlign: 'center' }}>
          <div>
            {/* Tên cơ quan bên A: font 13pt, Times New Roman */}
            <div style={{ fontSize: '13pt', fontWeight: 'bold', textTransform: 'uppercase', marginBottom: '2pt', fontFamily: '"Times New Roman", Times, serif', whiteSpace: 'pre-wrap' }}>
              {state.partyAUnit}
            </div>
            {/* Chức vụ bên A: font 13pt, Times New Roman */}
            <div style={{ fontSize: '13pt', fontWeight: 'bold', textTransform: 'uppercase', marginBottom: '2pt', fontFamily: '"Times New Roman", Times, serif', whiteSpace: 'pre-wrap' }}>
              {state.partyAPosition}
            </div>
          </div>
          <div>
            {/* Tên cơ quan bên B: font 13pt, Times New Roman */}
            <div style={{ fontSize: '13pt', fontWeight: 'bold', textTransform: 'uppercase', marginBottom: '2pt', fontFamily: '"Times New Roman", Times, serif', whiteSpace: 'pre-wrap' }}>
              {state.partyBUnit}
            </div>
            {/* Chức vụ bên B: font 13pt, Times New Roman */}
            <div style={{ fontSize: '13pt', fontWeight: 'bold', textTransform: 'uppercase', marginBottom: '2pt', fontFamily: '"Times New Roman", Times, serif', whiteSpace: 'pre-wrap' }}>
              {state.partyBPosition}
            </div>
          </div>
          <div style={{ height: '90px' }} />
          <div style={{ height: '90px' }} />
          {/* Họ và tên bên A: font 13pt, Times New Roman */}
          <div style={{ fontWeight: 'bold', fontSize: '13pt', fontFamily: '"Times New Roman", Times, serif', whiteSpace: 'pre-wrap' }}>{state.partyAName}</div>
          {/* Họ và tên bên B: font 13pt, Times New Roman */}
          <div style={{ fontWeight: 'bold', fontSize: '13pt', fontFamily: '"Times New Roman", Times, serif', whiteSpace: 'pre-wrap' }}>{state.partyBName}</div>
        </div>
      ) : (
        <div style={{ display: 'flex', justifyContent: 'space-between', marginTop: '1rem' }}>
          <div style={{ width: '42%', textAlign: 'left' }}>
            <div style={{ fontSize: '12pt', fontWeight: 'bold', fontStyle: 'italic', textDecoration: 'underline', marginBottom: '4pt' }}>
              Nơi nhận:
            </div>
            {recipientsCcLines.map((line, i) => (
              <div key={i} style={{ fontSize: '11pt' }}>{line}</div>
            ))}
          </div>

          <div style={{ width: '50%', textAlign: 'center' }}>
            {authorityLines.map((line, i) => <div key={i} style={{ fontSize: '13pt', fontWeight: 'bold', textTransform: 'uppercase' }}>{line}</div>)}
            <div style={{ fontWeight: 'bold', textTransform: 'uppercase' }}>{state.signPosition}</div>
            <div style={{ height: '90px' }} />
            <div style={{ fontWeight: 'bold' }}>{state.signName}</div>
          </div>
        </div>
      )}
    </div>
  )
}
