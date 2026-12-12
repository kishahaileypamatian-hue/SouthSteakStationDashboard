-- phpMyAdmin SQL Dump
-- version 5.2.3
-- https://www.phpmyadmin.net/
--
-- Host: 127.0.0.1
-- Generation Time: Nov 29, 2026 at 10:55 AM
-- Server version: 10.11.16-MariaDB
-- PHP Version: 8.3.36

SET SQL_MODE = "NO_AUTO_VALUE_ON_ZERO";
START TRANSACTION;
SET time_zone = "+00:00";


/*!40101 SET @OLD_CHARACTER_SET_CLIENT=@@CHARACTER_SET_CLIENT */;
/*!40101 SET @OLD_CHARACTER_SET_RESULTS=@@CHARACTER_SET_RESULTS */;
/*!40101 SET @OLD_COLLATION_CONNECTION=@@COLLATION_CONNECTION */;
/*!40101 SET NAMES utf8mb4 */;

--
-- Database: `south_steak_station_v1`
--

-- --------------------------------------------------------

--
-- Stand-in structure for view `current_inventory`
-- (See below for the actual view)
--
CREATE TABLE `current_inventory` (
`hub_id` bigint(20) unsigned
,`product_id` bigint(20) unsigned
,`quantity_on_hand` decimal(36,3)
,`last_movement_at` datetime
);

-- --------------------------------------------------------

--
-- Table structure for table `customer_reviews`
--

