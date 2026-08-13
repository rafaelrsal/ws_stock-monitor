import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { apiClient } from '../api/client';
import type { Alert, AlertStatus } from '../types';

export function useAlerts() {
  const queryClient = useQueryClient();

  const alertsQuery = useQuery({
    queryKey: ['alerts'],
    queryFn: async () => {
      const { data } = await apiClient.get<{ alerts: Alert[] }>('/alerts');
      return data.alerts;
    },
  });

  const createAlert = useMutation({
    mutationFn: async (input: { ticker: string; upperLimit?: number; lowerLimit?: number }) => {
      const { data } = await apiClient.post('/alerts', input);
      return data.alert as Alert;
    },
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['alerts'] }),
  });

  const updateAlert = useMutation({
    mutationFn: async (input: { id: string; upperLimit?: number | null; lowerLimit?: number | null; status?: AlertStatus }) => {
      const { id, ...rest } = input;
      const { data } = await apiClient.put(`/alerts/${id}`, rest);
      return data.alert as Alert;
    },
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['alerts'] }),
  });

  const dismissAlert = useMutation({
    mutationFn: async (id: string) => {
      const { data } = await apiClient.post(`/alerts/${id}/dismiss`);
      return data.alert as Alert;
    },
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['alerts'] }),
  });

  const deleteAlert = useMutation({
    mutationFn: async (id: string) => {
      await apiClient.delete(`/alerts/${id}`);
    },
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['alerts'] }),
  });

  return { alertsQuery, createAlert, updateAlert, dismissAlert, deleteAlert };
}
