-- Migration: init (cấu trúc cơ sở dữ liệu VietQR School Pay cơ bản)
-- Created: 2026-08-21

-- UP
-- ============================================================
-- Bảng: collections - các đợt thu học phí / quỹ lớp
-- ============================================================
CREATE TABLE IF NOT EXISTS `collections` (
  `id` VARCHAR(64) NOT NULL,
  `name` VARCHAR(255) NOT NULL,
  `code` VARCHAR(64) NOT NULL,
  `start_date` DATE NOT NULL,
  `end_date` DATE NOT NULL,
  `status` ENUM('active','closed') NOT NULL DEFAULT 'active',
  `bank_code` VARCHAR(64) NOT NULL,
  `bank_name` VARCHAR(255) NOT NULL,
  `bank_bin` VARCHAR(16) NULL,
  `bank_account` VARCHAR(64) NOT NULL,
  `account_name` VARCHAR(255) NOT NULL,
  `public_token` VARCHAR(16) NOT NULL,
  `description` TEXT NULL,
  `created_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  UNIQUE INDEX `uk_collections_code` (`code` ASC),
  UNIQUE INDEX `uk_collections_public_token` (`public_token` ASC)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ============================================================
-- Bảng: students - danh sách học sinh theo đợt thu
-- ============================================================
CREATE TABLE IF NOT EXISTS `students` (
  `id` VARCHAR(64) NOT NULL,
  `collection_id` VARCHAR(64) NOT NULL,
  `student_name` VARCHAR(255) NOT NULL,
  `student_code` VARCHAR(64) NOT NULL,
  `payment_code` VARCHAR(64) NOT NULL,
  `amount` DECIMAL(18,0) NOT NULL DEFAULT 0,
  `payment_content` VARCHAR(128) NOT NULL,
  `vietqr_link` VARCHAR(1024) NOT NULL,
  `is_paid` TINYINT(1) NOT NULL DEFAULT 0,
  `paid_at` DATETIME NULL,
  `created_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `reconciliation_status` ENUM('DA_NOP_DU','NOP_THIEU','CHUA_NOP','NOP_THUA') NULL DEFAULT 'CHUA_NOP',
  `paid_amount` DECIMAL(18,0) NULL DEFAULT 0,
  `missing_amount` DECIMAL(18,0) NULL DEFAULT 0,
  `overpaid_amount` DECIMAL(18,0) NULL DEFAULT 0,
  PRIMARY KEY (`id`),
  INDEX `idx_students_collection` (`collection_id` ASC),
  INDEX `idx_students_code` (`student_code` ASC),
  INDEX `idx_students_collection_code` (`collection_id` ASC, `student_code` ASC),
  CONSTRAINT `fk_students_collection`
    FOREIGN KEY (`collection_id`)
    REFERENCES `collections` (`id`)
    ON DELETE CASCADE
    ON UPDATE NO ACTION
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ============================================================
-- Bảng: reconciliations - các phiên đối soát sao kê ngân hàng
-- ============================================================
CREATE TABLE IF NOT EXISTS `reconciliations` (
  `id` VARCHAR(64) NOT NULL,
  `collection_id` VARCHAR(64) NOT NULL,
  `file_name` VARCHAR(255) NOT NULL,
  `method` ENUM('paste','file') NULL DEFAULT 'file',
  `uploaded_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `total_transactions` INT NOT NULL DEFAULT 0,
  `matched_transactions_count` INT NOT NULL DEFAULT 0,
  `unmatched_transactions_count` INT NOT NULL DEFAULT 0,
  `suspicious_transactions_count` INT NOT NULL DEFAULT 0,
  `total_expected` DECIMAL(18,0) NOT NULL DEFAULT 0,
  `total_collected` DECIMAL(18,0) NOT NULL DEFAULT 0,
  `total_missing` DECIMAL(18,0) NOT NULL DEFAULT 0,
  `total_students` INT NOT NULL DEFAULT 0,
  `paid_full_count` INT NOT NULL DEFAULT 0,
  `underpaid_count` INT NOT NULL DEFAULT 0,
  `unpaid_count` INT NOT NULL DEFAULT 0,
  `overpaid_count` INT NOT NULL DEFAULT 0,
  `status` ENUM('completed') NOT NULL DEFAULT 'completed',
  `pasted_lines_count` INT NULL,
  `unidentified_lines` JSON NULL,
  `raw_text` TEXT NULL,
  `items` JSON NULL,
  `unmatched_transactions` JSON NULL,
  `suspicious_transactions` JSON NULL,
  PRIMARY KEY (`id`),
  INDEX `idx_rec_collection` (`collection_id` ASC),
  INDEX `idx_rec_uploaded_at` (`uploaded_at` DESC),
  CONSTRAINT `fk_rec_collection`
    FOREIGN KEY (`collection_id`)
    REFERENCES `collections` (`id`)
    ON DELETE CASCADE
    ON UPDATE NO ACTION
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ============================================================
-- Bảng: bank_transactions - giao dịch ngân hàng đã parse
-- ============================================================
CREATE TABLE IF NOT EXISTS `bank_transactions` (
  `id` VARCHAR(64) NOT NULL,
  `reconciliation_id` VARCHAR(64) NULL,
  `collection_id` VARCHAR(64) NOT NULL,
  `transaction_date` DATE NOT NULL,
  `description` TEXT NOT NULL,
  `amount` DECIMAL(18,0) NOT NULL DEFAULT 0,
  `sender_name` VARCHAR(255) NULL,
  `raw_data` JSON NULL,
  `created_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `matched_student_id` VARCHAR(64) NULL,
  `matched_student_name` VARCHAR(255) NULL,
  `matched_student_code` VARCHAR(64) NULL,
  `is_manual_match` TINYINT(1) NOT NULL DEFAULT 0,
  `is_suspicious` TINYINT(1) NOT NULL DEFAULT 0,
  `suspicious_reason` VARCHAR(1024) NULL,
  PRIMARY KEY (`id`),
  INDEX `idx_tx_rec` (`reconciliation_id` ASC),
  INDEX `idx_tx_collection` (`collection_id` ASC),
  INDEX `idx_tx_date` (`transaction_date` DESC),
  CONSTRAINT `fk_tx_rec`
    FOREIGN KEY (`reconciliation_id`)
    REFERENCES `reconciliations` (`id`)
    ON DELETE CASCADE
    ON UPDATE NO ACTION,
  CONSTRAINT `fk_tx_collection`
    FOREIGN KEY (`collection_id`)
    REFERENCES `collections` (`id`)
    ON DELETE CASCADE
    ON UPDATE NO ACTION
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ============================================================
-- Bảng: payment_matches - mapping học sinh <-> giao dịch
-- ============================================================
CREATE TABLE IF NOT EXISTS `payment_matches` (
  `id` VARCHAR(64) NOT NULL,
  `reconciliation_id` VARCHAR(64) NOT NULL,
  `student_id` VARCHAR(64) NOT NULL,
  `transaction_id` VARCHAR(64) NOT NULL,
  `matched_amount` DECIMAL(18,0) NOT NULL DEFAULT 0,
  `match_type` ENUM('exact','partial','overpaid','manual') NOT NULL DEFAULT 'exact',
  `created_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  INDEX `idx_pm_rec` (`reconciliation_id` ASC),
  INDEX `idx_pm_student` (`student_id` ASC),
  INDEX `idx_pm_tx` (`transaction_id` ASC),
  CONSTRAINT `fk_pm_rec`
    FOREIGN KEY (`reconciliation_id`)
    REFERENCES `reconciliations` (`id`)
    ON DELETE CASCADE
    ON UPDATE NO ACTION
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- DOWN
DROP TABLE IF EXISTS `payment_matches`;
DROP TABLE IF EXISTS `bank_transactions`;
DROP TABLE IF EXISTS `reconciliations`;
DROP TABLE IF EXISTS `students`;
DROP TABLE IF EXISTS `collections`;
