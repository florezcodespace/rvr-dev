CREATE TABLE IF NOT EXISTS migracion_catalogo (nombre text PRIMARY KEY);
WITH primera_aplicacion AS (
  INSERT INTO migracion_catalogo VALUES ('2026-12-05-garantias') ON CONFLICT DO NOTHING RETURNING nombre
), plazos(id,nombre,anterior,nuevo) AS (VALUES
  (2,'Mantenimiento correctivo de computador',60,90),
  (4,'Formateo e instalación de sistema operativo',15,30),
  (5,'Instalación y configuración de servidor',90,120)
)
UPDATE servicio s SET dias_garantia=p.nuevo FROM plazos p, primera_aplicacion
 WHERE s.id=p.id AND s.nombre=p.nombre AND s.dias_garantia=p.anterior;
