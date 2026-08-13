import { useContext } from 'react';
import { AuthContext } from '../contexts/AuthContext';

/** Convenience hook to access the authenticated user and auth actions. */
export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) {
    throw new Error('useAuth must be used within an AuthProvider');
  }
  return ctx;
}
