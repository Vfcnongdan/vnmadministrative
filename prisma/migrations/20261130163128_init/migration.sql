-- CreateEnum
CREATE TYPE "UserRole" AS ENUM ('ADMIN', 'BGD', 'KD', 'MAR', 'CT', 'BRANDING');

-- CreateEnum
CREATE TYPE "DatasetStatus" AS ENUM ('DRAFT', 'VALIDATED', 'ACTIVE', 'ARCHIVED');

-- CreateTable
CREATE TABLE "users" (
    "id" TEXT NOT NULL,
    "username" TEXT NOT NULL,
    "username_lower" TEXT NOT NULL,
    "full_name" TEXT NOT NULL DEFAULT '',
    "role" "UserRole" NOT NULL DEFAULT 'KD',
    "legacy_role" TEXT,
    "password_hash" TEXT NOT NULL,
    "password_algo" TEXT NOT NULL DEFAULT 'bcrypt',
    "must_change_password" BOOLEAN NOT NULL DEFAULT false,
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "login_count" INTEGER NOT NULL DEFAULT 0,
    "zalo_phone" TEXT,
    "last_login_at" TIMESTAMP(3),
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "users_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "user_locations" (
    "user_id" TEXT NOT NULL,
    "lat" DOUBLE PRECISION NOT NULL,
    "lng" DOUBLE PRECISION NOT NULL,
    "accuracy" DOUBLE PRECISION,
    "client_ts" TIMESTAMP(3) NOT NULL,
    "received_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "user_locations_pkey" PRIMARY KEY ("user_id")
);

-- CreateTable
CREATE TABLE "tracking_watchlists" (
    "admin_user_id" TEXT NOT NULL,
    "tracked_user_id" TEXT NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "tracking_watchlists_pkey" PRIMARY KEY ("admin_user_id","tracked_user_id")
);

-- CreateTable
CREATE TABLE "audit_logs" (
    "id" TEXT NOT NULL,
    "user_id" TEXT,
    "username" TEXT NOT NULL,
    "action" TEXT NOT NULL,
    "entity" TEXT NOT NULL,
    "entity_id" TEXT,
    "before" JSONB,
    "after" JSONB,
    "ip" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "audit_logs_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "settings" (
    "key" TEXT NOT NULL,
    "value" JSONB NOT NULL,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "settings_pkey" PRIMARY KEY ("key")
);

-- CreateTable
CREATE TABLE "datasets" (
    "id" TEXT NOT NULL,
    "label" TEXT NOT NULL,
    "source_file" TEXT NOT NULL,
    "source_sha256" TEXT,
    "status" "DatasetStatus" NOT NULL DEFAULT 'DRAFT',
    "totals" JSONB,
    "notes" TEXT,
    "created_by" TEXT NOT NULL DEFAULT 'system',
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "datasets_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "provinces" (
    "code" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "name_norm" TEXT NOT NULL,
    "region" TEXT,

    CONSTRAINT "provinces_pkey" PRIMARY KEY ("code")
);

-- CreateTable
CREATE TABLE "wards" (
    "code" TEXT NOT NULL,
    "province_code" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "name_norm" TEXT NOT NULL,
    "population" INTEGER,
    "area_km2" DOUBLE PRECISION,

    CONSTRAINT "wards_pkey" PRIMARY KEY ("code")
);

