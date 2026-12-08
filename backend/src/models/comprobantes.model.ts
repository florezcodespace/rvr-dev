import { z } from 'zod'
import { consultar, enTransaccion, unaFila } from '../db.js'
import { notificarCliente, notificarConPermiso } from '../utils/avisos.js'
import { filtroOpcional, iso, listaBase, normalizar, numeroCotizacion, pagina, sinTildes, textoOpcional } from '../utils/comun.js'
import { conflicto, noEncontrado, regla } from '../utils/errores.js'
import { describirDetalle, detallePago, limpiarDetalle, METODOS_PAGO, revisarPago, type DetallePago } from '../utils/pagos.js'
import { crearOrden } from './ordenes.model.js'
import { crearVenta, registrarAbono } from './ventas.model.js'

/**
 * [Feedback 12] Comprobantes de pago.
 *
 * El cliente sube desde el portal la foto o el PDF de su pago. No descuenta
 * saldo: queda «pendiente» hasta que alguien de RvR lo revisa. Al aprobarlo se
 * registra el abono (con todas las reglas de HU_58); al rechazarlo, el cliente
 * recibe el motivo y puede enviar otro.
 */

export const TIPOS_ARCHIVO = ['image/jpeg', 'image/png', 'image/webp', 'application/pdf'] as const
/** ~3 MB de archivo son ~4 millones de caracteres en base64. */
const MAX_DATA_URL = 4_200_000

const formatoCop = (n: number) => n.toLocaleString('es-CO', { style: 'currency', currency: 'COP', maximumFractionDigits: 0 })

export const datosComprobante = z.object({
  monto: z.coerce.number({ error: 'El monto debe ser un número' }).positive('El monto debe ser mayor que cero'),
  concepto: z.enum(['anticipo', 'saldo']).optional(),
  metodoPago: z.enum(METODOS_PAGO, { error: 'Selecciona el método de pago' }),
  referencia: textoOpcional(100),
  detalle: detallePago.nullable().optional(),
  archivo: z
    .object({
      nombre: z.string().trim().min(1).max(150),
      tipo: z.enum(TIPOS_ARCHIVO, { error: 'Sube una imagen (JPG, PNG o WEBP) o un PDF' }),
      datos: z.string().max(MAX_DATA_URL, 'El archivo supera los 3 MB'),
    }, { error: 'Adjunta la foto o el PDF del comprobante' })
    .refine((a) => a.datos.startsWith(`data:${a.tipo};base64,`), { message: 'El archivo no es válido', path: ['datos'] }),
})
  .superRefine((d, ctx) => {
    // Los reportes por transferencia se verifican contra el comprobante.
    if (d.concepto && d.metodoPago === 'Transferencia' && !d.detalle) return
    // Compatibilidad con reportes existentes que indican el método y la referencia.
    if (d.detalle || !d.referencia?.trim()) revisarPago(d, ctx)
  })
  .transform((d) => ({ ...d, detalle: limpiarDetalle(d.metodoPago, d.detalle) }))

