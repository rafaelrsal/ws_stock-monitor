import { useContext } from 'react';
import { ToastContext } from '../contexts/ToastContext';

/** Convenience hook to trigger toast notifications from anywhere in the app. */
export function useToast() {
  const ctx = useContext(ToastContext);
  if (!ctx) {
    throw new Error('useToast must be used within a ToastProvider');
  }
  return ctx;
}
