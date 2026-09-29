-- AlterTable
ALTER TABLE "menu_categories" ADD COLUMN     "translations" JSONB;

-- AlterTable
ALTER TABLE "menu_items" ADD COLUMN     "translations" JSONB;

-- AlterTable
ALTER TABLE "modifier_groups" ADD COLUMN     "translations" JSONB;

-- AlterTable
ALTER TABLE "modifiers" ADD COLUMN     "translations" JSONB;
