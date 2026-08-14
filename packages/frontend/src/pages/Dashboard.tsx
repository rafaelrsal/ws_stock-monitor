import { useMemo, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  Line,
  LineChart,
  Bar,
  BarChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
  CartesianGrid,
  Legend,
  Cell,
} from 'recharts';
import { apiClient } from '../api/client';
import { usePortfolioScope } from '../hooks/usePortfolioScope';
import { useStockSocket } from '../hooks/useStockSocket';
import { useAlerts } from '../hooks/useAlerts';
import { REFRESH_INTERVAL_OPTIONS, EXCHANGE_FLAGS, formatPriceForExchange } from '../types';
import type { StockQuote, AssetType, Exchange, ExchangeCode } from '../types';

const CHART_COLORS = ['#2563eb', '#16a34a', '#dc2626', '#9333ea', '#ea580c', '#0891b2', '#ca8a04', '#db2777', '#4f46e5', '#65a30d'];
const SECTOR_COLORS = ['#2563eb', '#16a34a', '#dc2626', '#9333ea', '#ea580c', '#0891b2', '#ca8a04', '#db2777'];

function formatCurrency(value: number | undefined) {
  if (value === undefined) return '—';
  return value.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
}

function formatTime(ts: number) {
  return new Date(ts).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit', second: '2-digit' });
}

function formatVolume(value: number | undefined) {
  if (value === undefined) return '—';
  if (value >= 1_000_000) return `${(value / 1_000_000).toFixed(1)}M`;
  if (value >= 1_000) return `${(value / 1_000).toFixed(0)}K`;
  return String(value);
}

type SortKey = 'ticker' | 'name' | 'price' | 'change' | 'changePercent' | 'low' | 'high';
type AssetFilter = 'ALL' | AssetType;
type ExchangeFilter = 'ALL' | ExchangeCode;

