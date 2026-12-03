import { useEffect, useId, useRef } from 'react'
import { createPortal } from 'react-dom'

const FOCUSABLE = 'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])'

// RACE-67: diálogo modal accesible.
// - role="dialog" + aria-modal, título enlazado con aria-labelledby.
// - Mueve el foco al primer campo, lo mantiene dentro (Tab / Shift+Tab) y lo
//   devuelve al botón que abrió el modal al cerrarse.
// - Escape cierra solo cuando es seguro (sin una petición en curso).
// - Bloquea el desplazamiento del fondo mientras está abierto y lo restaura.
export default function Modal({ title, description, onClose, busy = false, children, id }) {
  const titleId = useId()
  const descriptionId = useId()
  const dialog = useRef(null)
  const closeRef = useRef(onClose)
  const busyRef = useRef(busy)

  useEffect(() => {
    closeRef.current = onClose
    busyRef.current = busy
  })

  useEffect(() => {
    const opener = document.activeElement
    const { overflow } = document.body.style
    document.body.style.overflow = 'hidden'
    const first = dialog.current.querySelector('[data-autofocus]') || dialog.current.querySelector(FOCUSABLE)
    ;(first || dialog.current).focus()

    return () => {
      document.body.style.overflow = overflow
      if (opener && typeof opener.focus === 'function' && opener.isConnected) opener.focus()
    }
  }, [])

  function onKeyDown(event) {
    if (event.key === 'Escape') {
      event.stopPropagation()
      if (!busyRef.current) closeRef.current()
      return
    }
    if (event.key !== 'Tab') return
    const items = [...dialog.current.querySelectorAll(FOCUSABLE)]
    if (items.length === 0) return
    const first = items[0]
    const last = items[items.length - 1]
    if (event.shiftKey && document.activeElement === first) {
      event.preventDefault()
      last.focus()
    } else if (!event.shiftKey && document.activeElement === last) {
      event.preventDefault()
      first.focus()
    }
  }

  return createPortal(
    <div className="modal-backdrop">
      <div
        ref={dialog}
        id={id}
        className="modal panel"
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        aria-describedby={description ? descriptionId : undefined}
        aria-busy={busy || undefined}
        tabIndex={-1}
        onKeyDown={onKeyDown}
      >
        <h2 id={titleId}>{title}</h2>
        {description && <p id={descriptionId} className="hint">{description}</p>}
        {children}
      </div>
    </div>,
    document.body,
  )
}
