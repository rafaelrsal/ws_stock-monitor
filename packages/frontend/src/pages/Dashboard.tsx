import { useMemo, useState } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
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
import { REFRESH_INTERVAL_OPTIONS } from '../types';
import type { StockQuote, AssetType } from '../types';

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

export default function Dashboard() {
  const { selectedPortfolio } = usePortfolioScope();
  const { quotes, history, connected, setRefreshInterval } = useStockSocket(selectedPortfolio?.id);
  const { alertsQuery } = useAlerts();
  const queryClient = useQueryClient();

  const [sortKey, setSortKey] = useState<SortKey>('ticker');
  const [sortDir, setSortDir] = useState<'asc' | 'desc'>('asc');
  const [visibleTickers, setVisibleTickers] = useState<Set<string>>(new Set());
  const [assetFilter, setAssetFilter] = useState<AssetFilter>('ALL');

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
    const map = new Map<string, { assetType: AssetType; name: string; sector: string | null }>();
    for (const ps of selectedPortfolio?.stocks ?? []) {
      map.set(ps.stock.ticker, { assetType: ps.stock.assetType, name: ps.stock.name, sector: ps.stock.sector });
    }
    return map;
  }, [selectedPortfolio]);

  const tickers = useMemo(
    () =>
      assetFilter === 'ALL'
        ? allTickers
        : allTickers.filter((t) => stocksByTicker.get(t)?.assetType === assetFilter),
    [allTickers, assetFilter, stocksByTicker]
  );

  const rows = useMemo(() => {
    if (!selectedPortfolio) return [];
    return selectedPortfolio.stocks
      .filter((ps) => assetFilter === 'ALL' || ps.stock.assetType === assetFilter)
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
          sparkline,
        };
      });
  }, [selectedPortfolio, quotes, history, assetFilter]);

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
              <SortableHeader label="Nome" sortKey="name" activeKey={sortKey} dir={sortDir} onSort={handleSort} />
              <SortableHeader label="Preço (R$)" sortKey="price" activeKey={sortKey} dir={sortDir} onSort={handleSort} />
              <SortableHeader label="Variação (R$)" sortKey="change" activeKey={sortKey} dir={sortDir} onSort={handleSort} />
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
                  <td className="px-4 py-2 text-gray-600">{r.name}</td>
                  <td className="px-4 py-2">{formatCurrency(r.price)}</td>
                  <td className={`px-4 py-2 font-medium ${up ? 'text-green-600' : 'text-red-600'}`}>
                    {r.change !== undefined ? formatCurrency(r.change) : '—'}
                  </td>
                  <td className={`px-4 py-2 font-medium ${up ? 'text-green-600' : 'text-red-600'}`}>
                    {r.changePercent !== undefined ? `${r.changePercent.toFixed(2)}%` : '—'}
                  </td>
                  <td className="px-4 py-2 text-gray-600">{formatCurrency(r.low)}</td>
                  <td className="px-4 py-2 text-gray-600">{formatCurrency(r.high)}</td>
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
                <td colSpan={9} className="px-4 py-6 text-center text-gray-500">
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