-- CreateTable
CREATE TABLE "ward_crosswalk" (
    "id" TEXT NOT NULL,
    "src_province" TEXT NOT NULL,
    "src_ward" TEXT NOT NULL,
    "province_code" TEXT,
    "ward_code" TEXT,
    "method" TEXT NOT NULL DEFAULT 'AUTO',
    "note" TEXT,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "ward_crosswalk_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "crops" (
    "id" TEXT NOT NULL,
    "code" TEXT NOT NULL,
    "label" TEXT NOT NULL,
    "master_name" TEXT,
    "crop_group" TEXT NOT NULL,
    "variety_type" TEXT NOT NULL DEFAULT '—',
    "is_ktcb" BOOLEAN NOT NULL DEFAULT false,
    "has_regimen" BOOLEAN NOT NULL DEFAULT true,
    "sort_order" INTEGER NOT NULL DEFAULT 999,

    CONSTRAINT "crops_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "products" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "sku" TEXT,
    "product_group" TEXT NOT NULL,
    "packaging" TEXT,
    "image_url" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "products_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "agents" (
    "id" TEXT NOT NULL,
    "customer_code" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "phone" TEXT,
    "tax_code" TEXT,
    "address" TEXT,
    "region" TEXT,
    "sales_person" TEXT,
    "lat" DOUBLE PRECISION NOT NULL,
    "lng" DOUBLE PRECISION NOT NULL,
    "raw_location" TEXT,
    "province_code" TEXT,
    "ward_code" TEXT,
    "match_method" TEXT NOT NULL DEFAULT 'AUTO',
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "agents_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "product_prices" (
    "id" TEXT NOT NULL,
    "dataset_id" TEXT NOT NULL,
    "product_id" TEXT NOT NULL,
    "base_price" DOUBLE PRECISION NOT NULL,
    "active_price" DOUBLE PRECISION NOT NULL,
    "price_factor" DOUBLE PRECISION NOT NULL DEFAULT 1,

    CONSTRAINT "product_prices_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "params" (
    "id" TEXT NOT NULL,
    "dataset_id" TEXT NOT NULL,
    "category" TEXT NOT NULL,
    "key" TEXT NOT NULL,
    "value" DOUBLE PRECISION NOT NULL,
    "description" TEXT,

    CONSTRAINT "params_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "season_profiles" (
    "id" TEXT NOT NULL,
    "dataset_id" TEXT NOT NULL,
    "key" TEXT NOT NULL,
    "kind" TEXT NOT NULL,
    "label" TEXT,
    "weights" DOUBLE PRECISION[],

    CONSTRAINT "season_profiles_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "planting_schedules" (
    "id" TEXT NOT NULL,
    "dataset_id" TEXT NOT NULL,
    "schedule_code" TEXT NOT NULL,
    "regimen_code" TEXT NOT NULL,
    "old_province" TEXT NOT NULL,
    "old_district" TEXT NOT NULL,
    "region" TEXT NOT NULL,
    "dx_profile_key" TEXT NOT NULL DEFAULT '',
    "ht_profile_key" TEXT NOT NULL DEFAULT '',
    "v3_profile_key" TEXT NOT NULL DEFAULT '',
    "dx_area_input" DOUBLE PRECISION,
    "ht_area_input" DOUBLE PRECISION,
    "province_rice_area" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "province_rice_cultivated" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "dx_area_used" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "ht_area_used" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "v3_area_used" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "sow" DOUBLE PRECISION[],

    CONSTRAINT "planting_schedules_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "regimen_items" (
    "id" TEXT NOT NULL,
    "dataset_id" TEXT NOT NULL,
    "row_order" INTEGER NOT NULL,
    "regimen_code" TEXT NOT NULL,
    "crop_label" TEXT NOT NULL,
    "crop_group" TEXT NOT NULL,
    "region" TEXT NOT NULL,
    "season" TEXT NOT NULL,
    "apply_chung" BOOLEAN NOT NULL DEFAULT false,
    "apply_xuan" BOOLEAN NOT NULL DEFAULT false,
    "apply_mua" BOOLEAN NOT NULL DEFAULT false,
    "apply_sr_to" BOOLEAN NOT NULL DEFAULT false,
    "stage_code" TEXT NOT NULL,
    "stage_name" TEXT NOT NULL,
    "product_group" TEXT NOT NULL,
    "product_id" TEXT NOT NULL,
    "packaging" TEXT,
    "pest_target" TEXT,
    "treatment_method" TEXT,
    "dosage" DOUBLE PRECISION NOT NULL,
    "applications" DOUBLE PRECISION NOT NULL,
    "cm_type" TEXT NOT NULL,
    "special_factor" DOUBLE PRECISION,
    "nd_type" TEXT NOT NULL,
    "substitute_count" INTEGER NOT NULL DEFAULT 1,
    "substitute_is_auto" BOOLEAN NOT NULL DEFAULT false,
    "unit_price" DOUBLE PRECISION NOT NULL,
    "nss_from_thuong" DOUBLE PRECISION,
    "nss_to_thuong" DOUBLE PRECISION,
    "nss_from_nep" DOUBLE PRECISION,
    "nss_to_nep" DOUBLE PRECISION,
    "nss_from_nhat" DOUBLE PRECISION,
    "nss_to_nhat" DOUBLE PRECISION,
    "stage_schedule_code" TEXT,
    "vol_per_ha" DOUBLE PRECISION NOT NULL,
    "val_per_ha" DOUBLE PRECISION NOT NULL,
    "p_thuong" DOUBLE PRECISION[],
    "p_nep" DOUBLE PRECISION[],
    "p_nhat" DOUBLE PRECISION[],

    CONSTRAINT "regimen_items_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "land_areas" (
    "id" TEXT NOT NULL,
    "dataset_id" TEXT NOT NULL,
    "ward_crop_id" INTEGER NOT NULL,
    "province_code" TEXT NOT NULL,
    "ward_code" TEXT,
    "src_province" TEXT NOT NULL,
    "src_ward" TEXT NOT NULL,
    "old_province" TEXT NOT NULL,
    "old_district" TEXT NOT NULL,
    "old_ward" TEXT NOT NULL,
    "region" TEXT NOT NULL,
    "crop_id" TEXT NOT NULL,
    "regimen_code" TEXT NOT NULL DEFAULT '',
    "tp_key" TEXT NOT NULL DEFAULT '',
    "regimen_key_1" TEXT NOT NULL DEFAULT '',
    "schedule_code_1" TEXT NOT NULL DEFAULT '',
    "regimen_key_2" TEXT NOT NULL DEFAULT '',
    "schedule_code_2" TEXT NOT NULL DEFAULT '',
    "allocation_ratio" DOUBLE PRECISION NOT NULL DEFAULT 1,
    "crop_area_ha" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "seasons" DOUBLE PRECISION NOT NULL DEFAULT 1,
    "cultivated_ha" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "base1" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "base2" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "tp_pct" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "vol" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "val" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "vol_m" DOUBLE PRECISION[],
    "val_m" DOUBLE PRECISION[],

    CONSTRAINT "land_areas_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ward_crop_stats" (
    "id" TEXT NOT NULL,
    "dataset_id" TEXT NOT NULL,
    "province_code" TEXT NOT NULL,
    "ward_code" TEXT,
    "crop_id" TEXT NOT NULL,
    "crop_group" TEXT NOT NULL,
    "crop_area_ha" DOUBLE PRECISION NOT NULL,
    "cultivated_ha" DOUBLE PRECISION NOT NULL,
    "vol" DOUBLE PRECISION NOT NULL,
    "val" DOUBLE PRECISION NOT NULL,
    "vol_m" DOUBLE PRECISION[],
    "val_m" DOUBLE PRECISION[],

    CONSTRAINT "ward_crop_stats_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "province_crop_stats" (
    "id" TEXT NOT NULL,
    "dataset_id" TEXT NOT NULL,
    "province_code" TEXT NOT NULL,
    "crop_id" TEXT NOT NULL,
    "crop_group" TEXT NOT NULL,
    "crop_area_ha" DOUBLE PRECISION NOT NULL,
    "cultivated_ha" DOUBLE PRECISION NOT NULL,
    "vol" DOUBLE PRECISION NOT NULL,
    "val" DOUBLE PRECISION NOT NULL,
    "vol_m" DOUBLE PRECISION[],
    "val_m" DOUBLE PRECISION[],
    "ward_count" INTEGER NOT NULL DEFAULT 0,

    CONSTRAINT "province_crop_stats_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "province_crop_product_stats" (
    "id" TEXT NOT NULL,
    "dataset_id" TEXT NOT NULL,
    "province_code" TEXT NOT NULL,
    "crop_id" TEXT NOT NULL,
    "crop_group" TEXT NOT NULL,
    "product_group" TEXT NOT NULL,
    "product_id" TEXT NOT NULL,
    "vol" DOUBLE PRECISION NOT NULL,
    "val" DOUBLE PRECISION NOT NULL,
    "vol_m" DOUBLE PRECISION[],
    "val_m" DOUBLE PRECISION[],

    CONSTRAINT "province_crop_product_stats_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ward_regimen_bases" (
    "id" TEXT NOT NULL,
    "dataset_id" TEXT NOT NULL,
    "province_code" TEXT NOT NULL,
    "ward_code" TEXT,
    "crop_id" TEXT NOT NULL,
    "regimen_key" TEXT NOT NULL,
    "tp_base_ha" DOUBLE PRECISION NOT NULL,

    CONSTRAINT "ward_regimen_bases_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "users_username_key" ON "users"("username");

-- CreateIndex
CREATE UNIQUE INDEX "users_username_lower_key" ON "users"("username_lower");

-- CreateIndex
CREATE INDEX "users_role_idx" ON "users"("role");

-- CreateIndex
CREATE INDEX "users_is_active_idx" ON "users"("is_active");

-- CreateIndex
CREATE INDEX "audit_logs_entity_created_at_idx" ON "audit_logs"("entity", "created_at");

-- CreateIndex
CREATE INDEX "audit_logs_user_id_created_at_idx" ON "audit_logs"("user_id", "created_at");

-- CreateIndex
CREATE INDEX "datasets_status_idx" ON "datasets"("status");

-- CreateIndex
CREATE UNIQUE INDEX "provinces_name_norm_key" ON "provinces"("name_norm");

-- CreateIndex
CREATE INDEX "wards_province_code_name_norm_idx" ON "wards"("province_code", "name_norm");

-- CreateIndex
CREATE INDEX "ward_crosswalk_method_idx" ON "ward_crosswalk"("method");

-- CreateIndex
CREATE UNIQUE INDEX "ward_crosswalk_src_province_src_ward_key" ON "ward_crosswalk"("src_province", "src_ward");

-- CreateIndex
CREATE UNIQUE INDEX "crops_code_key" ON "crops"("code");

-- CreateIndex
CREATE UNIQUE INDEX "crops_label_key" ON "crops"("label");

-- CreateIndex
CREATE INDEX "crops_crop_group_idx" ON "crops"("crop_group");

-- CreateIndex
CREATE UNIQUE INDEX "products_name_key" ON "products"("name");

-- CreateIndex
CREATE INDEX "products_product_group_idx" ON "products"("product_group");

-- CreateIndex
CREATE UNIQUE INDEX "agents_customer_code_key" ON "agents"("customer_code");

-- CreateIndex
CREATE INDEX "agents_province_code_idx" ON "agents"("province_code");

-- CreateIndex
CREATE INDEX "agents_ward_code_idx" ON "agents"("ward_code");

-- CreateIndex
CREATE INDEX "agents_region_idx" ON "agents"("region");

-- CreateIndex
CREATE INDEX "agents_sales_person_idx" ON "agents"("sales_person");

-- CreateIndex
CREATE UNIQUE INDEX "product_prices_dataset_id_product_id_key" ON "product_prices"("dataset_id", "product_id");

-- CreateIndex
CREATE UNIQUE INDEX "params_dataset_id_category_key_key" ON "params"("dataset_id", "category", "key");

-- CreateIndex
CREATE UNIQUE INDEX "season_profiles_dataset_id_key_key" ON "season_profiles"("dataset_id", "key");

-- CreateIndex
CREATE UNIQUE INDEX "planting_schedules_dataset_id_schedule_code_key" ON "planting_schedules"("dataset_id", "schedule_code");

-- CreateIndex
CREATE INDEX "regimen_items_dataset_id_regimen_code_idx" ON "regimen_items"("dataset_id", "regimen_code");

-- CreateIndex
CREATE INDEX "regimen_items_dataset_id_product_id_idx" ON "regimen_items"("dataset_id", "product_id");

-- CreateIndex
CREATE INDEX "land_areas_dataset_id_province_code_crop_id_idx" ON "land_areas"("dataset_id", "province_code", "crop_id");

-- CreateIndex
CREATE INDEX "land_areas_dataset_id_ward_code_crop_id_idx" ON "land_areas"("dataset_id", "ward_code", "crop_id");

-- CreateIndex
CREATE INDEX "land_areas_dataset_id_ward_crop_id_idx" ON "land_areas"("dataset_id", "ward_crop_id");

-- CreateIndex
CREATE INDEX "ward_crop_stats_dataset_id_province_code_crop_id_idx" ON "ward_crop_stats"("dataset_id", "province_code", "crop_id");

-- CreateIndex
CREATE INDEX "ward_crop_stats_dataset_id_ward_code_idx" ON "ward_crop_stats"("dataset_id", "ward_code");

-- CreateIndex
CREATE INDEX "province_crop_stats_dataset_id_crop_group_idx" ON "province_crop_stats"("dataset_id", "crop_group");

-- CreateIndex
CREATE UNIQUE INDEX "province_crop_stats_dataset_id_province_code_crop_id_key" ON "province_crop_stats"("dataset_id", "province_code", "crop_id");

-- CreateIndex
CREATE INDEX "province_crop_product_stats_dataset_id_province_code_crop_i_idx" ON "province_crop_product_stats"("dataset_id", "province_code", "crop_id");

-- CreateIndex
CREATE INDEX "province_crop_product_stats_dataset_id_product_id_idx" ON "province_crop_product_stats"("dataset_id", "product_id");

-- CreateIndex
CREATE INDEX "province_crop_product_stats_dataset_id_product_group_idx" ON "province_crop_product_stats"("dataset_id", "product_group");

-- CreateIndex
CREATE INDEX "ward_regimen_bases_dataset_id_ward_code_crop_id_idx" ON "ward_regimen_bases"("dataset_id", "ward_code", "crop_id");

-- CreateIndex
CREATE INDEX "ward_regimen_bases_dataset_id_province_code_crop_id_idx" ON "ward_regimen_bases"("dataset_id", "province_code", "crop_id");

-- AddForeignKey
ALTER TABLE "user_locations" ADD CONSTRAINT "user_locations_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "tracking_watchlists" ADD CONSTRAINT "tracking_watchlists_admin_user_id_fkey" FOREIGN KEY ("admin_user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "tracking_watchlists" ADD CONSTRAINT "tracking_watchlists_tracked_user_id_fkey" FOREIGN KEY ("tracked_user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "audit_logs" ADD CONSTRAINT "audit_logs_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "wards" ADD CONSTRAINT "wards_province_code_fkey" FOREIGN KEY ("province_code") REFERENCES "provinces"("code") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ward_crosswalk" ADD CONSTRAINT "ward_crosswalk_province_code_fkey" FOREIGN KEY ("province_code") REFERENCES "provinces"("code") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ward_crosswalk" ADD CONSTRAINT "ward_crosswalk_ward_code_fkey" FOREIGN KEY ("ward_code") REFERENCES "wards"("code") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "agents" ADD CONSTRAINT "agents_province_code_fkey" FOREIGN KEY ("province_code") REFERENCES "provinces"("code") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "agents" ADD CONSTRAINT "agents_ward_code_fkey" FOREIGN KEY ("ward_code") REFERENCES "wards"("code") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "product_prices" ADD CONSTRAINT "product_prices_dataset_id_fkey" FOREIGN KEY ("dataset_id") REFERENCES "datasets"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "product_prices" ADD CONSTRAINT "product_prices_product_id_fkey" FOREIGN KEY ("product_id") REFERENCES "products"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "params" ADD CONSTRAINT "params_dataset_id_fkey" FOREIGN KEY ("dataset_id") REFERENCES "datasets"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "season_profiles" ADD CONSTRAINT "season_profiles_dataset_id_fkey" FOREIGN KEY ("dataset_id") REFERENCES "datasets"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "planting_schedules" ADD CONSTRAINT "planting_schedules_dataset_id_fkey" FOREIGN KEY ("dataset_id") REFERENCES "datasets"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "regimen_items" ADD CONSTRAINT "regimen_items_dataset_id_fkey" FOREIGN KEY ("dataset_id") REFERENCES "datasets"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "regimen_items" ADD CONSTRAINT "regimen_items_product_id_fkey" FOREIGN KEY ("product_id") REFERENCES "products"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "land_areas" ADD CONSTRAINT "land_areas_dataset_id_fkey" FOREIGN KEY ("dataset_id") REFERENCES "datasets"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "land_areas" ADD CONSTRAINT "land_areas_province_code_fkey" FOREIGN KEY ("province_code") REFERENCES "provinces"("code") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "land_areas" ADD CONSTRAINT "land_areas_ward_code_fkey" FOREIGN KEY ("ward_code") REFERENCES "wards"("code") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "land_areas" ADD CONSTRAINT "land_areas_crop_id_fkey" FOREIGN KEY ("crop_id") REFERENCES "crops"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ward_crop_stats" ADD CONSTRAINT "ward_crop_stats_dataset_id_fkey" FOREIGN KEY ("dataset_id") REFERENCES "datasets"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ward_crop_stats" ADD CONSTRAINT "ward_crop_stats_province_code_fkey" FOREIGN KEY ("province_code") REFERENCES "provinces"("code") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ward_crop_stats" ADD CONSTRAINT "ward_crop_stats_ward_code_fkey" FOREIGN KEY ("ward_code") REFERENCES "wards"("code") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ward_crop_stats" ADD CONSTRAINT "ward_crop_stats_crop_id_fkey" FOREIGN KEY ("crop_id") REFERENCES "crops"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "province_crop_stats" ADD CONSTRAINT "province_crop_stats_dataset_id_fkey" FOREIGN KEY ("dataset_id") REFERENCES "datasets"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "province_crop_stats" ADD CONSTRAINT "province_crop_stats_province_code_fkey" FOREIGN KEY ("province_code") REFERENCES "provinces"("code") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "province_crop_stats" ADD CONSTRAINT "province_crop_stats_crop_id_fkey" FOREIGN KEY ("crop_id") REFERENCES "crops"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "province_crop_product_stats" ADD CONSTRAINT "province_crop_product_stats_dataset_id_fkey" FOREIGN KEY ("dataset_id") REFERENCES "datasets"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "province_crop_product_stats" ADD CONSTRAINT "province_crop_product_stats_province_code_fkey" FOREIGN KEY ("province_code") REFERENCES "provinces"("code") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "province_crop_product_stats" ADD CONSTRAINT "province_crop_product_stats_crop_id_fkey" FOREIGN KEY ("crop_id") REFERENCES "crops"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "province_crop_product_stats" ADD CONSTRAINT "province_crop_product_stats_product_id_fkey" FOREIGN KEY ("product_id") REFERENCES "products"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ward_regimen_bases" ADD CONSTRAINT "ward_regimen_bases_dataset_id_fkey" FOREIGN KEY ("dataset_id") REFERENCES "datasets"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ward_regimen_bases" ADD CONSTRAINT "ward_regimen_bases_province_code_fkey" FOREIGN KEY ("province_code") REFERENCES "provinces"("code") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ward_regimen_bases" ADD CONSTRAINT "ward_regimen_bases_ward_code_fkey" FOREIGN KEY ("ward_code") REFERENCES "wards"("code") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ward_regimen_bases" ADD CONSTRAINT "ward_regimen_bases_crop_id_fkey" FOREIGN KEY ("crop_id") REFERENCES "crops"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
