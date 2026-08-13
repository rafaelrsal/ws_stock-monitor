import { createContext, useCallback, useEffect, useMemo, useState, type ReactNode } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { apiClient } from '../api/client';
import { useAuth } from '../hooks/useAuth';
import type { Portfolio } from '../types';

const STORAGE_KEY = 'b3-stock-monitor:selectedPortfolioId';

interface PortfolioContextValue {
  portfolios: Portfolio[];
  isLoading: boolean;
  selectedPortfolio: Portfolio | null;
  selectedPortfolioId: string | null;
  selectPortfolio: (portfolioId: string) => void;
  clearSelection: () => void;
  refetchPortfolios: () => Promise<unknown>;
}

// eslint-disable-next-line react-refresh/only-export-components
export const PortfolioContext = createContext<PortfolioContextValue | undefined>(undefined);

/**
 * Provides the currently selected portfolio "scope" across the whole app.
 * The selection is persisted in localStorage so it survives page reloads,
 * and is validated against the user's actual portfolios on every fetch.
 */
export function PortfolioProvider({ children }: { children: ReactNode }) {
  const { user } = useAuth();
  const queryClient = useQueryClient();
  const [selectedPortfolioId, setSelectedPortfolioId] = useState<string | null>(() =>
    localStorage.getItem(STORAGE_KEY)
  );

  const { data: portfolios, isLoading } = useQuery({
    queryKey: ['portfolios'],
    queryFn: async () => {
      const { data } = await apiClient.get<{ portfolios: Portfolio[] }>('/portfolios');
      return data.portfolios;
    },
    enabled: !!user,
  });

  // If the previously selected portfolio no longer exists (e.g. deleted), clear it.
  useEffect(() => {
    if (!portfolios || !selectedPortfolioId) return;
    const stillExists = portfolios.some((p) => p.id === selectedPortfolioId);
    if (!stillExists) {
      setSelectedPortfolioId(null);
      localStorage.removeItem(STORAGE_KEY);
    }
  }, [portfolios, selectedPortfolioId]);

  const selectPortfolio = useCallback((portfolioId: string) => {
    setSelectedPortfolioId(portfolioId);
    localStorage.setItem(STORAGE_KEY, portfolioId);
  }, []);

  const clearSelection = useCallback(() => {
    setSelectedPortfolioId(null);
    localStorage.removeItem(STORAGE_KEY);
  }, []);

  const refetchPortfolios = useCallback(
    () => queryClient.invalidateQueries({ queryKey: ['portfolios'] }),
    [queryClient]
  );

  const selectedPortfolio = useMemo(
    () => portfolios?.find((p) => p.id === selectedPortfolioId) ?? null,
    [portfolios, selectedPortfolioId]
  );

  return (
    <PortfolioContext.Provider
      value={{
        portfolios: portfolios ?? [],
        isLoading,
        selectedPortfolio,
        selectedPortfolioId,
        selectPortfolio,
        clearSelection,
        refetchPortfolios,
      }}
    >
      {children}
    </PortfolioContext.Provider>
  );
}
