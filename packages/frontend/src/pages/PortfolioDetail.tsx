import { useState } from 'react';
import { useParams } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { apiClient } from '../api/client';
import { useStockSocket } from '../hooks/useStockSocket';
import StockCard from '../components/StockCard';
import type { Portfolio } from '../types';
import { REFRESH_INTERVAL_OPTIONS, EXCHANGE_FLAGS } from '../types';

export default function PortfolioDetail() {
  const { id } = useParams<{ id: string }>();
  const queryClient = useQueryClient();
  const [newTicker, setNewTicker] = useState('');

  const { data: portfolio, isLoading } = useQuery({
    queryKey: ['portfolio', id],
    queryFn: async () => {
      const { data } = await apiClient.get<{ portfolio: Portfolio }>(`/portfolios/${id}`);
      return data.portfolio;
    },
    enabled: !!id,
  });

  const { quotes, connected, setRefreshInterval } = useStockSocket(id);

  const addStock = useMutation({
    mutationFn: async (ticker: string) => {
      await apiClient.post(`/portfolios/${id}/stocks`, { ticker });
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['portfolio', id] });
      setNewTicker('');
    },
  });

  const removeStock = useMutation({
    mutationFn: async (ticker: string) => {
      await apiClient.delete(`/portfolios/${id}/stocks/${ticker}`);
    },
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['portfolio', id] }),
  });

  const updateInterval = useMutation({
    mutationFn: async (refreshInterval: number) => {
      await apiClient.put(`/portfolios/${id}`, { refreshInterval });
    },
    onSuccess: (_data, refreshInterval) => {
      setRefreshInterval(refreshInterval);
      queryClient.invalidateQueries({ queryKey: ['portfolio', id] });
    },
  });

  function handleAddStock(e: React.FormEvent) {
    e.preventDefault();
    if (!newTicker.trim()) return;
    addStock.mutate(newTicker.trim().toUpperCase());
  }

  if (isLoading || !portfolio) {
    return <p className="text-gray-500">Loading portfolio...</p>;
  }

  return (
    <div>
      <div className="mb-6 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-gray-900">{portfolio.name}</h1>
          <p className="text-sm text-gray-500">
            {connected ? (
              <span className="text-green-600">● Live</span>
            ) : (
              <span className="text-gray-400">○ Connecting...</span>
            )}
          </p>
        </div>

        <div className="flex items-center gap-2">
          <label className="text-sm text-gray-600">Refresh interval:</label>
          <select
            value={portfolio.refreshInterval}
            onChange={(e) => updateInterval.mutate(Number(e.target.value))}
            className="rounded-md border border-gray-300 px-2 py-1 text-sm"
          >
            {REFRESH_INTERVAL_OPTIONS.map((opt) => (
              <option key={opt.value} value={opt.value}>
                {opt.label}
              </option>
            ))}
          </select>
        </div>
      </div>

      <form onSubmit={handleAddStock} className="mb-6 flex gap-2">
        <input
          value={newTicker}
          onChange={(e) => setNewTicker(e.target.value)}
          placeholder="Add ticker (e.g. PETR4)"
          className="w-full max-w-xs rounded-md border border-gray-300 px-3 py-2 text-sm uppercase focus:border-brand-500 focus:outline-none focus:ring-1 focus:ring-brand-500"
        />
        <button
          type="submit"
          disabled={addStock.isPending}
          className="rounded-md bg-brand-600 px-4 py-2 text-sm font-semibold text-white hover:bg-brand-700 disabled:opacity-50"
        >
          Add Stock
        </button>
      </form>
      {addStock.isError && <p className="mb-4 text-sm text-red-600">Failed to add stock. Check the ticker and try again.</p>}

      {portfolio.stocks.length === 0 && (
        <p className="text-gray-500">No stocks in this portfolio yet. Add one above.</p>
      )}

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
        {portfolio.stocks.map((ps) => (
          <StockCard
            key={ps.id}
            ticker={ps.stock.ticker}
            name={ps.stock.name}
            quote={quotes[ps.stock.ticker]}
            onRemove={() => removeStock.mutate(ps.stock.ticker)}
          />
        ))}
      </div>
    </div>
  );
}
