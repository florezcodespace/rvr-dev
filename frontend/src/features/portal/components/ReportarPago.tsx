import { useState } from 'react'
import { Alert, Button, Input, Modal } from '@shared/components/ui'
import { useToast } from '@shared/hooks/useToast'
import { ErrorApi, mensajeDe } from '@shared/lib/api'
import { leerComprobante, type Adjunto } from '@shared/lib/archivos'
import { formatearMoneda } from '@shared/lib/format'
import { portalService } from '../api'
import { ElegirMetodo, NOMBRE_OPCION, type OpcionPago } from '@shared/components/pago'
import { METODO_DE } from '@shared/components/pago/reglas'

export function ReportarPago({ id, origen = 'orden', maximo, sugerido, onCerrar, onHecho }: { id: number; origen?: 'orden' | 'cotizacion'; maximo: number; sugerido: number; onCerrar: () => void; onHecho: () => void }) {
  const { mostrar } = useToast()
  const [paso, setPaso] = useState<'metodo' | 'datos'>('metodo')
  const [monto, setMonto] = useState(String(sugerido))
  const [opcion, setOpcion] = useState<OpcionPago | null>(null)
  const [referencia, setReferencia] = useState('')
  const [archivo, setArchivo] = useState<Adjunto | null>(null)
  const [errores, setErrores] = useState<Record<string, string>>({})
  const [enviando, setEnviando] = useState(false)

  const elegir = async (f: File | undefined) => {
    setErrores((e) => ({ ...e, archivo: '' }))
    if (!f) return setArchivo(null)
    try {
      setArchivo(await leerComprobante(f))
    } catch (e) {
      setArchivo(null)
      setErrores((x) => ({ ...x, archivo: mensajeDe(e) }))
    }
  }

  const continuar = () => {
    const valor = Number(monto)
    const nuevos: Record<string, string> = {}
    if (!valor || valor <= 0) nuevos.monto = 'Escribe el valor que pagaste'
    else if (valor > maximo) nuevos.monto = `Máximo ${formatearMoneda(maximo)}`
    if (!opcion) nuevos.metodo = 'Elige cómo pagaste'
    setErrores(nuevos)
    if (!Object.keys(nuevos).length) setPaso('datos')
  }

  const enviar = async () => {
    const nuevos: Record<string, string> = {}
    if (!referencia.trim()) nuevos.referencia = 'Escribe la referencia del comprobante'
    if (!archivo) nuevos.archivo = 'Adjunta la foto o el PDF del comprobante'
    setErrores(nuevos)
    if (Object.keys(nuevos).length || !opcion) return
    setEnviando(true)
    try {
      const r = await portalService.enviarComprobante(id, { monto: Number(monto), metodoPago: METODO_DE[opcion], referencia: referencia.trim(), detalle: null, archivo: archivo! }, origen)
      mostrar({ tono: 'exito', mensaje: r.mensaje })
      onHecho()
      onCerrar()
    } catch (e) {
      if (e instanceof ErrorApi && Object.keys(e.campos).length) {
        setErrores({ ...e.campos, ...(e.campos.monto && { general: e.campos.monto }), ...(e.campos.detalle && { general: e.campos.detalle }) })
      } else setErrores({ general: mensajeDe(e) })
    } finally {
      setEnviando(false)
    }
  }

  return (
    <Modal abierto onCerrar={onCerrar} ancho="lg"
      titulo={paso === 'metodo' ? '¿Cómo hiciste el pago?' : 'Adjuntar comprobante'}
      descripcion={paso === 'metodo' ? origen === 'cotizacion' ? 'Reporta el pago ya realizado. Al confirmar tu anticipo, RvR creará tu orden.' : 'Cuéntanos cuánto y cómo pagaste. RvR revisa el comprobante y, al aprobarlo, se descuenta de tu saldo.' : `Valor: ${formatearMoneda(Number(monto))}`}
      pie={paso === 'metodo'
        ? <><Button variant="secondary" onClick={onCerrar}>Cancelar</Button><Button onClick={continuar}>Continuar</Button></>
        : <><Button variant="secondary" onClick={() => setPaso('metodo')}>Atrás</Button><Button loading={enviando} onClick={() => void enviar()}>Enviar comprobante</Button></>}>
      {paso === 'metodo' ? (
        <div className="flex flex-col gap-5">
          <Input label="Valor pagado (COP)" readOnly={origen === 'cotizacion'} inputMode="numeric" value={monto} onChange={(e) => setMonto(e.target.value.replace(/[^0-9]/g, ''))}
            error={errores.monto} hint={`Por pagar: ${formatearMoneda(maximo)}`} className="sm:max-w-[280px]" />
          <ElegirMetodo valor={opcion} onChange={setOpcion} efectivo={false} error={errores.metodo} />
        </div>
      ) : (
        <div className="flex flex-col gap-4">
          <div className="rounded-xl bg-surface-muted p-3 text-sm font-semibold text-fg">{opcion && NOMBRE_OPCION[opcion]} · {formatearMoneda(Number(monto))}</div>
          <Input label={opcion === 'pse' ? 'CUS de la transacción' : 'Referencia del comprobante'} value={referencia} maxLength={100} onChange={(e) => setReferencia(e.target.value)} error={errores.referencia} hint="Usa el código de la operación que aparece en tu recibo." />
          <div className="flex flex-col">
            <label htmlFor="comprobante" className="mb-1.5 text-[13px] font-semibold text-fg">Comprobante</label>
            <input id="comprobante" type="file" accept="image/jpeg,image/png,image/webp,application/pdf"
              onChange={(e) => void elegir(e.target.files?.[0])}
              className="cursor-pointer rounded-[10px] border border-dashed border-border-strong bg-surface-muted px-3.5 py-3 text-[13px] text-fg file:mr-3 file:cursor-pointer file:rounded-[14px] file:border-0 file:bg-primary-soft file:px-3 file:py-1.5 file:font-semibold file:text-primary-on-soft" />
            {errores.archivo ? <p className="mt-1.5 text-[12px] text-danger-fg">{errores.archivo}</p>
              : <p className="mt-1.5 text-[12px] text-fg-subtle">{archivo ? `Listo: ${archivo.nombre}` : 'Foto del voucher, captura de la app o PDF del banco. Imagen (JPG, PNG, WEBP) o PDF de máximo 3 MB.'}</p>}
          </div>
          {errores.general && <Alert tone="danger" title="No se envió" description={errores.general} />}
        </div>
      )}
    </Modal>
  )
}
