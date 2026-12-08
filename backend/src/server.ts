import { config } from './config.js'
import { pool } from './db.js'
import { crearApp } from './app.js'
import { actualizarBase } from './migraciones.js'

try {
  await actualizarBase()
} catch (error) {
  console.error('No se pudo preparar la base de RvR.', error instanceof Error ? error.message : error)
  await pool.end()
  process.exit(1)
}
const servidor = crearApp().listen(config.puerto, () => {
  console.log(`API de RvR escuchando en http://localhost:${config.puerto}/api`)
})

/** Cierre ordenado: sin esto, al reiniciar quedan conexiones colgadas en la base. */
for (const senal of ['SIGINT', 'SIGTERM'] as const) {
  process.on(senal, () => {
    servidor.close(() => {
      void pool.end().then(() => process.exit(0))
    })
  })
}
