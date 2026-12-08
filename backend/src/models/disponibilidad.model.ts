import { z } from 'zod'
import { consultar, enTransaccion, unaFila } from '../db.js'
import { sinTildes, textoOpcional } from '../utils/comun.js'
import { noEncontrado, regla } from '../utils/errores.js'

/** Servicios · Gestión de Horarios Técnicos (HU_28 – HU_30). */

const fecha = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Fecha inválida')
const hora = z.string().regex(/^\d{2}:\d{2}(:\d{2})?$/, 'Hora inválida')

interface FilaFranja {
  id: number
  tecnico_id: number
  tecnico: string
  especialidad: string | null
  fecha: string
  hora_inicio: string
  hora_fin: string
  estado: string
  motivo: string | null
  visita_id: number | null
  orden_id: number | null
  codigo_orden: string | null
}

const SELECT = `
  SELECT d.id, d.tecnico_id, trim(t.nombres || ' ' || t.apellidos) AS tecnico, t.especialidad,
         d.fecha::text AS fecha, to_char(d.hora_inicio, 'HH24:MI') AS hora_inicio, to_char(d.hora_fin, 'HH24:MI') AS hora_fin,
         d.estado, d.motivo, a.id AS visita_id, a.orden_id, o.codigo_orden
    FROM disponibilidad d
    JOIN tecnico t ON t.id = d.tecnico_id
    LEFT JOIN LATERAL (SELECT id, orden_id FROM agendamiento WHERE disponibilidad_id=d.id AND estado='pendiente' ORDER BY fecha_programada LIMIT 1) a ON true
    LEFT JOIN orden o ON o.id = a.orden_id
`

const aFranja = (f: FilaFranja) => ({
  id: f.id,
  tecnicoId: f.tecnico_id,
  tecnico: f.tecnico,
  especialidad: f.especialidad ?? '',
  fecha: f.fecha,
  horaInicio: f.hora_inicio,
  horaFin: f.hora_fin,
  estado: f.estado,
  motivo: f.motivo ?? '',
  visita: f.visita_id ? { id: f.visita_id, ordenId: f.orden_id, codigoOrden: f.codigo_orden } : null,
})

export const filtroFranjas = z.object({
  tecnico: z.coerce.number().int().positive().optional().catch(undefined),
  especialidad: z.string().trim().max(100).optional().catch(undefined),
  estado: z.enum(['disponible', 'ocupada', 'bloqueada']).optional().catch(undefined),
  desde: fecha.optional().catch(undefined),
  hasta: fecha.optional().catch(undefined),
})

// Los horarios manuales de una fecha tienen prioridad sobre el horario laboral.
export async function asegurarHorarioBase(desde: string | null, hasta: string | null, tecnico: number | null, diasPorDefecto = 0) {
  const faltantes = `
    SELECT t.id AS tecnico_id, dia::date AS fecha
      FROM tecnico t CROSS JOIN generate_series(
        greatest(coalesce($1::date, current_date), current_date),
        least(coalesce($2::date, coalesce($1::date, current_date) + $4::int), greatest(coalesce($1::date,current_date),current_date) + 120),
        interval '1 day'
      ) dia
     WHERE t.estado='activo' AND ($3::int IS NULL OR t.id=$3)
       AND extract(isodow FROM dia) BETWEEN 1 AND 5
       AND NOT EXISTS (SELECT 1 FROM disponibilidad d WHERE d.tecnico_id=t.id AND d.fecha=dia::date)
  `
  const params = [desde, hasta, tecnico, diasPorDefecto]
  await enTransaccion(async tx => {
    // Las altas manuales toman este mismo bloqueo antes de cambiar las franjas.
    const tecnicos = await consultar<{ id: number }>(
      `SELECT id FROM tecnico WHERE id IN (SELECT tecnico_id FROM (${faltantes}) f) ORDER BY id FOR UPDATE`, params, tx)
    if (!tecnicos.length) return
    await consultar(
      `INSERT INTO disponibilidad (tecnico_id, fecha, hora_inicio, hora_fin, horario_base)
       SELECT tecnico_id, fecha, time '08:00', time '18:00', true FROM (${faltantes}) f
        WHERE tecnico_id=ANY($5::int[])`, [...params, tecnicos.map(t => t.id)], tx)
  })
}

