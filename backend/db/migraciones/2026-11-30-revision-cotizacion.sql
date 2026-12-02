CREATE TABLE IF NOT EXISTS cotizacion_revision (
  cotizacion_id int NOT NULL REFERENCES cotizacion(id),
  numero int NOT NULL,
  emitida timestamptz NOT NULL DEFAULT now(),
  vence date NOT NULL,
  condiciones text NOT NULL,
  documento jsonb NOT NULL,
  decision varchar(12),
  actor varchar(20),
  usuario_id int REFERENCES usuario(id),
  decidida timestamptz,
  PRIMARY KEY (cotizacion_id, numero)
);
