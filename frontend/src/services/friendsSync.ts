import { FRIENDS_CONFIG } from '../config/friendsConfig';

export type FriendsRealtimeEventType =
  | 'request.received'
  | 'request.accepted'
  | 'request.removed'
  | 'guest.changed';

export interface FriendsRealtimeEvent {
  type: FriendsRealtimeEventType;
  friendshipId?: string;
}

export interface FriendsRealtimeTransport {
  subscribe(
    onEvent: (event: FriendsRealtimeEvent) => void,
    onConnection?: (connected: boolean) => void,
  ): () => void;
}

export interface FriendsSyncCallbacks {
  onSync: (reason: 'focus' | 'foreground' | 'poll' | 'realtime') => Promise<void>;
}

/**
 * Pluggable synchronization layer for Friends:
 * - Refetch on focus, AppState foreground, pull-to-refresh, mutations, auth change.
 * - While Friends screen is visible: light polling, paused only while the socket is actually open.
 * - STOMP invalidation (feature-flagged) coalesced into a single list GET.
 */
export class FriendsSyncController {
  private readonly onSync: FriendsSyncCallbacks['onSync'];
  private readonly realtimeTransport?: FriendsRealtimeTransport;
  private readonly baseIntervalMs: number;
  private readonly maxBackoffMs: number;
  private readonly realtimeDebounceMs: number;

  private isVisible = false;
  private isAppActive = true;
  private disposed = false;
  private consecutiveErrors = 0;
  private pollTimer: ReturnType<typeof setTimeout> | null = null;
  private realtimeDebounceTimer: ReturnType<typeof setTimeout> | null = null;
  private unsubscribeRealtime: (() => void) | null = null;
  private realtimeConnected = false;

  constructor(
    callbacks: FriendsSyncCallbacks,
    options?: {
      realtimeTransport?: FriendsRealtimeTransport;
      baseIntervalMs?: number;
      maxBackoffMs?: number;
      realtimeDebounceMs?: number;
    },
  ) {
    this.onSync = callbacks.onSync;
    this.realtimeTransport = options?.realtimeTransport;
    this.baseIntervalMs = options?.baseIntervalMs ?? FRIENDS_CONFIG.POLL_INTERVAL_MS;
    this.maxBackoffMs = options?.maxBackoffMs ?? FRIENDS_CONFIG.POLL_MAX_BACKOFF_MS;
    this.realtimeDebounceMs = options?.realtimeDebounceMs ?? FRIENDS_CONFIG.REALTIME_DEBOUNCE_MS;
  }

  getCurrentPollDelayMs(): number {
    if (this.consecutiveErrors <= 0) return this.baseIntervalMs;
    const multiplier = Math.pow(2, Math.min(this.consecutiveErrors, 4));
    return Math.min(this.baseIntervalMs * multiplier, this.maxBackoffMs);
  }

  setVisible(visible: boolean): void {
    if (this.disposed) return;
    this.isVisible = visible;
    if (visible && this.isAppActive) {
      void this.triggerSync('focus');
      this.scheduleNextPoll();
      this.startRealtimeIfEnabled();
    } else {
      this.clearPollTimer();
      this.clearRealtimeDebounce();
      this.stopRealtime();
    }
  }

  setAppActive(active: boolean): void {
    if (this.disposed) return;
    const wasInactive = !this.isAppActive;
    this.isAppActive = active;

    if (active && wasInactive) {
      void this.triggerSync('foreground');
      if (this.isVisible) {
        this.scheduleNextPoll();
        this.startRealtimeIfEnabled();
      }
    } else if (!active) {
      this.clearPollTimer();
      this.clearRealtimeDebounce();
      this.stopRealtime();
    }
  }

  recordSuccess(): void {
    this.consecutiveErrors = 0;
  }

  recordError(): void {
    this.consecutiveErrors += 1;
  }

  stopAll(): void {
    this.isVisible = false;
    this.consecutiveErrors = 0;
    this.clearPollTimer();
    this.clearRealtimeDebounce();
    this.stopRealtime();
  }

  dispose(): void {
    this.disposed = true;
    this.stopAll();
  }

  private async triggerSync(reason: 'focus' | 'foreground' | 'poll' | 'realtime'): Promise<void> {
    if (this.disposed) return;
    try {
      await this.onSync(reason);
      this.recordSuccess();
    } catch {
      this.recordError();
    }
  }

  private scheduleNextPoll(): void {
    this.clearPollTimer();
    if (this.disposed || !FRIENDS_CONFIG.ENABLE_POLLING || !this.isVisible || !this.isAppActive) {
      return;
    }
    // When STOMP is live, skip polling — invalidation already drives refresh.
    if (this.realtimeConnected) {
      return;
    }

    const delay = this.getCurrentPollDelayMs();
    this.pollTimer = setTimeout(async () => {
      if (this.disposed || !this.isVisible || !this.isAppActive) return;
      if (this.realtimeConnected) return;
      await this.triggerSync('poll');
      this.scheduleNextPoll();
    }, delay);
  }

  private clearPollTimer(): void {
    if (this.pollTimer) {
      clearTimeout(this.pollTimer);
      this.pollTimer = null;
    }
  }

  private clearRealtimeDebounce(): void {
    if (this.realtimeDebounceTimer) {
      clearTimeout(this.realtimeDebounceTimer);
      this.realtimeDebounceTimer = null;
    }
  }

  private startRealtimeIfEnabled(): void {
    if (!FRIENDS_CONFIG.ENABLE_REALTIME || !this.realtimeTransport || this.unsubscribeRealtime) {
      return;
    }
    this.unsubscribeRealtime = this.realtimeTransport.subscribe(
      () => {
        this.clearRealtimeDebounce();
        this.realtimeDebounceTimer = setTimeout(() => {
          this.realtimeDebounceTimer = null;
          void this.triggerSync('realtime');
        }, this.realtimeDebounceMs);
      },
      (connected) => {
        this.realtimeConnected = connected;
        if (!this.isVisible || !this.isAppActive) return;
        if (connected) {
          this.clearPollTimer();
          return;
        }
        this.scheduleNextPoll();
      },
    );
  }

  private stopRealtime(): void {
    if (this.unsubscribeRealtime) {
      this.unsubscribeRealtime();
      this.unsubscribeRealtime = null;
    }
    this.realtimeConnected = false;
    if (this.isVisible && this.isAppActive) {
      this.scheduleNextPoll();
    }
  }
}
