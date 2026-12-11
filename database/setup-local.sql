-- ---------------------------------------------------------------------------
-- Smart Medicine Locator - LOCAL DEVELOPMENT database bootstrap
--
-- Run once as a MySQL administrator (e.g. root):
--   mysql -u root -p -e "source database/setup-local.sql"
--
-- Creates:
--   * smart_medicine_locator       - development database
--   * smart_medicine_locator_test  - database used by automated tests
--   * sml_app                      - least-privilege application user
--
-- The password below is a DEVELOPMENT-ONLY value that matches
-- backend/.env.example. Never reuse it on a shared or production server.
-- ---------------------------------------------------------------------------

CREATE DATABASE IF NOT EXISTS smart_medicine_locator
  CHARACTER SET utf8mb4 COLLATE utf8mb4_0900_ai_ci;

CREATE DATABASE IF NOT EXISTS smart_medicine_locator_test
  CHARACTER SET utf8mb4 COLLATE utf8mb4_0900_ai_ci;

CREATE USER IF NOT EXISTS 'sml_app'@'localhost' IDENTIFIED BY 'sml_dev_password_change_me';

GRANT ALL PRIVILEGES ON `smart_medicine_locator`.*      TO 'sml_app'@'localhost';
GRANT ALL PRIVILEGES ON `smart_medicine_locator_test`.* TO 'sml_app'@'localhost';
-- `prisma migrate dev` creates a temporary shadow database whose name starts
-- with prisma_migrate_shadow_db_ ; allow the app user to create/drop only those.
GRANT ALL PRIVILEGES ON `prisma\_migrate\_shadow\_db%`.* TO 'sml_app'@'localhost';

FLUSH PRIVILEGES;

SELECT 'Smart Medicine Locator databases and user are ready.' AS status;
