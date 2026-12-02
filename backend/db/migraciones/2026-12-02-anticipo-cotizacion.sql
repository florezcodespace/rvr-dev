ALTER TABLE comprobante_pago ALTER COLUMN venta_id DROP NOT NULL;
ALTER TABLE comprobante_pago ADD COLUMN IF NOT EXISTS cotizacion_id int REFERENCES cotizacion(id);
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname='ck_comprobante_origen' AND conrelid='comprobante_pago'::regclass) THEN
    ALTER TABLE comprobante_pago ADD CONSTRAINT ck_comprobante_origen CHECK (venta_id IS NOT NULL OR cotizacion_id IS NOT NULL);
  END IF;
END $$;
CREATE UNIQUE INDEX IF NOT EXISTS uq_anticipo_cotizacion ON comprobante_pago(cotizacion_id)
  WHERE cotizacion_id IS NOT NULL AND estado IN ('pendiente','aprobado');
