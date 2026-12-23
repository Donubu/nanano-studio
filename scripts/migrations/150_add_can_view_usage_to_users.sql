-- Migration 150: permiso por usuario para consultar el uso de toda la agencia
-- (piezas, tiempos y costos) desde Claude. Los administradores siempre pueden;
-- parte apagado para el resto y se activa en Administración → Usuarios.

ALTER TABLE users
  ADD COLUMN can_view_usage BOOLEAN NOT NULL DEFAULT 0 AFTER can_use_openrouter;
