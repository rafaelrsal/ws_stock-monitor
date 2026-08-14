-- CreateEnum
CREATE TYPE "ExchangeCode" AS ENUM ('B3', 'NYSE', 'NASDAQ');

-- CreateTable
CREATE TABLE "StockExchange" (
    "id" TEXT NOT NULL,
    "code" "ExchangeCode" NOT NULL,
    "name" TEXT NOT NULL,
    "country" TEXT NOT NULL,
    "countryCode" TEXT NOT NULL,
    "currency" TEXT NOT NULL,
    "timezone" TEXT NOT NULL,
    "openTime" TEXT NOT NULL,
    "closeTime" TEXT NOT NULL,
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "StockExchange_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "StockExchange_code_key" ON "StockExchange"("code");

-- Seed the B3 exchange row so existing Stock rows (all B3 tickers/FIIs) can be
-- backfilled with a valid exchangeId before the column is made NOT NULL below.
INSERT INTO "StockExchange" ("id", "code", "name", "country", "countryCode", "currency", "timezone", "openTime", "closeTime", "isActive")
VALUES (
    gen_random_uuid()::text,
    'B3',
    'B3 - Brasil, Bolsa, Balcão',
    'Brazil',
    'BR',
    'BRL',
    'America/Sao_Paulo',
    '10:00',
    '17:00',
    true
);

-- Seed NYSE and NASDAQ rows up front too, so the application (and seed script)
-- can rely on them existing immediately after migration, even before the
-- seed script runs again.
INSERT INTO "StockExchange" ("id", "code", "name", "country", "countryCode", "currency", "timezone", "openTime", "closeTime", "isActive")
VALUES (
    gen_random_uuid()::text,
    'NYSE',
    'New York Stock Exchange',
    'United States',
    'US',
    'USD',
    'America/New_York',
    '09:30',
    '16:00',
    true
);

INSERT INTO "StockExchange" ("id", "code", "name", "country", "countryCode", "currency", "timezone", "openTime", "closeTime", "isActive")
VALUES (
    gen_random_uuid()::text,
    'NASDAQ',
    'NASDAQ',
    'United States',
    'US',
    'USD',
    'America/New_York',
    '09:30',
    '16:00',
    true
);

-- AlterTable: add exchangeId as nullable first, backfill, then enforce NOT NULL.
ALTER TABLE "Stock" ADD COLUMN "exchangeId" TEXT;

UPDATE "Stock" SET "exchangeId" = (SELECT "id" FROM "StockExchange" WHERE "code" = 'B3' LIMIT 1)
WHERE "exchangeId" IS NULL;

ALTER TABLE "Stock" ALTER COLUMN "exchangeId" SET NOT NULL;

-- DropIndex (old ticker-only unique constraint)
DROP INDEX "Stock_ticker_key";

-- CreateIndex (new composite unique constraint)
CREATE UNIQUE INDEX "Stock_ticker_exchangeId_key" ON "Stock"("ticker", "exchangeId");

-- AddForeignKey
ALTER TABLE "Stock" ADD CONSTRAINT "Stock_exchangeId_fkey" FOREIGN KEY ("exchangeId") REFERENCES "StockExchange"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
