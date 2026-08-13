-- CreateEnum
CREATE TYPE "AssetType" AS ENUM ('STOCK', 'FII');

-- AlterTable
ALTER TABLE "Stock" ADD COLUMN     "assetType" "AssetType" NOT NULL DEFAULT 'STOCK';
