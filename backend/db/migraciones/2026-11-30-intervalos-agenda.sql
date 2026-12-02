ALTER TABLE agendamiento ADD COLUMN IF NOT EXISTS fin_programado timestamp CHECK (fin_programado > fecha_programada);
CREATE OR REPLACE VIEW v_intervalos_libres AS
SELECT d.id, d.tecnico_id, lower(hueco) AS inicio, upper(hueco) AS fin
FROM disponibilidad d
CROSS JOIN LATERAL unnest(
  tsmultirange(tsrange(d.fecha + d.hora_inicio, d.fecha + d.hora_fin, '[)'))
  - coalesce((SELECT range_agg(tsrange(a.fecha_programada, coalesce(a.fin_programado, origen.fecha + origen.hora_fin, a.fecha_programada + interval '1 minute'), '[)'))
              FROM agendamiento a LEFT JOIN disponibilidad origen ON origen.id = a.disponibilidad_id
              WHERE a.tecnico_id = d.tecnico_id AND a.fecha_programada::date = d.fecha
                AND a.estado IN ('pendiente','cumplida')), '{}'::tsmultirange)
) AS hueco
WHERE d.estado = 'disponible' OR (d.estado = 'ocupada' AND EXISTS (
  SELECT 1 FROM agendamiento a WHERE a.disponibilidad_id=d.id AND a.estado IN ('pendiente','cumplida')
));
