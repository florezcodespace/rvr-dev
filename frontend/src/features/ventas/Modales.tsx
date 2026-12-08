import { useEffect, useState } from 'react'
import { z } from 'zod'
import { FormularioModal } from '@shared/components/form/FormularioModal'
import { Select } from '@shared/components/form/Campos'
import { importesComprobante, ReportarPago } from '@shared/components/pago/ReportarPago'
import { useRecurso } from '@shared/hooks/useRecurso'
import { Alert } from '@shared/components/ui'
import { useToast } from '@shared/hooks/useToast'
import { formatearMoneda } from '@shared/lib/format'
import { ventasService, type Venta } from './api'

/**
 * HU_55 · Registrar la venta de una orden. El total sale de las cotizaciones
 * aprobadas de la orden (CA_55_01) y el anticipo es el 50 %, ajustable (CA_55_03).
 */
export function ModalVenta({ abierto, orden, onCerrar, onHecho }: {
  abierto: boolean
  /** Orden fija (desde su detalle). Sin ella, se elige de las que no tienen venta. */
  orden?: { id: number; codigo: string; total: number }
  onCerrar: () => void
  onHecho: (ventaId: number) => void
}) {
  const { mostrar } = useToast()
  const [ordenes, setOrdenes] = useState<{ id: number; codigo: string; cliente: string | null; total: number }[]>([])
  useEffect(() => {
    if (abierto && !orden) ventasService.ordenesSinVenta().then(setOrdenes).catch(() => undefined)
  }, [abierto, orden])

  const esquema = z.object({
    ordenId: z.coerce.number({ error: 'Selecciona la orden' }).int().positive('Selecciona la orden'),
    montoAnticipo: z.string().trim().transform((v, ctx) => {
      if (!v) return null
      const n = Number(v)
      if (!(n >= 0)) {
        ctx.addIssue({ code: 'custom', message: 'Debe ser un número mayor o igual a cero' })
        return z.NEVER
      }
      return n
    }),
  })

  return (
    <FormularioModal
      key={`venta-${orden?.id ?? ordenes.length}`}
      abierto={abierto}
      onCerrar={onCerrar}
      titulo="Registrar venta"
      descripcion="Formaliza el valor acordado. La venta nace «pendiente de anticipo»."
      textoGuardar="Registrar venta"
      antes={orden && <Alert tone="info" title={`Orden ${orden.codigo}`} description={`Total aprobado: ${formatearMoneda(orden.total)} · anticipo sugerido (50 %): ${formatearMoneda(Math.round(orden.total / 2))}`} />}
      campos={[
        orden
          ? { nombre: 'ordenId', label: 'Orden', tipo: 'select', valorInicial: String(orden.id), opciones: [{ valor: String(orden.id), label: orden.codigo }], soloLectura: false }
          : {
              nombre: 'ordenId', label: 'Orden', tipo: 'select', obligatorio: true, ancho: 'completo',
              opciones: [{ valor: '', label: ordenes.length ? 'Selecciona…' : 'No hay órdenes sin venta' }, ...ordenes.map((o) => ({ valor: String(o.id), label: `${o.codigo} · ${o.cliente ?? ''} · ${formatearMoneda(o.total)}` }))],
            },
        { nombre: 'montoAnticipo', label: 'Anticipo (vacío = 50 %)', tipo: 'numero', placeholder: orden ? String(Math.round(orden.total / 2)) : '50 % del total', ayuda: 'Puedes ajustarlo; no puede superar el total.' },
      ]}
      schema={esquema}
      onGuardar={async (v) => {
        const r = await ventasService.registrar(v.ordenId, v.montoAnticipo)
        mostrar({ tono: 'exito', mensaje: `Venta registrada: anticipo de ${formatearMoneda(r.montoAnticipo)} pendiente` })
        onHecho(r.id)
      }}
    />
  )
}


export function ModalComprobanteVenta({ venta, onCerrar, onHecho }: {
  venta?: Pick<Venta, 'id' | 'montoAnticipo' | 'abonado' | 'saldo' | 'enRevision'>
  onCerrar: () => void
  onHecho: () => void
}) {
  if (!venta) return <ElegirVenta onCerrar={onCerrar} onHecho={onHecho} />
  return <ReportarPago importes={importesComprobante(venta)} subir={datos => ventasService.subirComprobante(venta.id, datos)}
    onCerrar={onCerrar} onHecho={onHecho} />
}

function ElegirVenta({ onCerrar, onHecho }: { onCerrar: () => void; onHecho: () => void }) {
  const { datos: ventas, error } = useRecurso(ventasService.ventasConSaldo, undefined)
  const [id, setId] = useState('')
  const venta = ventas?.find(v => String(v.id) === id)
  return <ReportarPago key={id} importes={venta ? importesComprobante(venta) : null}
    antes={error ? <Alert tone="danger" title="No pudimos consultar las ventas" description={error} /> :
      <Select label="Venta (orden)" value={id} onChange={e => setId(e.target.value)}>
        <option value="">{ventas?.length ? 'Selecciona una venta' : ventas ? 'No hay ventas con saldo' : 'Cargando ventas…'}</option>
        {ventas?.map(v => <option key={v.id} value={v.id}>{v.orden.codigo} · {v.cliente?.nombre ?? 'Sin cliente'}</option>)}
      </Select>}
    subir={datos => ventasService.subirComprobante(venta!.id, datos)} onCerrar={onCerrar} onHecho={onHecho} />
}
