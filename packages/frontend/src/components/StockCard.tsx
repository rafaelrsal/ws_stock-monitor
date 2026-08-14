import { formatPriceForExchange } from '../types';
import type { StockQuote } from '../types';

interface StockCardProps {
  ticker: string;
  name?: string;
  quote?: StockQuote;
  onRemove?: () => void;
}

/** Reusable card showing ticker, live price, change %, and a sparkline placeholder. */
export default function StockCard({ ticker, name, quote, onRemove }: StockCardProps) {
  const isPositive = (quote?.changePercent ?? 0) >= 0;

  return (
    <div className="relative rounded-lg border border-gray-200 bg-white p-4 shadow-sm">
      {onRemove && (
        <button
          onClick={onRemove}
          aria-label={`Remove ${ticker}`}
          className="absolute right-2 top-2 text-gray-400 hover:text-red-500"
        >
          &times;
        </button>
      )}

      <div className="flex items-baseline justify-between">
        <span className="text-lg font-bold text-gray-900">
          {ticker}
          {quote?.exchange && (
            <span className="ml-1.5 align-middle text-xs font-normal text-gray-400">
              {quote.exchange === 'B3' ? '🇧🇷' : '🇺🇸'} {quote.exchange}
            </span>
          )}
        </span>
        <span
          className={`rounded-full px-2 py-0.5 text-xs font-semibold ${
            isPositive ? 'bg-green-100 text-green-700' : 'bg-red-100 text-red-700'
          }`}
        >
          {isPositive ? '+' : ''}
          {quote?.changePercent?.toFixed(2) ?? '0.00'}%
        </span>
      </div>

      {name && <p className="truncate text-xs text-gray-500">{name}</p>}

      <p className="mt-2 text-2xl font-semibold text-gray-900">
        {quote ? formatPriceForExchange(quote.price, quote.exchange) : '—'}
      </p>

      {/* Sparkline placeholder - TODO: replace with a real chart (e.g. recharts) once historical data is tracked */}
      <div className="mt-3 flex h-10 items-end gap-0.5 opacity-60">
        {Array.from({ length: 20 }).map((_, i) => (
          <div
            key={i}
            className={`flex-1 rounded-t ${isPositive ? 'bg-green-300' : 'bg-red-300'}`}
            style={{ height: `${20 + Math.random() * 80}%` }}
          />
        ))}
      </div>
    </div>
  );
}
