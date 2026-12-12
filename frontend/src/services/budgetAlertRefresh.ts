import { useCallback, useEffect, useState } from 'react';
import { AppState } from 'react-native';
import { notificationsApi } from './api/notificationsApi';

const listeners = new Set<() => void>();

export function refreshBudgetAlerts() {
  listeners.forEach((listener) => listener());
}

export function useUnreadNotifications() {
  const [count, setCount] = useState(0);
  const load = useCallback(() => {
    void notificationsApi.unreadCount().then(setCount).catch(() => setCount(0));
  }, []);

  useEffect(() => {
    load();
    listeners.add(load);
    const subscription = AppState.addEventListener('change', (state) => {
      if (state === 'active') load();
    });
    return () => {
      listeners.delete(load);
      subscription.remove();
    };
  }, [load]);

  return count;
}
