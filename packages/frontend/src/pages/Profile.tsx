import { useState } from 'react';
import { useMutation } from '@tanstack/react-query';
import { AxiosError } from 'axios';
import { apiClient } from '../api/client';
import { useAuth } from '../hooks/useAuth';

export default function Profile() {
  const { user, updateUser } = useAuth();
  const [displayName, setDisplayName] = useState(user?.displayName ?? user?.name ?? '');
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const updateProfile = useMutation({
    mutationFn: async () => {
      const { data } = await apiClient.put('/auth/profile', { displayName });
      return data.user;
    },
    onSuccess: (updatedUser) => {
      setMessage('Perfil atualizado com sucesso.');
      setError(null);
      updateUser(updatedUser);
    },
    onError: (err) => {
      const msg = err instanceof AxiosError ? err.response?.data?.error : undefined;
      setError(msg ?? 'Falha ao atualizar o perfil.');
      setMessage(null);
    },
  });

  function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!displayName.trim()) return;
    updateProfile.mutate();
  }

  return (
    <div className="mx-auto max-w-lg">
      <h1 className="mb-6 text-2xl font-bold text-gray-900">My Profile</h1>

      <div className="rounded-lg border border-gray-200 bg-white p-6">
        <div className="mb-4 space-y-1 text-sm text-gray-500">
          <p>
            <span className="font-medium text-gray-700">Email:</span> {user?.email}
          </p>
          <p>
            <span className="font-medium text-gray-700">Name:</span> {user?.name}
          </p>
          <p>
            <span className="font-medium text-gray-700">Role:</span> {user?.role}
          </p>
        </div>

        <form onSubmit={handleSubmit} className="space-y-3">
          <div>
            <label className="mb-1 block text-sm font-medium text-gray-700">Display name</label>
            <input
              value={displayName}
              onChange={(e) => setDisplayName(e.target.value)}
              placeholder="How should we greet you?"
              className="w-full rounded-md border border-gray-300 px-3 py-2 text-sm focus:border-brand-500 focus:outline-none focus:ring-1 focus:ring-brand-500"
            />
          </div>

          {message && <p className="text-sm text-green-600">{message}</p>}
          {error && <p className="text-sm text-red-600">{error}</p>}

          <button
            type="submit"
            disabled={updateProfile.isPending}
            className="rounded-md bg-brand-600 px-4 py-2 text-sm font-semibold text-white hover:bg-brand-700 disabled:opacity-50"
          >
            {updateProfile.isPending ? 'Saving...' : 'Save changes'}
          </button>
        </form>
      </div>
    </div>
  );
}