/** Envía un comprobante de una venta a la bandeja de revisión. */
export async function guardarComprobante(ventaId: number, usuarioId: number, d: z.infer<typeof datosComprobante>, origen: 'cliente' | 'administracion' = 'cliente') {
  return enTransaccion(async (tx) => {
    await consultar('SELECT id FROM ventas WHERE id = $1 FOR UPDATE', [ventaId], tx)
    const v = await unaFila<{ saldo: number; estado_pago: string; abonado: number; monto_anticipo: number; orden_id: number; codigo_orden: string; pendiente: number; pendientes: number }>(
      `SELECT v.saldo, v.estado_pago, v.abonado, v.monto_anticipo, v.orden_id, o.codigo_orden,
              (SELECT coalesce(sum(monto), 0) FROM comprobante_pago WHERE venta_id = v.id AND estado = 'pendiente') AS pendiente,
              (SELECT count(*)::int FROM comprobante_pago WHERE venta_id = v.id AND estado = 'pendiente') AS pendientes
         FROM v_ventas v JOIN orden o ON o.id = v.orden_id WHERE v.id = $1`, [ventaId], tx)
    if (!v) throw noEncontrado('esa venta')
    if (v.estado_pago === 'anulada') throw regla('VENTA_ANULADA', 'La venta de esta orden está anulada.')
    if (v.saldo <= 0) throw regla('SIN_SALDO', 'Esta orden ya está pagada.')
    if (v.pendientes >= 3) throw regla('MUCHOS_PENDIENTES', 'Ya tienes 3 comprobantes en revisión para esta orden. Espera a que los revisemos.')
    const disponible = Math.round((v.saldo - v.pendiente) * 100) / 100
    if (d.concepto) {
      const anticipo = Math.round((v.monto_anticipo - v.abonado - v.pendiente) * 100) / 100
      const esperado = d.concepto === 'anticipo' ? Math.min(anticipo, disponible) : disponible
      if (d.monto !== esperado) throw regla('IMPORTE_CAMBIO', 'El importe pendiente cambió. Actualiza la página antes de volver a enviar el comprobante.')
    }
    if (d.monto > disponible) {
      throw regla('SUPERA_SALDO', `El monto supera lo que falta por pagar${v.pendiente > 0 ? ' descontando los comprobantes en revisión' : ''} (${formatoCop(disponible)}).`,
        { detalles: [{ campo: 'monto', mensaje: `Máximo ${formatoCop(disponible)}` }] })
    }
    const fila = await unaFila<{ id: number }>(
      `INSERT INTO comprobante_pago (venta_id, monto, metodo_pago, referencia, detalle_pago, archivo, archivo_nombre, archivo_tipo, enviado_por)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9) RETURNING id`,
      [ventaId, d.monto, d.metodoPago, d.referencia, d.detalle ? JSON.stringify(d.detalle) : null, d.archivo.datos, d.archivo.nombre, d.archivo.tipo, usuarioId], tx)
    await notificarConPermiso('abonos.revisar_comprobantes', {
      titulo: 'Comprobante de pago por revisar',
      mensaje: `${origen === 'cliente' ? 'El cliente envió' : 'Administración adjuntó'} un comprobante de ${formatoCop(d.monto)} (${d.metodoPago}) para la orden ${v.codigo_orden}.`,
      enlace: `/comprobantes?id=${fila!.id}`,
    }, tx)
    return fila!.id
  })
}

export async function guardarAnticipo(cotizacionId: number, clienteId: number, usuarioId: number, d: z.infer<typeof datosComprobante>) {
  return enTransaccion(async tx => {
    const cot = await unaFila<{ estado: string; orden_id: number | null; monto_total: number }>(
      'SELECT estado, orden_id, monto_total FROM cotizacion WHERE id=$1 AND cliente_id=$2 FOR UPDATE', [cotizacionId, clienteId], tx)
    if (!cot) throw noEncontrado('esa cotización')
    if (cot.estado !== 'aprobada' || cot.orden_id) throw regla('COTIZACION_INVALIDA', 'El anticipo requiere una cotización inicial aprobada.')
    if (await unaFila('SELECT 1 FROM detalle_orden o JOIN detalle_cotizacion d ON d.id=o.detalle_cotizacion_id WHERE d.cotizacion_id=$1', [cotizacionId], tx)) {
      throw regla('CON_ORDEN', 'La cotización ya tiene orden. Consulta los pagos desde esa orden.')
    }
    if (d.concepto === 'saldo' || d.monto !== Math.round(cot.monto_total / 2)) throw regla('MONTO_ANTICIPO', 'El anticipo debe cubrir el 50 % de la cotización.')
    if (await unaFila("SELECT 1 FROM comprobante_pago WHERE cotizacion_id=$1 AND estado IN ('pendiente','aprobado')", [cotizacionId], tx)) {
      throw conflicto('ANTICIPO_EXISTENTE', 'Ya recibimos el comprobante de esta cotización.')
    }
    const cp = await unaFila<{ id: number }>(
      `INSERT INTO comprobante_pago(cotizacion_id,monto,metodo_pago,referencia,detalle_pago,archivo,archivo_nombre,archivo_tipo,enviado_por)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9) RETURNING id`,
      [cotizacionId,d.monto,d.metodoPago,d.referencia,d.detalle,d.archivo.datos,d.archivo.nombre,d.archivo.tipo,usuarioId], tx)
    await notificarConPermiso('abonos.revisar_comprobantes', { titulo: 'Anticipo por revisar',
      mensaje: `Revisa el anticipo de ${numeroCotizacion(cotizacionId)} por ${formatoCop(d.monto)}.`, enlace: `/comprobantes?id=${cp!.id}` }, tx)
    return { id: cp!.id, mensaje: 'Recibimos tu anticipo para revisión.' }
  })
}

interface FilaComprobante {
  id: number
  cotizacion_id: number | null
  venta_id: number | null
  orden_id: number
  codigo_orden: string
  cliente_id: number | null
  cliente: string | null
  monto: number
  metodo_pago: string
  referencia: string | null
  detalle_pago: DetallePago | null
  archivo_nombre: string
  archivo_tipo: string
  estado: string
  motivo_rechazo: string | null
  fecha_envio: Date
  fecha_revision: Date | null
  revisor: string | null
  abono_id: number | null
  saldo: number
  monto_total: number
  monto_anticipo: number
  abonado: number
  estado_pago: string
}