/** HU_29 · disponibilidad por técnico y rango de fechas (CA_29_01, CA_29_03). */
export async function listar(p: z.infer<typeof filtroFranjas>) {
  const desde = p.desde ?? new Date().toISOString().slice(0, 10)
  await asegurarHorarioBase(desde, p.hasta ?? null, p.tecnico ?? null, 6)
  const filas = await consultar<FilaFranja>(
    `${SELECT}
      WHERE d.fecha BETWEEN $1::date AND coalesce($2::date, $1::date + 6)
        AND ($3::int IS NULL OR d.tecnico_id = $3)
        AND ($4::text IS NULL OR t.especialidad = $4)
        AND ($5::text IS NULL OR d.estado = $5)
      ORDER BY d.fecha, d.hora_inicio, tecnico
      LIMIT 2000`,
    [desde, p.hasta ?? null, p.tecnico ?? null, p.especialidad || null, p.estado ?? null],
  )
  return filas.map(aFranja)
}

// t es el técnico de la consulta exterior. Una visita puede cubrir uno de los servicios de una orden mixta.
export const tecnicoCompatible = (orden: string) => `EXISTS (
  SELECT 1 FROM detalle_orden dord
    JOIN detalle_cotizacion dc ON dc.id=dord.detalle_cotizacion_id
    JOIN servicio s ON s.id=dc.servicio_id
   WHERE dord.orden_id=${orden} AND ${sinTildes("coalesce(t.especialidad,'')")} ~
     CASE s.categoria
       WHEN 'Mantenimiento' THEN '(^mantenimiento$|computador|impresora|soporte tecnico|mantenimiento de equipos)'
       WHEN 'Redes' THEN '(redes|red ip|cableado)'
       WHEN 'Servidores' THEN 'servidor'
       WHEN 'Cámaras de seguridad' THEN '(camara|videovigilancia|cctv)'
       WHEN 'Alarmas' THEN 'alarma'
     END
)`

export const filtroLibres = z.object({
  ordenId: z.coerce.number().int().positive().optional(),
  fecha: fecha.optional().catch(undefined),
  tecnico: z.coerce.number().int().positive().optional().catch(undefined),
  especialidad: z.string().trim().max(100).optional().catch(undefined),
})

/** CA_51_02 · franjas libres para agendar (CA_30_02: ocupadas o bloqueadas no se ofrecen). */
export async function libres(p: z.infer<typeof filtroLibres>) {
  await asegurarHorarioBase(p.fecha ?? null, p.fecha ?? null, p.tecnico ?? null)
  const filas = await consultar<FilaFranja>(
    `SELECT d.id, d.tecnico_id, trim(t.nombres || ' ' || t.apellidos) AS tecnico, t.especialidad,
              d.fecha::text AS fecha, to_char(greatest(h.inicio,date_trunc('minute',localtimestamp)+interval '1 minute'),'HH24:MI') AS hora_inicio,
              to_char(h.fin,'HH24:MI') AS hora_fin, 'disponible' AS estado
         FROM v_intervalos_libres h JOIN disponibilidad d ON d.id=h.id JOIN tecnico t ON t.id=d.tecnico_id
        WHERE d.fecha=coalesce($1::date,current_date) AND t.estado='activo'
          AND ($4::int IS NULL OR ${tecnicoCompatible('$4')})
          AND h.fin > date_trunc('minute',localtimestamp)+interval '1 minute'
          AND ($2::int IS NULL OR t.id=$2) AND ($3::text IS NULL OR t.especialidad=$3)
        ORDER BY hora_inicio, tecnico`,
    [p.fecha ?? null, p.tecnico ?? null, p.especialidad || null, p.ordenId ?? null],
  )
  return filas.map(aFranja)
}

export const datosFranja = z.object({
  tecnicoId: z.coerce.number({ error: 'Selecciona un técnico' }).int().positive('Selecciona un técnico'),
  fecha,
  horaInicio: hora,
  horaFin: hora,
  repetirHasta: fecha.optional().nullable(),
  incluirSabados: z.boolean().default(false),
})

