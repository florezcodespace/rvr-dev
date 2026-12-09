import { useState } from 'react'
import { Button } from '@shared/components/ui'
import { descargarCotizacionPdf } from '@shared/lib/cotizacionPdf'
import { formatearDuracion, formatearFechaHora, formatearMoneda } from '@shared/lib/format'

interface Renglon {
  nombre: string; tipo: string; comentario: string; cantidad: number; precioUnitario: number; subtotal: number; duracionMin: number
}
export interface RevisionOferta {
  numero: number; emitida: string; vence: string; vencida: boolean; condiciones: string
  decision: string | null; actor: string | null; decidida: string | null
  documento: { cliente: string; documento: string; telefono?: string; direccion: string; alcance: string; adicional: boolean; total: number; condicionesAdicionales?: string; items: Renglon[] }
}

function descargar(numero: string, revision: Pick<RevisionOferta, 'numero' | 'documento' | 'emitida' | 'vence' | 'condiciones'>, tiempo: string) {
  const d = revision.documento
  const anticipo = Math.round(d.total / 2)
  const identificador = revision.numero ? `Rev. ${revision.numero}` : 'Copia histórica'
  descargarCotizacionPdf(`${numero}-${identificador}.pdf`, {
    titulo: 'Cotización',
    numero: `${numero} · ${identificador}`,
    fecha: formatearFechaHora(revision.emitida),
    cliente: d.cliente,
    documento: d.documento,
    telefono: d.telefono,
    direccion: d.direccion,
    items: d.items,
    total: d.total,
    datos: [
      { etiqueta: 'Válida hasta', valor: revision.vence ? `${revision.vence} (Colombia)` : 'Sin registro' },
      { etiqueta: 'Tiempo estimado', valor: tiempo },
      ...(d.adicional ? [] : [
        { etiqueta: 'Anticipo (50 %)', valor: formatearMoneda(anticipo) },
        { etiqueta: 'Saldo tras anticipo', valor: formatearMoneda(d.total - anticipo) },
      ]),
      { etiqueta: 'Alcance', valor: d.alcance || 'Ver detalle cotizado' },
      { etiqueta: 'Términos y condiciones', valor: revision.condiciones },
    ],
  })
}

export function OfertaEmitida({ numero, revisiones }: { numero: string; revisiones: RevisionOferta[] }) {
  const [seleccion, setSeleccion] = useState(0)
  const r = revisiones.find(x => x.numero === seleccion) ?? revisiones[0]
  if (!r) return null
  const minutos = r.documento.items.reduce((s, i) => s + i.cantidad * i.duracionMin, 0)
  const tiempo = minutos ? formatearDuracion(minutos) : 'Por definir'
  return <section className="rounded-3xl border border-border-base bg-surface-raised p-5">
    <div className="flex flex-wrap items-center justify-between gap-3">
      <h2 className="text-lg font-semibold">Oferta emitida</h2>
      <select aria-label="Revisión de la oferta" value={r.numero} onChange={e => setSeleccion(Number(e.target.value))} className="rounded-xl bg-surface-muted p-2 text-fg">
        {revisiones.map(x => <option key={x.numero} value={x.numero}>Revisión {x.numero}{x.numero === revisiones[0]?.numero ? ' · última enviada' : ' · histórica'}</option>)}
      </select>
    </div>
    <p className="my-3 text-sm text-fg-muted">Válida hasta {r.vence} (Colombia) · Tiempo estimado: {tiempo} · {formatearMoneda(r.documento.total)}</p>
    <details className="mb-4 text-sm"><summary className="cursor-pointer font-semibold">Términos y condiciones</summary><p className="mt-2 whitespace-pre-wrap break-words">{r.condiciones}</p></details>
    {r.decidida && <p className="mb-3 text-sm">Decisión: {r.decision} · Registrada por {r.actor} · {formatearFechaHora(r.decidida)}</p>}
    <Button variant="secondary" onClick={() => descargar(numero, r, tiempo)}>Descargar PDF · revisión {r.numero}</Button>
  </section>
}

interface OfertaAnterior {
  numero: string; estado: string; fechaEnvio: string | null; montoTotal: number | null
  cliente: { nombre: string; documento: string; telefono?: string }; direccion: string; descripcion: string; ordenOrigen: unknown
  detalle: { nombre: string; tipo: string; descripcion: string; cantidad: number; precioUnitario: number | null; subtotal: number | null }[]
}

export function PdfHistorico({ oferta: c }: { oferta: OfertaAnterior }) {
  if (c.estado === 'solicitada' || !c.fechaEnvio || c.montoTotal === null) return null
  const documento = {
    cliente: c.cliente.nombre, documento: c.cliente.documento, telefono: c.cliente.telefono, direccion: c.direccion, alcance: c.descripcion,
    total: c.montoTotal, adicional: Boolean(c.ordenOrigen), items: c.detalle.map(i => ({
      ...i, comentario: i.tipo === 'servicio' ? i.descripcion : '', duracionMin: 0, precioUnitario: i.precioUnitario ?? 0, subtotal: i.subtotal ?? 0,
    })),
  }
  return <div><Button variant="secondary" onClick={() => descargar(c.numero, {
    numero: 0, documento, emitida: c.fechaEnvio!, vence: '', condiciones: 'Copia generada con los datos disponibles. No hay condiciones registradas para esta emisión.',
  }, 'Sin registro')}>Descargar copia histórica en PDF</Button></div>
}
