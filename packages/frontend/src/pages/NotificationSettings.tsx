import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { apiClient } from '../api/client';
import type { NotificationChannelType, NotificationLog, UserNotificationChannel } from '../types';

const CHANNEL_META: Record<NotificationChannelType, { label: string; icon: string; description: string }> = {
  BROWSER_PUSH: { label: 'Browser Push', icon: '🔔', description: 'Receba alertas instantâneos neste navegador.' },
  EMAIL: { label: 'Email', icon: '✉️', description: 'Integração placeholder (Azure Communication Services / SendGrid).' },
  SMS: { label: 'SMS', icon: '📱', description: 'Integração placeholder (Azure Communication Services / Twilio).' },
};

const CHANNELS: NotificationChannelType[] = ['BROWSER_PUSH', 'EMAIL', 'SMS'];

/** Masks a phone number, keeping only the country code and last 4 digits visible (e.g. "+55 ****7890"). */
function maskPhone(phone: string): string {
  const digits = phone.replace(/\D/g, '');
  if (digits.length <= 4) return phone;
  const last4 = digits.slice(-4);
  const prefix = phone.trim().startsWith('+') ? phone.trim().slice(0, phone.indexOf(' ') > 0 ? phone.indexOf(' ') : 3) : '';
  return `${prefix} ${'*'.repeat(Math.max(digits.length - 4, 4))}${last4}`.trim();
}

