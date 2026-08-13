import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { apiClient } from '../api/client';
import type { NotificationChannelType, NotificationLog, UserNotificationChannel } from '../types';

const CHANNELS: NotificationChannelType[] = ['BROWSER_PUSH', 'EMAIL', 'SMS'];

export default function NotificationSettings() {
  const queryClient = useQueryClient();
  const [email, setEmail] = useState('');
  const [phone, setPhone] = useState('');

  const { data: channels } = useQuery({
    queryKey: ['notification-channels'],
    queryFn: async () => {
      const { data } = await apiClient.get<{ channels: UserNotificationChannel[] }>('/notifications/channels');
      return data.channels;
    },
  });

  const { data: history } = useQuery({
    queryKey: ['notification-history'],
    queryFn: async () => {
      const { data } = await apiClient.get<{ history: NotificationLog[] }>('/notifications/history');
      return data.history;
    },
  });

  const upsertChannel = useMutation({
    mutationFn: async (input: { channel: NotificationChannelType; config: Record<string, unknown> }) => {
      await apiClient.put('/notifications/channels', { ...input, isActive: true });
    },
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['notification-channels'] }),
  });

  const removeChannel = useMutation({
    mutationFn: async (channel: NotificationChannelType) => {
      await apiClient.delete(`/notifications/channels/${channel}`);
    },
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['notification-channels'] }),
  });

  function isEnabled(channel: NotificationChannelType) {
    return channels?.some((c) => c.channel === channel && c.isActive) ?? false;
  }

  async function requestBrowserPush() {
    if (!('Notification' in window) || !('serviceWorker' in navigator)) {
      alert('Push notifications are not supported in this browser.');
      return;
    }
    const permission = await Notification.requestPermission();
    if (permission !== 'granted') return;

    // NOTE: A service worker registration + VAPID public key subscription would be
    // completed here in a full implementation. Persisting a placeholder subscription.
    upsertChannel.mutate({ channel: 'BROWSER_PUSH', config: { pushSubscription: {} } });
  }

  return (
    <div>
      <h1 className="mb-6 text-2xl font-bold text-gray-900">Notification Settings</h1>

      <div className="mb-8 grid grid-cols-1 gap-4 md:grid-cols-3">
        <div className="rounded-lg border border-gray-200 bg-white p-4">
          <h2 className="font-semibold text-gray-900">Browser Push</h2>
          <p className="mb-3 text-xs text-gray-500">Get instant alerts in this browser.</p>
          <button
            onClick={requestBrowserPush}
            className={`w-full rounded-md px-3 py-1.5 text-sm font-medium ${
              isEnabled('BROWSER_PUSH') ? 'bg-green-100 text-green-700' : 'bg-brand-600 text-white hover:bg-brand-700'
            }`}
          >
            {isEnabled('BROWSER_PUSH') ? 'Enabled' : 'Enable'}
          </button>
          {isEnabled('BROWSER_PUSH') && (
            <button
              onClick={() => removeChannel.mutate('BROWSER_PUSH')}
              className="mt-2 w-full text-xs text-red-600 hover:underline"
            >
              Disable
            </button>
          )}
        </div>

        <div className="rounded-lg border border-gray-200 bg-white p-4">
          <h2 className="font-semibold text-gray-900">Email</h2>
          <p className="mb-3 text-xs text-gray-500">Placeholder integration - configure below.</p>
          <input
            type="email"
            placeholder="you@example.com"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            className="mb-2 w-full rounded-md border border-gray-300 px-2 py-1.5 text-sm"
          />
          <button
            onClick={() => email && upsertChannel.mutate({ channel: 'EMAIL', config: { email } })}
            className="w-full rounded-md bg-brand-600 px-3 py-1.5 text-sm font-medium text-white hover:bg-brand-700"
          >
            {isEnabled('EMAIL') ? 'Update' : 'Enable'}
          </button>
        </div>

        <div className="rounded-lg border border-gray-200 bg-white p-4">
          <h2 className="font-semibold text-gray-900">SMS</h2>
          <p className="mb-3 text-xs text-gray-500">Placeholder integration - configure below.</p>
          <input
            type="tel"
            placeholder="+55 11 99999-9999"
            value={phone}
            onChange={(e) => setPhone(e.target.value)}
            className="mb-2 w-full rounded-md border border-gray-300 px-2 py-1.5 text-sm"
          />
          <button
            onClick={() => phone && upsertChannel.mutate({ channel: 'SMS', config: { phone } })}
            className="w-full rounded-md bg-brand-600 px-3 py-1.5 text-sm font-medium text-white hover:bg-brand-700"
          >
            {isEnabled('SMS') ? 'Update' : 'Enable'}
          </button>
        </div>
      </div>

      <h2 className="mb-3 text-lg font-semibold text-gray-900">Notification History</h2>
      <div className="overflow-hidden rounded-lg border border-gray-200 bg-white">
        <table className="min-w-full divide-y divide-gray-200 text-sm">
          <thead className="bg-gray-50 text-left text-xs font-semibold uppercase text-gray-500">
            <tr>
              <th className="px-4 py-2">Channel</th>
              <th className="px-4 py-2">Message</th>
              <th className="px-4 py-2">Status</th>
              <th className="px-4 py-2">Sent At</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-gray-100">
            {history?.map((log) => (
              <tr key={log.id}>
                <td className="px-4 py-2">{CHANNELS.includes(log.channel) ? log.channel : log.channel}</td>
                <td className="px-4 py-2">{log.message}</td>
                <td className="px-4 py-2">
                  <span
                    className={`rounded-full px-2 py-0.5 text-xs font-semibold ${
                      log.success ? 'bg-green-100 text-green-700' : 'bg-red-100 text-red-700'
                    }`}
                  >
                    {log.success ? 'Sent' : 'Failed'}
                  </span>
                </td>
                <td className="px-4 py-2 text-gray-500">{new Date(log.sentAt).toLocaleString()}</td>
              </tr>
            ))}
            {history?.length === 0 && (
              <tr>
                <td colSpan={4} className="px-4 py-4 text-center text-gray-500">
                  No notifications sent yet.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}
