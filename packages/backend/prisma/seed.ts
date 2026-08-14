// Prisma seed script.
// Run with: npm run prisma:seed --workspace=packages/backend
// Creates an initial admin user and populates exchanges + stocks (B3, NYSE, NASDAQ).

import { PrismaClient, Role } from '@prisma/client';
import bcrypt from 'bcryptjs';
import { ALL_TICKERS, EXCHANGES } from '../src/services/marketDataService';

const prisma = new PrismaClient();

async function main() {
  const adminEmail = process.env.SEED_ADMIN_EMAIL ?? 'admin@stockmonitor.com';
  const adminPassword = process.env.SEED_ADMIN_PASSWORD ?? 'Admin@123';
  const adminName = process.env.SEED_ADMIN_NAME ?? 'Administrator';

  const passwordHash = await bcrypt.hash(adminPassword, 10);

  const admin = await prisma.user.upsert({
    where: { email: adminEmail },
    update: {},
    create: {
      email: adminEmail,
      name: adminName,
      passwordHash,
      role: Role.ADMIN,
    },
  });
  console.log(`Seeded admin user: ${admin.email}`);

  const exchangeIds: Record<string, string> = {};
  for (const info of Object.values(EXCHANGES)) {
    const exchange = await prisma.stockExchange.upsert({
      where: { code: info.code },
      update: {
        name: info.name,
        country: info.country,
        countryCode: info.countryCode,
        currency: info.currency,
        timezone: info.timezone,
        openTime: info.openTime,
        closeTime: info.closeTime,
      },
      create: {
        code: info.code,
        name: info.name,
        country: info.country,
        countryCode: info.countryCode,
        currency: info.currency,
        timezone: info.timezone,
        openTime: info.openTime,
        closeTime: info.closeTime,
      },
    });
    exchangeIds[info.code] = exchange.id;
  }
  console.log(`Seeded ${Object.keys(exchangeIds).length} exchanges (B3, NYSE, NASDAQ)`);

  for (const t of ALL_TICKERS) {
    const exchangeId = exchangeIds[t.exchange];
    const existing = await prisma.stock.findFirst({ where: { ticker: t.ticker, exchangeId } });
    if (existing) {
      await prisma.stock.update({
        where: { id: existing.id },
        data: { name: t.name, sector: t.sector, assetType: t.assetType },
      });
    } else {
      await prisma.stock.create({
        data: { ticker: t.ticker, name: t.name, sector: t.sector, assetType: t.assetType, exchangeId },
      });
    }
  }
  console.log(`Seeded ${ALL_TICKERS.length} assets across B3, NYSE and NASDAQ (stocks + FIIs)`);
}

main()
  .catch((err) => {
    console.error('Seed failed:', err);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