const SELECT = `
  SELECT cp.id, cp.cotizacion_id, cp.venta_id, v.orden_id, o.codigo_orden, coalesce(v.cliente_id,q.cliente_id) AS cliente_id, trim(c.nombres || ' ' || c.apellidos) AS cliente,
         cp.monto, cp.metodo_pago, cp.referencia, cp.detalle_pago, cp.archivo_nombre, cp.archivo_tipo, cp.estado, cp.motivo_rechazo,
         cp.fecha_envio, cp.fecha_revision, trim(u.nombres || ' ' || u.apellidos) AS revisor, cp.abono_id,
         coalesce(v.saldo,q.monto_total) AS saldo, coalesce(v.monto_total,q.monto_total) AS monto_total, coalesce(v.monto_anticipo,cp.monto) AS monto_anticipo, coalesce(v.abonado,0) AS abonado, coalesce(v.estado_pago,'pendiente_anticipo') AS estado_pago
    FROM comprobante_pago cp
    LEFT JOIN cotizacion q ON q.id=cp.cotizacion_id
    LEFT JOIN v_ventas v ON v.id = cp.venta_id
    LEFT JOIN orden o ON o.id = v.orden_id
    LEFT JOIN cliente c ON c.id = coalesce(v.cliente_id,q.cliente_id)
    LEFT JOIN usuario u ON u.id = cp.revisado_por
`

export const aComprobante = (f: FilaComprobante) => ({
  id: f.id,
  ventaId: f.venta_id,
  orden: f.orden_id ? { id: f.orden_id, codigo: f.codigo_orden } : null,
  cotizacion: f.cotizacion_id ? { id: f.cotizacion_id, numero: numeroCotizacion(f.cotizacion_id) } : null,
  cliente: f.cliente_id ? { id: f.cliente_id, nombre: f.cliente ?? '' } : null,
  monto: f.monto,
  metodo: f.metodo_pago,
  referencia: f.referencia ?? '',
  detalle: describirDetalle(f.metodo_pago, f.detalle_pago),
  archivo: { nombre: f.archivo_nombre, tipo: f.archivo_tipo },
  estado: f.estado,
  motivoRechazo: f.motivo_rechazo ?? '',
  fechaEnvio: iso(f.fecha_envio),
  fechaRevision: iso(f.fecha_revision),
  revisor: f.revisor ?? '',
  abonoId: f.abono_id,
  venta: { montoTotal: f.monto_total, montoAnticipo: f.monto_anticipo, abonado: f.abonado, saldo: f.saldo, estadoPago: f.estado_pago },
})

export const filtroComprobantes = listaBase.extend({ estado: filtroOpcional(['pendiente', 'aprobado', 'rechazado'] as const) })

/** Bandeja de comprobantes, con los pendientes primero. */
export async function listar(p: z.infer<typeof filtroComprobantes>) {
  const filas = await consultar<FilaComprobante & { total: number }>(
    `WITH base AS (${SELECT})
     SELECT *, count(*) OVER ()::int AS total FROM base
      WHERE ($1 = '' OR ${sinTildes(`coalesce(codigo_orden,'') || ' ' || coalesce('COT-' || lpad(cotizacion_id::text,4,'0'),'') || ' ' || coalesce(cliente, '') || ' ' || coalesce(referencia, '')`)} LIKE '%' || $1 || '%')
        AND ($2::text IS NULL OR estado = $2)
      ORDER BY (estado = 'pendiente') DESC, fecha_envio DESC
      LIMIT $3 OFFSET $4`,
    [normalizar(p.q), p.estado ?? null, p.porPagina, (p.pagina - 1) * p.porPagina],
  )
  const conteos = await unaFila<Record<string, number>>(
    `SELECT count(*)::int AS todos,
            count(*) FILTER (WHERE estado = 'pendiente')::int AS pendiente,
            count(*) FILTER (WHERE estado = 'aprobado')::int AS aprobado,
            count(*) FILTER (WHERE estado = 'rechazado')::int AS rechazado
       FROM comprobante_pago`,
  )
  return { ...pagina(filas.map(aComprobante), filas[0]?.total ?? 0, p.pagina, p.porPagina), conteos }
}

/** Detalle con el archivo, para verlo al lado de los datos. */
export async function detalle(id: number) {
  const f = await unaFila<FilaComprobante & { archivo: string }>(
    `SELECT b.*, cp.archivo FROM (${SELECT}) b JOIN comprobante_pago cp ON cp.id = b.id WHERE b.id = $1`, [id])
  if (!f) throw noEncontrado('ese comprobante')
  return { ...aComprobante(f), archivo: { nombre: f.archivo_nombre, tipo: f.archivo_tipo, datos: f.archivo } }
}

