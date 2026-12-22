import React, { useEffect, useRef, useState } from 'react'

const FOCUSABLE = 'button:not(:disabled), input, select, textarea, [tabindex]:not([tabindex="-1"])'

// Dialog shell shared by every modal: Escape closes it, Tab stays inside, and
// focus goes back to whatever opened it.
export function Modal({
  overlayClassName,
  className,
  label,
  onClose,
  children
}: {
  overlayClassName: string
  className: string
  label: string
  onClose: () => void
  children: React.ReactNode
}) {
  const ref = useRef<HTMLDivElement>(null)
  // Read during the first render, before any autoFocus inside moves focus.
  const [opener] = useState(() => document.activeElement as HTMLElement | null)

  useEffect(() => {
    const dialog = ref.current
    if (dialog && !dialog.contains(document.activeElement)) {
      dialog.querySelector<HTMLElement>(FOCUSABLE)?.focus()
    }
    return () => opener?.focus()
  }, [opener])

  const onKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === 'Escape') {
      e.stopPropagation()
      onClose()
      return
    }
    if (e.key !== 'Tab' || !ref.current) return
    const items = Array.from(ref.current.querySelectorAll<HTMLElement>(FOCUSABLE))
    const first = items[0]
    const last = items[items.length - 1]
    if (e.shiftKey && document.activeElement === first) {
      e.preventDefault(); last?.focus()
    } else if (!e.shiftKey && document.activeElement === last) {
      e.preventDefault(); first?.focus()
    }
  }

  return (
    <div className={overlayClassName} onClick={onClose} onKeyDown={onKeyDown}>
      <div
        ref={ref}
        className={className}
        role="dialog"
        aria-modal="true"
        aria-label={label}
        tabIndex={-1}
        onClick={e => e.stopPropagation()}
      >
        {children}
      </div>
    </div>
  )
}
