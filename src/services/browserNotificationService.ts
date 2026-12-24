import type { AppShellRoute, Language } from '../types';

export type BrowserNotificationPermissionState =
  | 'default'
  | 'granted'
  | 'denied'
  | 'unsupported';

export interface NotificationDeepLinkPayload {
  route?: AppShellRoute;
  tab?: string;
  reportId?: string;
  issueId?: string;
  modalTab?: 'details' | 'chat';
}

export interface RealNotificationOptions {
  id: string;
  title: string;
  body: string;
  language: Language;
  data?: NotificationDeepLinkPayload;
  onClick?: (payload: NotificationDeepLinkPayload) => void;
}

const PREF_ENABLED_KEY = 'sohag-pulse-browser-notifs-enabled';
const PREF_DISMISSED_KEY = 'sohag-pulse-browser-notifs-dismissed';
const NOTIFIED_IDS_KEY = 'sohag-pulse-notified-ids';
const MAX_NOTIFIED_IDS = 100;
const SW_PATH = '/sw-notifications.js';

let swRegistrationPromise: Promise<ServiceWorkerRegistration | null> | null = null;

export function isInsidePreviewIframe(): boolean {
  if (typeof window === 'undefined') return false;
  try {
    return window.self !== window.top;
  } catch {
    return true;
  }
}

export function isBrowserNotificationSupported(): boolean {
  return (
    typeof window !== 'undefined' &&
    typeof window.Notification !== 'undefined' &&
    window.isSecureContext !== false
  );
}

export function getBrowserNotificationPermission(): BrowserNotificationPermissionState {
  if (!isBrowserNotificationSupported()) return 'unsupported';
  try {
    return window.Notification.permission;
  } catch {
    return 'unsupported';
  }
}

export function isBrowserNotificationsEnabled(): boolean {
  try {
    const raw = window.localStorage.getItem(PREF_ENABLED_KEY);
    return raw !== 'false';
  } catch {
    return true;
  }
}

export function setBrowserNotificationsEnabled(enabled: boolean): void {
  try {
    window.localStorage.setItem(PREF_ENABLED_KEY, enabled ? 'true' : 'false');
  } catch {
    // ignore storage errors
  }
}

export function isPermissionPromptDismissed(): boolean {
  try {
    return window.localStorage.getItem(PREF_DISMISSED_KEY) === 'true';
  } catch {
    return false;
  }
}

export function setPermissionPromptDismissed(dismissed: boolean): void {
  try {
    if (dismissed) {
      window.localStorage.setItem(PREF_DISMISSED_KEY, 'true');
    } else {
      window.localStorage.removeItem(PREF_DISMISSED_KEY);
    }
  } catch {
    // ignore storage errors
  }
}

export function hasAlreadyNotified(id: string): boolean {
  try {
    const raw = window.sessionStorage.getItem(NOTIFIED_IDS_KEY);
    if (!raw) return false;
    const list = JSON.parse(raw) as unknown;
    return Array.isArray(list) && list.includes(id);
  } catch {
    return false;
  }
}

export function markAsNotified(id: string): void {
  try {
    const raw = window.sessionStorage.getItem(NOTIFIED_IDS_KEY);
    const prev = raw ? (JSON.parse(raw) as string[]) : [];
    const safePrev = Array.isArray(prev) ? prev : [];
    if (safePrev.includes(id)) return;
    const next = [...safePrev, id].slice(-MAX_NOTIFIED_IDS);
    window.sessionStorage.setItem(NOTIFIED_IDS_KEY, JSON.stringify(next));
  } catch {
    // ignore storage errors
  }
}

function waitForWorkerActivation(worker: ServiceWorker | null): Promise<boolean> {
  if (!worker) return Promise.resolve(false);
  if (worker.state === 'activated') return Promise.resolve(true);

  return new Promise<boolean>((resolve) => {
    const timer = window.setTimeout(() => {
      worker.removeEventListener('statechange', onStateChange);
      resolve(worker.state === 'activated');
    }, 3000);

    const onStateChange = () => {
      if (worker.state === 'activated') {
        window.clearTimeout(timer);
        worker.removeEventListener('statechange', onStateChange);
        resolve(true);
      } else if (worker.state === 'redundant') {
        window.clearTimeout(timer);
        worker.removeEventListener('statechange', onStateChange);
        resolve(false);
      }
    };

    worker.addEventListener('statechange', onStateChange);
  });
}

export function registerNotificationServiceWorker(): Promise<ServiceWorkerRegistration | null> {
  if (
    typeof window === 'undefined' ||
    typeof navigator === 'undefined' ||
    !('serviceWorker' in navigator)
  ) {
    return Promise.resolve(null);
  }

  if (!swRegistrationPromise) {
    swRegistrationPromise = navigator.serviceWorker
      .register(SW_PATH, { scope: '/' })
      .then(async (reg) => {
        if (reg.active) return reg;
        const activated = await waitForWorkerActivation(reg.installing || reg.waiting);
        return activated && reg.active ? reg : null;
      })
      .catch(() => {
        swRegistrationPromise = null;
        return null;
      });
  }

  return swRegistrationPromise;
}

export async function requestBrowserNotificationPermission(): Promise<BrowserNotificationPermissionState> {
  if (!isBrowserNotificationSupported()) return 'unsupported';

  try {
    const maybePromise = window.Notification.requestPermission();
    const result =
      maybePromise && typeof (maybePromise as Promise<NotificationPermission>).then === 'function'
        ? await maybePromise
        : window.Notification.permission;

    if (result === 'granted') {
      setBrowserNotificationsEnabled(true);
      setPermissionPromptDismissed(true);
      void registerNotificationServiceWorker();
    }
    return result;
  } catch {
    return getBrowserNotificationPermission();
  }
}

export type DisplayNotificationResult =
  | 'shown'
  | 'blocked'
  | 'unsupported'
  | 'failed';

export async function displayRealNotification(
  options: RealNotificationOptions
): Promise<DisplayNotificationResult> {
  if (!isBrowserNotificationSupported()) return 'unsupported';
  if (getBrowserNotificationPermission() !== 'granted') return 'blocked';

  const notifOptions: NotificationOptions = {
    body: options.body.slice(0, 220),
    icon: '/app-icon.webp',
    badge: '/app-icon.webp',
    tag: options.id,
    dir: options.language === 'ar' ? 'rtl' : 'ltr',
    lang: options.language,
    data: options.data ?? {},
  };

  // Prefer active ServiceWorkerRegistration.showNotification (works on mobile & desktop PWAs)
  const reg = await registerNotificationServiceWorker();
  if (reg && reg.active && typeof reg.showNotification === 'function') {
    try {
      await reg.showNotification(options.title.slice(0, 120), notifOptions);
      return 'shown';
    } catch {
      // Fall through to standard Notification constructor
    }
  }

  try {
    const notification = new window.Notification(options.title.slice(0, 120), notifOptions);
    notification.onclick = () => {
      try {
        window.focus();
      } catch {
        // ignore focus error
      }
      notification.close();
      if (options.onClick && options.data) {
        options.onClick(options.data);
      }
    };
    return 'shown';
  } catch {
    return 'failed';
  }
}
