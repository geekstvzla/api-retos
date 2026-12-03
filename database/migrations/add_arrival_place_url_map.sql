-- ========================================================================
-- COLUMNA DE MAPA DE LUGAR DE LLEGADA EN event_edition
-- Base de Datos: retos (Local) / sofguarc_api-retos (Producción)
-- Soporta enlaces de Google Maps (embed, maps.app.goo.gl, google.com/maps,
-- iframe completo de Google Maps o coordenadas "lat,lng").
-- ========================================================================

ALTER TABLE `event_edition`
  ADD COLUMN `arrival_place_url_map` TEXT NULL DEFAULT NULL AFTER `arrival_place_name`;
