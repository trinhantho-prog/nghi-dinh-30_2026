'use client'

import { useLayoutEffect, useRef } from 'react'

export default function AutoSizeParagraph(props: React.TextareaHTMLAttributes<HTMLTextAreaElement> & { 'data-paragraph': number }) {
  const ref = useRef<HTMLTextAreaElement>(null)

  useLayoutEffect(() => {
    const input = ref.current
    if (!input) return
    const fit = () => {
      // Reset before measuring so deleting text also shrinks the paragraph.
      input.style.height = '0px'
      const border = input.offsetHeight - input.clientHeight
      input.style.height = `${input.scrollHeight + border}px`
    }
    fit()
    let width = input.getBoundingClientRect().width
    const observer = new ResizeObserver(() => {
      const nextWidth = input.getBoundingClientRect().width
      if (nextWidth !== width) { width = nextWidth; fit() }
    })
    observer.observe(input)
    return () => observer.disconnect()
  }, [props.value])

  return <textarea {...props} ref={ref} rows={1} />
}
