import { useCallback, useMemo, useRef, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { AxiosError } from 'axios';
import { apiClient } from '../../api/client';
import { useToast } from '../../hooks/useToast';
import { ASSET_TYPE_LABELS, EXCHANGE_FLAGS } from '../../types';
import type { Stock, ExchangeCode } from '../../types';

type Tab = 'ticker' | 'bulk' | 'import';

interface AddStockPanelProps {
  portfolioId: string;
  existingTickers: Set<string>;
  onAdded: () => void;
}

interface ImportRow {
  ticker: string;
  status: 'found' | 'not-found' | 'already-in-portfolio';
  checked: boolean;
}

function errorMessage(err: unknown, fallback: string): string {
  if (err instanceof AxiosError) {
    return err.response?.data?.error ?? fallback;
  }
  return fallback;
}

/** Parses a TSV/CSV file's text content into a list of raw ticker strings, skipping a header row if detected. */
function parseTickerFile(text: string): string[] {
  const lines = text
    .split(/\r\n|\n|\r/)
    .map((l) => l.trim())
    .filter((l) => l.length > 0);
  if (lines.length === 0) return [];

  // Each line may have multiple tab/comma-separated columns; take the first column as the ticker.
  const cells = lines.map((line) => line.split(/[\t,;]/)[0]?.trim() ?? '');

  // Auto-detect and skip a header row (e.g. "Ticker", "Symbol", non-ticker-like text).
  const first = cells[0]?.toUpperCase();
  const looksLikeHeader = first === 'TICKER' || first === 'SYMBOL' || first === 'ATIVO' || !/^[A-Z0-9]{4,7}$/.test(first ?? '');
  const dataCells = looksLikeHeader ? cells.slice(1) : cells;

  return dataCells.map((c) => c.toUpperCase()).filter(Boolean);
}

export default function AddStockPanel({ portfolioId, existingTickers, onAdded }: AddStockPanelProps) {
  const { showToast } = useToast();
  const queryClient = useQueryClient();
  const [tab, setTab] = useState<Tab>('ticker');

  // --- Tab 1: single ticker search ---
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedStock, setSelectedStock] = useState<Stock | null>(null);

  const { data: searchResults } = useQuery({
    queryKey: ['stock-search', searchQuery],
    queryFn: async () => {
      const { data } = await apiClient.get<{ stocks: Stock[] }>('/stocks/search', { params: { q: searchQuery } });
      return data.stocks;
    },
    enabled: tab === 'ticker' && searchQuery.trim().length > 0,
  });

  const addSingle = useMutation({
    mutationFn: async (ticker: string) => {
      await apiClient.post(`/portfolios/${portfolioId}/stocks`, { ticker });
    },
    onSuccess: (_data, ticker) => {
      showToast(`${ticker} adicionado à carteira.`, 'success');
      setSearchQuery('');
      setSelectedStock(null);
      onAdded();
    },
    onError: (err) => showToast(errorMessage(err, 'Falha ao adicionar ação.'), 'error'),
  });

  function handleAddSingle() {
    const ticker = selectedStock?.ticker ?? searchQuery.trim().toUpperCase();
    if (!ticker) return;
    if (existingTickers.has(ticker)) {
      showToast(`${ticker} já está nesta carteira.`, 'error');
      return;
    }
    addSingle.mutate(ticker);
  }

  // --- Tab 2: bulk multi-select ---
  const { data: allStocks } = useQuery({
    queryKey: ['stocks'],
    queryFn: async () => {
      const { data } = await apiClient.get<{ stocks: Stock[] }>('/stocks');
      return data.stocks;
    },
    enabled: tab === 'bulk',
  });

  const [bulkExchangeFilter, setBulkExchangeFilterState] = useState<'ALL' | ExchangeCode>('ALL');

  const availableStocks = useMemo(
    () =>
      (allStocks ?? []).filter(
        (s) => !existingTickers.has(s.ticker) && (bulkExchangeFilter === 'ALL' || s.exchange?.code === bulkExchangeFilter)
      ),
    [allStocks, existingTickers, bulkExchangeFilter]
  );

  const [selectedTickers, setSelectedTickers] = useState<Set<string>>(new Set());

  function toggleSelected(ticker: string) {
    setSelectedTickers((prev) => {
      const next = new Set(prev);
      if (next.has(ticker)) next.delete(ticker);
      else next.add(ticker);
      return next;
    });
  }

  const bulkAdd = useMutation({
    mutationFn: async (tickers: string[]) => {
      const { data } = await apiClient.post<{ added: string[]; alreadyInPortfolio: string[]; notFound: string[] }>(
        `/portfolios/${portfolioId}/stocks/bulk`,
        { tickers }
      );
      return data;
    },
    onSuccess: (data) => {
      showToast(`${data.added.length} ação(ões) adicionada(s).`, 'success');
      setSelectedTickers(new Set());
      onAdded();
    },
    onError: (err) => showToast(errorMessage(err, 'Falha ao adicionar ações.'), 'error'),
  });

  // --- Tab 3: file import ---
  const [importRows, setImportRows] = useState<ImportRow[]>([]);
  const [dragOver, setDragOver] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [importSummary, setImportSummary] = useState<{ added: number; skipped: number; notFound: number } | null>(
    null
  );

  const processFile = useCallback(
    async (file: File) => {
      setImportSummary(null);
      const text = await file.text();
      const tickers = Array.from(new Set(parseTickerFile(text)));

      // Look up which of the parsed tickers actually exist in the Stock table.
      const { data } = await apiClient.get<{ stocks: Stock[] }>('/stocks');
      const knownTickers = new Set(data.stocks.map((s) => s.ticker));

      const rows: ImportRow[] = tickers.map((ticker) => {
        let status: ImportRow['status'] = 'found';
        if (!knownTickers.has(ticker)) status = 'not-found';
        else if (existingTickers.has(ticker)) status = 'already-in-portfolio';
        return { ticker, status, checked: status === 'found' };
      });
      setImportRows(rows);
    },
    [existingTickers]
  );

  function handleFileSelected(files: FileList | null) {
    const file = files?.[0];
    if (!file) return;
    void processFile(file);
  }

  function toggleImportRow(ticker: string) {
    setImportRows((prev) => prev.map((r) => (r.ticker === ticker ? { ...r, checked: !r.checked } : r)));
  }

  const importBulk = useMutation({
    mutationFn: async (tickers: string[]) => {
      const { data } = await apiClient.post<{ added: string[]; alreadyInPortfolio: string[]; notFound: string[] }>(
        `/portfolios/${portfolioId}/stocks/bulk`,
        { tickers }
      );
      return data;
    },
    onSuccess: (data) => {
      setImportSummary({
        added: data.added.length,
        skipped: data.alreadyInPortfolio.length,
        notFound: data.notFound.length,
      });
      showToast(`Importação concluída: ${data.added.length} adicionada(s).`, 'success');
      setImportRows([]);
      onAdded();
    },
    onError: (err) => showToast(errorMessage(err, 'Falha ao importar ações.'), 'error'),
  });

  function handleImportSubmit() {
    const tickers = importRows.filter((r) => r.checked && r.status !== 'not-found').map((r) => r.ticker);
    if (tickers.length === 0) return;
    importBulk.mutate(tickers);
  }

  // Invalidate cached stock lookups so newly-added tickers reflect correctly across tabs.
  function refreshAndNotify() {
    queryClient.invalidateQueries({ queryKey: ['stocks'] });
    queryClient.invalidateQueries({ queryKey: ['stock-search'] });
    onAdded();
  }

  return (
    <div className="rounded-lg border border-gray-200 bg-white p-4 shadow-sm">
      <div className="mb-4 flex gap-1 border-b border-gray-200">
        {(
          [
            { key: 'ticker', label: 'Por Ticker' },
            { key: 'bulk', label: 'Múltiplos' },
            { key: 'import', label: 'Importar Arquivo' },
          ] as const
        ).map((t) => (
          <button
            key={t.key}
            onClick={() => setTab(t.key)}
            className={`-mb-px border-b-2 px-3 py-2 text-sm font-medium transition-colors ${
              tab === t.key ? 'border-brand-600 text-brand-700' : 'border-transparent text-gray-500 hover:text-gray-700'
            }`}
          >
            {t.label}
          </button>
        ))}
      </div>

      {tab === 'ticker' && (
        <div className="flex flex-col gap-3 sm:flex-row sm:items-start">
          <div className="relative w-full max-w-xs">
            <input
              value={selectedStock ? `${selectedStock.ticker} - ${selectedStock.name}` : searchQuery}
              onChange={(e) => {
                setSelectedStock(null);
                setSearchQuery(e.target.value);
              }}
              placeholder="Buscar ticker ou nome (ex: PETR4)"
              className="w-full rounded-md border border-gray-300 px-3 py-2 text-sm focus:border-brand-500 focus:outline-none focus:ring-1 focus:ring-brand-500"
            />
            {!selectedStock && searchQuery.trim().length > 0 && searchResults && searchResults.length > 0 && (
              <ul className="absolute z-10 mt-1 max-h-48 w-full overflow-y-auto rounded-md border border-gray-200 bg-white shadow-lg">
                {searchResults.map((s) => {
                  const already = existingTickers.has(s.ticker);
                  return (
                    <li key={s.id}>
                      <button
                        type="button"
                        disabled={already}
                        onClick={() => {
                          setSelectedStock(s);
                          setSearchQuery('');
                        }}
                        className={`flex w-full items-center justify-between px-3 py-2 text-left text-sm hover:bg-gray-50 ${
                          already ? 'cursor-not-allowed text-gray-400' : 'text-gray-700'
                        }`}
                      >
                        <span>
                          <span className="font-medium">{s.ticker}</span> — {s.name}{' '}
                          <span
                            className={`ml-1 rounded-full px-1.5 py-0.5 text-[10px] font-semibold ${
                              s.assetType === 'FII' ? 'bg-purple-100 text-purple-700' : 'bg-blue-100 text-blue-700'
                            }`}
                          >
                            {ASSET_TYPE_LABELS[s.assetType]}
                          </span>
                          {s.exchange && (
                            <span className="ml-1 rounded-full bg-gray-100 px-1.5 py-0.5 text-[10px] font-semibold text-gray-600">
                              {EXCHANGE_FLAGS[s.exchange.code]} {s.exchange.code}
                            </span>
                          )}
                        </span>
                        {already && <span className="text-xs">já na carteira</span>}
                      </button>
                    </li>
                  );
                })}
              </ul>
            )}
            {!selectedStock && searchQuery.trim().length > 0 && searchResults && searchResults.length === 0 && (
              <p className="mt-1 text-xs text-red-500">Nenhum ativo encontrado para "{searchQuery}".</p>
            )}
          </div>
          <button
            onClick={handleAddSingle}
            disabled={addSingle.isPending || (!selectedStock && !searchQuery.trim())}
            className="rounded-md bg-brand-600 px-4 py-2 text-sm font-semibold text-white hover:bg-brand-700 disabled:opacity-50"
          >
            Adicionar
          </button>
        </div>
      )}

      {tab === 'bulk' && (
        <div>
          <div className="mb-3 flex gap-1 rounded-md border border-gray-200 bg-white p-1 shadow-sm w-fit">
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
                onClick={() => setBulkExchangeFilterState(f.key)}
                className={`rounded px-2.5 py-1 text-xs font-medium transition-colors ${
                  bulkExchangeFilter === f.key ? 'bg-brand-600 text-white' : 'text-gray-500 hover:bg-gray-100'
                }`}
              >
                {f.label}
              </button>
            ))}
          </div>
          {availableStocks.length === 0 ? (
            <p className="text-sm text-gray-500">Todos os ativos disponíveis já estão nesta carteira.</p>
          ) : (
            <>
              <div className="max-h-64 overflow-y-auto rounded-md border border-gray-200">
                <ul className="divide-y divide-gray-100">
                  {availableStocks.map((s) => (
                    <li key={s.id} className="flex items-center gap-2 px-3 py-2">
                      <input
                        type="checkbox"
                        checked={selectedTickers.has(s.ticker)}
                        onChange={() => toggleSelected(s.ticker)}
                        className="h-4 w-4 rounded border-gray-300 text-brand-600 focus:ring-brand-500"
                      />
                      <span className="text-sm text-gray-700">
                        <span className="font-medium">{s.ticker}</span> — {s.name}
                        {s.sector && <span className="text-gray-400"> ({s.sector})</span>}
                        <span
                          className={`ml-2 rounded-full px-1.5 py-0.5 text-[10px] font-semibold ${
                            s.assetType === 'FII' ? 'bg-purple-100 text-purple-700' : 'bg-blue-100 text-blue-700'
                          }`}
                        >
                          {ASSET_TYPE_LABELS[s.assetType]}
                        </span>
                        {s.exchange && (
                          <span className="ml-1 rounded-full bg-gray-100 px-1.5 py-0.5 text-[10px] font-semibold text-gray-600">
                            {EXCHANGE_FLAGS[s.exchange.code]} {s.exchange.code}
                          </span>
                        )}
                      </span>
                    </li>
                  ))}
                </ul>
              </div>
              <div className="mt-3 flex items-center gap-3">
                <button
                  onClick={() => bulkAdd.mutate(Array.from(selectedTickers))}
                  disabled={selectedTickers.size === 0 || bulkAdd.isPending}
                  className="rounded-md bg-brand-600 px-4 py-2 text-sm font-semibold text-white hover:bg-brand-700 disabled:opacity-50"
                >
                  Adicionar Selecionados ({selectedTickers.size})
                </button>
                {selectedTickers.size > 0 && (
                  <button
                    onClick={() => setSelectedTickers(new Set())}
                    className="text-sm text-gray-500 hover:underline"
                  >
                    Limpar seleção
                  </button>
                )}
              </div>
            </>
          )}
        </div>
      )}

      {tab === 'import' && (
        <div>
          <div
            onDragOver={(e) => {
              e.preventDefault();
              setDragOver(true);
            }}
            onDragLeave={() => setDragOver(false)}
            onDrop={(e) => {
              e.preventDefault();
              setDragOver(false);
              handleFileSelected(e.dataTransfer.files);
            }}
            onClick={() => fileInputRef.current?.click()}
            className={`cursor-pointer rounded-lg border-2 border-dashed p-6 text-center text-sm transition-colors ${
              dragOver ? 'border-brand-500 bg-brand-50 text-brand-700' : 'border-gray-300 text-gray-500 hover:border-brand-400'
            }`}
          >
            <p>Arraste um arquivo .tsv ou .csv aqui, ou clique para selecionar.</p>
            <p className="mt-1 text-xs text-gray-400">Uma coluna com tickers, um por linha (com ou sem cabeçalho).</p>
            <input
              ref={fileInputRef}
              type="file"
              accept=".tsv,.csv,text/tab-separated-values,text/csv"
              className="hidden"
              onChange={(e) => handleFileSelected(e.target.files)}
            />
          </div>

          {importRows.length > 0 && (
            <div className="mt-4">
              <div className="max-h-64 overflow-y-auto rounded-md border border-gray-200">
                <table className="min-w-full divide-y divide-gray-200 text-sm">
                  <thead className="bg-gray-50 text-left text-xs font-semibold uppercase text-gray-500">
                    <tr>
                      <th className="px-3 py-2"></th>
                      <th className="px-3 py-2">Ticker</th>
                      <th className="px-3 py-2">Status</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-gray-100">
                    {importRows.map((row) => (
                      <tr key={row.ticker}>
                        <td className="px-3 py-2">
                          <input
                            type="checkbox"
                            checked={row.checked}
                            disabled={row.status === 'not-found'}
                            onChange={() => toggleImportRow(row.ticker)}
                            className="h-4 w-4 rounded border-gray-300 text-brand-600 focus:ring-brand-500"
                          />
                        </td>
                        <td className="px-3 py-2 font-medium text-gray-900">{row.ticker}</td>
                        <td className="px-3 py-2">
                          {row.status === 'found' && <span className="text-green-600">✅ Encontrado</span>}
                          {row.status === 'not-found' && <span className="text-red-600">❌ Não encontrado</span>}
                          {row.status === 'already-in-portfolio' && (
                            <span className="text-amber-600">⚠️ Já na carteira</span>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              <button
                onClick={handleImportSubmit}
                disabled={importBulk.isPending || importRows.every((r) => !r.checked)}
                className="mt-3 rounded-md bg-brand-600 px-4 py-2 text-sm font-semibold text-white hover:bg-brand-700 disabled:opacity-50"
              >
                Importar Selecionados
              </button>
            </div>
          )}

          {importSummary && (
            <p className="mt-3 text-sm text-gray-600">
              Resumo: <span className="font-medium text-green-700">{importSummary.added} adicionada(s)</span>,{' '}
              <span className="font-medium text-amber-700">{importSummary.skipped} já na carteira</span>,{' '}
              <span className="font-medium text-red-700">{importSummary.notFound} não encontrada(s)</span>.
            </p>
          )}
        </div>
      )}
    </div>
  );
}
