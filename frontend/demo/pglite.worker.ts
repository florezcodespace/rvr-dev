/**
 * Base de demostración en un Web Worker compartido por todas las pestañas
 * (PGliteWorker elige una pestaña líder y las demás le envían sus consultas):
 * así dos pestañas abiertas ven y guardan exactamente los mismos datos.
 */
import { PGlite } from '@electric-sql/pglite'
import { worker } from '@electric-sql/pglite/worker'
import esquema from '../../backend/db/01-esquema.sql?raw'
import catalogos from '../../backend/db/02-catalogos.sql?raw'
import migrarEmpresa from '../../backend/db/migraciones/2026-11-23-cuenta-empresarial.sql?raw'
import horariosBase from '../../backend/db/migraciones/2026-12-07-horario-base-tecnicos.sql?raw'
import plazosGarantia from '../../backend/db/migraciones/2026-12-05-garantias-catalogo.sql?raw'
import insumos from '../../backend/db/migraciones/2026-12-02-insumos-por-servicio.sql?raw'
import anticipos from '../../backend/db/migraciones/2026-12-02-anticipo-cotizacion.sql?raw'
import intervalos from '../../backend/db/migraciones/2026-11-30-intervalos-agenda.sql?raw'
import revisiones from '../../backend/db/migraciones/2026-11-30-revision-cotizacion.sql?raw'
import demo from '../../backend/db/99-datos-demo.sql?raw'

interface Meta {
  zona: string
  nombre: string
  reiniciar: boolean
}

function borrar(nombre: string) {
  return new Promise<void>((resolver) => {
    const r = indexedDB.deleteDatabase(`/pglite/${nombre}`)
    r.onsuccess = r.onerror = r.onblocked = () => resolver()
  })
}

async function abrir(dataDir: string | undefined, zona: string) {
  // Una operación confirmada debe seguir disponible si el cliente recarga o cambia de cuenta.
  const db = await PGlite.create(dataDir)
  await db.exec(`SET TimeZone = '${zona.replace(/'/g, '')}'`)
  const { rows } = await db.query<{ lista: boolean }>(`SELECT to_regclass('public.usuario') IS NOT NULL AS lista`)
  if (!rows[0]?.lista) {
    const t = performance.now()
    await db.exec(esquema)
    await db.exec(catalogos)
    await db.exec(demo)
    console.info(`[demo] base de demostración creada en ${Math.round(performance.now() - t)} ms`)
  } else {
    const { rows: columnas } = await db.query(
      "SELECT 1 FROM information_schema.columns WHERE table_schema = 'public' AND table_name = 'cotizacion' AND column_name = 'titular_nombre'",
    )
    if (!columnas.length) await db.exec(migrarEmpresa)
  }
  await db.exec(revisiones)
  await db.exec(intervalos)
  await db.exec(anticipos)
  await db.exec(insumos)
  await db.exec(horariosBase)
  await db.exec(plazosGarantia)
  return db
}

// Error inofensivo del sistema de archivos de PGlite al guardar una base nueva.
for (const evento of ['error', 'unhandledrejection'] as const) {
  self.addEventListener(evento, (e) => {
    const causa = (e as ErrorEvent).error ?? (e as PromiseRejectionEvent).reason
    if ((causa as { name?: string } | undefined)?.name === 'ErrnoError') e.preventDefault()
  })
}

worker({
  async init(opciones) {
    const meta = opciones.meta as Meta
    if (meta.reiniciar) await borrar(meta.nombre)
    try {
      return await abrir(`idb://${meta.nombre}`, meta.zona)
    } catch (error) {
      // Navegación privada o IndexedDB bloqueado: la base vive solo en memoria.
      console.warn('[demo] sin IndexedDB, la base de demostración vive en memoria', error)
      return abrir(undefined, meta.zona)
    }
  },
})
