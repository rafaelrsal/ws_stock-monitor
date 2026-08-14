-- AlterTable
ALTER TABLE "PortfolioStock" ADD COLUMN     "purchasePrice" DOUBLE PRECISION,
ADD COLUMN     "purchasedAt" TIMESTAMP(3),
ADD COLUMN     "quantity" DOUBLE PRECISION;