export default function Dashboard() {
  const { selectedPortfolio } = usePortfolioScope();
  const { quotes, history, connected, setRefreshInterval } = useStockSocket(selectedPortfolio?.id);
  const { alertsQuery } = useAlerts();
  const queryClient = useQueryClient();

  const { data: exchanges } = useQuery({
    queryKey: ['exchanges'],
    queryFn: async () => {
      const { data } = await apiClient.get<{ exchanges: Exchange[] }>('/exchanges');
      return data.exchanges;
    },
    staleTime: 60_000,
  });

  const [sortKey, setSortKey] = useState<SortKey>('ticker');
  const [sortDir, setSortDir] = useState<'asc' | 'desc'>('asc');
  const [visibleTickers, setVisibleTickers] = useState<Set<string>>(new Set());
  const [assetFilter, setAssetFilter] = useState<AssetFilter>('ALL');
  const [exchangeFilter, setExchangeFilter] = useState<ExchangeFilter>('ALL');

  const updateInterval = useMutation({
    mutationFn: async (refreshInterval: number) => {
      await apiClient.put(`/portfolios/${selectedPortfolio?.id}`, { refreshInterval });
    },
    onSuccess: (_data, refreshInterval) => {
      setRefreshInterval(refreshInterval);
      queryClient.invalidateQueries({ queryKey: ['portfolios'] });
    },
  });

  const allTickers = useMemo(
    () => selectedPortfolio?.stocks.map((ps) => ps.stock.ticker) ?? [],
    [selectedPortfolio]
  );

  const stocksByTicker = useMemo(() => {
    const map = new Map<string, { assetType: AssetType; name: string; sector: string | null; exchange?: Exchange }>();
    for (const ps of selectedPortfolio?.stocks ?? []) {
      map.set(ps.stock.ticker, {
        assetType: ps.stock.assetType,
        name: ps.stock.name,
        sector: ps.stock.sector,
        exchange: ps.stock.exchange,
      });
    }
    return map;
  }, [selectedPortfolio]);

  const tickers = useMemo(
    () =>
      allTickers.filter((t) => {
        const s = stocksByTicker.get(t);
        if (assetFilter !== 'ALL' && s?.assetType !== assetFilter) return false;
        if (exchangeFilter !== 'ALL' && s?.exchange?.code !== exchangeFilter) return false;
        return true;
      }),
    [allTickers, assetFilter, exchangeFilter, stocksByTicker]
  );

  const rows = useMemo(() => {
    if (!selectedPortfolio) return [];
    return selectedPortfolio.stocks
      .filter((ps) => assetFilter === 'ALL' || ps.stock.assetType === assetFilter)
      .filter((ps) => exchangeFilter === 'ALL' || ps.stock.exchange?.code === exchangeFilter)
      .map((ps) => {
        const quote: StockQuote | undefined = quotes[ps.stock.ticker];
        const sparkline = (history[ps.stock.ticker] ?? []).slice(-20).map((p) => ({ price: p.price }));
        return {
          ticker: ps.stock.ticker,
          name: ps.stock.name,
          price: quote?.price,
          change: quote?.change,
          changePercent: quote?.changePercent,
          low: quote?.low,
          high: quote?.high,
          volume: quote?.volume,
          sector: ps.stock.sector ?? 'Sem setor',
          exchange: ps.stock.exchange?.code ?? quote?.exchange ?? 'B3',
          sparkline,
        };
      });
  }, [selectedPortfolio, quotes, history, assetFilter, exchangeFilter]);

  const sortedRows = useMemo(() => {
    const copy = [...rows];
    copy.sort((a, b) => {
      const aVal = a[sortKey];
      const bVal = b[sortKey];
      if (aVal === undefined && bVal === undefined) return 0;
      if (aVal === undefined) return 1;
      if (bVal === undefined) return -1;
      if (typeof aVal === 'string' || typeof bVal === 'string') {
        return String(aVal).localeCompare(String(bVal)) * (sortDir === 'asc' ? 1 : -1);
      }
      return (Number(aVal) - Number(bVal)) * (sortDir === 'asc' ? 1 : -1);
    });
    return copy;
  }, [rows, sortKey, sortDir]);

  const rankedByChange = useMemo(
    () => rows.filter((r) => r.changePercent !== undefined).sort((a, b) => (b.changePercent! - a.changePercent!)),
    [rows]
  );
  const topGainers = rankedByChange.slice(0, 3).filter((r) => r.changePercent! > 0);
  const topLosers = [...rankedByChange].reverse().slice(0, 3).filter((r) => r.changePercent! < 0);
  const mostTraded = useMemo(
    () =>
      [...rows]
        .filter((r) => r.volume !== undefined)
        .sort((a, b) => (b.volume ?? 0) - (a.volume ?? 0))
        .slice(0, 3),
    [rows]
  );

  const portfolioAlerts = useMemo(() => {
    const alerts = alertsQuery.data ?? [];
    return alerts.filter((a) => allTickers.includes(a.stock.ticker));
  }, [alertsQuery.data, allTickers]);
  const activeAlertsCount = portfolioAlerts.filter((a) => a.status === 'ACTIVE').length;
  const triggeredAlerts = portfolioAlerts
    .filter((a) => a.status === 'TRIGGERED')
    .sort((a, b) => (b.triggeredAt ?? '').localeCompare(a.triggeredAt ?? ''))
    .slice(0, 5);

  // Merge all per-ticker histories into one array of rows keyed by timestamp for the chart.
  const chartData = useMemo(() => {
    type ChartRow = { time: number; timeLabel: string; [ticker: string]: number | string };
    const timeMap = new Map<number, ChartRow>();
    for (const ticker of tickers) {
      const points = history[ticker] ?? [];
      for (const point of points) {
        const entry = timeMap.get(point.time) ?? { time: point.time, timeLabel: formatTime(point.time) };
        entry[ticker] = point.price;
        timeMap.set(point.time, entry);
      }
    }
    return Array.from(timeMap.values()).sort((a, b) => a.time - b.time);
  }, [history, tickers]);

  const effectiveVisibleTickers = visibleTickers.size > 0 ? visibleTickers : new Set(tickers);

  // Sector distribution: count of stocks per sector within the current asset filter.
  const sectorDistribution = useMemo(() => {
    const counts = new Map<string, number>();
    for (const r of rows) {
      counts.set(r.sector, (counts.get(r.sector) ?? 0) + 1);
    }
    return Array.from(counts.entries())
      .map(([sector, count]) => ({ sector, count }))
      .sort((a, b) => b.count - a.count);
  }, [rows]);

  // Performance comparison: % change for every stock, sorted best to worst.
  const performanceData = useMemo(
    () =>
      rows
        .filter((r) => r.changePercent !== undefined)
        .map((r) => ({ ticker: r.ticker, changePercent: r.changePercent! }))
        .sort((a, b) => b.changePercent - a.changePercent),
    [rows]
  );

  // Market overview: aggregate portfolio metrics (simplified - price sum, not quantity-weighted).
  const marketOverview = useMemo(() => {
    const withPrice = rows.filter((r) => r.price !== undefined);
    const totalValue = withPrice.reduce((sum, r) => sum + (r.price ?? 0), 0);
    const withChange = rows.filter((r) => r.changePercent !== undefined);
    const avgChangePercent =
      withChange.length > 0 ? withChange.reduce((sum, r) => sum + (r.changePercent ?? 0), 0) / withChange.length : 0;
    const up = withChange.filter((r) => (r.changePercent ?? 0) >= 0).length;
    const down = withChange.filter((r) => (r.changePercent ?? 0) < 0).length;
    const best = rankedByChange[0];
    const worst = rankedByChange[rankedByChange.length - 1];
    return { totalValue, avgChangePercent, up, down, best, worst };
  }, [rows, rankedByChange]);

  // Global Market Overview: per-exchange stats (all stocks in the portfolio, regardless of the current filters).
  const globalMarketOverview = useMemo(() => {
    const byExchange = new Map<ExchangeCode, { count: number; changeSum: number; changeCount: number }>();
    for (const ps of selectedPortfolio?.stocks ?? []) {
      const code = ps.stock.exchange?.code ?? 'B3';
      const entry = byExchange.get(code) ?? { count: 0, changeSum: 0, changeCount: 0 };
      entry.count += 1;
      const changePercent = quotes[ps.stock.ticker]?.changePercent;
      if (changePercent !== undefined) {
        entry.changeSum += changePercent;
        entry.changeCount += 1;
      }
      byExchange.set(code, entry);
    }
    return (['B3', 'NYSE', 'NASDAQ'] as ExchangeCode[])
      .map((code) => {
        const entry = byExchange.get(code);
        const exchangeInfo = exchanges?.find((e) => e.code === code);
        return {
          code,
          count: entry?.count ?? 0,
          avgChangePercent: entry && entry.changeCount > 0 ? entry.changeSum / entry.changeCount : 0,
          isOpen: exchangeInfo?.isOpen ?? false,
        };
      })
      .filter((e) => e.count > 0);
  }, [selectedPortfolio, quotes, exchanges]);

  // Cross-Exchange Comparison: average % change per exchange, for the chart below.
  const crossExchangeData = useMemo(
    () => globalMarketOverview.map((e) => ({ exchange: e.code, avgChangePercent: e.avgChangePercent })),
    [globalMarketOverview]
  );

  // Currency-Aware Portfolio Value: totals split by currency (BRL vs USD).
  const currencyTotals = useMemo(() => {
    let brl = 0;
    let usd = 0;
    for (const ps of selectedPortfolio?.stocks ?? []) {
      const price = quotes[ps.stock.ticker]?.price;
      if (price === undefined) continue;
      if ((ps.stock.exchange?.code ?? 'B3') === 'B3') {
        brl += price;
      } else {
        usd += price;
      }
    }
    return { brl, usd };
  }, [selectedPortfolio, quotes]);

  // Portfolio Value (purchase-based): Total Invested / Current Value / P&L, grouped by currency.
  const purchaseValueByCurrency = useMemo(() => {
    const groups: Record<'BRL' | 'USD', { invested: number; current: number; hasData: boolean }> = {
      BRL: { invested: 0, current: 0, hasData: false },
      USD: { invested: 0, current: 0, hasData: false },
    };
    for (const ps of selectedPortfolio?.stocks ?? []) {
      if (ps.purchasePrice == null || ps.quantity == null) continue;
      const currency: 'BRL' | 'USD' = (ps.stock.exchange?.code ?? 'B3') === 'B3' ? 'BRL' : 'USD';
      const currentPrice = quotes[ps.stock.ticker]?.price ?? ps.purchasePrice;
      groups[currency].invested += ps.purchasePrice * ps.quantity;
      groups[currency].current += currentPrice * ps.quantity;
      groups[currency].hasData = true;
    }
    return groups;
  }, [selectedPortfolio, quotes]);

  const hasPurchaseData = purchaseValueByCurrency.BRL.hasData || purchaseValueByCurrency.USD.hasData;

  function toggleTicker(ticker: string) {
    setVisibleTickers((prev) => {
      const base = prev.size > 0 ? prev : new Set(tickers);
      const next = new Set(base);
      if (next.has(ticker)) {
        next.delete(ticker);
      } else {
        next.add(ticker);
      }
      return next;
    });
  }
  function handleSort(key: SortKey) {
    if (sortKey === key) {
      setSortDir((d) => (d === 'asc' ? 'desc' : 'asc'));
    } else {
      setSortKey(key);
      setSortDir('asc');
    }
  }

  if (!selectedPortfolio) {
    return <p className="text-gray-500">Selecione uma carteira para ver o dashboard.</p>;
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-2xl font-bold text-gray-900">Dashboard</h1>
        <div className="flex flex-wrap items-center gap-3">
          <div className="flex items-center gap-2 rounded-md border border-gray-200 bg-white px-3 py-1.5 shadow-sm">
            <span
              className={`inline-block h-2 w-2 rounded-full ${
                connected ? 'animate-pulse bg-green-500' : 'bg-gray-300'
              }`}
            />
            <span className="text-xs text-gray-600">
              {connected ? `Atualizando a cada ${selectedPortfolio.refreshInterval}s` : 'Conectando...'}
            </span>
            <select
              value={selectedPortfolio.refreshInterval}
              onChange={(e) => updateInterval.mutate(Number(e.target.value))}
              disabled={updateInterval.isPending}
              className="rounded-md border border-gray-300 px-1.5 py-0.5 text-xs font-medium text-gray-700"
            >
              {REFRESH_INTERVAL_OPTIONS.map((opt) => (
                <option key={opt.value} value={opt.value}>
                  {opt.label}
                </option>
              ))}
            </select>
          </div>
          <div className="flex gap-1 rounded-md border border-gray-200 bg-white p-1 shadow-sm">
            {(
              [
                { key: 'ALL', label: 'Todos' },
                { key: 'STOCK', label: 'Ações' },
                { key: 'FII', label: 'FIIs' },
              ] as const
            ).map((f) => (
              <button
                key={f.key}
                onClick={() => setAssetFilter(f.key)}
                className={`rounded px-2.5 py-1 text-xs font-medium transition-colors ${
                  assetFilter === f.key ? 'bg-brand-600 text-white' : 'text-gray-500 hover:bg-gray-100'
                }`}
              >
                {f.label}
              </button>
            ))}
          </div>
          <div className="flex gap-1 rounded-md border border-gray-200 bg-white p-1 shadow-sm">
            {(
              [
                { key: 'ALL', label: 'Todas' },
                { key: 'B3', label: `B3 ${EXCHANGE_FLAGS.B3}` },
                { key: 'NYSE', label: `NYSE ${EXCHANGE_FLAGS.NYSE}` },
                { key: 'NASDAQ', label: `NASDAQ ${EXCHANGE_FLAGS.NASDAQ}` },
              ] as const
            ).map((f) => (
              <button
                key={f.key}
                onClick={() => setExchangeFilter(f.key)}
                className={`rounded px-2.5 py-1 text-xs font-medium transition-colors ${
                  exchangeFilter === f.key ? 'bg-brand-600 text-white' : 'text-gray-500 hover:bg-gray-100'
                }`}
              >
                {f.label}
              </button>
            ))}
          </div>
        </div>
      </div>

      {/* Portfolio Summary Card */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <SummaryCard label="Carteira" value={selectedPortfolio.name} />
        <SummaryCard label="Ações" value={String(rows.length)} />
        <SummaryCard label="Intervalo de Atualização" value={`${selectedPortfolio.refreshInterval}s`} />
        <SummaryCard
          label="Última Atualização"
          value={
            chartData.length > 0
              ? formatTime(chartData[chartData.length - 1].time)
              : '—'
          }
        />
      </div>

      {/* Global Market Overview - per exchange */}
      {globalMarketOverview.length > 0 && (
        <div className="rounded-lg border border-gray-200 bg-white p-4 shadow-sm">
          <h2 className="mb-3 text-sm font-semibold uppercase tracking-wide text-gray-700">Visão Geral por Bolsa</h2>
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
            {globalMarketOverview.map((e) => (
              <div key={e.code} className="rounded-md border border-gray-100 bg-gray-50 p-3">
                <p className="text-sm font-semibold text-gray-900">
                  {EXCHANGE_FLAGS[e.code]} {e.code}
                </p>
                <p className="mt-1 text-xs text-gray-500">{e.count} ativo(s) monitorado(s)</p>
                <p className={`mt-1 text-sm font-semibold ${e.avgChangePercent >= 0 ? 'text-green-600' : 'text-red-600'}`}>
                  {e.avgChangePercent >= 0 ? '▲' : '▼'} {e.avgChangePercent.toFixed(2)}%
                </p>
                <span
                  className={`mt-1 inline-block rounded-full px-2 py-0.5 text-[10px] font-semibold ${
                    e.isOpen ? 'bg-green-100 text-green-700' : 'bg-gray-200 text-gray-600'
                  }`}
                >
                  {e.isOpen ? 'Mercado Aberto' : 'Mercado Fechado'}
                </span>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Currency-Aware Portfolio Value */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <SummaryCard label="Valor BRL" value={currencyTotals.brl.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' })} />
        <SummaryCard label="Valor USD" value={currencyTotals.usd.toLocaleString('en-US', { style: 'currency', currency: 'USD' })} />
      </div>

      {/* Portfolio Value - based on purchase price/quantity, grouped by currency */}
      {hasPurchaseData && (
        <div className="rounded-lg border border-gray-200 bg-white p-4 shadow-sm">
          <h2 className="mb-3 text-sm font-semibold uppercase tracking-wide text-gray-700">Valor da Carteira</h2>
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            {(['BRL', 'USD'] as const)
              .filter((c) => purchaseValueByCurrency[c].hasData)
              .map((currency) => {
                const g = purchaseValueByCurrency[currency];
                const pnl = g.current - g.invested;
                const pnlPct = g.invested !== 0 ? (pnl / g.invested) * 100 : 0;
                const locale = currency === 'BRL' ? 'pt-BR' : 'en-US';
                const fmt = (v: number) => v.toLocaleString(locale, { style: 'currency', currency });
                return (
                  <div key={currency} className="rounded-md border border-gray-100 bg-gray-50 p-3">
                    <p className="text-sm font-semibold text-gray-900">{currency}</p>
                    <div className="mt-2 grid grid-cols-2 gap-3 text-sm">
                      <div>
                        <p className="text-xs text-gray-500">Total Investido</p>
                        <p className="font-medium text-gray-900">{fmt(g.invested)}</p>
                      </div>
                      <div>
                        <p className="text-xs text-gray-500">Valor Atual</p>
                        <p className="font-medium text-gray-900">{fmt(g.current)}</p>
                      </div>
                      <div>
                        <p className="text-xs text-gray-500">P&L Total</p>
                        <p className={`font-semibold ${pnl >= 0 ? 'text-green-600' : 'text-red-600'}`}>
                          {pnl >= 0 ? '+' : ''}
                          {fmt(pnl)}
                        </p>
                      </div>
                      <div>
                        <p className="text-xs text-gray-500">P&L %</p>
                        <p className={`font-semibold ${pnlPct >= 0 ? 'text-green-600' : 'text-red-600'}`}>
                          {pnlPct >= 0 ? '+' : ''}
                          {pnlPct.toFixed(2)}%
                        </p>
                      </div>
                    </div>
                  </div>
                );
              })}
          </div>
        </div>
      )}

      {/* Market Overview Summary */}
      <div className="rounded-lg border border-gray-200 bg-white p-4 shadow-sm">
        <h2 className="mb-3 text-sm font-semibold uppercase tracking-wide text-gray-700">Visão Geral do Mercado</h2>
        <div className="grid grid-cols-2 gap-4 sm:grid-cols-4">
          <div>
            <p className="text-xs text-gray-500">Valor Total (soma dos preços)</p>
            <p className="mt-1 text-lg font-semibold text-gray-900">{formatCurrency(marketOverview.totalValue)}</p>
          </div>
          <div>
            <p className="text-xs text-gray-500">Variação Média</p>
            <p
              className={`mt-1 text-lg font-semibold ${
                marketOverview.avgChangePercent >= 0 ? 'text-green-600' : 'text-red-600'
              }`}
            >
              {marketOverview.avgChangePercent >= 0 ? '▲' : '▼'} {marketOverview.avgChangePercent.toFixed(2)}%
            </p>
          </div>
          <div>
            <p className="text-xs text-gray-500">Em Alta / Em Baixa</p>
            <p className="mt-1 text-lg font-semibold text-gray-900">
              <span className="text-green-600">{marketOverview.up}</span> /{' '}
              <span className="text-red-600">{marketOverview.down}</span>
            </p>
          </div>
          <div>
            <p className="text-xs text-gray-500">Melhor / Pior</p>
            <p className="mt-1 text-sm font-semibold text-gray-900">
              <span className="text-green-600">{marketOverview.best?.ticker ?? '—'}</span> /{' '}
              <span className="text-red-600">{marketOverview.worst?.ticker ?? '—'}</span>
            </p>
          </div>
        </div>
      </div>

      {/* Gainers / Losers / Most Traded */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
        <div className="rounded-lg border border-green-200 bg-green-50 p-4 shadow-sm">
          <h2 className="mb-3 text-sm font-semibold uppercase tracking-wide text-green-700">Maiores Altas</h2>
          {topGainers.length === 0 && <p className="text-sm text-green-700/70">Sem altas no momento.</p>}
          <ul className="space-y-2">
            {topGainers.map((r) => (
              <li key={r.ticker} className="flex items-center justify-between text-sm">
                <span className="font-medium text-gray-900">{r.ticker}</span>
                <span className="font-semibold text-green-700">
                  ▲ {r.changePercent!.toFixed(2)}% ({formatCurrency(r.change)})
                </span>
              </li>
            ))}
          </ul>
        </div>
        <div className="rounded-lg border border-red-200 bg-red-50 p-4 shadow-sm">
          <h2 className="mb-3 text-sm font-semibold uppercase tracking-wide text-red-700">Maiores Quedas</h2>
          {topLosers.length === 0 && <p className="text-sm text-red-700/70">Sem quedas no momento.</p>}
          <ul className="space-y-2">
            {topLosers.map((r) => (
              <li key={r.ticker} className="flex items-center justify-between text-sm">
                <span className="font-medium text-gray-900">{r.ticker}</span>
                <span className="font-semibold text-red-700">
                  ▼ {r.changePercent!.toFixed(2)}% ({formatCurrency(r.change)})
                </span>
              </li>
            ))}
          </ul>
        </div>
        <div className="rounded-lg border border-blue-200 bg-blue-50 p-4 shadow-sm">
          <h2 className="mb-3 text-sm font-semibold uppercase tracking-wide text-blue-700">Mais Negociadas</h2>
          {mostTraded.length === 0 && <p className="text-sm text-blue-700/70">Sem dados de volume ainda.</p>}
          <ul className="space-y-2">
            {mostTraded.map((r) => (
              <li key={r.ticker} className="flex items-center justify-between text-sm">
                <span className="font-medium text-gray-900">{r.ticker}</span>
                <span className="font-semibold text-blue-700">{formatVolume(r.volume)}</span>
              </li>
            ))}
          </ul>
        </div>
      </div>

      {/* Stock Price Table */}
      <div className="overflow-x-auto rounded-lg border border-gray-200 bg-white shadow-sm">
        <table className="min-w-full divide-y divide-gray-200 text-sm">
          <thead className="bg-gray-50 text-left text-xs font-semibold uppercase text-gray-500">
            <tr>
              <SortableHeader label="Ticker" sortKey="ticker" activeKey={sortKey} dir={sortDir} onSort={handleSort} />
              <th className="px-4 py-2">Bolsa</th>
              <SortableHeader label="Nome" sortKey="name" activeKey={sortKey} dir={sortDir} onSort={handleSort} />
              <SortableHeader label="Preço" sortKey="price" activeKey={sortKey} dir={sortDir} onSort={handleSort} />
              <SortableHeader label="Variação" sortKey="change" activeKey={sortKey} dir={sortDir} onSort={handleSort} />
              <SortableHeader label="Variação (%)" sortKey="changePercent" activeKey={sortKey} dir={sortDir} onSort={handleSort} />
              <SortableHeader label="Mín" sortKey="low" activeKey={sortKey} dir={sortDir} onSort={handleSort} />
              <SortableHeader label="Máx" sortKey="high" activeKey={sortKey} dir={sortDir} onSort={handleSort} />
              <th className="px-4 py-2">Tendência</th>
              <th className="px-4 py-2">Status</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-gray-100">
            {sortedRows.map((r) => {
              const up = (r.change ?? 0) >= 0;
              return (
                <tr key={r.ticker}>
                  <td className="px-4 py-2 font-medium text-gray-900">{r.ticker}</td>
                  <td className="px-4 py-2 text-xs text-gray-500">
                    {EXCHANGE_FLAGS[r.exchange]} {r.exchange}
                  </td>
                  <td className="px-4 py-2 text-gray-600">{r.name}</td>
                  <td className="px-4 py-2">{r.price !== undefined ? formatPriceForExchange(r.price, r.exchange) : '—'}</td>
                  <td className={`px-4 py-2 font-medium ${up ? 'text-green-600' : 'text-red-600'}`}>
                    {r.change !== undefined ? formatPriceForExchange(r.change, r.exchange) : '—'}
                  </td>
                  <td className={`px-4 py-2 font-medium ${up ? 'text-green-600' : 'text-red-600'}`}>
                    {r.changePercent !== undefined ? `${r.changePercent.toFixed(2)}%` : '—'}
                  </td>
                  <td className="px-4 py-2 text-gray-600">{r.low !== undefined ? formatPriceForExchange(r.low, r.exchange) : '—'}</td>
                  <td className="px-4 py-2 text-gray-600">{r.high !== undefined ? formatPriceForExchange(r.high, r.exchange) : '—'}</td>
                  <td className="px-4 py-2">
                    <Sparkline data={r.sparkline} up={up} />
                  </td>
                  <td className="px-4 py-2">
                    {r.price === undefined ? (
                      <span className="text-gray-400">—</span>
                    ) : up ? (
                      <span className="text-green-600">▲</span>
                    ) : (
                      <span className="text-red-600">▼</span>
                    )}
                  </td>
                </tr>
              );
            })}
            {sortedRows.length === 0 && (
              <tr>
                <td colSpan={10} className="px-4 py-6 text-center text-gray-500">
                  Nenhuma ação nesta carteira ainda.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>

      {/* Price Chart */}
      <div className="rounded-lg border border-gray-200 bg-white p-4 shadow-sm">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-sm font-semibold uppercase tracking-wide text-gray-700">Histórico de Preços (Sessão)</h2>
          <div className="flex flex-wrap gap-2">
            {tickers.map((ticker, idx) => (
              <button
                key={ticker}
                onClick={() => toggleTicker(ticker)}
                className={`rounded-full border px-2.5 py-1 text-xs font-medium transition-colors ${
                  effectiveVisibleTickers.has(ticker)
                    ? 'border-transparent text-white'
                    : 'border-gray-300 bg-white text-gray-500'
                }`}
                style={effectiveVisibleTickers.has(ticker) ? { backgroundColor: CHART_COLORS[idx % CHART_COLORS.length] } : undefined}
              >
                {ticker}
              </button>
            ))}
          </div>
        </div>
        <div className="h-80 w-full">
          {chartData.length === 0 ? (
            <div className="flex h-full items-center justify-center text-sm text-gray-400">
              Aguardando dados de preço em tempo real...
            </div>
          ) : (
            <ResponsiveContainer width="100%" height="100%">
              <LineChart data={chartData} margin={{ top: 5, right: 20, left: 0, bottom: 5 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#e5e7eb" />
                <XAxis dataKey="timeLabel" tick={{ fontSize: 11 }} minTickGap={30} />
                <YAxis domain={['auto', 'auto']} tick={{ fontSize: 11 }} width={70} />
                <Tooltip formatter={(value) => formatCurrency(value === undefined ? undefined : Number(value))} />
                <Legend />
                {tickers
                  .filter((t) => effectiveVisibleTickers.has(t))
                  .map((ticker, idx) => (
                    <Line
                      key={ticker}
                      type="monotone"
                      dataKey={ticker}
                      stroke={CHART_COLORS[idx % CHART_COLORS.length]}
                      dot={false}
                      connectNulls
                      isAnimationActive={false}
                    />
                  ))}
              </LineChart>
            </ResponsiveContainer>
          )}
        </div>
      </div>

      {/* Sector Distribution + Performance Comparison */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        <div className="rounded-lg border border-gray-200 bg-white p-4 shadow-sm">
          <h2 className="mb-3 text-sm font-semibold uppercase tracking-wide text-gray-700">Distribuição por Setor</h2>
          <div className="h-64 w-full">
            {sectorDistribution.length === 0 ? (
              <div className="flex h-full items-center justify-center text-sm text-gray-400">Sem dados.</div>
            ) : (
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={sectorDistribution} layout="vertical" margin={{ top: 5, right: 20, left: 10, bottom: 5 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#e5e7eb" />
                  <XAxis type="number" allowDecimals={false} tick={{ fontSize: 11 }} />
                  <YAxis type="category" dataKey="sector" tick={{ fontSize: 11 }} width={110} />
                  <Tooltip />
                  <Bar dataKey="count" radius={[0, 4, 4, 0]}>
                    {sectorDistribution.map((_, idx) => (
                      <Cell key={idx} fill={SECTOR_COLORS[idx % SECTOR_COLORS.length]} />
                    ))}
                  </Bar>
                </BarChart>
              </ResponsiveContainer>
            )}
          </div>
        </div>

        <div className="rounded-lg border border-gray-200 bg-white p-4 shadow-sm">
          <h2 className="mb-3 text-sm font-semibold uppercase tracking-wide text-gray-700">Comparação de Desempenho (%)</h2>
          <div className="h-64 w-full">
            {performanceData.length === 0 ? (
              <div className="flex h-full items-center justify-center text-sm text-gray-400">Sem dados.</div>
            ) : (
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={performanceData} margin={{ top: 5, right: 20, left: 0, bottom: 5 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#e5e7eb" />
                  <XAxis dataKey="ticker" tick={{ fontSize: 11 }} />
                  <YAxis tick={{ fontSize: 11 }} width={50} />
                  <Tooltip formatter={(value) => `${Number(value).toFixed(2)}%`} />
                  <Bar dataKey="changePercent" radius={[4, 4, 0, 0]}>
                    {performanceData.map((d, idx) => (
                      <Cell key={idx} fill={d.changePercent >= 0 ? '#16a34a' : '#dc2626'} />
                    ))}
                  </Bar>
                </BarChart>
              </ResponsiveContainer>
            )}
          </div>
        </div>
      </div>

      {/* Cross-Exchange Comparison */}
      {crossExchangeData.length > 1 && (
        <div className="rounded-lg border border-gray-200 bg-white p-4 shadow-sm">
          <h2 className="mb-3 text-sm font-semibold uppercase tracking-wide text-gray-700">Comparação entre Bolsas</h2>
          <div className="h-64 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={crossExchangeData} margin={{ top: 5, right: 20, left: 0, bottom: 5 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#e5e7eb" />
                <XAxis dataKey="exchange" tick={{ fontSize: 11 }} />
                <YAxis tick={{ fontSize: 11 }} width={50} />
                <Tooltip formatter={(value) => `${Number(value).toFixed(2)}%`} />
                <Bar dataKey="avgChangePercent" radius={[4, 4, 0, 0]}>
                  {crossExchangeData.map((d, idx) => (
                    <Cell key={idx} fill={d.avgChangePercent >= 0 ? '#16a34a' : '#dc2626'} />
                  ))}
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>
      )}

      {/* Active Alerts Summary */}
      <div className="rounded-lg border border-gray-200 bg-white p-4 shadow-sm">
        <h2 className="mb-3 text-sm font-semibold uppercase tracking-wide text-gray-700">Alertas</h2>
        <p className="mb-3 text-sm text-gray-600">
          <span className="font-semibold text-gray-900">{activeAlertsCount}</span> alerta(s) ativo(s) para esta carteira.
        </p>
        {triggeredAlerts.length === 0 ? (
          <p className="text-sm text-gray-400">Nenhum alerta disparado recentemente.</p>
        ) : (
          <ul className="space-y-1">
            {triggeredAlerts.map((a) => (
              <li key={a.id} className="flex items-center justify-between text-sm">
                <span className="font-medium text-gray-900">{a.stock.ticker}</span>
                <span className="text-gray-500">
                  {a.triggeredAt ? new Date(a.triggeredAt).toLocaleString('pt-BR') : ''}
                </span>
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  );
}

function SummaryCard({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-lg border border-gray-200 bg-white p-4 shadow-sm">
      <p className="text-xs font-medium uppercase tracking-wide text-gray-500">{label}</p>
      <p className="mt-1 truncate text-lg font-semibold text-gray-900">{value}</p>
    </div>
  );
}

function SortableHeader({
  label,
  sortKey,
  activeKey,
  dir,
  onSort,
}: {
  label: string;
  sortKey: SortKey;
  activeKey: SortKey;
  dir: 'asc' | 'desc';
  onSort: (key: SortKey) => void;
}) {
  const isActive = sortKey === activeKey;
  return (
    <th className="cursor-pointer select-none px-4 py-2" onClick={() => onSort(sortKey)}>
      <span className="inline-flex items-center gap-1">
        {label}
        {isActive && <span>{dir === 'asc' ? '▲' : '▼'}</span>}
      </span>
    </th>
  );
}

/** Small (100x30px) sparkline showing intraday price trend, no axes/labels. */
function Sparkline({ data, up }: { data: { price: number }[]; up: boolean }) {
  if (data.length < 2) {
    return <span className="text-xs text-gray-300">—</span>;
  }
  return (
    <div style={{ width: 100, height: 30 }}>
      <ResponsiveContainer width="100%" height="100%">
        <LineChart data={data}>
          <Line
            type="monotone"
            dataKey="price"
            stroke={up ? '#16a34a' : '#dc2626'}
            strokeWidth={1.5}
            dot={false}
            isAnimationActive={false}
          />
        </LineChart>
      </ResponsiveContainer>
    </div>
  );
}
