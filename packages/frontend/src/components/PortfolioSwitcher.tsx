import { usePortfolioScope } from '../hooks/usePortfolioScope';

/** Dropdown in the sidebar letting the user switch the active portfolio "scope". */
export default function PortfolioSwitcher() {
  const { portfolios, selectedPortfolioId, selectPortfolio, clearSelection } = usePortfolioScope();

  if (portfolios.length === 0) return null;

  return (
    <div className="border-b border-gray-200 px-4 py-3">
      <label className="mb-1 block text-xs font-semibold uppercase text-gray-400">Carteira ativa</label>
      <select
        value={selectedPortfolioId ?? ''}
        onChange={(e) => selectPortfolio(e.target.value)}
        className="w-full rounded-md border border-gray-300 px-2 py-1.5 text-sm font-medium text-gray-800"
      >
        {portfolios.map((p) => (
          <option key={p.id} value={p.id}>
            {p.name}
          </option>
        ))}
      </select>
      <button onClick={clearSelection} className="mt-1 text-xs text-brand-600 hover:underline">
        Trocar / criar nova carteira
      </button>
    </div>
  );
}
