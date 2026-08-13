import { useContext } from 'react';
import { PortfolioContext } from '../contexts/PortfolioContext';

/** Convenience hook to access the currently selected portfolio "scope". */
export function usePortfolioScope() {
  const ctx = useContext(PortfolioContext);
  if (!ctx) {
    throw new Error('usePortfolioScope must be used within a PortfolioProvider');
  }
  return ctx;
}
