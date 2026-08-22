-- Migration: bảng admin_users — whitelist email được vào trang quản trị (đăng nhập Google)
-- Created: 2026-08-22
-- Email so sánh theo collation utf8mb4_unicode_ci (case-insensitive).
-- Thêm / khóa email bằng lệnh: npm run admin:add -- email@gmail.com / npm run admin:remove -- email@gmail.com

-- UP
CREATE TABLE `admin_users` (
  `id` INT UNSIGNED NOT NULL AUTO_INCREMENT,
  `email` VARCHAR(255) NOT NULL,
  `display_name` VARCHAR(255) NULL,
  `avatar_url` VARCHAR(512) NULL,
  `is_active` TINYINT(1) NOT NULL DEFAULT 1,
  `last_login_at` DATETIME NULL,
  `created_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `updated_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  UNIQUE KEY `uk_admin_users_email` (`email`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- DOWN
DROP TABLE IF EXISTS `admin_users`;
