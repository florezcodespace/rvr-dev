import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { useAuth } from '@features/auth'
import { DETALLE, ROUTES } from '@app/routes/paths'
import { Listado, type Columna } from '@shared/components/data'
import { FiltroFecha, FiltroSelect } from '@shared/components/form/Campos'
import { IconMas } from '@shared/components/icons'
import { Button, SearchInput } from '@shared/components/ui'
import { METODOS_PAGO } from '@shared/domain/estados'
import { useFiltros } from '@shared/hooks/useFiltros'
import { useRecurso } from '@shared/hooks/useRecurso'
import { formatearFechaHora, formatearMoneda } from '@shared/lib/format'
import { ventasService, type Abono } from '../api'
import { ModalComprobanteVenta } from '../Modales'

const cargar = ventasService.abonos.bind(ventasService)

/** Gestión de Abonos · HU_59 Listar (con total filtrado, CA_59_03) · HU_58 Registrar */
export default function AbonosPage() {
  const { tiene } = useAuth()
  const f = useFiltros(['tipo', 'metodo', 'desde', 'hasta'] as const)
  const { datos, cargando, error } = useRecurso(cargar, f.params)
  const [registrando, setRegistrando] = useState(false)
  // [Feedback 12] Cuántos comprobantes de clientes esperan revisión
  const [revisionVersion, setRevisionVersion] = useState(0)
  const [pendientes, setPendientes] = useState(0)
  useEffect(() => {
    if (!tiene('abonos.revisar_comprobantes')) return
    ventasService.comprobantes({ q: '', pagina: 1, estado: 'pendiente' }).then((r) => setPendientes(r.conteos.pendiente ?? 0)).catch(() => undefined)
  }, [tiene, revisionVersion])

  const columnas: Columna<Abono>[] = [
    { clave: 'fecha', titulo: 'Fecha', ancho: '170px', render: (a) => <span className="font-mono whitespace-nowrap text-[12px] text-fg">{formatearFechaHora(a.fecha)}</span> },
    {
      clave: 'orden', titulo: 'Orden',
      render: (a) => (
        <div className="min-w-0">
          <Link to={DETALLE.orden(a.orden.id)} className="font-mono whitespace-nowrap font-semibold text-link hover:underline">{a.orden.codigo}</Link>
          <div className="truncate text-[12px] text-fg-subtle">{a.cliente}{a.ventaAnulada && ' · venta anulada'}</div>
        </div>
      ),
    },
    { clave: 'tipo', titulo: 'Tipo', ancho: '100px', render: (a) => (a.tipo === 'anticipo' ? 'Anticipo' : 'Saldo') },
    {
      clave: 'metodo', titulo: 'Método', ancho: '190px',
      render: (a) => (
        <div className="min-w-0">
          <div>{a.metodo}</div>
          {a.detalle.length > 0 && <div className="truncate text-[12px] text-fg-subtle" title={a.detalle.map((d) => `${d.etiqueta}: ${d.valor}`).join('\n')}>{a.detalle.map((d) => d.valor).join(' · ')}</div>}
        </div>
      ),
    },
    { clave: 'referencia', titulo: 'Referencia', ancho: '140px', recortar: true, render: (a) => a.referencia || '—' },
    { clave: 'monto', titulo: 'Monto', ancho: '130px', alinear: 'right', render: (a) => <span className="font-mono whitespace-nowrap font-semibold text-fg">{formatearMoneda(a.monto)}</span> },
  ]

  return (
    <>
      <Listado
        eyebrow="Venta – Órdenes"
        titulo="Abonos"
        descripcion="Anticipos y saldos recibidos, con su método de pago y referencia."
        acciones={
          <>
            {tiene('abonos.revisar_comprobantes') && (
              <Link to={ROUTES.comprobantes}>
                <Button variant="secondary">Comprobantes por revisar{pendientes ? ` (${pendientes})` : ''}</Button>
              </Link>
            )}
            {tiene('abonos.registrar') && <Button leadingIcon={<IconMas />} onClick={() => setRegistrando(true)}>Subir comprobante</Button>}
          </>
        }
        barra={
          <>
            <SearchInput valor={f.valores.q} onChange={(v) => f.set('q', v)} placeholder="Orden, cliente o referencia…" className="w-full max-w-[240px]" />
            <FiltroSelect etiqueta="Tipo" valor={f.valores.tipo} onChange={(v) => f.set('tipo', v)} opciones={[{ valor: 'anticipo', label: 'Anticipo' }, { valor: 'saldo', label: 'Saldo' }]} />
            <FiltroSelect etiqueta="Método" valor={f.valores.metodo} onChange={(v) => f.set('metodo', v)} opciones={METODOS_PAGO.map((m) => ({ valor: m, label: m }))} />
            <FiltroFecha etiqueta="Desde" valor={f.valores.desde} onChange={(v) => f.set('desde', v)} max={f.valores.hasta || undefined} />
            <FiltroFecha etiqueta="Hasta" valor={f.valores.hasta} onChange={(v) => f.set('hasta', v)} min={f.valores.desde || undefined} />
            {f.hayFiltros && <Button variant="ghost" size="sm" onClick={f.limpiar}>Limpiar</Button>}
          </>
        }
        columnas={columnas}
        filas={datos?.items ?? []}
        claveFila={(a) => a.id}
        cargando={cargando}
        error={error}
        vacio={{ titulo: 'Sin abonos', descripcion: 'No hay abonos con esos filtros.' }}
        pagina={datos ?? undefined}
        onPagina={f.setPagina}
        pie={datos && (
          <div className="flex items-center justify-end gap-3 border-t border-border-base bg-surface-muted px-4 py-3 text-[13px]">
            <span className="text-fg-muted">Total abonado ({datos.total} {datos.total === 1 ? 'abono' : 'abonos'} filtrados)</span>
            <span className="font-mono whitespace-nowrap text-[16px] font-semibold text-fg">{formatearMoneda(datos.totalFiltrado)}</span>
          </div>
        )}
      />
      {registrando && <ModalComprobanteVenta onCerrar={() => setRegistrando(false)} onHecho={() => setRevisionVersion(n => n + 1)} />}
    </>
  )
}
