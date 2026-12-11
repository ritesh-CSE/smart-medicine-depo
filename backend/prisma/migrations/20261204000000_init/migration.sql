-- CreateTable
CREATE TABLE `users` (
    `id` INTEGER NOT NULL AUTO_INCREMENT,
    `name` VARCHAR(120) NOT NULL,
    `email` VARCHAR(191) NOT NULL,
    `password_hash` VARCHAR(255) NOT NULL,
    `phone` VARCHAR(20) NULL,
    `role` ENUM('USER', 'PHARMACY_OWNER', 'HOSPITAL_OPERATOR', 'BLOOD_BANK_OPERATOR', 'ADMIN') NOT NULL DEFAULT 'USER',
    `is_active` BOOLEAN NOT NULL DEFAULT true,
    `last_login_at` DATETIME(3) NULL,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updated_at` DATETIME(3) NOT NULL,

    UNIQUE INDEX `users_email_key`(`email`),
    INDEX `users_role_idx`(`role`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `pharmacies` (
    `id` INTEGER NOT NULL AUTO_INCREMENT,
    `owner_id` INTEGER NOT NULL,
    `name` VARCHAR(160) NOT NULL,
    `license_number` VARCHAR(64) NOT NULL,
    `address` VARCHAR(255) NOT NULL,
    `city` VARCHAR(80) NOT NULL,
    `state` VARCHAR(80) NOT NULL,
    `pincode` VARCHAR(12) NOT NULL,
    `latitude` DOUBLE NOT NULL,
    `longitude` DOUBLE NOT NULL,
    `phone` VARCHAR(20) NOT NULL,
    `email` VARCHAR(191) NULL,
    `opening_hours` VARCHAR(120) NULL,
    `is_24x7` BOOLEAN NOT NULL DEFAULT false,
    `location_verified` BOOLEAN NOT NULL DEFAULT false,
    `status` ENUM('PENDING', 'APPROVED', 'REJECTED', 'SUSPENDED') NOT NULL DEFAULT 'PENDING',
    `rejection_reason` VARCHAR(255) NULL,
    `reviewed_by_id` INTEGER NULL,
    `reviewed_at` DATETIME(3) NULL,
    `is_demo` BOOLEAN NOT NULL DEFAULT false,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updated_at` DATETIME(3) NOT NULL,

    UNIQUE INDEX `pharmacies_license_number_key`(`license_number`),
    INDEX `pharmacies_status_idx`(`status`),
    INDEX `pharmacies_owner_id_idx`(`owner_id`),
    INDEX `pharmacies_city_idx`(`city`),
    INDEX `pharmacies_latitude_longitude_idx`(`latitude`, `longitude`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `hospitals` (
    `id` INTEGER NOT NULL AUTO_INCREMENT,
    `operator_id` INTEGER NOT NULL,
    `name` VARCHAR(160) NOT NULL,
    `registration_number` VARCHAR(64) NOT NULL,
    `address` VARCHAR(255) NOT NULL,
    `city` VARCHAR(80) NOT NULL,
    `state` VARCHAR(80) NOT NULL,
    `pincode` VARCHAR(12) NOT NULL,
    `latitude` DOUBLE NOT NULL,
    `longitude` DOUBLE NOT NULL,
    `phone` VARCHAR(20) NOT NULL,
    `emergency_phone` VARCHAR(20) NULL,
    `email` VARCHAR(191) NULL,
    `has_emergency_dept` BOOLEAN NOT NULL DEFAULT true,
    `location_verified` BOOLEAN NOT NULL DEFAULT false,
    `status` ENUM('PENDING', 'APPROVED', 'REJECTED', 'SUSPENDED') NOT NULL DEFAULT 'PENDING',
    `rejection_reason` VARCHAR(255) NULL,
    `reviewed_by_id` INTEGER NULL,
    `reviewed_at` DATETIME(3) NULL,
    `is_demo` BOOLEAN NOT NULL DEFAULT false,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updated_at` DATETIME(3) NOT NULL,

    UNIQUE INDEX `hospitals_registration_number_key`(`registration_number`),
    INDEX `hospitals_status_idx`(`status`),
    INDEX `hospitals_operator_id_idx`(`operator_id`),
    INDEX `hospitals_city_idx`(`city`),
    INDEX `hospitals_latitude_longitude_idx`(`latitude`, `longitude`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `blood_banks` (
    `id` INTEGER NOT NULL AUTO_INCREMENT,
    `operator_id` INTEGER NOT NULL,
    `hospital_id` INTEGER NULL,
    `name` VARCHAR(160) NOT NULL,
    `license_number` VARCHAR(64) NOT NULL,
    `address` VARCHAR(255) NOT NULL,
    `city` VARCHAR(80) NOT NULL,
    `state` VARCHAR(80) NOT NULL,
    `pincode` VARCHAR(12) NOT NULL,
    `latitude` DOUBLE NOT NULL,
    `longitude` DOUBLE NOT NULL,
    `phone` VARCHAR(20) NOT NULL,
    `email` VARCHAR(191) NULL,
    `is_24x7` BOOLEAN NOT NULL DEFAULT false,
    `location_verified` BOOLEAN NOT NULL DEFAULT false,
    `status` ENUM('PENDING', 'APPROVED', 'REJECTED', 'SUSPENDED') NOT NULL DEFAULT 'PENDING',
    `rejection_reason` VARCHAR(255) NULL,
    `reviewed_by_id` INTEGER NULL,
    `reviewed_at` DATETIME(3) NULL,
    `is_demo` BOOLEAN NOT NULL DEFAULT false,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updated_at` DATETIME(3) NOT NULL,

    UNIQUE INDEX `blood_banks_license_number_key`(`license_number`),
    INDEX `blood_banks_status_idx`(`status`),
    INDEX `blood_banks_operator_id_idx`(`operator_id`),
    INDEX `blood_banks_city_idx`(`city`),
    INDEX `blood_banks_latitude_longitude_idx`(`latitude`, `longitude`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `medicine_categories` (
    `id` INTEGER NOT NULL AUTO_INCREMENT,
    `name` VARCHAR(80) NOT NULL,
    `description` VARCHAR(255) NULL,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updated_at` DATETIME(3) NOT NULL,

    UNIQUE INDEX `medicine_categories_name_key`(`name`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `medicines` (
    `id` INTEGER NOT NULL AUTO_INCREMENT,
    `name` VARCHAR(160) NOT NULL,
    `generic_name` VARCHAR(160) NOT NULL,
    `brand_name` VARCHAR(120) NOT NULL,
    `category_id` INTEGER NOT NULL,
    `dosage_form` ENUM('TABLET', 'CAPSULE', 'SYRUP', 'SUSPENSION', 'INJECTION', 'INHALER', 'CREAM', 'DROPS', 'POWDER', 'SPRAY', 'OTHER') NOT NULL,
    `strength` VARCHAR(60) NOT NULL,
    `manufacturer` VARCHAR(120) NOT NULL,
    `requires_prescription` BOOLEAN NOT NULL DEFAULT true,
    `description` TEXT NULL,
    `is_rare` BOOLEAN NOT NULL DEFAULT false,
    `is_active` BOOLEAN NOT NULL DEFAULT true,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updated_at` DATETIME(3) NOT NULL,

    INDEX `medicines_name_idx`(`name`),
    INDEX `medicines_generic_name_idx`(`generic_name`),
    INDEX `medicines_brand_name_idx`(`brand_name`),
    INDEX `medicines_category_id_idx`(`category_id`),
    INDEX `medicines_is_rare_idx`(`is_rare`),
    UNIQUE INDEX `medicines_brand_name_strength_dosage_form_key`(`brand_name`, `strength`, `dosage_form`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `pharmacy_inventory` (
    `id` INTEGER NOT NULL AUTO_INCREMENT,
    `pharmacy_id` INTEGER NOT NULL,
    `medicine_id` INTEGER NOT NULL,
    `quantity` INTEGER NOT NULL DEFAULT 0,
    `price` DECIMAL(10, 2) NOT NULL,
    `batch_number` VARCHAR(40) NULL,
    `expiry_date` DATE NULL,
    `is_available` BOOLEAN NOT NULL DEFAULT true,
    `low_stock_threshold` INTEGER NOT NULL DEFAULT 10,
    `last_verified_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updated_by_id` INTEGER NULL,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updated_at` DATETIME(3) NOT NULL,

    INDEX `pharmacy_inventory_medicine_id_is_available_idx`(`medicine_id`, `is_available`),
    INDEX `pharmacy_inventory_last_verified_at_idx`(`last_verified_at`),
    UNIQUE INDEX `pharmacy_inventory_pharmacy_id_medicine_id_key`(`pharmacy_id`, `medicine_id`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `inventory_history` (
    `id` INTEGER NOT NULL AUTO_INCREMENT,
    `inventory_id` INTEGER NULL,
    `pharmacy_id` INTEGER NOT NULL,
    `medicine_id` INTEGER NOT NULL,
    `change_type` ENUM('CREATED', 'RESTOCK', 'QUANTITY_ADJUSTMENT', 'PRICE_CHANGE', 'BATCH_UPDATE', 'MARKED_UNAVAILABLE', 'MARKED_AVAILABLE', 'VERIFIED') NOT NULL,
    `previous_quantity` INTEGER NULL,
    `new_quantity` INTEGER NOT NULL,
    `previous_price` DECIMAL(10, 2) NULL,
    `new_price` DECIMAL(10, 2) NULL,
    `note` VARCHAR(255) NULL,
    `changed_by_id` INTEGER NULL,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    INDEX `inventory_history_inventory_id_created_at_idx`(`inventory_id`, `created_at`),
    INDEX `inventory_history_pharmacy_id_created_at_idx`(`pharmacy_id`, `created_at`),
    INDEX `inventory_history_medicine_id_created_at_idx`(`medicine_id`, `created_at`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `blood_inventory` (
    `id` INTEGER NOT NULL AUTO_INCREMENT,
    `blood_bank_id` INTEGER NOT NULL,
    `blood_group` ENUM('A_POS', 'A_NEG', 'B_POS', 'B_NEG', 'AB_POS', 'AB_NEG', 'O_POS', 'O_NEG') NOT NULL,
    `units` INTEGER NOT NULL DEFAULT 0,
    `last_verified_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updated_by_id` INTEGER NULL,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updated_at` DATETIME(3) NOT NULL,

    INDEX `blood_inventory_blood_group_units_idx`(`blood_group`, `units`),
    UNIQUE INDEX `blood_inventory_blood_bank_id_blood_group_key`(`blood_bank_id`, `blood_group`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `blood_inventory_history` (
    `id` INTEGER NOT NULL AUTO_INCREMENT,
    `blood_inventory_id` INTEGER NOT NULL,
    `previous_units` INTEGER NOT NULL,
    `new_units` INTEGER NOT NULL,
    `note` VARCHAR(255) NULL,
    `changed_by_id` INTEGER NULL,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    INDEX `blood_inventory_history_blood_inventory_id_created_at_idx`(`blood_inventory_id`, `created_at`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `bed_categories` (
    `id` INTEGER NOT NULL AUTO_INCREMENT,
    `name` VARCHAR(60) NOT NULL,
    `description` VARCHAR(255) NULL,
    `sort_order` INTEGER NOT NULL DEFAULT 0,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updated_at` DATETIME(3) NOT NULL,

    UNIQUE INDEX `bed_categories_name_key`(`name`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `hospital_beds` (
    `id` INTEGER NOT NULL AUTO_INCREMENT,
    `hospital_id` INTEGER NOT NULL,
    `category_id` INTEGER NOT NULL,
    `total_beds` INTEGER NOT NULL,
    `occupied_beds` INTEGER NOT NULL,
    `available_beds` INTEGER NOT NULL,
    `last_updated_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updated_by_id` INTEGER NULL,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updated_at` DATETIME(3) NOT NULL,

    INDEX `hospital_beds_category_id_available_beds_idx`(`category_id`, `available_beds`),
    UNIQUE INDEX `hospital_beds_hospital_id_category_id_key`(`hospital_id`, `category_id`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `hospital_bed_history` (
    `id` INTEGER NOT NULL AUTO_INCREMENT,
    `hospital_bed_id` INTEGER NOT NULL,
    `previous_total` INTEGER NOT NULL,
    `previous_occupied` INTEGER NOT NULL,
    `previous_available` INTEGER NOT NULL,
    `new_total` INTEGER NOT NULL,
    `new_occupied` INTEGER NOT NULL,
    `new_available` INTEGER NOT NULL,
    `note` VARCHAR(255) NULL,
    `changed_by_id` INTEGER NULL,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    INDEX `hospital_bed_history_hospital_bed_id_created_at_idx`(`hospital_bed_id`, `created_at`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `medicine_search_logs` (
    `id` INTEGER NOT NULL AUTO_INCREMENT,
    `user_id` INTEGER NULL,
    `medicine_id` INTEGER NULL,
    `query` VARCHAR(160) NOT NULL,
    `search_type` ENUM('STANDARD', 'RARE') NOT NULL DEFAULT 'STANDARD',
    `results_count` INTEGER NOT NULL DEFAULT 0,
    `latitude` DOUBLE NULL,
    `longitude` DOUBLE NULL,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    INDEX `medicine_search_logs_medicine_id_created_at_idx`(`medicine_id`, `created_at`),
    INDEX `medicine_search_logs_user_id_created_at_idx`(`user_id`, `created_at`),
    INDEX `medicine_search_logs_created_at_idx`(`created_at`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `medicine_demand_history` (
    `id` INTEGER NOT NULL AUTO_INCREMENT,
    `pharmacy_id` INTEGER NOT NULL,
    `medicine_id` INTEGER NOT NULL,
    `date` DATE NOT NULL,
    `opening_stock` INTEGER NOT NULL,
    `units_demanded` INTEGER NOT NULL,
    `units_sold` INTEGER NOT NULL,
    `restock_quantity` INTEGER NOT NULL DEFAULT 0,
    `closing_stock` INTEGER NOT NULL,
    `search_count` INTEGER NOT NULL DEFAULT 0,
    `stockout` BOOLEAN NOT NULL DEFAULT false,
    `is_synthetic` BOOLEAN NOT NULL DEFAULT true,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    INDEX `medicine_demand_history_medicine_id_date_idx`(`medicine_id`, `date`),
    UNIQUE INDEX `medicine_demand_history_pharmacy_id_medicine_id_date_key`(`pharmacy_id`, `medicine_id`, `date`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `shortage_predictions` (
    `id` INTEGER NOT NULL AUTO_INCREMENT,
    `medicine_id` INTEGER NOT NULL,
    `pharmacy_id` INTEGER NULL,
    `risk_level` ENUM('LOW', 'MEDIUM', 'HIGH') NOT NULL,
    `probability` DOUBLE NOT NULL,
    `forecast_window_days` INTEGER NOT NULL,
    `restock_urgency` ENUM('NONE', 'ROUTINE', 'SOON', 'IMMEDIATE') NOT NULL,
    `contributing_factors` JSON NOT NULL,
    `input_features` JSON NULL,
    `model_name` VARCHAR(60) NOT NULL,
    `model_version` VARCHAR(40) NOT NULL,
    `requested_by_id` INTEGER NULL,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    INDEX `shortage_predictions_medicine_id_created_at_idx`(`medicine_id`, `created_at`),
    INDEX `shortage_predictions_pharmacy_id_created_at_idx`(`pharmacy_id`, `created_at`),
    INDEX `shortage_predictions_risk_level_idx`(`risk_level`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `favorites` (
    `id` INTEGER NOT NULL AUTO_INCREMENT,
    `user_id` INTEGER NOT NULL,
    `pharmacy_id` INTEGER NOT NULL,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    UNIQUE INDEX `favorites_user_id_pharmacy_id_key`(`user_id`, `pharmacy_id`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `notifications` (
    `id` INTEGER NOT NULL AUTO_INCREMENT,
    `user_id` INTEGER NOT NULL,
    `type` ENUM('STOCK_UPDATED', 'AVAILABILITY_CHANGED', 'SHORTAGE_RISK', 'APPROVAL_STATUS', 'RESTOCK_NEEDED', 'SYSTEM') NOT NULL,
    `title` VARCHAR(160) NOT NULL,
    `message` VARCHAR(500) NOT NULL,
    `link` VARCHAR(255) NULL,
    `is_read` BOOLEAN NOT NULL DEFAULT false,
    `metadata` JSON NULL,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    INDEX `notifications_user_id_is_read_created_at_idx`(`user_id`, `is_read`, `created_at`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `audit_logs` (
    `id` INTEGER NOT NULL AUTO_INCREMENT,
    `actor_id` INTEGER NULL,
    `action` VARCHAR(80) NOT NULL,
    `entity_type` VARCHAR(60) NOT NULL,
    `entity_id` VARCHAR(64) NULL,
    `details` JSON NULL,
    `ip_address` VARCHAR(64) NULL,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    INDEX `audit_logs_entity_type_entity_id_idx`(`entity_type`, `entity_id`),
    INDEX `audit_logs_actor_id_created_at_idx`(`actor_id`, `created_at`),
    INDEX `audit_logs_created_at_idx`(`created_at`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- AddForeignKey
ALTER TABLE `pharmacies` ADD CONSTRAINT `pharmacies_owner_id_fkey` FOREIGN KEY (`owner_id`) REFERENCES `users`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `pharmacies` ADD CONSTRAINT `pharmacies_reviewed_by_id_fkey` FOREIGN KEY (`reviewed_by_id`) REFERENCES `users`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `hospitals` ADD CONSTRAINT `hospitals_operator_id_fkey` FOREIGN KEY (`operator_id`) REFERENCES `users`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `hospitals` ADD CONSTRAINT `hospitals_reviewed_by_id_fkey` FOREIGN KEY (`reviewed_by_id`) REFERENCES `users`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `blood_banks` ADD CONSTRAINT `blood_banks_operator_id_fkey` FOREIGN KEY (`operator_id`) REFERENCES `users`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `blood_banks` ADD CONSTRAINT `blood_banks_reviewed_by_id_fkey` FOREIGN KEY (`reviewed_by_id`) REFERENCES `users`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `blood_banks` ADD CONSTRAINT `blood_banks_hospital_id_fkey` FOREIGN KEY (`hospital_id`) REFERENCES `hospitals`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `medicines` ADD CONSTRAINT `medicines_category_id_fkey` FOREIGN KEY (`category_id`) REFERENCES `medicine_categories`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `pharmacy_inventory` ADD CONSTRAINT `pharmacy_inventory_pharmacy_id_fkey` FOREIGN KEY (`pharmacy_id`) REFERENCES `pharmacies`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `pharmacy_inventory` ADD CONSTRAINT `pharmacy_inventory_medicine_id_fkey` FOREIGN KEY (`medicine_id`) REFERENCES `medicines`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `pharmacy_inventory` ADD CONSTRAINT `pharmacy_inventory_updated_by_id_fkey` FOREIGN KEY (`updated_by_id`) REFERENCES `users`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `inventory_history` ADD CONSTRAINT `inventory_history_inventory_id_fkey` FOREIGN KEY (`inventory_id`) REFERENCES `pharmacy_inventory`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `inventory_history` ADD CONSTRAINT `inventory_history_pharmacy_id_fkey` FOREIGN KEY (`pharmacy_id`) REFERENCES `pharmacies`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `inventory_history` ADD CONSTRAINT `inventory_history_medicine_id_fkey` FOREIGN KEY (`medicine_id`) REFERENCES `medicines`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `inventory_history` ADD CONSTRAINT `inventory_history_changed_by_id_fkey` FOREIGN KEY (`changed_by_id`) REFERENCES `users`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `blood_inventory` ADD CONSTRAINT `blood_inventory_blood_bank_id_fkey` FOREIGN KEY (`blood_bank_id`) REFERENCES `blood_banks`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `blood_inventory` ADD CONSTRAINT `blood_inventory_updated_by_id_fkey` FOREIGN KEY (`updated_by_id`) REFERENCES `users`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `blood_inventory_history` ADD CONSTRAINT `blood_inventory_history_blood_inventory_id_fkey` FOREIGN KEY (`blood_inventory_id`) REFERENCES `blood_inventory`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `blood_inventory_history` ADD CONSTRAINT `blood_inventory_history_changed_by_id_fkey` FOREIGN KEY (`changed_by_id`) REFERENCES `users`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `hospital_beds` ADD CONSTRAINT `hospital_beds_hospital_id_fkey` FOREIGN KEY (`hospital_id`) REFERENCES `hospitals`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `hospital_beds` ADD CONSTRAINT `hospital_beds_category_id_fkey` FOREIGN KEY (`category_id`) REFERENCES `bed_categories`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `hospital_beds` ADD CONSTRAINT `hospital_beds_updated_by_id_fkey` FOREIGN KEY (`updated_by_id`) REFERENCES `users`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `hospital_bed_history` ADD CONSTRAINT `hospital_bed_history_hospital_bed_id_fkey` FOREIGN KEY (`hospital_bed_id`) REFERENCES `hospital_beds`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `hospital_bed_history` ADD CONSTRAINT `hospital_bed_history_changed_by_id_fkey` FOREIGN KEY (`changed_by_id`) REFERENCES `users`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `medicine_search_logs` ADD CONSTRAINT `medicine_search_logs_user_id_fkey` FOREIGN KEY (`user_id`) REFERENCES `users`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `medicine_search_logs` ADD CONSTRAINT `medicine_search_logs_medicine_id_fkey` FOREIGN KEY (`medicine_id`) REFERENCES `medicines`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `medicine_demand_history` ADD CONSTRAINT `medicine_demand_history_pharmacy_id_fkey` FOREIGN KEY (`pharmacy_id`) REFERENCES `pharmacies`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `medicine_demand_history` ADD CONSTRAINT `medicine_demand_history_medicine_id_fkey` FOREIGN KEY (`medicine_id`) REFERENCES `medicines`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `shortage_predictions` ADD CONSTRAINT `shortage_predictions_medicine_id_fkey` FOREIGN KEY (`medicine_id`) REFERENCES `medicines`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `shortage_predictions` ADD CONSTRAINT `shortage_predictions_pharmacy_id_fkey` FOREIGN KEY (`pharmacy_id`) REFERENCES `pharmacies`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `shortage_predictions` ADD CONSTRAINT `shortage_predictions_requested_by_id_fkey` FOREIGN KEY (`requested_by_id`) REFERENCES `users`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `favorites` ADD CONSTRAINT `favorites_user_id_fkey` FOREIGN KEY (`user_id`) REFERENCES `users`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `favorites` ADD CONSTRAINT `favorites_pharmacy_id_fkey` FOREIGN KEY (`pharmacy_id`) REFERENCES `pharmacies`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `notifications` ADD CONSTRAINT `notifications_user_id_fkey` FOREIGN KEY (`user_id`) REFERENCES `users`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `audit_logs` ADD CONSTRAINT `audit_logs_actor_id_fkey` FOREIGN KEY (`actor_id`) REFERENCES `users`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;


-- ---------------------------------------------------------------------------
-- Integrity constraints that Prisma cannot model (enforced by MySQL >= 8.0.16)
-- ---------------------------------------------------------------------------
ALTER TABLE `pharmacy_inventory`
  ADD CONSTRAINT `chk_inventory_quantity_non_negative` CHECK (`quantity` >= 0),
  ADD CONSTRAINT `chk_inventory_price_non_negative` CHECK (`price` >= 0),
  ADD CONSTRAINT `chk_inventory_threshold_non_negative` CHECK (`low_stock_threshold` >= 0);

ALTER TABLE `blood_inventory`
  ADD CONSTRAINT `chk_blood_units_non_negative` CHECK (`units` >= 0);

ALTER TABLE `hospital_beds`
  ADD CONSTRAINT `chk_beds_non_negative` CHECK (`total_beds` >= 0 AND `occupied_beds` >= 0 AND `available_beds` >= 0),
  ADD CONSTRAINT `chk_beds_consistent` CHECK (`occupied_beds` + `available_beds` = `total_beds`);

ALTER TABLE `shortage_predictions`
  ADD CONSTRAINT `chk_prediction_probability_range` CHECK (`probability` >= 0 AND `probability` <= 1);
