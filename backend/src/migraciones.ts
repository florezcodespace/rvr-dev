import { readdir, readFile } from 'node:fs/promises'
import { enTransaccion } from './db.js'

/** Actualiza una instalación de RvR sin volver a cargar el esquema ni los datos de ejemplo. */
export async function actualizarBase() {
  const carpeta = new URL('../db/migraciones/', import.meta.url)
  const archivos = (await readdir(carpeta)).filter(nombre => nombre.endsWith('.sql')).sort()
  await enTransaccion(async tx => {
    // Dos instancias de la API pueden arrancar al mismo tiempo sobre la misma base.
    await tx.query("SELECT pg_advisory_xact_lock(hashtext('rvr.migraciones'))")
    await tx.query('CREATE TABLE IF NOT EXISTS rvr_migraciones (archivo text PRIMARY KEY, aplicada_en timestamptz NOT NULL DEFAULT now())')
    const { rows } = await tx.query<{ archivo: string }>('SELECT archivo FROM rvr_migraciones')
    const aplicadas = new Set(rows.map(fila => fila.archivo))
    for (const archivo of archivos) {
      if (aplicadas.has(archivo)) continue
      try {
        const sql = await readFile(new URL(archivo, carpeta), 'utf8')
        await tx.query(sql)
        await tx.query('INSERT INTO rvr_migraciones (archivo) VALUES ($1)', [archivo])
      } catch (error) {
        throw new Error(`Falló la actualización ${archivo}: ${error instanceof Error ? error.message : error}`)
      }
    }
  })
}
