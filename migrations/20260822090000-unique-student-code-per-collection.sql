-- Migration: mã học sinh chỉ cần unique trong phạm vi 1 đợt thu
-- Created: 2026-08-22
-- Collation utf8mb4_unicode_ci là case-insensitive nên unique index
-- cũng chặn trùng mã khác hoa/thường (HS001 == hs001) trong cùng đợt thu.

-- UP
-- Xóa các bản ghi trùng mã (giữ bản tạo sớm nhất) trước khi tạo unique index
DELETE s1 FROM `students` s1
INNER JOIN `students` s2
  ON s1.collection_id = s2.collection_id
 AND UPPER(s1.student_code) = UPPER(s2.student_code)
 AND (s1.created_at > s2.created_at
      OR (s1.created_at = s2.created_at AND s1.id > s2.id));

ALTER TABLE `students` DROP INDEX `idx_students_collection_code`;
CREATE UNIQUE INDEX `uk_students_collection_code` ON `students` (`collection_id`, `student_code`);

-- DOWN
ALTER TABLE `students` DROP INDEX `uk_students_collection_code`;
CREATE INDEX `idx_students_collection_code` ON `students` (`collection_id`, `student_code`);
