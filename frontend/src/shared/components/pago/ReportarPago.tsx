import { useId, useState, type ReactNode } from 'react'
import { Alert, Button, Modal } from '@shared/components/ui'
import { useToast } from '@shared/hooks/useToast'
import { mensajeDe } from '@shared/lib/api'
import { leerComprobante, TIPOS_COMPROBANTE, type Adjunto } from '@shared/lib/archivos'
import { formatearMoneda } from '@shared/lib/format'

type Concepto = 'anticipo' | 'saldo'
type Importes = { anticipo: number; saldo: number }

export interface DatosComprobante {
  monto: number
  concepto: Concepto
  metodoPago: 'Transferencia'
  archivo: Adjunto
}

export function importesComprobante(venta: { montoAnticipo: number; abonado: number; saldo: number; enRevision: number }): Importes {
  const saldo = Math.max(0, Math.round((venta.saldo - venta.enRevision) * 100) / 100)
  const anticipo = Math.max(0, Math.round((venta.montoAnticipo - venta.abonado - venta.enRevision) * 100) / 100)
  return { anticipo: Math.min(anticipo, saldo), saldo }
}

export function ReportarPago({ importes, antes, subir, onCerrar, onHecho }: {
  importes: Importes | null
  antes?: ReactNode
  subir: (datos: DatosComprobante) => Promise<{ mensaje: string }>
  onCerrar: () => void
  onHecho: () => void
}) {
  const { mostrar } = useToast()
  const archivoId = useId()
  const [conceptoElegido, setConcepto] = useState<Concepto | null>(null)
  const [archivo, setArchivo] = useState<File | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [enviando, setEnviando] = useState(false)
  const concepto = conceptoElegido && importes?.[conceptoElegido] ? conceptoElegido : importes?.anticipo ? 'anticipo' : 'saldo'
  const monto = importes?.[concepto] ?? 0

  const enviar = async () => {
    if (!archivo || !monto || enviando) return
    setEnviando(true)
    setError(null)
    try {
      const r = await subir({ monto, concepto, metodoPago: 'Transferencia', archivo: await leerComprobante(archivo) })
      mostrar({ tono: 'exito', mensaje: r.mensaje })
      onHecho()
      onCerrar()
    } catch (e) {
      setError(mensajeDe(e))
    } finally {
      setEnviando(false)
    }
  }

  return (
    <Modal abierto onCerrar={onCerrar} ancho="md" titulo="Subir comprobante"
      descripcion="Adjunta el comprobante de la transferencia realizada. RvR verificará el pago antes de aplicarlo."
      pie={<>
        <Button variant="secondary" onClick={onCerrar}>Cancelar</Button>
        <Button loading={enviando} disabled={!archivo || !monto} onClick={() => void enviar()}>Enviar comprobante</Button>
      </>}>
      <div className="flex flex-col gap-4">
        {antes}
        {importes && monto > 0 && <>
          <fieldset className="grid gap-2 sm:grid-cols-2">
            <legend className="mb-2 text-sm font-semibold">¿Qué valor cubre la transferencia?</legend>
            {([
              { tipo: 'anticipo', label: importes.saldo ? 'Anticipo pendiente' : 'Anticipo del 50 %', monto: importes.anticipo },
              { tipo: 'saldo', label: 'Saldo pendiente', monto: importes.saldo },
            ] as const).filter(opcion => opcion.tipo === 'anticipo' || opcion.monto > 0).map(opcion => (
              <label key={opcion.tipo} className="flex cursor-pointer items-center gap-3 rounded-xl border border-border-base p-3 has-checked:border-primary has-checked:bg-primary-soft">
                <input type="radio" name={archivoId + '-concepto'} value={opcion.tipo} checked={concepto === opcion.tipo} disabled={!opcion.monto || enviando}
                  onChange={() => { setConcepto(opcion.tipo); setError(null) }} />
                <span><span className="block text-sm font-medium">{opcion.label}</span><strong>{formatearMoneda(opcion.monto)}</strong></span>
              </label>
            ))}
          </fieldset>
          <label htmlFor={archivoId} className="text-sm font-semibold">Foto o PDF del comprobante</label>
          <input id={archivoId} type="file" accept={TIPOS_COMPROBANTE.join(',')} disabled={enviando}
            onChange={e => { setArchivo(e.target.files?.[0] ?? null); setError(null) }}
            className="rounded-xl border border-dashed border-border-strong bg-surface-muted p-3 text-sm file:mr-3 file:rounded-lg file:border-0 file:bg-primary-soft file:px-3 file:py-1.5 file:text-primary-on-soft" />
          <p className="text-xs text-fg-muted">JPG, PNG, WEBP o PDF de hasta 3 MB.</p>
        </>}
        {importes && !monto && <Alert tone="info" title="Sin importe para reportar" description="El saldo ya está cubierto por pagos aprobados o comprobantes en revisión." />}
        {error && <Alert tone="danger" title="No se envió el comprobante" description={error} />}
      </div>
    </Modal>
  )
}
