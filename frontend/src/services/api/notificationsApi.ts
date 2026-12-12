import { apiClient } from './apiClient';
import { ApiError } from './apiError';

export interface AppNotification {
  id: string;
  type: string;
  title: string;
  body: string;
  readAt: string | null;
  createdAt: string;
  data: string | null;
}

export interface NotificationPage {
  items: AppNotification[];
  nextCursor: string | null;
  hasMore: boolean;
  unreadCount: number;
}

function unwrap(response: unknown): unknown {
  if (!response || typeof response !== 'object') return response;
  const record = response as { success?: boolean; data?: unknown };
  if (typeof record.success === 'boolean' && 'data' in record) return record.data;
  return response;
}

function asRecord(value: unknown): Record<string, unknown> | null {
  return value && typeof value === 'object' ? value as Record<string, unknown> : null;
}

function mapItem(raw: unknown): AppNotification | null {
  const data = asRecord(raw);
  if (!data || typeof data.id !== 'string') return null;
  return {
    id: data.id,
    type: typeof data.type === 'string' ? data.type : 'NOTICE',
    title: typeof data.title === 'string' ? data.title : 'Notification',
    body: typeof data.body === 'string' ? data.body : '',
    readAt: typeof data.readAt === 'string' ? data.readAt : null,
    createdAt: typeof data.createdAt === 'string' ? data.createdAt : '',
    data: typeof data.data === 'string' ? data.data : null,
  };
}

function fail(error: unknown): Error {
  if (error instanceof ApiError) return error;
  if (error instanceof Error) return error;
  return new Error('Something went wrong. Please try again.');
}

export const notificationsApi = {
  async list(cursor?: string | null): Promise<NotificationPage> {
    try {
      const query = cursor ? `?cursor=${encodeURIComponent(cursor)}&limit=20` : '?limit=20';
      const data = asRecord(unwrap(await apiClient.get<unknown>(`/api/v1/notifications${query}`, { requiresAuth: true }))) ?? {};
      const items = Array.isArray(data.items) ? data.items.map(mapItem).filter((item): item is AppNotification => item !== null) : [];
      return {
        items,
        nextCursor: typeof data.nextCursor === 'string' ? data.nextCursor : null,
        hasMore: data.hasMore === true,
        unreadCount: typeof data.unreadCount === 'number' ? data.unreadCount : 0,
      };
    } catch (error) {
      throw fail(error);
    }
  },

  async unreadCount(): Promise<number> {
    try {
      const data = asRecord(unwrap(await apiClient.get<unknown>('/api/v1/notifications/unread-count', { requiresAuth: true }))) ?? {};
      return typeof data.unreadCount === 'number' ? data.unreadCount : 0;
    } catch (error) {
      throw fail(error);
    }
  },

  async markRead(id: string): Promise<void> {
    try {
      await apiClient.post(`/api/v1/notifications/${encodeURIComponent(id)}/read`, {}, { requiresAuth: true });
    } catch (error) {
      throw fail(error);
    }
  },

  async markAllRead(): Promise<void> {
    try {
      await apiClient.post('/api/v1/notifications/read-all', {}, { requiresAuth: true });
    } catch (error) {
      throw fail(error);
    }
  },
};
