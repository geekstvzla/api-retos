-- ========================================================================
-- TABLA DE PRE-REGISTRO TEMPORAL DE USUARIOS (VERIFICACIÓN PREVIA DE CORREO)
-- Base de Datos: retos (Local) / sofguarc_api-retos (Producción)
-- Permite verificar vía Mailtrap Webhook y código de activación antes de
-- crear el usuario definitivo en geekst.users / sofguarc_api-users.users
-- ========================================================================

CREATE TABLE IF NOT EXISTS `pending_user_registrations` (
  `id` INT NOT NULL AUTO_INCREMENT,
  `email` VARCHAR(255) NOT NULL,
  `username` VARCHAR(100) NOT NULL,
  `activation_code` VARCHAR(32) NOT NULL,
  `lang_id` VARCHAR(10) NOT NULL DEFAULT 'esp',
  `expires_at` DATETIME NOT NULL,
  `created_at` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  KEY `idx_pending_reg_email` (`email`),
  KEY `idx_pending_reg_username` (`username`),
  KEY `idx_pending_reg_expires` (`expires_at`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
