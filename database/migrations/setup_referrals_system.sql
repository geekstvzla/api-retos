-- ========================================================================
-- SISTEMA DE REFERIDOS POR EDICIÓN DE EVENTO
-- Base de Datos: retos (Local) / sofguarc_api-retos (Producción)
-- ========================================================================

-- 1. Configuración de referidos en cada edición de evento
ALTER TABLE `event_edition`
  ADD COLUMN `referrals_enabled` TINYINT(1) NOT NULL DEFAULT 0 AFTER `status_id`,
  ADD COLUMN `referral_reward_amount` DECIMAL(10,2) NOT NULL DEFAULT 0.00 AFTER `referrals_enabled`,
  ADD COLUMN `referral_max_discount` DECIMAL(10,2) NULL DEFAULT NULL AFTER `referral_reward_amount`;

-- 2. Registro de referidos acreditados por edición
CREATE TABLE IF NOT EXISTS `event_edition_referrals` (
  `event_edition_referral_id` INT NOT NULL AUTO_INCREMENT,
  `event_edition_id` INT NOT NULL,
  `referrer_geek_user_id` VARCHAR(64) NOT NULL,
  `referrer_user_id` INT NULL DEFAULT NULL,
  `referred_geek_user_id` VARCHAR(64) NOT NULL,
  `referred_enrolled_user_id` INT NOT NULL,
  `reward_amount` DECIMAL(10,2) NOT NULL DEFAULT 0.00,
  `status` ENUM('CONFIRMED', 'CANCELLED') NOT NULL DEFAULT 'CONFIRMED',
  `created_at` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`event_edition_referral_id`),
  UNIQUE KEY `uq_eer_edition_enrolled` (`event_edition_id`, `referred_enrolled_user_id`),
  UNIQUE KEY `uq_eer_edition_referred_user` (`event_edition_id`, `referred_geek_user_id`),
  KEY `idx_eer_referrer` (`event_edition_id`, `referrer_geek_user_id`),
  CONSTRAINT `fk_eer_edition` FOREIGN KEY (`event_edition_id`) REFERENCES `event_edition` (`event_edition_id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 3. Historial de canjes / descuentos aplicados (en inscripción inicial o cuotas pendientes)
CREATE TABLE IF NOT EXISTS `event_edition_referral_redemptions` (
  `redemption_id` INT NOT NULL AUTO_INCREMENT,
  `event_edition_id` INT NOT NULL,
  `geek_user_id` VARCHAR(64) NOT NULL,
  `event_edition_enrolled_user_id` INT NOT NULL,
  `installment_number` INT NOT NULL DEFAULT 1,
  `amount_applied` DECIMAL(10,2) NOT NULL DEFAULT 0.00,
  `redemption_type` ENUM('ENROLLMENT', 'INSTALLMENT') NOT NULL DEFAULT 'ENROLLMENT',
  `created_at` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`redemption_id`),
  KEY `idx_eerr_user_edition` (`event_edition_id`, `geek_user_id`),
  KEY `idx_eerr_enrolled` (`event_edition_enrolled_user_id`),
  CONSTRAINT `fk_eerr_edition` FOREIGN KEY (`event_edition_id`) REFERENCES `event_edition` (`event_edition_id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- Habilitar referidos en últimas ediciones: 15k Cerro El Peñón (Edición 21) y Caminata Canoabo (Edición 22) con $0.50 por referido
UPDATE `event_edition`
SET `referrals_enabled` = 1, `referral_reward_amount` = 0.50, `referral_max_discount` = NULL
WHERE `event_edition_id` IN (21, 22);
