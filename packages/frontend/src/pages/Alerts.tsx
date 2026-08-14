import { useState } from 'react';
import { useAlerts } from '../hooks/useAlerts';
import { useQuery } from '@tanstack/react-query';
import { apiClient } from '../api/client';
import { formatPriceForExchange, EXCHANGE_FLAGS } from '../types';
import type { Stock } from '../types';

const statusStyles: Record<string, string> = {
  ACTIVE: 'bg-blue-100 text-blue-700',
  TRIGGERED: 'bg-red-100 text-red-700',
  DISMISSED: 'bg-gray-100 text-gray-500',
};

export default function Alerts() {
  const { alertsQuery, createAlert, dismissAlert, deleteAlert } = useAlerts();
  const [ticker, setTicker] = useState('');
  const [upperLimit, setUpperLimit] = useState('');
  const [lowerLimit, setLowerLimit] = useState('');

  const { data: stocks } = useQuery({
    queryKey: ['stocks'],
    queryFn: async () => {
      const { data } = await apiClient.get<{ stocks: Stock[] }>('/stocks');
      return data.stocks;
    },
  });

  function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!ticker || (!upperLimit && !lowerLimit)) return;
    createAlert.mutate(
      {
        ticker,
        upperLimit: upperLimit ? Number(upperLimit) : undefined,
        lowerLimit: lowerLimit ? Number(lowerLimit) : undefined,
      },
      {
        onSuccess: () => {
          setTicker('');
          setUpperLimit('');
          setLowerLimit('');
        },
      }
    );
  }

  return (
    <div>
      <h1 className="mb-6 text-2xl font-bold text-gray-900">Price Alerts</h1>

      <form onSubmit={handleSubmit} className="mb-6 flex flex-wrap items-end gap-3 rounded-lg border border-gray-200 bg-white p-4">
        <div>
          <label className="mb-1 block text-xs font-medium text-gray-600">Stock</label>
          <select
            value={ticker}
            onChange={(e) => setTicker(e.target.value)}
            className="rounded-md border border-gray-300 px-2 py-1.5 text-sm"
          >
            <option value="">Select a stock</option>
            {stocks?.map((s) => (
              <option key={s.id} value={s.ticker}>
                {s.ticker} - {s.name} {s.exchange ? `(${s.exchange.code})` : ''}
              </option>
            ))}
          </select>
        </div>

        <div>
          <label className="mb-1 block text-xs font-medium text-gray-600">Upper limit</label>
          <input
            type="number"
            step="0.01"
            value={upperLimit}
            onChange={(e) => setUpperLimit(e.target.value)}
            className="w-28 rounded-md border border-gray-300 px-2 py-1.5 text-sm"
          />
        </div>

        <div>
          <label className="mb-1 block text-xs font-medium text-gray-600">Lower limit</label>
          <input
            type="number"
            step="0.01"
            value={lowerLimit}
            onChange={(e) => setLowerLimit(e.target.value)}
            className="w-28 rounded-md border border-gray-300 px-2 py-1.5 text-sm"
          />
        </div>

        <button
          type="submit"
          disabled={createAlert.isPending}
          className="rounded-md bg-brand-600 px-4 py-2 text-sm font-semibold text-white hover:bg-brand-700 disabled:opacity-50"
        >
          Create Alert
        </button>
      </form>

      {alertsQuery.isLoading && <p className="text-gray-500">Loading alerts...</p>}

      <div className="overflow-hidden rounded-lg border border-gray-200 bg-white">
        <table className="min-w-full divide-y divide-gray-200 text-sm">
          <thead className="bg-gray-50 text-left text-xs font-semibold uppercase text-gray-500">
            <tr>
              <th className="px-4 py-2">Ticker</th>
              <th className="px-4 py-2">Upper</th>
              <th className="px-4 py-2">Lower</th>
              <th className="px-4 py-2">Status</th>
              <th className="px-4 py-2">Actions</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-gray-100">
            {alertsQuery.data?.map((alert) => (
              <tr key={alert.id}>
                <td className="px-4 py-2 font-medium">
                  {alert.stock.ticker}
                  {alert.stock.exchange && (
                    <span className="ml-1.5 text-xs font-normal text-gray-400">
                      {EXCHANGE_FLAGS[alert.stock.exchange.code]} {alert.stock.exchange.code}
                    </span>
                  )}
                </td>
                <td className="px-4 py-2">
                  {alert.upperLimit ? formatPriceForExchange(alert.upperLimit, alert.stock.exchange?.code ?? 'B3') : '—'}
                </td>
                <td className="px-4 py-2">
                  {alert.lowerLimit ? formatPriceForExchange(alert.lowerLimit, alert.stock.exchange?.code ?? 'B3') : '—'}
                </td>
                <td className="px-4 py-2">
                  <span className={`rounded-full px-2 py-0.5 text-xs font-semibold ${statusStyles[alert.status]}`}>
                    {alert.status}
                  </span>
                </td>
                <td className="space-x-2 px-4 py-2">
                  {alert.status === 'TRIGGERED' && (
                    <button
                      onClick={() => dismissAlert.mutate(alert.id)}
                      className="text-xs font-medium text-brand-600 hover:underline"
                    >
                      Dismiss
                    </button>
                  )}
                  <button
                    onClick={() => deleteAlert.mutate(alert.id)}
                    className="text-xs font-medium text-red-600 hover:underline"
                  >
                    Delete
                  </button>
                </td>
              </tr>
            ))}
            {alertsQuery.data?.length === 0 && (
              <tr>
                <td colSpan={5} className="px-4 py-4 text-center text-gray-500">
                  No alerts configured yet.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}