CREATE TABLE `customer_reviews` (
  `id` bigint(20) UNSIGNED NOT NULL,
  `hub_id` bigint(20) UNSIGNED DEFAULT NULL,
  `review_date` date NOT NULL,
  `customer_name` varchar(200) DEFAULT NULL,
  `keywords` text DEFAULT NULL,
  `review_text` text NOT NULL,
  `source_platform` varchar(50) NOT NULL DEFAULT 'facebook',
  `source_url` varchar(1000) DEFAULT NULL,
  `review_fingerprint` char(64) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  `import_row_id` bigint(20) UNSIGNED DEFAULT NULL,
  `created_at` timestamp NOT NULL DEFAULT current_timestamp()
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- --------------------------------------------------------

--
-- Table structure for table `daily_sales`
--

CREATE TABLE `daily_sales` (
  `id` bigint(20) UNSIGNED NOT NULL,
  `hub_id` bigint(20) UNSIGNED NOT NULL,
  `product_id` bigint(20) UNSIGNED NOT NULL,
  `sale_date` date NOT NULL,
  `quantity` decimal(14,3) DEFAULT NULL,
  `revenue` decimal(16,2) DEFAULT NULL,
  `revenue_basis` enum('unknown','recorded','estimated') NOT NULL DEFAULT 'unknown',
  `data_status` enum('observed','missing','imputed') NOT NULL DEFAULT 'observed',
  `import_row_id` bigint(20) UNSIGNED DEFAULT NULL,
  `created_at` timestamp NOT NULL DEFAULT current_timestamp(),
  `updated_at` timestamp NOT NULL DEFAULT current_timestamp() ON UPDATE current_timestamp()
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_general_ci;

-- --------------------------------------------------------

--
-- Table structure for table `dim_date`
--

CREATE TABLE `dim_date` (
  `date_key` int(10) UNSIGNED NOT NULL,
  `calendar_date` date NOT NULL,
  `calendar_year` smallint(5) UNSIGNED NOT NULL,
  `calendar_quarter` tinyint(3) UNSIGNED NOT NULL,
  `calendar_month` tinyint(3) UNSIGNED NOT NULL,
  `month_name` varchar(12) NOT NULL,
  `day_of_month` tinyint(3) UNSIGNED NOT NULL,
  `iso_weekday` tinyint(3) UNSIGNED NOT NULL,
  `day_name` varchar(12) NOT NULL,
  `iso_week` tinyint(3) UNSIGNED NOT NULL,
  `iso_week_year` smallint(5) UNSIGNED NOT NULL,
  `is_weekend` tinyint(3) UNSIGNED NOT NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_general_ci;

-- --------------------------------------------------------

--
-- Stand-in structure for view `dim_hub`
-- (See below for the actual view)
--
CREATE TABLE `dim_hub` (
`hub_key` bigint(20) unsigned
,`hub_code` varchar(30)
,`hub_name` varchar(150)
,`is_active` tinyint(1)
);

-- --------------------------------------------------------

--
-- Stand-in structure for view `dim_product`
-- (See below for the actual view)
--
CREATE TABLE `dim_product` (
`product_key` bigint(20) unsigned
,`product_code` varchar(30)
,`product_name` varchar(150)
,`quantity_unit` varchar(30)
,`is_active` tinyint(1)
);

-- --------------------------------------------------------

--
-- Stand-in structure for view `fact_sales`
-- (See below for the actual view)
--
CREATE TABLE `fact_sales` (
`sales_key` bigint(20) unsigned
,`hub_key` bigint(20) unsigned
,`product_key` bigint(20) unsigned
,`date_key` int(10) unsigned
,`sale_date` date
,`quantity_kg` decimal(14,3)
,`revenue_php` decimal(16,2)
,`revenue_basis` enum('unknown','recorded','estimated')
,`data_status` enum('observed','missing','imputed')
,`import_row_id` bigint(20) unsigned
);

-- --------------------------------------------------------

--
-- Table structure for table `feedback_import_lock`
--

CREATE TABLE `feedback_import_lock` (
  `id` tinyint(3) UNSIGNED NOT NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- --------------------------------------------------------

--
-- Table structure for table `forecast_runs`
--

CREATE TABLE `forecast_runs` (
  `id` bigint(20) UNSIGNED NOT NULL,
  `hub_id` bigint(20) UNSIGNED NOT NULL,
  `product_id` bigint(20) UNSIGNED NOT NULL,
  `model_name` varchar(100) NOT NULL,
  `model_version` varchar(100) NOT NULL,
  `training_start` date NOT NULL,
  `training_end` date NOT NULL,
  `forecast_start` date NOT NULL,
  `forecast_end` date NOT NULL,
  `validation_start` date DEFAULT NULL,
  `validation_end` date DEFAULT NULL,
  `mae` decimal(14,5) DEFAULT NULL,
  `rmse` decimal(14,5) DEFAULT NULL,
  `mape_percent` decimal(14,5) DEFAULT NULL,
  `parameters` longtext DEFAULT NULL,
  `status` enum('pending','completed','failed') NOT NULL DEFAULT 'pending',
  `created_at` timestamp NOT NULL DEFAULT current_timestamp()
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_general_ci;

-- --------------------------------------------------------

--
-- Table structure for table `forecast_values`
--

CREATE TABLE `forecast_values` (
  `run_id` bigint(20) UNSIGNED NOT NULL,
  `forecast_date` date NOT NULL,
  `predicted_quantity` decimal(14,3) NOT NULL,
  `lower_bound` decimal(14,3) DEFAULT NULL,
  `upper_bound` decimal(14,3) DEFAULT NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_general_ci;

-- --------------------------------------------------------

--
-- Table structure for table `hubs`
--

CREATE TABLE `hubs` (
  `id` bigint(20) UNSIGNED NOT NULL,
  `code` varchar(30) NOT NULL,
  `name` varchar(150) NOT NULL,
  `is_active` tinyint(1) NOT NULL DEFAULT 1
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- --------------------------------------------------------

--
-- Table structure for table `import_batches`
--

CREATE TABLE `import_batches` (
  `id` bigint(20) UNSIGNED NOT NULL,
  `dataset_type` enum('sales','inventory','reviews') NOT NULL,
  `file_name` varchar(255) NOT NULL,
  `file_sha256` char(64) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  `hub_id` bigint(20) UNSIGNED DEFAULT NULL,
  `status` enum('pending','validating','needs_review','completed','failed') NOT NULL DEFAULT 'pending',
  `imported_by` bigint(20) UNSIGNED DEFAULT NULL,
  `created_at` timestamp NOT NULL DEFAULT current_timestamp(),
  `completed_at` datetime DEFAULT NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- --------------------------------------------------------

--
-- Table structure for table `import_issues`
--

CREATE TABLE `import_issues` (
  `id` bigint(20) UNSIGNED NOT NULL,
  `import_row_id` bigint(20) UNSIGNED NOT NULL,
  `issue_code` varchar(60) NOT NULL,
  `message` text NOT NULL,
  `resolution` text DEFAULT NULL,
  `resolved_by` bigint(20) UNSIGNED DEFAULT NULL,
  `resolved_at` datetime DEFAULT NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- --------------------------------------------------------

--
-- Table structure for table `import_rows`
--

CREATE TABLE `import_rows` (
  `id` bigint(20) UNSIGNED NOT NULL,
  `batch_id` bigint(20) UNSIGNED NOT NULL,
  `sheet_name` varchar(100) NOT NULL,
  `source_reference` varchar(100) NOT NULL,
  `raw_payload` longtext NOT NULL,
  `status` enum('pending','accepted','needs_review','rejected') NOT NULL DEFAULT 'pending'
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- --------------------------------------------------------

--
-- Table structure for table `inventory_count_details`
--

CREATE TABLE `inventory_count_details` (
  `snapshot_id` bigint(20) UNSIGNED NOT NULL,
  `count_timing` enum('before_opening','after_closing') NOT NULL,
  `notes` text DEFAULT NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- --------------------------------------------------------

--
-- Table structure for table `inventory_movements`
--

CREATE TABLE `inventory_movements` (
  `id` bigint(20) UNSIGNED NOT NULL,
  `hub_id` bigint(20) UNSIGNED NOT NULL,
  `product_id` bigint(20) UNSIGNED NOT NULL,
  `movement_at` datetime NOT NULL,
  `movement_type` enum('opening','restock','sale','spoilage','adjustment') NOT NULL,
  `quantity_change` decimal(14,3) NOT NULL,
  `event_key` varchar(150) NOT NULL,
  `notes` text DEFAULT NULL,
  `import_row_id` bigint(20) UNSIGNED DEFAULT NULL,
  `recorded_by` bigint(20) UNSIGNED DEFAULT NULL,
  `created_at` timestamp NOT NULL DEFAULT current_timestamp()
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_general_ci;

-- --------------------------------------------------------

--
-- Table structure for table `inventory_policies`
--

CREATE TABLE `inventory_policies` (
  `hub_id` bigint(20) UNSIGNED NOT NULL,
  `product_id` bigint(20) UNSIGNED NOT NULL,
  `lead_time_days` int(10) UNSIGNED DEFAULT NULL,
  `review_period_days` int(10) UNSIGNED DEFAULT NULL,
  `minimum_stock` decimal(14,3) DEFAULT NULL,
  `safety_stock` decimal(14,3) DEFAULT NULL,
  `storage_capacity` decimal(14,3) DEFAULT NULL,
  `order_increment` decimal(14,3) DEFAULT NULL,
  `updated_at` timestamp NOT NULL DEFAULT current_timestamp() ON UPDATE current_timestamp()
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_general_ci;

-- --------------------------------------------------------

--
-- Table structure for table `inventory_snapshots`
--

CREATE TABLE `inventory_snapshots` (
  `id` bigint(20) UNSIGNED NOT NULL,
  `hub_id` bigint(20) UNSIGNED NOT NULL,
  `product_id` bigint(20) UNSIGNED NOT NULL,
  `snapshot_date` date NOT NULL,
  `quantity_on_hand` decimal(14,3) NOT NULL,
  `source_type` enum('physical_count','imported','calculated') NOT NULL,
  `import_row_id` bigint(20) UNSIGNED DEFAULT NULL,
  `recorded_by` bigint(20) UNSIGNED DEFAULT NULL,
  `created_at` timestamp NOT NULL DEFAULT current_timestamp()
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_general_ci;

-- --------------------------------------------------------

--
-- Table structure for table `password_reset_tokens`
--

CREATE TABLE `password_reset_tokens` (
  `id` bigint(20) UNSIGNED NOT NULL,
  `user_id` bigint(20) UNSIGNED NOT NULL,
  `token_hash` char(64) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  `expires_at` datetime NOT NULL,
  `used_at` datetime DEFAULT NULL,
  `created_at` timestamp NOT NULL DEFAULT current_timestamp()
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- --------------------------------------------------------

--
-- Table structure for table `products`
--

CREATE TABLE `products` (
  `id` bigint(20) UNSIGNED NOT NULL,
  `code` varchar(30) NOT NULL,
  `name` varchar(150) NOT NULL,
  `quantity_unit` varchar(30) DEFAULT NULL,
  `is_active` tinyint(1) NOT NULL DEFAULT 1,
  `created_at` timestamp NOT NULL DEFAULT current_timestamp(),
  `shelf_life_days` int UNSIGNED DEFAULT NULL,
  `storage_temperature` varchar(80) DEFAULT NULL,
  `storage_condition` varchar(100) DEFAULT NULL,
  `storage_instructions` varchar(500) DEFAULT NULL,
  `shelf_life_source` varchar(255) DEFAULT NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- --------------------------------------------------------

--
-- Table structure for table `product_prices`
--

CREATE TABLE `product_prices` (
  `id` bigint(20) UNSIGNED NOT NULL,
  `product_id` bigint(20) UNSIGNED NOT NULL,
  `price_per_kg` decimal(12,2) NOT NULL,
  `effective_from` date NOT NULL,
  `created_at` timestamp NOT NULL DEFAULT current_timestamp()
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- --------------------------------------------------------

--
-- Table structure for table `replenishment_recommendations`
--

CREATE TABLE `replenishment_recommendations` (
  `id` bigint(20) UNSIGNED NOT NULL,
  `forecast_run_id` bigint(20) UNSIGNED NOT NULL,
  `as_of_date` date NOT NULL,
  `coverage_start` date NOT NULL,
  `coverage_end` date NOT NULL,
  `available_stock` decimal(14,3) NOT NULL,
  `forecast_demand` decimal(14,3) NOT NULL,
  `safety_stock` decimal(14,3) NOT NULL,
  `incoming_stock` decimal(14,3) NOT NULL DEFAULT 0.000,
  `reserved_stock` decimal(14,3) NOT NULL DEFAULT 0.000,
  `target_stock` decimal(14,3) NOT NULL,
  `recommended_quantity` decimal(14,3) NOT NULL,
  `recommended_order_date` date DEFAULT NULL,
  `calculation_version` varchar(100) NOT NULL,
  `calculation_inputs` longtext NOT NULL,
  `status` enum('pending','reviewed','dismissed') NOT NULL DEFAULT 'pending',
  `reviewed_by` bigint(20) UNSIGNED DEFAULT NULL,
  `reviewed_at` datetime DEFAULT NULL,
  `created_at` timestamp NOT NULL DEFAULT current_timestamp()
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_general_ci;

-- --------------------------------------------------------

--
-- Table structure for table `review_products`
--

CREATE TABLE `review_products` (
  `review_id` bigint(20) UNSIGNED NOT NULL,
  `product_id` bigint(20) UNSIGNED NOT NULL,
  `assignment_method` enum('manual','text_match','model') NOT NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- --------------------------------------------------------

--
-- Table structure for table `sentiment_details`
--

CREATE TABLE `sentiment_details` (
  `result_id` bigint(20) UNSIGNED NOT NULL,
  `needs_review` tinyint(1) NOT NULL DEFAULT 1,
  `evidence_json` longtext NOT NULL,
  `reviewed_by` bigint(20) UNSIGNED DEFAULT NULL,
  `review_note` text DEFAULT NULL,
  `request_key` varchar(80) DEFAULT NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- --------------------------------------------------------

--
-- Table structure for table `sentiment_results`
--

CREATE TABLE `sentiment_results` (
  `id` bigint(20) UNSIGNED NOT NULL,
  `review_id` bigint(20) UNSIGNED NOT NULL,
  `sentiment` enum('positive','neutral','negative') NOT NULL,
  `score` decimal(6,5) DEFAULT NULL,
  `model_name` varchar(100) NOT NULL,
  `model_version` varchar(100) NOT NULL,
  `analyzed_at` datetime NOT NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_general_ci;

-- --------------------------------------------------------

--
-- Table structure for table `users`
--

CREATE TABLE `users` (
  `id` bigint(20) UNSIGNED NOT NULL,
  `name` varchar(150) NOT NULL,
  `username` varchar(80) NOT NULL,
  `email` varchar(254) NOT NULL,
  `password_hash` varchar(255) NOT NULL,
  `role` enum('owner','staff') NOT NULL DEFAULT 'staff',
  `status` enum('pending','active','disabled') NOT NULL DEFAULT 'pending',
  `created_at` timestamp NOT NULL DEFAULT current_timestamp(),
  `updated_at` timestamp NOT NULL DEFAULT current_timestamp() ON UPDATE current_timestamp()
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

--
-- Indexes for dumped tables
--

--
-- Indexes for table `customer_reviews`
--
ALTER TABLE `customer_reviews`
  ADD PRIMARY KEY (`id`),
  ADD UNIQUE KEY `review_fingerprint` (`review_fingerprint`),
  ADD KEY `idx_review_date` (`review_date`),
  ADD KEY `hub_id` (`hub_id`),
  ADD KEY `import_row_id` (`import_row_id`);

--
-- Indexes for table `daily_sales`
--
ALTER TABLE `daily_sales`
  ADD PRIMARY KEY (`id`),
  ADD UNIQUE KEY `uq_daily_sales` (`hub_id`,`product_id`,`sale_date`),
  ADD KEY `idx_sales_date` (`sale_date`,`product_id`),
  ADD KEY `product_id` (`product_id`),
  ADD KEY `import_row_id` (`import_row_id`);

--
-- Indexes for table `dim_date`
--
ALTER TABLE `dim_date`
  ADD PRIMARY KEY (`date_key`),
  ADD UNIQUE KEY `calendar_date` (`calendar_date`);

--
-- Indexes for table `feedback_import_lock`
--
ALTER TABLE `feedback_import_lock`
  ADD PRIMARY KEY (`id`);

--
-- Indexes for table `forecast_runs`
--
ALTER TABLE `forecast_runs`
  ADD PRIMARY KEY (`id`),
  ADD KEY `hub_id` (`hub_id`),
  ADD KEY `product_id` (`product_id`);

--
-- Indexes for table `forecast_values`
--
ALTER TABLE `forecast_values`
  ADD PRIMARY KEY (`run_id`,`forecast_date`);

--
-- Indexes for table `hubs`
--
ALTER TABLE `hubs`
  ADD PRIMARY KEY (`id`),
  ADD UNIQUE KEY `code` (`code`);

--
-- Indexes for table `import_batches`
--
ALTER TABLE `import_batches`
  ADD PRIMARY KEY (`id`),
  ADD UNIQUE KEY `uq_import_file` (`dataset_type`,`file_sha256`),
  ADD KEY `hub_id` (`hub_id`),
  ADD KEY `imported_by` (`imported_by`);

--
-- Indexes for table `import_issues`
--
ALTER TABLE `import_issues`
  ADD PRIMARY KEY (`id`),
  ADD KEY `import_row_id` (`import_row_id`),
  ADD KEY `resolved_by` (`resolved_by`);

--
-- Indexes for table `import_rows`
--
ALTER TABLE `import_rows`
  ADD PRIMARY KEY (`id`),
  ADD UNIQUE KEY `uq_import_source` (`batch_id`,`sheet_name`,`source_reference`);

--
-- Indexes for table `inventory_count_details`
--
ALTER TABLE `inventory_count_details`
  ADD PRIMARY KEY (`snapshot_id`);

--
-- Indexes for table `inventory_movements`
--
ALTER TABLE `inventory_movements`
  ADD PRIMARY KEY (`id`),
  ADD UNIQUE KEY `event_key` (`event_key`),
  ADD KEY `idx_movement_product_date` (`hub_id`,`product_id`,`movement_at`),
  ADD KEY `product_id` (`product_id`),
  ADD KEY `import_row_id` (`import_row_id`),
  ADD KEY `recorded_by` (`recorded_by`);

--
-- Indexes for table `inventory_policies`
--
ALTER TABLE `inventory_policies`
  ADD PRIMARY KEY (`hub_id`,`product_id`),
  ADD KEY `product_id` (`product_id`);

--
-- Indexes for table `inventory_snapshots`
--
ALTER TABLE `inventory_snapshots`
  ADD PRIMARY KEY (`id`),
  ADD UNIQUE KEY `uq_inventory_snapshot` (`hub_id`,`product_id`,`snapshot_date`,`source_type`),
  ADD KEY `product_id` (`product_id`),
  ADD KEY `import_row_id` (`import_row_id`),
  ADD KEY `recorded_by` (`recorded_by`);

--
-- Indexes for table `password_reset_tokens`
--
ALTER TABLE `password_reset_tokens`
  ADD PRIMARY KEY (`id`),
  ADD UNIQUE KEY `token_hash` (`token_hash`),
  ADD KEY `user_id` (`user_id`),
  ADD KEY `idx_reset_expiry` (`expires_at`);

--
-- Indexes for table `products`
--
ALTER TABLE `products`
  ADD PRIMARY KEY (`id`),
  ADD UNIQUE KEY `code` (`code`);

--
-- Indexes for table `product_prices`
--
ALTER TABLE `product_prices`
  ADD PRIMARY KEY (`id`),
  ADD UNIQUE KEY `uq_product_effective_date` (`product_id`,`effective_from`),
  ADD KEY `idx_product_price_lookup` (`product_id`,`effective_from`);

--
-- Indexes for table `replenishment_recommendations`
--
ALTER TABLE `replenishment_recommendations`
  ADD PRIMARY KEY (`id`),
  ADD KEY `forecast_run_id` (`forecast_run_id`),
  ADD KEY `reviewed_by` (`reviewed_by`);

--
-- Indexes for table `review_products`
--
ALTER TABLE `review_products`
  ADD PRIMARY KEY (`review_id`,`product_id`),
  ADD KEY `product_id` (`product_id`);

--
-- Indexes for table `sentiment_details`
--
ALTER TABLE `sentiment_details`
  ADD PRIMARY KEY (`result_id`),
  ADD UNIQUE KEY `request_key` (`request_key`),
  ADD KEY `fk_sentiment_details_owner` (`reviewed_by`);

--
-- Indexes for table `sentiment_results`
--
ALTER TABLE `sentiment_results`
  ADD PRIMARY KEY (`id`),
  ADD KEY `idx_sentiment_latest` (`review_id`,`analyzed_at`,`id`);

--
-- Indexes for table `users`
--
ALTER TABLE `users`
  ADD PRIMARY KEY (`id`),
  ADD UNIQUE KEY `username` (`username`),
  ADD UNIQUE KEY `email` (`email`);

--
-- AUTO_INCREMENT for dumped tables
--

--
-- AUTO_INCREMENT for table `customer_reviews`
--
ALTER TABLE `customer_reviews`
  MODIFY `id` bigint(20) UNSIGNED NOT NULL AUTO_INCREMENT;

--
-- AUTO_INCREMENT for table `daily_sales`
--
ALTER TABLE `daily_sales`
  MODIFY `id` bigint(20) UNSIGNED NOT NULL AUTO_INCREMENT;

--
-- AUTO_INCREMENT for table `forecast_runs`
--
ALTER TABLE `forecast_runs`
  MODIFY `id` bigint(20) UNSIGNED NOT NULL AUTO_INCREMENT;

--
-- AUTO_INCREMENT for table `hubs`
--
ALTER TABLE `hubs`
  MODIFY `id` bigint(20) UNSIGNED NOT NULL AUTO_INCREMENT;

--
-- AUTO_INCREMENT for table `import_batches`
--
ALTER TABLE `import_batches`
  MODIFY `id` bigint(20) UNSIGNED NOT NULL AUTO_INCREMENT;

--
-- AUTO_INCREMENT for table `import_issues`
--
ALTER TABLE `import_issues`
  MODIFY `id` bigint(20) UNSIGNED NOT NULL AUTO_INCREMENT;

--
-- AUTO_INCREMENT for table `import_rows`
--
ALTER TABLE `import_rows`
  MODIFY `id` bigint(20) UNSIGNED NOT NULL AUTO_INCREMENT;

--
-- AUTO_INCREMENT for table `inventory_movements`
--
ALTER TABLE `inventory_movements`
  MODIFY `id` bigint(20) UNSIGNED NOT NULL AUTO_INCREMENT;

--
-- AUTO_INCREMENT for table `inventory_snapshots`
--
ALTER TABLE `inventory_snapshots`
  MODIFY `id` bigint(20) UNSIGNED NOT NULL AUTO_INCREMENT;

--
-- AUTO_INCREMENT for table `password_reset_tokens`
--
ALTER TABLE `password_reset_tokens`
  MODIFY `id` bigint(20) UNSIGNED NOT NULL AUTO_INCREMENT;

--
-- AUTO_INCREMENT for table `products`
--
ALTER TABLE `products`
  MODIFY `id` bigint(20) UNSIGNED NOT NULL AUTO_INCREMENT;

--
-- AUTO_INCREMENT for table `product_prices`
--
ALTER TABLE `product_prices`
  MODIFY `id` bigint(20) UNSIGNED NOT NULL AUTO_INCREMENT;

--
-- AUTO_INCREMENT for table `replenishment_recommendations`
--
ALTER TABLE `replenishment_recommendations`
  MODIFY `id` bigint(20) UNSIGNED NOT NULL AUTO_INCREMENT;

--
-- AUTO_INCREMENT for table `sentiment_results`
--
ALTER TABLE `sentiment_results`
  MODIFY `id` bigint(20) UNSIGNED NOT NULL AUTO_INCREMENT;

--
-- AUTO_INCREMENT for table `users`
--
ALTER TABLE `users`
  MODIFY `id` bigint(20) UNSIGNED NOT NULL AUTO_INCREMENT;

-- --------------------------------------------------------

--
-- Structure for view `current_inventory`
--
DROP TABLE IF EXISTS `current_inventory`;

CREATE ALGORITHM=UNDEFINED SQL SECURITY DEFINER VIEW `current_inventory`  AS SELECT `inventory_movements`.`hub_id` AS `hub_id`, `inventory_movements`.`product_id` AS `product_id`, sum(`inventory_movements`.`quantity_change`) AS `quantity_on_hand`, max(`inventory_movements`.`movement_at`) AS `last_movement_at` FROM `inventory_movements` WHERE `inventory_movements`.`movement_at` <= current_timestamp() GROUP BY `inventory_movements`.`hub_id`, `inventory_movements`.`product_id` ;

-- --------------------------------------------------------

--
-- Structure for view `dim_hub`
--
DROP TABLE IF EXISTS `dim_hub`;

CREATE ALGORITHM=UNDEFINED SQL SECURITY INVOKER VIEW `dim_hub`  AS SELECT `hubs`.`id` AS `hub_key`, `hubs`.`code` AS `hub_code`, `hubs`.`name` AS `hub_name`, `hubs`.`is_active` AS `is_active` FROM `hubs` ;

-- --------------------------------------------------------

--
-- Structure for view `dim_product`
--
DROP TABLE IF EXISTS `dim_product`;

CREATE ALGORITHM=UNDEFINED SQL SECURITY INVOKER VIEW `dim_product`  AS SELECT `products`.`id` AS `product_key`, `products`.`code` AS `product_code`, `products`.`name` AS `product_name`, `products`.`quantity_unit` AS `quantity_unit`, `products`.`is_active` AS `is_active` FROM `products` ;

-- --------------------------------------------------------

--
-- Structure for view `fact_sales`
--
DROP TABLE IF EXISTS `fact_sales`;

CREATE ALGORITHM=UNDEFINED SQL SECURITY INVOKER VIEW `fact_sales`  AS SELECT `s`.`id` AS `sales_key`, `s`.`hub_id` AS `hub_key`, `s`.`product_id` AS `product_key`, `d`.`date_key` AS `date_key`, `s`.`sale_date` AS `sale_date`, `s`.`quantity` AS `quantity_kg`, `s`.`revenue` AS `revenue_php`, `s`.`revenue_basis` AS `revenue_basis`, `s`.`data_status` AS `data_status`, `s`.`import_row_id` AS `import_row_id` FROM (`daily_sales` `s` join `dim_date` `d` on(`d`.`calendar_date` = `s`.`sale_date`)) ;

--
-- Constraints for dumped tables
--

--
-- Constraints for table `customer_reviews`
--
ALTER TABLE `customer_reviews`
  ADD CONSTRAINT `customer_reviews_ibfk_1` FOREIGN KEY (`hub_id`) REFERENCES `hubs` (`id`),
  ADD CONSTRAINT `customer_reviews_ibfk_2` FOREIGN KEY (`import_row_id`) REFERENCES `import_rows` (`id`);

--
-- Constraints for table `daily_sales`
--
ALTER TABLE `daily_sales`
  ADD CONSTRAINT `daily_sales_ibfk_1` FOREIGN KEY (`hub_id`) REFERENCES `hubs` (`id`),
  ADD CONSTRAINT `daily_sales_ibfk_2` FOREIGN KEY (`product_id`) REFERENCES `products` (`id`),
  ADD CONSTRAINT `daily_sales_ibfk_3` FOREIGN KEY (`import_row_id`) REFERENCES `import_rows` (`id`),
  ADD CONSTRAINT `fk_daily_sales_date_dim` FOREIGN KEY (`sale_date`) REFERENCES `dim_date` (`calendar_date`);

--
-- Constraints for table `forecast_runs`
--
ALTER TABLE `forecast_runs`
  ADD CONSTRAINT `forecast_runs_ibfk_1` FOREIGN KEY (`hub_id`) REFERENCES `hubs` (`id`),
  ADD CONSTRAINT `forecast_runs_ibfk_2` FOREIGN KEY (`product_id`) REFERENCES `products` (`id`);

--
-- Constraints for table `forecast_values`
--
ALTER TABLE `forecast_values`
  ADD CONSTRAINT `forecast_values_ibfk_1` FOREIGN KEY (`run_id`) REFERENCES `forecast_runs` (`id`);

--
-- Constraints for table `import_batches`
--
ALTER TABLE `import_batches`
  ADD CONSTRAINT `import_batches_ibfk_1` FOREIGN KEY (`hub_id`) REFERENCES `hubs` (`id`),
  ADD CONSTRAINT `import_batches_ibfk_2` FOREIGN KEY (`imported_by`) REFERENCES `users` (`id`);

--
-- Constraints for table `import_issues`
--
ALTER TABLE `import_issues`
  ADD CONSTRAINT `import_issues_ibfk_1` FOREIGN KEY (`import_row_id`) REFERENCES `import_rows` (`id`),
  ADD CONSTRAINT `import_issues_ibfk_2` FOREIGN KEY (`resolved_by`) REFERENCES `users` (`id`);

--
-- Constraints for table `import_rows`
--
ALTER TABLE `import_rows`
  ADD CONSTRAINT `import_rows_ibfk_1` FOREIGN KEY (`batch_id`) REFERENCES `import_batches` (`id`);

--
-- Constraints for table `inventory_count_details`
--
ALTER TABLE `inventory_count_details`
  ADD CONSTRAINT `fk_count_details_snapshot` FOREIGN KEY (`snapshot_id`) REFERENCES `inventory_snapshots` (`id`) ON DELETE CASCADE;

--
-- Constraints for table `inventory_movements`
--
ALTER TABLE `inventory_movements`
  ADD CONSTRAINT `inventory_movements_ibfk_1` FOREIGN KEY (`hub_id`) REFERENCES `hubs` (`id`),
  ADD CONSTRAINT `inventory_movements_ibfk_2` FOREIGN KEY (`product_id`) REFERENCES `products` (`id`),
  ADD CONSTRAINT `inventory_movements_ibfk_3` FOREIGN KEY (`import_row_id`) REFERENCES `import_rows` (`id`),
  ADD CONSTRAINT `inventory_movements_ibfk_4` FOREIGN KEY (`recorded_by`) REFERENCES `users` (`id`);

--
-- Constraints for table `inventory_policies`
--
ALTER TABLE `inventory_policies`
  ADD CONSTRAINT `inventory_policies_ibfk_1` FOREIGN KEY (`hub_id`) REFERENCES `hubs` (`id`),
  ADD CONSTRAINT `inventory_policies_ibfk_2` FOREIGN KEY (`product_id`) REFERENCES `products` (`id`);

--
-- Constraints for table `inventory_snapshots`
--
ALTER TABLE `inventory_snapshots`
  ADD CONSTRAINT `inventory_snapshots_ibfk_1` FOREIGN KEY (`hub_id`) REFERENCES `hubs` (`id`),
  ADD CONSTRAINT `inventory_snapshots_ibfk_2` FOREIGN KEY (`product_id`) REFERENCES `products` (`id`),
  ADD CONSTRAINT `inventory_snapshots_ibfk_3` FOREIGN KEY (`import_row_id`) REFERENCES `import_rows` (`id`),
  ADD CONSTRAINT `inventory_snapshots_ibfk_4` FOREIGN KEY (`recorded_by`) REFERENCES `users` (`id`);

--
-- Constraints for table `password_reset_tokens`
--
ALTER TABLE `password_reset_tokens`
  ADD CONSTRAINT `password_reset_tokens_ibfk_1` FOREIGN KEY (`user_id`) REFERENCES `users` (`id`);

--
-- Constraints for table `product_prices`
--
ALTER TABLE `product_prices`
  ADD CONSTRAINT `fk_product_prices_product` FOREIGN KEY (`product_id`) REFERENCES `products` (`id`) ON UPDATE CASCADE;

--
-- Constraints for table `replenishment_recommendations`
--
ALTER TABLE `replenishment_recommendations`
  ADD CONSTRAINT `replenishment_recommendations_ibfk_1` FOREIGN KEY (`forecast_run_id`) REFERENCES `forecast_runs` (`id`),
  ADD CONSTRAINT `replenishment_recommendations_ibfk_2` FOREIGN KEY (`reviewed_by`) REFERENCES `users` (`id`);

--
-- Constraints for table `review_products`
--
ALTER TABLE `review_products`
  ADD CONSTRAINT `review_products_ibfk_1` FOREIGN KEY (`review_id`) REFERENCES `customer_reviews` (`id`),
  ADD CONSTRAINT `review_products_ibfk_2` FOREIGN KEY (`product_id`) REFERENCES `products` (`id`);

--
-- Constraints for table `sentiment_details`
--
ALTER TABLE `sentiment_details`
  ADD CONSTRAINT `fk_sentiment_details_owner` FOREIGN KEY (`reviewed_by`) REFERENCES `users` (`id`),
  ADD CONSTRAINT `fk_sentiment_details_result` FOREIGN KEY (`result_id`) REFERENCES `sentiment_results` (`id`);

--
-- Constraints for table `sentiment_results`
--
ALTER TABLE `sentiment_results`
  ADD CONSTRAINT `sentiment_results_ibfk_1` FOREIGN KEY (`review_id`) REFERENCES `customer_reviews` (`id`);
COMMIT;

/*!40101 SET CHARACTER_SET_CLIENT=@OLD_CHARACTER_SET_CLIENT */;
/*!40101 SET CHARACTER_SET_RESULTS=@OLD_CHARACTER_SET_RESULTS */;
/*!40101 SET COLLATION_CONNECTION=@OLD_COLLATION_CONNECTION */;
