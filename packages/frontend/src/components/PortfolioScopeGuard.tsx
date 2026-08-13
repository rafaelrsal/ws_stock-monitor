import type { ReactNode } from 'react';
import { usePortfolioScope } from '../hooks/usePortfolioScope';
import PortfolioSelector from '../pages/PortfolioSelector';

/**
 * Gates access to portfolio-scoped pages (Dashboard, Alerts, PortfolioDetail).
 * If the user has no portfolio selected, shows the selector instead of children.
 */
export default function PortfolioScopeGuard({ children }: { children: ReactNode }) {
  const { selectedPortfolioId, isLoading, portfolios } = usePortfolioScope();

  if (isLoading) {
    return <p className="text-gray-500">Loading...</p>;
  }

  if (!selectedPortfolioId) {
    return <PortfolioSelector />;
  }

  // Defensive: if portfolios loaded but the selection somehow isn't among them yet
  // (e.g. still refetching after a delete), fall back to the selector.
  if (portfolios.length > 0 && !portfolios.some((p) => p.id === selectedPortfolioId)) {
    return <PortfolioSelector />;
  }

  return <>{children}</>;
}
