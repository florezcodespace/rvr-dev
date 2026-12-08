import { useEffectEvent, useLayoutEffect, useId, useRef, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import { cn } from '@shared/lib/cn'

/**
 * Diálogo del portal. Se pinta en un portal para que no lo recorte el
 * `overflow` de las tablas, atrapa el foco mientras está abierto y devuelve el
 * foco al control que lo abrió al cerrarse.
 */
export function Modal({
  abierto,
  onCerrar,
  titulo,
  descripcion,
  pie,
  ancho = 'md',
  children,
}: {
  abierto: boolean
  onCerrar: () => void
  titulo: string
  descripcion?: string
  pie?: ReactNode
  ancho?: 'sm' | 'md' | 'lg' | 'xl'
  children: ReactNode
}) {
  const panel = useRef<HTMLDivElement>(null)
  const id = useId()
  const cerrar = useEffectEvent(onCerrar)

  useLayoutEffect(() => {
    const dialogo = panel.current
    if (!abierto || !dialogo) return

    const focoAnterior = document.activeElement
    const desbordePrevio = document.body.style.overflow
    document.body.style.overflow = 'hidden'

    const controles = () => Array.from(dialogo.querySelectorAll<HTMLElement>(
      'a[href], button, input, select, textarea, [tabindex]',
    )).filter(el => el.tabIndex >= 0 && !el.matches(':disabled') && !el.closest('[inert]') && el.getClientRects().length > 0)

    const alPulsar = (evento: KeyboardEvent) => {
      if (evento.defaultPrevented || !dialogo.contains(document.activeElement)) return
      if (evento.key === 'Escape') {
        evento.preventDefault()
        cerrar()
      }
      if (evento.key !== 'Tab') return

      const disponibles = controles()
      const destino = evento.shiftKey ? disponibles.at(-1) : disponibles[0]
      const limite = evento.shiftKey ? disponibles[0] : disponibles.at(-1)
      if (!destino || document.activeElement === limite || document.activeElement === dialogo) {
        evento.preventDefault()
        destino?.focus()
      }
    }
    document.addEventListener('keydown', alPulsar)

    const campo = controles().find(el => el.matches('input:not([readonly]), select, textarea:not([readonly])'))
    if (!dialogo.contains(document.activeElement)) (campo ?? dialogo).focus()

    return () => {
      document.removeEventListener('keydown', alPulsar)
      document.body.style.overflow = desbordePrevio
      const focoActual = document.activeElement
      if (focoAnterior instanceof HTMLElement && focoAnterior.isConnected && (dialogo.contains(focoActual) || focoActual === document.body)) {
        focoAnterior.focus()
      }
    }
  }, [abierto])

  if (!abierto) return null

  const ANCHOS = { sm: 'max-w-[420px]', md: 'max-w-[560px]', lg: 'max-w-[720px]', xl: 'max-w-[1040px]' }

  return createPortal(
    <div
      className="fixed inset-0 z-50 flex items-start justify-center overflow-y-auto px-4 py-[8vh]"
      role="presentation"
      onClick={onCerrar}
    >
      <div className="anim-velo fixed inset-0 bg-[rgb(15_23_42/0.45)] backdrop-blur-[2px] dark:bg-[rgb(0_0_0/0.65)]" />

      <div
        ref={panel}
        tabIndex={-1}
        role="dialog"
        aria-modal="true"
        aria-labelledby={`${id}-titulo`}
        aria-describedby={descripcion ? `${id}-desc` : undefined}
        onClick={(e) => e.stopPropagation()}
        className={cn(
          'anim-entrada vidrio-denso relative flex w-full flex-col overflow-hidden rounded-[26px] border border-[var(--rvr-glass-borde)]',
          ANCHOS[ancho],
        )}
      >
        <div className="flex flex-none items-start justify-between gap-4 border-b border-border-base px-5 py-4">
          <div className="min-w-0">
            <h2
              id={`${id}-titulo`}
              className="m-0 text-[16px] font-semibold tracking-[-0.3px] text-fg"
            >
              {titulo}
            </h2>
            {descripcion && (
              <p id={`${id}-desc`} className="m-0 mt-1 text-[13px] text-fg-muted">
                {descripcion}
              </p>
            )}
          </div>
          <button
            type="button"
            onClick={onCerrar}
            aria-label="Cerrar"
            className="flex size-8 flex-none cursor-pointer items-center justify-center rounded-[10px] text-fg-subtle transition-colors hover:bg-surface-muted hover:text-fg"
          >
            <svg
              width="15"
              height="15"
              viewBox="0 0 16 16"
              fill="none"
              stroke="currentColor"
              strokeWidth="1.6"
              strokeLinecap="round"
              aria-hidden="true"
            >
              <line x1="4" y1="4" x2="12" y2="12" />
              <line x1="12" y1="4" x2="4" y2="12" />
            </svg>
          </button>
        </div>

        <div className="min-h-0 flex-1 px-5 py-5">{children}</div>

        {pie && (
          <div className="flex flex-none items-center justify-end gap-2.5 border-t border-border-base bg-surface-muted px-5 py-3.5">
            {pie}
          </div>
        )}
      </div>
    </div>,
    document.body,
  )
}
