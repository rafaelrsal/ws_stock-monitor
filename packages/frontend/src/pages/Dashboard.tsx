import { useState } from 'react';
import { Link } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { apiClient } from '../api/client';
import type { Portfolio } from '../types';

export default function Dashboard() {
  const queryClient = useQueryClient();
  const [newPortfolioName, setNewPortfolioName] = useState('');

  const { data: portfolios, isLoading } = useQuery({
    queryKey: ['portfolios'],
    queryFn: async () => {
      const { data } = await apiClient.get<{ portfolios: Portfolio[] }>('/portfolios');
      return data.portfolios;
    },
  });

  const createPortfolio = useMutation({
    mutationFn: async (name: string) => {
      const { data } = await apiClient.post('/portfolios', { name });
      return data.portfolio as Portfolio;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['portfolios'] });
      setNewPortfolioName('');
    },
  });

  function handleCreate(e: React.FormEvent) {
    e.preventDefault();
    if (!newPortfolioName.trim()) return;
    createPortfolio.mutate(newPortfolioName.trim());
  }

  return (
    <div>
      <h1 className="mb-6 text-2xl font-bold text-gray-900">Dashboard</h1>

      <form onSubmit={handleCreate} className="mb-6 flex gap-2">
        <input
          value={newPortfolioName}
          onChange={(e) => setNewPortfolioName(e.target.value)}
          placeholder="New portfolio name"
          className="w-full max-w-xs rounded-md border border-gray-300 px-3 py-2 text-sm focus:border-brand-500 focus:outline-none focus:ring-1 focus:ring-brand-500"
        />
        <button
          type="submit"
          disabled={createPortfolio.isPending}
          className="rounded-md bg-brand-600 px-4 py-2 text-sm font-semibold text-white hover:bg-brand-700 disabled:opacity-50"
        >
          Create Portfolio
        </button>
      </form>

      {isLoading && <p className="text-gray-500">Loading portfolios...</p>}

      {!isLoading && portfolios?.length === 0 && (
        <p className="text-gray-500">You don&apos;t have any portfolios yet. Create one above to get started.</p>
      )}

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {portfolios?.map((portfolio) => (
          <Link
            key={portfolio.id}
            to={`/portfolios/${portfolio.id}`}
            className="rounded-lg border border-gray-200 bg-white p-4 shadow-sm transition-shadow hover:shadow-md"
          >
            <h2 className="text-lg font-semibold text-gray-900">{portfolio.name}</h2>
            <p className="mt-1 text-sm text-gray-500">{portfolio.stocks.length} stock(s)</p>
            <p className="mt-1 text-xs text-gray-400">Refresh every {portfolio.refreshInterval}s</p>
          </Link>
        ))}
      </div>
    </div>
  );
}
