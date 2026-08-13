// Prisma seed script.
// Run with: npm run prisma:seed --workspace=packages/backend
// Creates an initial admin user and populates the stocks table with B3 tickers.

import { PrismaClient, Role } from '@prisma/client';
import bcrypt from 'bcryptjs';
import { ALL_TICKERS } from '../src/services/b3DataService';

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

  for (const t of ALL_TICKERS) {
    await prisma.stock.upsert({
      where: { ticker: t.ticker },
      update: { name: t.name, sector: t.sector, assetType: t.assetType },
      create: { ticker: t.ticker, name: t.name, sector: t.sector, assetType: t.assetType },
    });
  }
  console.log(`Seeded ${ALL_TICKERS.length} B3 assets (stocks + FIIs)`);
}

main()
  .catch((err) => {
    console.error('Seed failed:', err);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
