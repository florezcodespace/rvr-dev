import { useEffect, useMemo, useRef, useState } from 'react'
import { useClickAfuera } from '@shared/hooks/useClickAfuera'
import { useNavigate } from 'react-router-dom'
import { IconBuscar } from '@shared/components/icons'
import { Spinner } from '@shared/components/ui'
import { cn } from '@shared/lib/cn'
import { STORAGE_KEYS, storage } from '@shared/lib/storage'
import { useBusqueda } from '../hooks/useBusqueda'
import { COLOR_TIPO, type ResultadoBusqueda } from '../tipos'

const MAX_RECIENTES = 5

const leerRecientes = () => storage.get<string[]>(STORAGE_KEYS.busquedasRecientes, [])

function guardarReciente(termino: string) {
  const limpio = termino.trim()
  if (limpio.length < 2) return
  const previas = leerRecientes().filter((t) => t !== limpio)
  storage.set(STORAGE_KEYS.busquedasRecientes, [limpio, ...previas].slice(0, MAX_RECIENTES))
}

/**
 * Búsqueda en la barra superior. Las flechas recorren los resultados y Enter abre el seleccionado.
 */
export function PaletaBusqueda() {
  const [abierta, setAbierta] = useState(false)
  const raiz = useRef<HTMLDivElement>(null)
  const onCerrar = () => setAbierta(false)
  useClickAfuera(raiz, onCerrar, abierta)
  const [termino, setTermino] = useState('')
  const [indice, setIndice] = useState(0)
  const [recientes, setRecientes] = useState<string[]>(leerRecientes)
  const campo = useRef<HTMLInputElement>(null)
  const lista = useRef<HTMLDivElement>(null)
  const navigate = useNavigate()

  const { grupos, cargando } = useBusqueda(termino)

  /** Los grupos se aplanan para que las flechas recorran todo de corrido, y
   *  cada resultado lleva su posición para no llevar la cuenta en el render. */
  const planos = useMemo(() => grupos.flatMap((g) => g.items), [grupos])
  const numerados = useMemo(
    () =>
      grupos.reduce<{
        lista: { tipo: string; label: string; items: { item: ResultadoBusqueda; posicion: number }[] }[]
        desde: number
      }>(
        (acumulador, grupo) => {
          acumulador.lista.push({
            tipo: grupo.tipo,
            label: grupo.label,
            items: grupo.items.map((item, i) => ({ item, posicion: acumulador.desde + i })),
          })
          acumulador.desde += grupo.items.length
          return acumulador
        },
        { lista: [], desde: 0 },
      ).lista,
    [grupos],
  )

  // Sincronización en el render: al abrir se limpia todo y al cambiar el
  // término el foco vuelve al primer resultado. En un efecto serían renders de
  // más mostrando el estado anterior.
  const [abiertaPrevia, setAbiertaPrevia] = useState(abierta)
  if (abierta !== abiertaPrevia) {
    setAbiertaPrevia(abierta)
    if (abierta) {
      setTermino('')
      setIndice(0)
      setRecientes(leerRecientes())
    }
  }

  const [terminoPrevio, setTerminoPrevio] = useState(termino)
  if (termino !== terminoPrevio) {
    setTerminoPrevio(termino)
    setIndice(0)
  }

  useEffect(() => {
    if (!abierta) return
    const id = requestAnimationFrame(() => campo.current?.focus())
    return () => cancelAnimationFrame(id)
  }, [abierta])

  // El elemento activo se mantiene a la vista al moverse con el teclado.
  useEffect(() => {
    lista.current?.querySelector('[data-activo="true"]')?.scrollIntoView({ block: 'nearest' })
  }, [indice, planos])

  const abrirResultado = (resultado: ResultadoBusqueda) => {
    guardarReciente(termino)
    onCerrar()
    navigate(resultado.ruta)
  }

  const alPulsar = (evento: React.KeyboardEvent) => {
    if (!abierta) return
    if (evento.key === 'Escape') {
      evento.preventDefault()
      onCerrar()
      return
    }
    if (evento.key === 'ArrowDown' || evento.key === 'ArrowUp') {
      evento.preventDefault()
      if (planos.length === 0) return
      const paso = evento.key === 'ArrowDown' ? 1 : -1
      setIndice((previo) => (previo + paso + planos.length) % planos.length)
      return
    }
    if (evento.key === 'Enter') {
      evento.preventDefault()
      const elegido = planos[indice]
      if (elegido) abrirResultado(elegido)
    }
  }

  const sinResultados = termino.trim().length >= 2 && !cargando && planos.length === 0

  return (
    <div ref={raiz} onKeyDown={alPulsar} onBlur={e => { if (!e.currentTarget.contains(e.relatedTarget)) onCerrar() }}
      className="relative min-w-0 max-w-[420px] flex-1">
        <div className="flex items-center gap-2 rounded-xl border border-border-base bg-surface-muted px-3 focus-within:border-primary">
          <IconBuscar width="17" height="17" className="flex-none text-fg-faint" />
          <input
            ref={campo}
            onFocus={() => setAbierta(true)} onClick={() => setAbierta(true)}
            type="text"
            value={termino}
            onChange={(e) => setTermino(e.target.value)}
            placeholder="Buscar órdenes, cotizaciones, clientes, técnicos, módulos…"
            aria-label="Buscar en el portal"
            className="h-[38px] min-w-0 flex-1 bg-transparent text-[14.5px] text-fg outline-none placeholder:text-fg-faint"
          />
          {cargando && <Spinner className="size-4 flex-none text-fg-faint" />}
        </div>
        {abierta && (
        <div ref={lista} className="absolute left-0 top-full z-50 mt-2 max-h-[60vh] w-[min(90vw,420px)] overflow-y-auto rounded-xl border border-border-base bg-surface p-2 shadow-lg">
          {termino.trim().length < 2 && (
            <div className="flex flex-col gap-1 p-1">
              {recientes.length > 0 && (
                <>
                  <p className="px-2 pt-1 pb-1.5 text-[12px] font-medium text-fg-faint">
                    Búsquedas recientes
                  </p>
                  {recientes.map((reciente) => (
                    <button
                      key={reciente}
                      type="button"
                      onClick={() => setTermino(reciente)}
                      className="flex cursor-pointer items-center gap-2.5 rounded-[10px] px-2.5 py-2 text-left text-[13px] text-fg-muted hover:bg-surface-muted hover:text-fg"
                    >
                      <IconBuscar width="13" height="13" className="flex-none text-fg-faint" />
                      {reciente}
                    </button>
                  ))}
                </>
              )}
              <p className="px-2.5 py-3 text-[13px] text-fg-subtle">
                Escribe al menos dos letras. Busca por código de orden, número de
                cotización, cliente, técnico, servicio, usuario o nombre del módulo.
              </p>
            </div>
          )}

          {sinResultados && (
            <div className="flex flex-col items-center gap-1.5 px-4 py-12 text-center">
              <p className="m-0 text-[14px] font-semibold text-fg">
                Nada coincide con «{termino.trim()}»
              </p>
              <p className="m-0 text-[13px] text-fg-muted">
                Prueba con el código de la orden, el número de la cotización o el nombre del cliente.
              </p>
            </div>
          )}

          {numerados.map((grupo) => (
            <div key={grupo.tipo} className="mb-1">
              <p className="px-3 pt-2 pb-1.5 text-[12px] font-medium text-fg-faint">
                {grupo.label}
              </p>

              {grupo.items.map(({ item, posicion }) => {
                const activo = posicion === indice

                return (
                  <button
                    key={item.clave}
                    type="button"
                    data-activo={activo}
                    onPointerEnter={() => setIndice(posicion)}
                    onClick={() => abrirResultado(item)}
                    className={cn(
                      'flex w-full cursor-pointer items-center gap-3 rounded-[10px] px-3 py-2.5 text-left transition-colors',
                      activo ? 'bg-primary-soft' : 'hover:bg-surface-muted',
                    )}
                  >
                    <span
                      aria-hidden="true"
                      className="size-2 flex-none rounded-full"
                      style={{ background: COLOR_TIPO[item.tipo] ?? 'var(--rvr-fg-subtle)' }}
                    />
                    <span className="min-w-0 flex-1">
                      <span
                        className={cn(
                          'block truncate text-[13px] font-semibold',
                          activo ? 'text-primary-on-soft' : 'text-fg',
                        )}
                      >
                        {item.titulo}
                      </span>
                      <span className="block truncate text-[12px] text-fg-subtle">
                        {item.subtitulo}
                      </span>
                    </span>
                    {item.meta && (
                      <span className="flex-none text-[12px] font-medium whitespace-nowrap text-fg-subtle">
                        {item.meta}
                      </span>
                    )}
                  </button>
                )
              })}
            </div>
          ))}
        </div>

        )}
    </div>
  )
}
