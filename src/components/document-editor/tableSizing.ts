export function tableWidthPercent(value: number | undefined): number {
  return typeof value === 'number' && Number.isFinite(value) ? Math.max(20, Math.min(100, value)) : 100
}

export function tableLeftPercent(left: number | undefined, width: number, align?: 'left' | 'center' | 'right'): number {
  const available = 100 - tableWidthPercent(width)
  return typeof left === 'number' && Number.isFinite(left) ? Math.max(0, Math.min(available, left)) : align === 'center' ? available / 2 : align === 'right' ? available : 0
}

export function resizeTableEdge(width: number, left: number, edge: 'left' | 'right', delta: number) {
  width = tableWidthPercent(width)
  left = tableLeftPercent(left, width)
  if (edge === 'right') return { leftPercent: left, widthPercent: Math.max(20, Math.min(100 - left, width + delta)) }
  const right = left + width
  const nextLeft = Math.max(0, Math.min(right - 20, left + delta))
  return { leftPercent: nextLeft, widthPercent: right - nextLeft }
}

export function normalizeColumnWidths(widths: number[] | undefined, count: number): number[] {
  const values = Array.from({ length: count }, (_, i) => {
    const value = widths?.[i]
    return value && Number.isFinite(value) && value > 0 ? value : 100 / count
  })
  const total = values.reduce((sum, value) => sum + value, 0)
  return values.map(value => value / total * 100)
}

export function resizeColumnBoundary(widths: number[], column: number, delta: number, minimum: number): number[] {
  const next = [...widths]
  const pair = widths[column] + widths[column + 1]
  const min = Math.min(minimum, pair / 2)
  next[column] = Math.max(min, Math.min(pair - min, widths[column] + delta))
  next[column + 1] = pair - next[column]
  return next
}
