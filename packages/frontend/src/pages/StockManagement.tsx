import { useMemo, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { AxiosError } from 'axios';
import { apiClient } from '../api/client';
import { usePortfolioScope } from '../hooks/usePortfolioScope';
import { useStockSocket } from '../hooks/useStockSocket';
import { useAlerts } from '../hooks/useAlerts';
import { useToast } from '../hooks/useToast';
import ConfirmDialog from '../components/ConfirmDialog';
import AddStockPanel from '../components/stocks/AddStockPanel';
import { ASSET_TYPE_LABELS, EXCHANGE_FLAGS, EXCHANGE_CURRENCY_SYMBOLS, formatPriceForExchange } from '../types';
import type { Portfolio, PortfolioStock, AssetType, ExchangeCode } from '../types';

type SortKey = 'ticker' | 'name' | 'sector' | 'addedAt' | 'price';
type SortDir = 'asc' | 'desc';

function errorMessage(err: unknown, fallback: string): string {
  if (err instanceof AxiosError) {
    return err.response?.data?.error ?? fallback;
  }
  return fallback;
}

function formatCurrency(value: number | undefined, exchangeCode?: ExchangeCode) {
  if (value === undefined) return '—';
  return formatPriceForExchange(value, exchangeCode ?? 'B3');
}

function formatDate(value: string) {
  return new Date(value).toLocaleDateString('pt-BR');
}

function toDateInputValue(value: string | null) {
  if (!value) return '';
  return new Date(value).toISOString().slice(0, 10);
}

interface PnlInfo {
  totalInvested: number;
  currentValue: number;
  pnl: number;
  pnlPct: number;
}

function computePnl(ps: PortfolioStock, currentPrice: number | undefined): PnlInfo | null {
  if (ps.purchasePrice == null || ps.quantity == null || currentPrice == null) return null;
  const totalInvested = ps.purchasePrice * ps.quantity;
  const currentValue = currentPrice * ps.quantity;
  const pnl = currentValue - totalInvested;
  const pnlPct = totalInvested !== 0 ? (pnl / totalInvested) * 100 : 0;
  return { totalInvested, currentValue, pnl, pnlPct };
}

function downloadCsv(content: string, filename: string) {
  const blob = new Blob([content], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}

export default function StockManagement() {
  const { selectedPortfolio } = usePortfolioScope();
  const portfolioId = selectedPortfolio?.id;
  const queryClient = useQueryClient();
  const { showToast } = useToast();

  const { data: portfolio, isLoading } = useQuery({
    queryKey: ['portfolio', portfolioId],
    queryFn: async () => {
      const { data } = await apiClient.get<{ portfolio: Portfolio }>(`/portfolios/${portfolioId}`);
      return data.portfolio;
    },
    enabled: !!portfolioId,
    initialData: undefined,
  });

  const { quotes } = useStockSocket(portfolioId);
  const { alertsQuery, createAlert } = useAlerts();

  const [search, setSearch] = useState('');
  const [assetFilter, setAssetFilter] = useState<'ALL' | AssetType>('ALL');
  const [exchangeFilter, setExchangeFilter] = useState<'ALL' | ExchangeCode>('ALL');
  const [sortKey, setSortKey] = useState<SortKey>('ticker');
  const [sortDir, setSortDir] = useState<SortDir>('asc');
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [confirmRemove, setConfirmRemove] = useState<PortfolioStock | null>(null);
  const [confirmBulkRemove, setConfirmBulkRemove] = useState(false);
  const [detailStock, setDetailStock] = useState<PortfolioStock | null>(null);
  const [noteEditId, setNoteEditId] = useState<string | null>(null);
  const [noteDraft, setNoteDraft] = useState('');
  const [showPurchaseColumns, setShowPurchaseColumns] = useState(false);
  const [purchaseDraft, setPurchaseDraft] = useState<{ purchasePrice: string; quantity: string; purchasedAt: string }>({
    purchasePrice: '',
    quantity: '',
    purchasedAt: '',
  });

  function invalidatePortfolio() {
    queryClient.invalidateQueries({ queryKey: ['portfolio', portfolioId] });
    queryClient.invalidateQueries({ queryKey: ['portfolios'] });
  }

  const removeStock = useMutation({
    mutationFn: async (ticker: string) => {
      await apiClient.delete(`/portfolios/${portfolioId}/stocks/${ticker}`);
    },
    onSuccess: (_data, ticker) => {
      showToast(`${ticker} removido da carteira.`, 'success');
      invalidatePortfolio();
      setConfirmRemove(null);
    },
    onError: (err) => showToast(errorMessage(err, 'Falha ao remover ação.'), 'error'),
  });

  const bulkRemove = useMutation({
    mutationFn: async (stockIds: string[]) => {
      await apiClient.delete(`/portfolios/${portfolioId}/stocks/bulk`, { data: { stockIds } });
    },
    onSuccess: () => {
      showToast('Ações removidas da carteira.', 'success');
      setSelectedIds(new Set());
      invalidatePortfolio();
      setConfirmBulkRemove(false);
    },
    onError: (err) => showToast(errorMessage(err, 'Falha ao remover ações.'), 'error'),
  });

  const updateStock = useMutation({
    mutationFn: async ({
      stockId,
      ...data
    }: {
      stockId: string;
      notes?: string | null;
      isFavorite?: boolean;
      purchasePrice?: number | null;
      quantity?: number | null;
      purchasedAt?: string | null;
    }) => {
      const { data: res } = await apiClient.patch(`/portfolios/${portfolioId}/stocks/${stockId}`, data);
      return res.portfolioStock as PortfolioStock;
    },
    onSuccess: () => {
      invalidatePortfolio();
    },
    onError: (err) => showToast(errorMessage(err, 'Falha ao atualizar ação.'), 'error'),
  });

  const quickAlert = useMutation({
    mutationFn: async (ticker: string) => {
      // Quick alert: no thresholds set yet, user configures values on the Alerts page —
      // here we just create a bare ACTIVE alert entry as a starting point isn't valid without
      // at least one threshold, so we prompt for a simple upper limit via window.prompt.
      const input = window.prompt(`Definir limite superior de alerta para ${ticker} (R$):`);
      if (!input) return null;
      const upperLimit = Number(input.replace(',', '.'));
      if (Number.isNaN(upperLimit)) return null;
      await createAlert.mutateAsync({ ticker, upperLimit });
      return ticker;
    },
    onSuccess: (ticker) => {
      if (ticker) showToast(`Alerta criado para ${ticker}.`, 'success');
    },
    onError: (err) => showToast(errorMessage(err, 'Falha ao criar alerta.'), 'error'),
  });

  const existingTickers = useMemo(
    () => new Set((portfolio?.stocks ?? []).map((ps) => ps.stock.ticker)),
    [portfolio]
  );

  const rows = useMemo(() => {
    const list = portfolio?.stocks ?? [];
    const q = search.trim().toLowerCase();
    let filtered = q
      ? list.filter((ps) => ps.stock.ticker.toLowerCase().includes(q) || ps.stock.name.toLowerCase().includes(q))
      : list;
    if (assetFilter !== 'ALL') {
      filtered = filtered.filter((ps) => ps.stock.assetType === assetFilter);
    }
    if (exchangeFilter !== 'ALL') {
      filtered = filtered.filter((ps) => ps.stock.exchange?.code === exchangeFilter);
    }

    const sorted = [...filtered].sort((a, b) => {
      let cmp = 0;
      switch (sortKey) {
        case 'ticker':
          cmp = a.stock.ticker.localeCompare(b.stock.ticker);
          break;
        case 'name':
          cmp = a.stock.name.localeCompare(b.stock.name);
          break;
        case 'sector':
          cmp = (a.stock.sector ?? '').localeCompare(b.stock.sector ?? '');
          break;
        case 'addedAt':
          cmp = a.addedAt.localeCompare(b.addedAt);
          break;
        case 'price': {
          const pa = quotes[a.stock.ticker]?.price ?? -Infinity;
          const pb = quotes[b.stock.ticker]?.price ?? -Infinity;
          cmp = pa - pb;
          break;
        }
      }
      return sortDir === 'asc' ? cmp : -cmp;
    });

    // Favorites always float to the top regardless of the chosen sort.
    return sorted.sort((a, b) => Number(b.isFavorite) - Number(a.isFavorite));
  }, [portfolio, search, assetFilter, exchangeFilter, sortKey, sortDir, quotes]);

  const sectorBreakdown = useMemo(() => {
    const counts = new Map<string, number>();
    for (const ps of portfolio?.stocks ?? []) {
      const sector = ps.stock.sector ?? 'Sem setor';
      counts.set(sector, (counts.get(sector) ?? 0) + 1);
    }
    return Array.from(counts.entries()).sort((a, b) => b[1] - a[1]);
  }, [portfolio]);

  const activeAlertsCount = useMemo(() => {
    const tickers = new Set((portfolio?.stocks ?? []).map((ps) => ps.stock.ticker));
    return (alertsQuery.data ?? []).filter((a) => a.status === 'ACTIVE' && tickers.has(a.stock.ticker)).length;
  }, [alertsQuery.data, portfolio]);

  function handleSort(key: SortKey) {
    if (sortKey === key) {
      setSortDir((d) => (d === 'asc' ? 'desc' : 'asc'));
    } else {
      setSortKey(key);
      setSortDir('asc');
    }
  }

  function toggleRowSelected(stockId: string) {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(stockId)) next.delete(stockId);
      else next.add(stockId);
      return next;
    });
  }

  function toggleSelectAll() {
    if (selectedIds.size === rows.length) {
      setSelectedIds(new Set());
    } else {
      setSelectedIds(new Set(rows.map((r) => r.stockId)));
    }
  }

  function startNoteEdit(ps: PortfolioStock) {
    setNoteEditId(ps.id);
    setNoteDraft(ps.notes ?? '');
  }

  function saveNote(ps: PortfolioStock) {
    updateStock.mutate({ stockId: ps.stockId, notes: noteDraft.trim() || null });
    setNoteEditId(null);
  }

  function openDetail(ps: PortfolioStock) {
    setDetailStock(ps);
    setPurchaseDraft({
      purchasePrice: ps.purchasePrice != null ? String(ps.purchasePrice) : '',
      quantity: ps.quantity != null ? String(ps.quantity) : '',
      purchasedAt: toDateInputValue(ps.purchasedAt),
    });
  }

  function savePurchaseInfo(ps: PortfolioStock) {
    const purchasePrice = purchaseDraft.purchasePrice.trim() ? Number(purchaseDraft.purchasePrice) : null;
    const quantity = purchaseDraft.quantity.trim() ? Number(purchaseDraft.quantity) : null;
    const purchasedAt = purchaseDraft.purchasedAt.trim() ? purchaseDraft.purchasedAt : null;
    if (purchasePrice != null && Number.isNaN(purchasePrice)) {
      showToast('Preço de compra inválido.', 'error');
      return;
    }
    if (quantity != null && Number.isNaN(quantity)) {
      showToast('Quantidade inválida.', 'error');
      return;
    }
    updateStock.mutate(
      { stockId: ps.stockId, purchasePrice, quantity, purchasedAt },
      {
        onSuccess: (updated) => {
          showToast('Informações de compra atualizadas.', 'success');
          setDetailStock(updated);
        },
      }
    );
  }

  async function handleExport() {
    try {
      const { data } = await apiClient.get(`/portfolios/${portfolioId}/stocks/export`, { responseType: 'text' });
      downloadCsv(data as string, `${selectedPortfolio?.name ?? 'carteira'}-ativos.csv`);
      showToast('Exportação concluída.', 'success');
    } catch (err) {
      showToast(errorMessage(err, 'Falha ao exportar carteira.'), 'error');
    }
  }

  if (!selectedPortfolio || !portfolioId) {
    return <p className="text-gray-500">Selecione uma carteira para gerenciar os ativos.</p>;
  }

  if (isLoading || !portfolio) {
    return <p className="text-gray-500">Carregando ativos...</p>;
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-2xl font-bold text-gray-900">Gestão de Ativos</h1>
        <div className="flex items-center gap-2">
          <button
            onClick={() => setShowPurchaseColumns((v) => !v)}
            className="rounded-md border border-gray-300 px-4 py-2 text-sm font-medium text-gray-700 hover:bg-gray-50"
          >
            {showPurchaseColumns ? 'Ocultar Compra' : 'Mostrar Compra'}
          </button>
          <button
            onClick={handleExport}
            className="rounded-md border border-gray-300 px-4 py-2 text-sm font-medium text-gray-700 hover:bg-gray-50"
          >
            Exportar CSV
          </button>
        </div>
      </div>

      {/* Quick Stats Bar */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
        <div className="rounded-lg border border-gray-200 bg-white p-4 shadow-sm">
          <p className="text-xs font-medium uppercase tracking-wide text-gray-500">Total de Ativos</p>
          <p className="mt-1 text-lg font-semibold text-gray-900">{portfolio.stocks.length}</p>
        </div>
        <div className="rounded-lg border border-gray-200 bg-white p-4 shadow-sm">
          <p className="text-xs font-medium uppercase tracking-wide text-gray-500">Setores</p>
          <p className="mt-1 truncate text-sm text-gray-700">
            {sectorBreakdown.length === 0
              ? '—'
              : sectorBreakdown.map(([sector, count]) => `${count} ${sector}`).join(', ')}
          </p>
        </div>
        <div className="rounded-lg border border-gray-200 bg-white p-4 shadow-sm">
          <p className="text-xs font-medium uppercase tracking-wide text-gray-500">Alertas Ativos</p>
          <p className="mt-1 text-lg font-semibold text-gray-900">{activeAlertsCount}</p>
        </div>
      </div>

      {/* Add Stock Panel */}
      <AddStockPanel portfolioId={portfolioId} existingTickers={existingTickers} onAdded={invalidatePortfolio} />

      {/* Search + Asset Filter + Bulk actions */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-3">
          <input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Buscar por ticker ou nome..."
            className="w-full max-w-xs rounded-md border border-gray-300 px-3 py-2 text-sm focus:border-brand-500 focus:outline-none focus:ring-1 focus:ring-brand-500"
          />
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
        {selectedIds.size > 0 && (
          <button
            onClick={() => setConfirmBulkRemove(true)}
            className="rounded-md bg-red-600 px-4 py-2 text-sm font-semibold text-white hover:bg-red-700"
          >
            Remover Selecionados ({selectedIds.size})
          </button>
        )}
      </div>

      {/* Stock Table */}
      <div className="overflow-x-auto rounded-lg border border-gray-200 bg-white shadow-sm">
        <table className="min-w-full divide-y divide-gray-200 text-sm">
          <thead className="bg-gray-50 text-left text-xs font-semibold uppercase text-gray-500">
            <tr>
              <th className="px-3 py-2">
                <input
                  type="checkbox"
                  checked={rows.length > 0 && selectedIds.size === rows.length}
                  onChange={toggleSelectAll}
                  className="h-4 w-4 rounded border-gray-300 text-brand-600 focus:ring-brand-500"
                />
              </th>
              <th className="px-3 py-2"></th>
              <Header label="Ticker" sortKey="ticker" activeKey={sortKey} dir={sortDir} onSort={handleSort} />
              <th className="px-3 py-2">Tipo</th>
              <th className="px-3 py-2">Bolsa</th>
              <Header label="Nome" sortKey="name" activeKey={sortKey} dir={sortDir} onSort={handleSort} />
              <Header label="Setor" sortKey="sector" activeKey={sortKey} dir={sortDir} onSort={handleSort} />
              <Header label="Adicionado em" sortKey="addedAt" activeKey={sortKey} dir={sortDir} onSort={handleSort} />
              <Header label="Preço Atual" sortKey="price" activeKey={sortKey} dir={sortDir} onSort={handleSort} />
              {showPurchaseColumns && (
                <>
                  <th className="px-3 py-2">Preço Compra</th>
                  <th className="px-3 py-2">Qtd</th>
                  <th className="px-3 py-2">Data Compra</th>
                  <th className="px-3 py-2">Total Investido</th>
                  <th className="px-3 py-2">Lucro/Prejuízo</th>
                  <th className="px-3 py-2">L/P %</th>
                </>
              )}
              <th className="px-3 py-2">Nota</th>
              <th className="px-3 py-2">Ações</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-gray-100">
            {rows.map((ps) => {
              const quote = quotes[ps.stock.ticker];
              const pnl = computePnl(ps, quote?.price);
              return (
                <tr key={ps.id} className={ps.isFavorite ? 'bg-amber-50' : undefined}>
                  <td className="px-3 py-2">
                    <input
                      type="checkbox"
                      checked={selectedIds.has(ps.stockId)}
                      onChange={() => toggleRowSelected(ps.stockId)}
                      className="h-4 w-4 rounded border-gray-300 text-brand-600 focus:ring-brand-500"
                    />
                  </td>
                  <td className="px-3 py-2">
                    <button
                      onClick={() => updateStock.mutate({ stockId: ps.stockId, isFavorite: !ps.isFavorite })}
                      title={ps.isFavorite ? 'Remover dos favoritos' : 'Marcar como favorito'}
                      className={ps.isFavorite ? 'text-amber-500' : 'text-gray-300 hover:text-amber-400'}
                    >
                      ★
                    </button>
                  </td>
                  <td className="px-3 py-2 font-medium text-gray-900">{ps.stock.ticker}</td>
                  <td className="px-3 py-2">
                    <span
                      className={`rounded-full px-1.5 py-0.5 text-[10px] font-semibold ${
                        ps.stock.assetType === 'FII' ? 'bg-purple-100 text-purple-700' : 'bg-blue-100 text-blue-700'
                      }`}
                    >
                      {ASSET_TYPE_LABELS[ps.stock.assetType]}
                    </span>
                  </td>
                  <td className="px-3 py-2">
                    {ps.stock.exchange ? (
                      <span className="text-xs text-gray-600">
                        {EXCHANGE_FLAGS[ps.stock.exchange.code]} {ps.stock.exchange.code}
                      </span>
                    ) : (
                      <span className="text-gray-400">—</span>
                    )}
                  </td>
                  <td className="px-3 py-2 text-gray-600">{ps.stock.name}</td>
                  <td className="px-3 py-2 text-gray-600">{ps.stock.sector ?? '—'}</td>
                  <td className="px-3 py-2 text-gray-600">{formatDate(ps.addedAt)}</td>
                  <td className="px-3 py-2">
                    {quote ? (
                      <span className={quote.change >= 0 ? 'text-green-600' : 'text-red-600'}>
                        {formatPriceForExchange(quote.price, quote.exchange)}
                      </span>
                    ) : (
                      <span className="text-gray-400">—</span>
                    )}
                  </td>
                  {showPurchaseColumns && (
                    <>
                      <td className="px-3 py-2 text-gray-600">
                        {ps.purchasePrice != null ? formatCurrency(ps.purchasePrice, ps.stock.exchange?.code) : '—'}
                      </td>
                      <td className="px-3 py-2 text-gray-600">{ps.quantity ?? '—'}</td>
                      <td className="px-3 py-2 text-gray-600">
                        {ps.purchasedAt ? formatDate(ps.purchasedAt) : '—'}
                      </td>
                      <td className="px-3 py-2 text-gray-600">
                        {pnl ? formatCurrency(pnl.totalInvested, ps.stock.exchange?.code) : '—'}
                      </td>
                      <td className="px-3 py-2">
                        {pnl ? (
                          <span className={pnl.pnl >= 0 ? 'text-green-600' : 'text-red-600'}>
                            {pnl.pnl >= 0 ? '+' : ''}
                            {formatCurrency(pnl.pnl, ps.stock.exchange?.code)}
                          </span>
                        ) : (
                          <span className="text-gray-400">—</span>
                        )}
                      </td>
                      <td className="px-3 py-2">
                        {pnl ? (
                          <span className={pnl.pnlPct >= 0 ? 'text-green-600' : 'text-red-600'}>
                            {pnl.pnlPct >= 0 ? '+' : ''}
                            {pnl.pnlPct.toFixed(2)}%
                          </span>
                        ) : (
                          <span className="text-gray-400">—</span>
                        )}
                      </td>
                    </>
                  )}
                  <td className="min-w-[140px] px-3 py-2">
                    {noteEditId === ps.id ? (
                      <div className="flex items-center gap-1">
                        <input
                          value={noteDraft}
                          onChange={(e) => setNoteDraft(e.target.value)}
                          className="w-32 rounded-md border border-gray-300 px-2 py-1 text-xs"
                          placeholder="Ex: alvo R$35"
                        />
                        <button onClick={() => saveNote(ps)} className="text-xs font-medium text-brand-600 hover:underline">
                          Salvar
                        </button>
                        <button onClick={() => setNoteEditId(null)} className="text-xs text-gray-400 hover:underline">
                          Cancelar
                        </button>
                      </div>
                    ) : (
                      <button onClick={() => startNoteEdit(ps)} className="text-left text-xs text-gray-600 hover:underline">
                        {ps.notes || <span className="italic text-gray-400">Adicionar nota</span>}
                      </button>
                    )}
                  </td>
                  <td className="space-x-2 whitespace-nowrap px-3 py-2">
                    <button onClick={() => openDetail(ps)} className="text-xs font-medium text-brand-600 hover:underline">
                      Detalhes
                    </button>
                    <button
                      onClick={() => quickAlert.mutate(ps.stock.ticker)}
                      className="text-xs font-medium text-gray-600 hover:underline"
                    >
                      + Alerta
                    </button>
                    <button
                      onClick={() => setConfirmRemove(ps)}
                      className="text-xs font-medium text-red-600 hover:underline"
                    >
                      Remover
                    </button>
                  </td>
                </tr>
              );
            })}
            {rows.length === 0 && (
              <tr>
                <td colSpan={showPurchaseColumns ? 16 : 10} className="px-4 py-10 text-center text-gray-500">
                  {portfolio.stocks.length === 0 ? (
                    <div>
                      <p className="mb-2 text-base font-medium text-gray-600">Nenhum ativo nesta carteira ainda.</p>
                      <p className="text-sm text-gray-400">Use os formulários acima para adicionar seu primeiro ativo.</p>
                    </div>
                  ) : (
                    <p>Nenhum ativo encontrado para "{search}".</p>
                  )}
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>

      <ConfirmDialog
        open={!!confirmRemove}
        title="Remover ativo"
        message={`Tem certeza que deseja remover ${confirmRemove?.stock.ticker} desta carteira?`}
        confirmLabel="Remover"
        onConfirm={() => confirmRemove && removeStock.mutate(confirmRemove.stock.ticker)}
        onCancel={() => setConfirmRemove(null)}
      />

      <ConfirmDialog
        open={confirmBulkRemove}
        title="Remover ativos selecionados"
        message={`Tem certeza que deseja remover ${selectedIds.size} ativo(s) desta carteira?`}
        confirmLabel="Remover"
        onConfirm={() => bulkRemove.mutate(Array.from(selectedIds))}
        onCancel={() => setConfirmBulkRemove(false)}
      />

      {detailStock && (
        <div className="fixed inset-0 z-40 flex items-center justify-center bg-black/40 p-4">
          <div className="w-full max-w-md rounded-lg bg-white p-5 shadow-xl">
            <div className="mb-3 flex items-center justify-between">
              <h2 className="text-lg font-semibold text-gray-900">
                {detailStock.stock.ticker} — {detailStock.stock.name}
                {detailStock.stock.exchange && (
                  <span className="ml-2 text-xs font-normal text-gray-500">
                    {EXCHANGE_FLAGS[detailStock.stock.exchange.code]} {detailStock.stock.exchange.code}
                  </span>
                )}
              </h2>
              <button onClick={() => setDetailStock(null)} className="text-gray-400 hover:text-gray-600">
                ✕
              </button>
            </div>
            <dl className="space-y-2 text-sm">
              <div className="flex justify-between">
                <dt className="text-gray-500">Setor</dt>
                <dd className="font-medium text-gray-900">{detailStock.stock.sector ?? '—'}</dd>
              </div>
              <div className="flex justify-between">
                <dt className="text-gray-500">Adicionado em</dt>
                <dd className="font-medium text-gray-900">{formatDate(detailStock.addedAt)}</dd>
              </div>
              <div className="flex justify-between">
                <dt className="text-gray-500">Preço Atual</dt>
                <dd className="font-medium text-gray-900">{formatCurrency(quotes[detailStock.stock.ticker]?.price, detailStock.stock.exchange?.code)}</dd>
              </div>
              <div className="flex justify-between">
                <dt className="text-gray-500">Abertura</dt>
                <dd className="font-medium text-gray-900">{formatCurrency(quotes[detailStock.stock.ticker]?.open, detailStock.stock.exchange?.code)}</dd>
              </div>
              <div className="flex justify-between">
                <dt className="text-gray-500">Mínima do dia</dt>
                <dd className="font-medium text-gray-900">{formatCurrency(quotes[detailStock.stock.ticker]?.low, detailStock.stock.exchange?.code)}</dd>
              </div>
              <div className="flex justify-between">
                <dt className="text-gray-500">Máxima do dia</dt>
                <dd className="font-medium text-gray-900">{formatCurrency(quotes[detailStock.stock.ticker]?.high, detailStock.stock.exchange?.code)}</dd>
              </div>
              <div className="flex justify-between">
                <dt className="text-gray-500">Nota</dt>
                <dd className="max-w-[60%] text-right font-medium text-gray-900">{detailStock.notes || '—'}</dd>
              </div>
            </dl>

            <div className="mt-4 border-t border-gray-200 pt-4">
              <h3 className="mb-2 text-sm font-semibold text-gray-900">Informações de Compra</h3>
              <div className="space-y-2">
                <label className="block text-xs text-gray-500">
                  Preço de Compra ({EXCHANGE_CURRENCY_SYMBOLS[detailStock.stock.exchange?.code ?? 'B3']})
                  <input
                    type="number"
                    step="0.01"
                    value={purchaseDraft.purchasePrice}
                    onChange={(e) => setPurchaseDraft((d) => ({ ...d, purchasePrice: e.target.value }))}
                    className="mt-0.5 w-full rounded-md border border-gray-300 px-2 py-1 text-sm"
                  />
                </label>
                <label className="block text-xs text-gray-500">
                  Quantidade
                  <input
                    type="number"
                    step="any"
                    value={purchaseDraft.quantity}
                    onChange={(e) => setPurchaseDraft((d) => ({ ...d, quantity: e.target.value }))}
                    className="mt-0.5 w-full rounded-md border border-gray-300 px-2 py-1 text-sm"
                  />
                </label>
                <label className="block text-xs text-gray-500">
                  Data de Compra
                  <input
                    type="date"
                    value={purchaseDraft.purchasedAt}
                    onChange={(e) => setPurchaseDraft((d) => ({ ...d, purchasedAt: e.target.value }))}
                    className="mt-0.5 w-full rounded-md border border-gray-300 px-2 py-1 text-sm"
                  />
                </label>
                {(() => {
                  const pnl = computePnl(detailStock, quotes[detailStock.stock.ticker]?.price);
                  return pnl ? (
                    <p className="text-xs text-gray-600">
                      Total Investido: {formatCurrency(pnl.totalInvested, detailStock.stock.exchange?.code)} · L/P:{' '}
                      <span className={pnl.pnl >= 0 ? 'text-green-600' : 'text-red-600'}>
                        {formatCurrency(pnl.pnl, detailStock.stock.exchange?.code)} ({pnl.pnlPct.toFixed(2)}%)
                      </span>
                    </p>
                  ) : null;
                })()}
                <button
                  onClick={() => savePurchaseInfo(detailStock)}
                  disabled={updateStock.isPending}
                  className="rounded-md bg-brand-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-brand-700 disabled:opacity-50"
                >
                  Salvar Informações de Compra
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

function Header({
  label,
  sortKey,
  activeKey,
  dir,
  onSort,
}: {
  label: string;
  sortKey: SortKey;
  activeKey: SortKey;
  dir: SortDir;
  onSort: (key: SortKey) => void;
}) {
  const isActive = sortKey === activeKey;
  return (
    <th className="cursor-pointer select-none px-3 py-2" onClick={() => onSort(sortKey)}>
      <span className="inline-flex items-center gap-1">
        {label}
        {isActive && <span>{dir === 'asc' ? '▲' : '▼'}</span>}
      </span>
    </th>
  );
}
