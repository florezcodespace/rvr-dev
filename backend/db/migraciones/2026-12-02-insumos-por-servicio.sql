ALTER TABLE detalle_cotizacion ADD COLUMN IF NOT EXISTS servicio_padre_id int REFERENCES servicio(id);
