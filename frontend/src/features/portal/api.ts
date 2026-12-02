import type { RevisionOferta } from '@shared/components/pago/OfertaEmitida'
import { cargarCatalogo } from '@shared/lib/catalogo'
import { api } from '@shared/lib/api'
import type { EstadoCotizacion, EstadoItem, EstadoOrden, EstadoPago, EstadoVisita } from '@shared/domain/estados'
import type { Cuenta } from '@features/auth'
import type { EstadoRevision } from '@shared/domain/estados'
import type { GarantiaDetalle } from '@shared/domain/garantias'

export type { ServicioCatalogo } from '@shared/lib/catalogo'

export interface Perfil {
  modalidad: 'personal' | 'empresarial'
  razonSocial: string
  nitEmpresa: string
  id: number
  tipoDocumento: string
  documento: string
  nombres: string
  apellidos: string
  telefono: string
  direccion: string
  correo: string
  fechaRegistro: string
  estado: string
}

export interface Resumen {
  por_decidir: number
  en_valoracion: number
  ordenes_activas: number
  ordenes_finalizadas: number
  saldo: number
  proximaVisita: { fecha: string; tecnico: string; codigo: string; ordenId: number } | null
}

export interface MiCotizacion {
  id: number
  numero: string
  fecha: string
  estado: EstadoCotizacion
  montoTotal: number | null
  items: number
  resumen: string
  recotizacion: boolean
}

export interface MiCotizacionDetalle {
  anticipoReportado: { estado: string; motivo: string | null } | null
  cliente: { nombre: string; tipoDocumento: string; documento: string }
  id: number
  numero: string
  fecha: string
  estado: EstadoCotizacion
  montoTotal: number | null
  origen: string
  descripcion: string
  direccion: string
  fechaEnvio: string | null
  revisiones: RevisionOferta[]
  fechaRespuesta: string | null
  motivoRechazo: string
  orden: { id: number; codigo: string } | null
  ordenOrigen: { id: number; codigo: string } | null
  detalle: { id: number; tipo: 'servicio' | 'repuesto'; nombre: string; categoria: string; descripcion: string; cantidad: number; precioUnitario: number | null; subtotal: number | null }[]
}

export interface MiOrden {
  id: number
  codigo: string
  estado: EstadoOrden
  fecha: string
  servicios: string
  fechaVisita: string | null
  saldo: number | null
  anticipoFaltante: number
  enRevision: number
}

export interface MiOrdenDetalle {
  id: number
  codigo: string
  estado: EstadoOrden
  fechaCreacion: string
  items: { id: number; tipo: string; nombre: string; cantidad: number; subtotal: number; estado: EstadoItem }[]
  visitas: { id: number; tecnico: string; fechaProgramada: string; estado: EstadoVisita; inicio: string | null; fin: string | null }[]
  venta: { id: number; montoTotal: number; montoAnticipo: number; abonado: number; saldo: number; estadoPago: EstadoPago } | null
  abonos: { id: number; monto: number; tipo: string; metodo: string; fecha: string }[]
  solucion: string | null
  diagnostico: string | null
  historial: { fecha: string; estado: EstadoOrden; descripcion: string }[]
  cotizaciones: { id: number; numero: string; estado: EstadoCotizacion; montoTotal: number; recotizacion: boolean }[]
  /** [Feedback 12] */
  comprobantes: { id: number; monto: number; metodo: string; referencia: string; detalle: { etiqueta: string; valor: string }[]; estado: EstadoRevision; motivoRechazo: string; fecha: string }[]
  /** [Feedback 13] */
  garantia: GarantiaDetalle | null
}

/** Archivo leído en el navegador como data URL. */
export interface ArchivoAdjunto {
  nombre: string
  tipo: string
  datos: string
}

export const portalService = {
  catalogo: cargarCatalogo,
  resumen: () => api.get<Resumen>('/portal/resumen'),
  perfil: () => api.get<Perfil>('/portal/perfil'),
  actualizarPerfil: (d: { modalidad?: Perfil['modalidad']; razonSocial?: string; nitEmpresa?: string; nombres: string; apellidos: string; telefono: string; direccion: string; correo: string }) =>
    api.put<{ perfil: Perfil; cuenta: Cuenta }>('/portal/perfil', d),
  solicitar: (d: { items: { servicioId: number; cantidad: number; comentario?: string }[]; descripcion: string; direccion: string }) =>
    api.post<{ id: number; numero: string; mensaje: string }>('/portal/solicitudes', d),
  cotizaciones: () => api.get<MiCotizacion[]>('/portal/cotizaciones'),
  cotizacion: (id: number) => api.get<MiCotizacionDetalle>(`/portal/cotizaciones/${id}`),
  enviarComprobante: (id: number, d: { monto: number; metodoPago: string; referencia: string | null; detalle: Record<string, string | number> | null; archivo: ArchivoAdjunto }, origen: 'orden' | 'cotizacion' = 'orden') =>
    api.post<{ id: number; mensaje: string }>(origen === 'orden' ? `/portal/ordenes/${id}/comprobantes` : `/portal/cotizaciones/${id}/anticipo`, d),
  reclamarGarantia: (ordenId: number, descripcion: string) =>
    api.post<{ id: number; mensaje: string }>(`/portal/ordenes/${ordenId}/garantia`, { descripcion }),
  decidir: (id: number, decision: 'aprobada' | 'rechazada', motivo: string | null, revision?: number, aceptaCondiciones?: boolean) =>
    api.post<{ mensaje: string }>(`/portal/cotizaciones/${id}/decision`, { decision, motivo, revision, aceptaCondiciones }),
  ordenes: () => api.get<MiOrden[]>('/portal/ordenes'),
  orden: (id: number) => api.get<MiOrdenDetalle>(`/portal/ordenes/${id}`),
}