/** HU_28 · Registrar franja(s). Con `repetirHasta`, la misma franja en cada día hábil. */
export async function registrar(d: z.infer<typeof datosFranja>) {
  // CA_28_02 · la hora de fin después de la de inicio
  if (d.horaFin <= d.horaInicio) throw regla('HORAS_INVALIDAS', 'La hora de fin debe ser posterior a la hora de inicio.')
  return enTransaccion(async tx => {
    const tecnico = await unaFila<{ estado: string }>('SELECT estado FROM tecnico WHERE id = $1 FOR UPDATE', [d.tecnicoId], tx)
    if (!tecnico) throw noEncontrado('ese técnico')
    if (tecnico.estado !== 'activo') throw regla('TECNICO_INACTIVO', 'El técnico está inactivo.')

    const hasta = d.repetirHasta && d.repetirHasta > d.fecha ? d.repetirHasta : d.fecha
    const dias = await consultar<{ dia: string }>(
      `SELECT g::date::text AS dia FROM generate_series($1::date, $2::date, interval '1 day') g
        WHERE $1::date = $2::date OR extract(isodow FROM g) < CASE WHEN $3 THEN 7 ELSE 6 END LIMIT 121`,
      [d.fecha, hasta, d.incluirSabados], tx)
    if (dias.length > 120) throw regla('RANGO_EXTENSO', 'Registra como máximo 120 días de una vez.')

    let creadas = 0
    const cruzadas: string[] = []
    for (const { dia } of dias) {
      const valores = [d.tecnicoId, dia, d.horaInicio, d.horaFin]
      const cruces = await consultar<{ id: number; horario_base: boolean }>(
        `SELECT id, horario_base FROM disponibilidad
          WHERE tecnico_id=$1 AND fecha=$2 AND $3::time<hora_fin AND hora_inicio<$4::time
          ORDER BY id FOR UPDATE`, valores, tx)
      const [cruce] = cruces
      if (!cruce) {
        await consultar(
          `INSERT INTO disponibilidad (tecnico_id, fecha, hora_inicio, hora_fin)
           VALUES ($1, $2, $3, $4)`, valores, tx)
        creadas++
        continue
      }
      if (cruces.length === 1 && cruce.horario_base) {
        const ajustada = await unaFila(
          `UPDATE disponibilidad SET hora_inicio=$2, hora_fin=$3, horario_base=false
            WHERE id=$1 AND estado='disponible'
              AND NOT EXISTS (SELECT 1 FROM agendamiento WHERE disponibilidad_id=$1)
            RETURNING id`, [cruce.id,d.horaInicio,d.horaFin], tx)
        if (ajustada) { creadas++; continue }
      }
      cruzadas.push(dia)
    }
    if (!creadas) throw regla('FRANJA_CRUZADA', 'La franja se cruza con otra del mismo técnico en esa fecha.', { cruzadas })
    return { creadas, cruzadas }
  })
}

export const datosEstado = z.object({ estado: z.enum(['disponible', 'ocupada', 'bloqueada']), motivo: textoOpcional(255) })

/** HU_30 · Cambiar el estado de una franja (disponible, ocupada o bloqueada). */
export async function cambiarEstado(id: number, d: z.infer<typeof datosEstado>) {
  const franja = await unaFila<FilaFranja>(`${SELECT} WHERE d.id = $1`, [id])
  if (!franja) throw noEncontrado('esa franja')
  // Una franja con visita pendiente se libera reprogramando o cancelando la visita.
  if (franja.visita_id && d.estado !== 'ocupada') {
    throw regla('FRANJA_CON_VISITA',
      `La franja tiene agendada la visita de la orden ${franja.codigo_orden}. Reprográmala o cancélala desde la agenda.`)
  }
  if (d.estado === 'bloqueada' && !d.motivo) throw regla('MOTIVO_REQUERIDO', 'Indica el motivo del bloqueo (permiso, incapacidad…).')
  await consultar(`UPDATE disponibilidad SET estado = $2, motivo = $3 WHERE id = $1`, [
    id, d.estado, d.estado === 'disponible' ? null : d.motivo,
  ])
  return aFranja((await unaFila<FilaFranja>(`${SELECT} WHERE d.id = $1`, [id]))!)
}
