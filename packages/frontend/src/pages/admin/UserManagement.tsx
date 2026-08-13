import { useState, Fragment } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { AxiosError } from 'axios';
import { apiClient } from '../../api/client';
import { ROLE_LABELS } from '../../types';
import type { Role, User } from '../../types';

const ALL_ROLES: Role[] = ['USER', 'USER_PREMIUM_P1', 'ADMIN'];

export default function UserManagement() {
  const queryClient = useQueryClient();
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [role, setRole] = useState<Role>('USER');

  // Tracks which user row currently has its password-change form expanded.
  const [passwordEditUserId, setPasswordEditUserId] = useState<string | null>(null);
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [passwordError, setPasswordError] = useState<string | null>(null);

  // Tracks which user row currently has its displayName editable.
  const [displayNameEditUserId, setDisplayNameEditUserId] = useState<string | null>(null);
  const [displayNameDraft, setDisplayNameDraft] = useState('');

  const { data: users, isLoading } = useQuery({
    queryKey: ['admin-users'],
    queryFn: async () => {
      const { data } = await apiClient.get<{ users: User[] }>('/admin/users');
      return data.users;
    },
  });

  const createUser = useMutation({
    mutationFn: async () => {
      await apiClient.post('/admin/users', { name, email, password, role });
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['admin-users'] });
      setName('');
      setEmail('');
      setPassword('');
      setRole('USER');
    },
  });

  const toggleActive = useMutation({
    mutationFn: async (user: User) => {
      const action = user.isActive ? 'deactivate' : 'activate';
      await apiClient.post(`/admin/users/${user.id}/${action}`);
    },
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['admin-users'] }),
  });

  const updateRole = useMutation({
    mutationFn: async ({ id, role }: { id: string; role: Role }) => {
      await apiClient.put(`/admin/users/${id}`, { role });
    },
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['admin-users'] }),
  });

  const updateDisplayName = useMutation({
    mutationFn: async ({ id, displayName }: { id: string; displayName: string }) => {
      await apiClient.put(`/admin/users/${id}`, { displayName });
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['admin-users'] });
      setDisplayNameEditUserId(null);
    },
  });

  const updatePassword = useMutation({
    mutationFn: async ({ id, password }: { id: string; password: string }) => {
      await apiClient.put(`/admin/users/${id}/password`, { password });
    },
    onSuccess: () => {
      setPasswordEditUserId(null);
      setNewPassword('');
      setConfirmPassword('');
      setPasswordError(null);
    },
    onError: (err) => {
      const msg = err instanceof AxiosError ? err.response?.data?.error : undefined;
      setPasswordError(msg ?? 'Failed to update password.');
    },
  });

  function handleCreate(e: React.FormEvent) {
    e.preventDefault();
    if (!name || !email || password.length < 8) return;
    createUser.mutate();
  }

  function handlePasswordSubmit(e: React.FormEvent, userId: string) {
    e.preventDefault();
    setPasswordError(null);
    if (newPassword.length < 8) {
      setPasswordError('Password must be at least 8 characters');
      return;
    }
    if (newPassword !== confirmPassword) {
      setPasswordError('Passwords do not match');
      return;
    }
    updatePassword.mutate({ id: userId, password: newPassword });
  }

  function startPasswordEdit(userId: string) {
    setPasswordEditUserId(userId);
    setNewPassword('');
    setConfirmPassword('');
    setPasswordError(null);
  }

  function startDisplayNameEdit(user: User) {
    setDisplayNameEditUserId(user.id);
    setDisplayNameDraft(user.displayName ?? '');
  }

  return (
    <div>
      <h1 className="mb-6 text-2xl font-bold text-gray-900">User Management</h1>

      <form onSubmit={handleCreate} className="mb-6 flex flex-wrap items-end gap-3 rounded-lg border border-gray-200 bg-white p-4">
        <div>
          <label className="mb-1 block text-xs font-medium text-gray-600">Name</label>
          <input value={name} onChange={(e) => setName(e.target.value)} className="rounded-md border border-gray-300 px-2 py-1.5 text-sm" />
        </div>
        <div>
          <label className="mb-1 block text-xs font-medium text-gray-600">Email</label>
          <input type="email" value={email} onChange={(e) => setEmail(e.target.value)} className="rounded-md border border-gray-300 px-2 py-1.5 text-sm" />
        </div>
        <div>
          <label className="mb-1 block text-xs font-medium text-gray-600">Password</label>
          <input type="password" minLength={8} value={password} onChange={(e) => setPassword(e.target.value)} className="rounded-md border border-gray-300 px-2 py-1.5 text-sm" />
        </div>
        <div>
          <label className="mb-1 block text-xs font-medium text-gray-600">Role</label>
          <select value={role} onChange={(e) => setRole(e.target.value as Role)} className="rounded-md border border-gray-300 px-2 py-1.5 text-sm">
            {ALL_ROLES.map((r) => (
              <option key={r} value={r}>
                {ROLE_LABELS[r]}
              </option>
            ))}
          </select>
        </div>
        <button
          type="submit"
          disabled={createUser.isPending}
          className="rounded-md bg-brand-600 px-4 py-2 text-sm font-semibold text-white hover:bg-brand-700 disabled:opacity-50"
        >
          Create User
        </button>
      </form>

      {isLoading && <p className="text-gray-500">Loading users...</p>}

      <div className="overflow-hidden rounded-lg border border-gray-200 bg-white">
        <table className="min-w-full divide-y divide-gray-200 text-sm">
          <thead className="bg-gray-50 text-left text-xs font-semibold uppercase text-gray-500">
            <tr>
              <th className="px-4 py-2">Name</th>
              <th className="px-4 py-2">Display Name</th>
              <th className="px-4 py-2">Email</th>
              <th className="px-4 py-2">Role</th>
              <th className="px-4 py-2">Status</th>
              <th className="px-4 py-2">Actions</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-gray-100">
            {users?.map((u) => (
              <Fragment key={u.id}>
                <tr key={u.id}>
                  <td className="px-4 py-2 font-medium">{u.name}</td>
                  <td className="px-4 py-2">
                    {displayNameEditUserId === u.id ? (
                      <div className="flex items-center gap-1">
                        <input
                          value={displayNameDraft}
                          onChange={(e) => setDisplayNameDraft(e.target.value)}
                          className="w-32 rounded-md border border-gray-300 px-2 py-1 text-xs"
                        />
                        <button
                          onClick={() => updateDisplayName.mutate({ id: u.id, displayName: displayNameDraft })}
                          className="text-xs font-medium text-brand-600 hover:underline"
                        >
                          Save
                        </button>
                        <button
                          onClick={() => setDisplayNameEditUserId(null)}
                          className="text-xs text-gray-400 hover:underline"
                        >
                          Cancel
                        </button>
                      </div>
                    ) : (
                      <button onClick={() => startDisplayNameEdit(u)} className="text-left text-gray-700 hover:underline">
                        {u.displayName || <span className="italic text-gray-400">Set name</span>}
                      </button>
                    )}
                  </td>
                  <td className="px-4 py-2">{u.email}</td>
                  <td className="px-4 py-2">
                    <select
                      value={u.role}
                      onChange={(e) => updateRole.mutate({ id: u.id, role: e.target.value as Role })}
                      className="rounded-md border border-gray-300 px-2 py-1 text-xs"
                    >
                      {ALL_ROLES.map((r) => (
                        <option key={r} value={r}>
                          {ROLE_LABELS[r]}
                        </option>
                      ))}
                    </select>
                  </td>
                  <td className="px-4 py-2">
                    <span
                      className={`rounded-full px-2 py-0.5 text-xs font-semibold ${
                        u.isActive ? 'bg-green-100 text-green-700' : 'bg-gray-100 text-gray-500'
                      }`}
                    >
                      {u.isActive ? 'Active' : 'Inactive'}
                    </span>
                  </td>
                  <td className="space-x-2 px-4 py-2">
                    <button onClick={() => toggleActive.mutate(u)} className="text-xs font-medium text-brand-600 hover:underline">
                      {u.isActive ? 'Deactivate' : 'Activate'}
                    </button>
                    <button onClick={() => startPasswordEdit(u.id)} className="text-xs font-medium text-gray-600 hover:underline">
                      Change password
                    </button>
                  </td>
                </tr>
                {passwordEditUserId === u.id && (
                  <tr key={`${u.id}-password`}>
                    <td colSpan={6} className="bg-gray-50 px-4 py-3">
                      <form
                        onSubmit={(e) => handlePasswordSubmit(e, u.id)}
                        className="flex flex-wrap items-end gap-3"
                      >
                        <div>
                          <label className="mb-1 block text-xs font-medium text-gray-600">New password</label>
                          <input
                            type="password"
                            minLength={8}
                            value={newPassword}
                            onChange={(e) => setNewPassword(e.target.value)}
                            className="rounded-md border border-gray-300 px-2 py-1.5 text-sm"
                          />
                        </div>
                        <div>
                          <label className="mb-1 block text-xs font-medium text-gray-600">Confirm password</label>
                          <input
                            type="password"
                            minLength={8}
                            value={confirmPassword}
                            onChange={(e) => setConfirmPassword(e.target.value)}
                            className="rounded-md border border-gray-300 px-2 py-1.5 text-sm"
                          />
                        </div>
                        <button
                          type="submit"
                          disabled={updatePassword.isPending}
                          className="rounded-md bg-brand-600 px-3 py-1.5 text-sm font-semibold text-white hover:bg-brand-700 disabled:opacity-50"
                        >
                          Update password
                        </button>
                        <button
                          type="button"
                          onClick={() => setPasswordEditUserId(null)}
                          className="text-sm text-gray-500 hover:underline"
                        >
                          Cancel
                        </button>
                        {passwordError && <p className="w-full text-sm text-red-600">{passwordError}</p>}
                      </form>
                    </td>
                  </tr>
                )}
              </Fragment>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