async function bloquearPendiente(tx: Parameters<Parameters<typeof enTransaccion>[0]>[0], id: number) {
  const c = await unaFila<{ estado: string; venta_id: number | null; cotizacion_id: number | null; monto: number; metodo_pago: string; referencia: string | null; detalle_pago: DetallePago | null }>(
    `SELECT estado, venta_id, cotizacion_id, monto, metodo_pago, referencia, detalle_pago FROM comprobante_pago WHERE id = $1 FOR UPDATE`, [id], tx)
  if (!c) throw noEncontrado('ese comprobante')
  if (c.estado !== 'pendiente') throw conflicto('YA_REVISADO', `Ese comprobante ya fue ${c.estado}.`)
  return c
}

/** Aprobar: se registra el abono y el saldo baja. */
export async function aprobar(id: number, usuarioId: number) {
  const r = await enTransaccion(async (tx) => {
    const c = await bloquearPendiente(tx, id)
    let ventaId = c.venta_id
    if (!ventaId && c.cotizacion_id) {
      const ordenId = await crearOrden(tx, { cotizacionId: c.cotizacion_id, observaciones: null }, true)
      ventaId = await crearVenta(tx, { ordenId }, usuarioId)
      const venta = await unaFila<{ monto_anticipo: number }>('SELECT monto_anticipo FROM ventas WHERE id=$1', [ventaId], tx)
      if (venta?.monto_anticipo !== c.monto) throw regla('MONTO_ANTICIPO', 'El valor del anticipo no coincide con la venta.')
      await consultar('UPDATE comprobante_pago SET venta_id=$2 WHERE id=$1', [id, ventaId], tx)
    }
    if (!ventaId) throw noEncontrado('esa venta')
    const venta = await unaFila<{ estado_pago: string }>(`SELECT estado_pago FROM ventas WHERE id = $1`, [ventaId], tx)
    const abono = await registrarAbono(tx, {
      ventaId,
      monto: c.monto,
      tipoAbono: venta?.estado_pago === 'pendiente_anticipo' ? 'anticipo' : 'saldo',
      metodoPago: c.metodo_pago as (typeof METODOS_PAGO)[number],
      referencia: c.referencia,
      detalle: c.detalle_pago,
      origen: 'comprobante del cliente',
    }, usuarioId)
    await consultar(
      `UPDATE comprobante_pago SET estado = 'aprobado', abono_id = $2, revisado_por = $3, fecha_revision = now() WHERE id = $1`,
      [id, abono.abonoId, usuarioId], tx)
    return abono
  }, { usuarioId })
  return { ...(await detalle(id)), ordenEnProceso: r.ordenEnProceso }
}

export const datosRechazo = z.object({
  motivo: z.string({ error: 'Escribe el motivo del rechazo' }).trim().min(5, 'Escribe el motivo del rechazo (mínimo 5 caracteres)').max(255),
})

/** Rechazar con el motivo, que le llega al cliente. */
export async function rechazar(id: number, motivo: string, usuarioId: number) {
  await enTransaccion(async (tx) => {
    const cp = await bloquearPendiente(tx, id)
    await consultar(
      `UPDATE comprobante_pago SET estado = 'rechazado', motivo_rechazo = $2, revisado_por = $3, fecha_revision = now() WHERE id = $1`,
      [id, motivo, usuarioId], tx)
    if (cp.cotizacion_id) {
      const q = await unaFila<{ cliente_id: number }>('SELECT cliente_id FROM cotizacion WHERE id=$1', [cp.cotizacion_id], tx)
      await notificarCliente(q!.cliente_id, { titulo: 'Anticipo rechazado', mensaje: motivo, enlace: `/portal/cotizaciones/${cp.cotizacion_id}` }, tx)
      return
    }
    const c = await unaFila<{ cliente_id: number | null; orden_id: number; codigo_orden: string; monto: number }>(
      `SELECT v.cliente_id, v.orden_id, o.codigo_orden, cp.monto FROM comprobante_pago cp
         JOIN v_ventas v ON v.id = cp.venta_id JOIN orden o ON o.id = v.orden_id WHERE cp.id = $1`, [id], tx)
    if (c?.cliente_id) {
      await notificarCliente(c.cliente_id, {
        titulo: 'Comprobante de pago rechazado',
        mensaje: `Tu comprobante de ${formatoCop(c.monto)} para la orden ${c.codigo_orden} no fue aprobado: ${motivo}`,
        enlace: `/portal/ordenes/${c.orden_id}`,
      }, tx)
    }
  })
  return detalle(id)
}
