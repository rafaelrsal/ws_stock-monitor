import { useState } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { apiClient } from '../api/client';
import { usePortfolioScope } from '../hooks/usePortfolioScope';
import { REFRESH_INTERVAL_OPTIONS } from '../types';
import type { Portfolio } from '../types';

/**
 * Shown when the user has no portfolio selected as the active "scope".
 * Lets them pick an existing portfolio or create a new one.
 */
export default function PortfolioSelector() {
  const { portfolios, isLoading, selectPortfolio, refetchPortfolios } = usePortfolioScope();
  const queryClient = useQueryClient();
  const [name, setName] = useState('');
  const [refreshInterval, setRefreshInterval] = useState(30);
  const [copyFromId, setCopyFromId] = useState('');
  const [successMessage, setSuccessMessage] = useState<string | null>(null);

  const createPortfolio = useMutation({
    mutationFn: async () => {
      const { data } = await apiClient.post('/portfolios', {
        name,
        refreshInterval,
        copyFromPortfolioId: copyFromId || undefined,
      });
      return data as { portfolio: Portfolio; copiedFromName?: string; copiedCount?: number };
    },
    onSuccess: async ({ portfolio, copiedFromName, copiedCount }) => {
      await queryClient.invalidateQueries({ queryKey: ['portfolios'] });
      await refetchPortfolios();
      if (copiedFromName && copiedCount !== undefined) {
        setSuccessMessage(`Carteira criada com ${copiedCount} ativo(s) copiado(s) de ${copiedFromName}.`);
        // Give the user a moment to see the confirmation before switching scope.
        setTimeout(() => selectPortfolio(portfolio.id), 900);
      } else {
        selectPortfolio(portfolio.id);
      }
    },
  });

  function handleCreate(e: React.FormEvent) {
    e.preventDefault();
    if (!name.trim()) return;
    setSuccessMessage(null);
    createPortfolio.mutate();
  }

  return (
    <div className="flex min-h-screen items-center justify-center bg-gray-50 px-4">
      <div className="w-full max-w-lg rounded-lg border border-gray-200 bg-white p-8 shadow-sm">
        <h1 className="mb-1 text-2xl font-bold text-gray-900">Selecione uma carteira</h1>
        <p className="mb-6 text-sm text-gray-500">
          Escolha uma carteira existente ou crie uma nova para começar a monitorar suas ações.
        </p>

        {isLoading && <p className="text-sm text-gray-500">Carregando carteiras...</p>}

        {!isLoading && portfolios.length > 0 && (
          <div className="mb-6 space-y-2">
            <h2 className="text-sm font-semibold text-gray-700">Suas carteiras</h2>
            {portfolios.map((p) => (
              <button
                key={p.id}
                onClick={() => selectPortfolio(p.id)}
                className="flex w-full items-center justify-between rounded-md border border-gray-200 px-4 py-3 text-left hover:border-brand-500 hover:bg-brand-50"
              >
                <div>
                  <p className="font-medium text-gray-900">{p.name}</p>
                  <p className="text-xs text-gray-500">{p.stocks.length} ação(ões)</p>
                </div>
                <span className="text-xs text-gray-400">Refresh {p.refreshInterval}s</span>
              </button>
            ))}
          </div>
        )}

        <div className="border-t border-gray-200 pt-6">
          <h2 className="mb-3 text-sm font-semibold text-gray-700">Criar nova carteira</h2>
          {successMessage && (
            <p className="mb-3 rounded-md bg-green-50 px-3 py-2 text-sm text-green-700">{successMessage}</p>
          )}
          <form onSubmit={handleCreate} className="space-y-3">
            <input
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="Nome da carteira"
              className="w-full rounded-md border border-gray-300 px-3 py-2 text-sm focus:border-brand-500 focus:outline-none focus:ring-1 focus:ring-brand-500"
            />
            <div className="flex items-center gap-2">
              <label className="text-sm text-gray-600">Intervalo de atualização:</label>
              <select
                value={refreshInterval}
                onChange={(e) => setRefreshInterval(Number(e.target.value))}
                className="rounded-md border border-gray-300 px-2 py-1.5 text-sm"
              >
                {REFRESH_INTERVAL_OPTIONS.map((opt) => (
                  <option key={opt.value} value={opt.value}>
                    {opt.label}
                  </option>
                ))}
              </select>
            </div>
            {portfolios.length > 0 && (
              <div className="flex items-center gap-2">
                <label className="text-sm text-gray-600">Copiar ativos de uma carteira existente:</label>
                <select
                  value={copyFromId}
                  onChange={(e) => setCopyFromId(e.target.value)}
                  className="flex-1 rounded-md border border-gray-300 px-2 py-1.5 text-sm"
                >
                  <option value="">Nenhuma (começar vazia)</option>
                  {portfolios.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.name} ({p.stocks.length} ação(ões))
                    </option>
                  ))}
                </select>
              </div>
            )}
            <button
              type="submit"
              disabled={createPortfolio.isPending}
              className="w-full rounded-md bg-brand-600 px-3 py-2 text-sm font-semibold text-white hover:bg-brand-700 disabled:opacity-50"
            >
              {createPortfolio.isPending ? 'Criando...' : 'Criar e selecionar'}
            </button>
          </form>
        </div>
      </div>
    </div>
  );
}
