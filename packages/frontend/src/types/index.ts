export type Role = 'ADMIN' | 'USER' | 'USER_PREMIUM_P1';
export type AlertStatus = 'ACTIVE' | 'TRIGGERED' | 'DISMISSED';
export type NotificationChannelType = 'BROWSER_PUSH' | 'EMAIL' | 'SMS';
export type AssetType = 'STOCK' | 'FII';
export type ExchangeCode = 'B3' | 'NYSE' | 'NASDAQ';

export const ROLE_LABELS: Record<Role, string> = {
  ADMIN: 'Admin',
  USER: 'User',
  USER_PREMIUM_P1: 'User Premium P1',
};

export const ASSET_TYPE_LABELS: Record<AssetType, string> = {
  STOCK: 'Ação',
  FII: 'FII',
};

export interface Exchange {
  id: string;
  code: ExchangeCode;
  name: string;
  country: string;
  countryCode: string;
  currency: string;
  timezone: string;
  openTime: string;
  closeTime: string;
  isActive: boolean;
  createdAt: string;
  flag?: string;
  currencySymbol?: string;
  isOpen?: boolean;
}

export const EXCHANGE_FLAGS: Record<ExchangeCode, string> = {
  B3: '🇧🇷',
  NYSE: '🇺🇸',
  NASDAQ: '🇺🇸',
};

export const EXCHANGE_CURRENCY_SYMBOLS: Record<ExchangeCode, string> = {
  B3: 'R$',
  NYSE: '$',
  NASDAQ: '$',
};

export const EXCHANGE_CURRENCIES: Record<ExchangeCode, string> = {
  B3: 'BRL',
  NYSE: 'USD',
  NASDAQ: 'USD',
};

/** Formats a price using the correct locale/currency for the given exchange (R$ 1.234,56 vs $1,234.56). */
export function formatPriceForExchange(price: number, exchangeCode: ExchangeCode): string {
  if (exchangeCode === 'B3') {
    return price.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
  }
  return price.toLocaleString('en-US', { style: 'currency', currency: 'USD' });
}

export interface User {
  id: string;
  email: string;
  name: string;
  displayName: string | null;
  role: Role;
  isActive: boolean;
  createdAt: string;
}

export interface Stock {
  id: string;
  ticker: string;
  name: string;
  sector: string | null;
  assetType: AssetType;
  exchangeId?: string;
  exchange?: Exchange;
  createdAt: string;
}

export interface PortfolioStock {
  id: string;
  portfolioId: string;
  stockId: string;
  stock: Stock;
  addedAt: string;
  notes: string | null;
  isFavorite: boolean;
  purchasePrice: number | null;
  quantity: number | null;
  purchasedAt: string | null;
}

export interface Portfolio {
  id: string;
  name: string;
  refreshInterval: number;
  userId: string;
  stocks: PortfolioStock[];
  createdAt: string;
  updatedAt: string;
}

export interface Alert {
  id: string;
  userId: string;
  stockId: string;
  stock: Stock;
  upperLimit: number | null;
  lowerLimit: number | null;
  status: AlertStatus;
  triggeredAt: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface UserNotificationChannel {
  id: string;
  userId: string;
  channel: NotificationChannelType;
  config: Record<string, unknown>;
  isActive: boolean;
  createdAt: string;
}

export interface NotificationLog {
  id: string;
  userId: string;
  alertId: string;
  channel: NotificationChannelType;
  message: string;
  sentAt: string;
  success: boolean;
  error: string | null;
}

export interface StockQuote {
  ticker: string;
  price: number;
  previousClose: number;
  open: number;
  high: number;
  low: number;
  change: number;
  changePercent: number;
  volume: number;
  assetType: AssetType;
  exchange: ExchangeCode;
  currency: string;
  currencySymbol: string;
  timestamp: number;
}

export interface PriceUpdateEvent {
  portfolioId: string;
  quotes: StockQuote[];
  timestamp: number;
}

export const REFRESH_INTERVAL_OPTIONS = [
  { label: '5s', value: 5 },
  { label: '10s', value: 10 },
  { label: '30s', value: 30 },
  { label: '1m', value: 60 },
  { label: '5m', value: 300 },
] as const;