export default function NotificationSettings() {
  const queryClient = useQueryClient();
  const [editingChannel, setEditingChannel] = useState<NotificationChannelType | null>(null);
  const [emailDraft, setEmailDraft] = useState('');
  const [phoneDraft, setPhoneDraft] = useState('');

  const { data: channels } = useQuery({
    queryKey: ['notification-channels'],
    queryFn: async () => {
      const { data } = await apiClient.get<{ channels: UserNotificationChannel[] }>('/notifications/channels');
      return data.channels;
    },
  });

  const { data: log } = useQuery({
    queryKey: ['notification-log'],
    queryFn: async () => {
      const { data } = await apiClient.get<{ log: NotificationLog[] }>('/notifications/log');
      return data.log;
    },
  });

  const upsertChannel = useMutation({
    mutationFn: async (input: { channel: NotificationChannelType; config: Record<string, unknown>; isActive?: boolean }) => {
      await apiClient.put('/notifications/channels', input);
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['notification-channels'] });
      setEditingChannel(null);
    },
  });

  const removeChannel = useMutation({
    mutationFn: async (channel: NotificationChannelType) => {
      await apiClient.delete(`/notifications/channels/${channel}`);
    },
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['notification-channels'] }),
  });

  function getChannel(channel: NotificationChannelType) {
    return channels?.find((c) => c.channel === channel);
  }

  function isEnabled(channel: NotificationChannelType) {
    return getChannel(channel)?.isActive ?? false;
  }

  function toggleChannel(channel: NotificationChannelType) {
    const existing = getChannel(channel);
    if (!existing) {
      // No config yet - open the edit form instead of toggling a non-existent channel.
      setEditingChannel(channel);
      return;
    }
    upsertChannel.mutate({ channel, config: existing.config, isActive: !existing.isActive });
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
    upsertChannel.mutate({ channel: 'BROWSER_PUSH', config: { pushSubscription: {} }, isActive: true });
  }

  const enabledCount = CHANNELS.filter((c) => isEnabled(c)).length;

  return (
    <div>
      <div className="mb-6 flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-2xl font-bold text-gray-900">Configurações de Notificação</h1>
        <span className="rounded-full bg-brand-50 px-3 py-1 text-sm font-semibold text-brand-700">
          {enabledCount} de {CHANNELS.length} canais ativos
        </span>
      </div>

      <div className="mb-8 grid grid-cols-1 gap-4 md:grid-cols-3">
        {CHANNELS.map((channel) => {
          const meta = CHANNEL_META[channel];
          const config = getChannel(channel);
          const enabled = isEnabled(channel);
          const isEditing = editingChannel === channel;

          return (
            <div key={channel} className="rounded-lg border border-gray-200 bg-white p-4 shadow-sm">
              <div className="mb-2 flex items-start justify-between">
                <div className="flex items-center gap-2">
                  <span className="text-xl">{meta.icon}</span>
                  <h2 className="font-semibold text-gray-900">{meta.label}</h2>
                </div>
                <span
                  className={`rounded-full px-2 py-0.5 text-xs font-semibold ${
                    enabled ? 'bg-green-100 text-green-700' : 'bg-gray-100 text-gray-500'
                  }`}
                >
                  {enabled ? 'Ativo' : 'Inativo'}
                </span>
              </div>
              <p className="mb-3 text-xs text-gray-500">{meta.description}</p>

              {/* Current configuration details */}
              <div className="mb-3 min-h-[1.5rem] text-xs text-gray-600">
                {channel === 'BROWSER_PUSH' && (
                  <p>
                    Inscrição:{' '}
                    <span className="font-medium text-gray-800">
                      {config ? 'registrada' : 'nenhuma inscrição registrada'}
                    </span>
                  </p>
                )}
                {channel === 'EMAIL' && (
                  <p>
                    Endereço:{' '}
                    <span className="font-medium text-gray-800">
                      {(config?.config?.email as string | undefined) ?? 'não configurado'}
                    </span>
                  </p>
                )}
                {channel === 'SMS' && (
                  <p>
                    Telefone:{' '}
                    <span className="font-medium text-gray-800">
                      {config?.config?.phone ? maskPhone(config.config.phone as string) : 'não configurado'}
                    </span>
                  </p>
                )}
              </div>

              {/* Edit form (email/SMS only - browser push uses a native permission prompt) */}
              {isEditing && channel === 'EMAIL' && (
                <div className="mb-3 space-y-2">
                  <input
                    type="email"
                    placeholder="you@example.com"
                    value={emailDraft}
                    onChange={(e) => setEmailDraft(e.target.value)}
                    className="w-full rounded-md border border-gray-300 px-2 py-1.5 text-sm"
                  />
                  <div className="flex gap-2">
                    <button
                      onClick={() => emailDraft && upsertChannel.mutate({ channel: 'EMAIL', config: { email: emailDraft }, isActive: true })}
                      className="rounded-md bg-brand-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-brand-700"
                    >
                      Salvar
                    </button>
                    <button onClick={() => setEditingChannel(null)} className="text-xs text-gray-500 hover:underline">
                      Cancelar
                    </button>
                  </div>
                </div>
              )}
              {isEditing && channel === 'SMS' && (
                <div className="mb-3 space-y-2">
                  <input
                    type="tel"
                    placeholder="+55 11 99999-9999"
                    value={phoneDraft}
                    onChange={(e) => setPhoneDraft(e.target.value)}
                    className="w-full rounded-md border border-gray-300 px-2 py-1.5 text-sm"
                  />
                  <div className="flex gap-2">
                    <button
                      onClick={() => phoneDraft && upsertChannel.mutate({ channel: 'SMS', config: { phone: phoneDraft }, isActive: true })}
                      className="rounded-md bg-brand-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-brand-700"
                    >
                      Salvar
                    </button>
                    <button onClick={() => setEditingChannel(null)} className="text-xs text-gray-500 hover:underline">
                      Cancelar
                    </button>
                  </div>
                </div>
              )}

              {/* Actions */}
              {!isEditing && (
                <div className="flex items-center gap-3">
                  {channel === 'BROWSER_PUSH' ? (
                    <button
                      onClick={enabled ? () => removeChannel.mutate(channel) : requestBrowserPush}
                      className={`flex-1 rounded-md px-3 py-1.5 text-xs font-semibold ${
                        enabled ? 'bg-red-50 text-red-700 hover:bg-red-100' : 'bg-brand-600 text-white hover:bg-brand-700'
                      }`}
                    >
                      {enabled ? 'Desativar' : 'Ativar'}
                    </button>
                  ) : (
                    <>
                      <button
                        onClick={() => toggleChannel(channel)}
                        disabled={!config}
                        className={`flex-1 rounded-md px-3 py-1.5 text-xs font-semibold disabled:opacity-40 ${
                          enabled ? 'bg-red-50 text-red-700 hover:bg-red-100' : 'bg-green-50 text-green-700 hover:bg-green-100'
                        }`}
                      >
                        {enabled ? 'Desativar' : 'Ativar'}
                      </button>
                      <button
                        onClick={() => {
                          setEditingChannel(channel);
                          if (channel === 'EMAIL') setEmailDraft((config?.config?.email as string) ?? '');
                          if (channel === 'SMS') setPhoneDraft((config?.config?.phone as string) ?? '');
                        }}
                        className="flex-1 rounded-md border border-gray-300 px-3 py-1.5 text-xs font-semibold text-gray-700 hover:bg-gray-50"
                      >
                        Editar
                      </button>
                    </>
                  )}
                </div>
              )}
            </div>
          );
        })}
      </div>

      <h2 className="mb-3 text-lg font-semibold text-gray-900">Histórico Recente (últimas 10)</h2>
      <div className="overflow-hidden rounded-lg border border-gray-200 bg-white">
        <table className="min-w-full divide-y divide-gray-200 text-sm">
          <thead className="bg-gray-50 text-left text-xs font-semibold uppercase text-gray-500">
            <tr>
              <th className="px-4 py-2">Canal</th>
              <th className="px-4 py-2">Mensagem</th>
              <th className="px-4 py-2">Status</th>
              <th className="px-4 py-2">Enviado em</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-gray-100">
            {log?.map((entry) => (
              <tr key={entry.id}>
                <td className="px-4 py-2">
                  {CHANNEL_META[entry.channel]?.icon} {CHANNEL_META[entry.channel]?.label ?? entry.channel}
                </td>
                <td className="px-4 py-2 text-gray-700">{entry.message}</td>
                <td className="px-4 py-2">
                  <span
                    className={`rounded-full px-2 py-0.5 text-xs font-semibold ${
                      entry.success ? 'bg-green-100 text-green-700' : 'bg-red-100 text-red-700'
                    }`}
                  >
                    {entry.success ? 'Enviado' : 'Falhou'}
                  </span>
                </td>
                <td className="px-4 py-2 text-gray-500">{new Date(entry.sentAt).toLocaleString('pt-BR')}</td>
              </tr>
            ))}
            {log?.length === 0 && (
              <tr>
                <td colSpan={4} className="px-4 py-4 text-center text-gray-500">
                  Nenhuma notificação enviada ainda.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}
