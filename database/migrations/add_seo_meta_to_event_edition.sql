-- ========================================================================
-- COLUMNAS SEO Y OPEN GRAPH POR EDICIÓN DE EVENTO
-- Base de Datos: retos (Local) / sofguarc_api-retos (Producción)
-- Si meta_title o meta_description se dejan en NULL, api-retos genera
-- automáticamente un título y descripción optimizados a partir de los
-- datos del evento (título, edición, distancias, fecha y lugar de salida).
-- ========================================================================

ALTER TABLE `event_edition`
  ADD COLUMN `meta_title` VARCHAR(160) NULL DEFAULT NULL AFTER `description`,
  ADD COLUMN `meta_description` VARCHAR(320) NULL DEFAULT NULL AFTER `meta_title`;

-- Ejemplo opcional para personalizar un evento específico:
-- UPDATE `event_edition`
-- SET
--   `meta_title` = 'Caminata 25K San José (Edición N° 20) | Sumando Kilómetros',
--   `meta_description` = 'Participa en la Caminata Ecológica, Deportiva y Turística San José (25 Km) desde Bejuma hasta Canoabo. ¡Inscríbete hoy en Sumando Kilómetros!'
-- WHERE `event_edition_id` = 22;
