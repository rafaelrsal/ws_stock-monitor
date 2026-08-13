import dotenv from 'dotenv';
import path from 'path';

// Load .env from backend package first, then fall back to root .env
dotenv.config({ path: path.resolve(__dirname, '../../.env') });
dotenv.config();

function required(name: string, fallback?: string): string {
  const value = process.env[name] ?? fallback;
  if (value === undefined) {
    throw new Error(`Missing required environment variable: ${name}`);
  }
  return value;
}

// CLIENT_URL may contain a single origin or a comma-separated list of origins
// (e.g. local dev + the deployed Azure Static Web App URL). clientUrls is the
// parsed list used for CORS checks; clientUrl keeps the first entry for any
// legacy single-origin usage.
const rawClientUrl = process.env.CLIENT_URL ?? 'http://localhost:5173';
const clientUrls = rawClientUrl
  .split(',')
  .map((origin) => origin.trim())
  .filter(Boolean);

export const env = {
  nodeEnv: process.env.NODE_ENV ?? 'development',
  port: parseInt(process.env.PORT ?? '4000', 10),
  clientUrl: clientUrls[0] ?? 'http://localhost:5173',
  clientUrls,

  databaseUrl: required('DATABASE_URL', 'postgresql://postgres:postgres@localhost:5432/b3_stock_monitor?schema=public'),

  jwt: {
    accessSecret: required('JWT_ACCESS_SECRET', 'change_me_access_secret'),
    refreshSecret: required('JWT_REFRESH_SECRET', 'change_me_refresh_secret'),
    accessExpiresIn: process.env.JWT_ACCESS_EXPIRES_IN ?? '15m',
    refreshExpiresIn: process.env.JWT_REFRESH_EXPIRES_IN ?? '7d',
  },

  vapid: {
    publicKey: process.env.VAPID_PUBLIC_KEY ?? '',
    privateKey: process.env.VAPID_PRIVATE_KEY ?? '',
    subject: process.env.VAPID_SUBJECT ?? 'mailto:admin@stockmonitor.com',
  },

  email: {
    provider: process.env.EMAIL_PROVIDER ?? 'placeholder',
    apiKey: process.env.EMAIL_API_KEY ?? '',
    from: process.env.EMAIL_FROM ?? 'noreply@stockmonitor.com',
  },

  sms: {
    provider: process.env.SMS_PROVIDER ?? 'placeholder',
    apiKey: process.env.SMS_API_KEY ?? '',
    fromNumber: process.env.SMS_FROM_NUMBER ?? '',
  },

  seed: {
    adminEmail: process.env.SEED_ADMIN_EMAIL ?? 'admin@stockmonitor.com',
    adminPassword: process.env.SEED_ADMIN_PASSWORD ?? 'Admin@123',
    adminName: process.env.SEED_ADMIN_NAME ?? 'Administrator',
  },
};
