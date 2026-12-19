/**
 * Telegram WebApp JavaScript SDK Integration Helper for KURD RESET
 */

export interface TelegramUser {
  id: number;
  first_name: string;
  last_name?: string;
  username?: string;
  language_code?: string;
  is_premium?: boolean;
  photo_url?: string;
}

export interface TelegramWebApp {
  initData: string;
  initDataUnsafe: {
    query_id?: string;
    user?: TelegramUser;
    receiver?: TelegramUser;
    start_param?: string;
    auth_date?: number;
    hash?: string;
  };
  version: string;
  platform: string;
  colorScheme: 'dark' | 'light';
  themeParams: {
    bg_color?: string;
    text_color?: string;
    hint_color?: string;
    link_color?: string;
    button_color?: string;
    button_text_color?: string;
    secondary_bg_color?: string;
  };
  isExpanded: boolean;
  viewportHeight: number;
  viewportStableHeight: number;
  headerColor: string;
  backgroundColor: string;
  BackButton: {
    isVisible: boolean;
    show: () => void;
    hide: () => void;
    onClick: (callback: () => void) => void;
    offClick: (callback: () => void) => void;
  };
  MainButton: {
    text: string;
    color: string;
    textColor: string;
    isVisible: boolean;
    isActive: boolean;
    isProgressVisible: boolean;
    setText: (text: string) => void;
    onClick: (callback: () => void) => void;
    offClick: (callback: () => void) => void;
    show: () => void;
    hide: () => void;
    enable: () => void;
    disable: () => void;
    showProgress: (leaveActive?: boolean) => void;
    hideProgress: () => void;
  };
  HapticFeedback: {
    impactOccurred: (style: 'light' | 'medium' | 'heavy' | 'rigid' | 'soft') => void;
    notificationOccurred: (type: 'error' | 'success' | 'warning') => void;
    selectionChanged: () => void;
  };
  ready: () => void;
  expand: () => void;
  close: () => void;
  openTelegramLink: (url: string) => void;
  openInvoice: (url: string, callback?: (status: 'paid' | 'cancelled' | 'failed' | 'pending') => void) => void;
  showConfirm: (message: string, callback?: (confirmed: boolean) => void) => void;
  showAlert: (message: string, callback?: () => void) => void;
  setHeaderColor: (color: string) => void;
  setBackgroundColor: (color: string) => void;
}

declare global {
  interface Window {
    Telegram?: {
      WebApp?: TelegramWebApp;
    };
  }
}

/**
 * Check if the application is running inside the official Telegram environment
 */
export function isTelegramEnvironment(): boolean {
  return typeof window !== 'undefined' && 
         Boolean(window.Telegram?.WebApp?.initData && window.Telegram.WebApp.initData.length > 0);
}

/**
 * Access the Telegram WebApp instance safely
 */
export function getTelegramWebApp(): TelegramWebApp | null {
  if (typeof window !== 'undefined' && window.Telegram?.WebApp) {
    return window.Telegram.WebApp;
  }
  return null;
}

/**
 * Initialize Telegram WebApp settings (ready, expand, theme colors)
 */
export function initTelegramApp(): void {
  const tg = getTelegramWebApp();
  if (tg) {
    try {
      tg.ready();
      tg.expand();
      
      // Set Telegram theme color to match Kurd Reset deep navy (#0B1220)
      if (tg.setHeaderColor) {
        tg.setHeaderColor('#0B1220');
      }
      if (tg.setBackgroundColor) {
        tg.setBackgroundColor('#0B1220');
      }
    } catch (e) {
      console.warn('Telegram WebApp init call failed:', e);
    }
  }
}

/**
 * Trigger haptic feedback safely
 */
export function triggerHaptic(type: 'light' | 'medium' | 'heavy' | 'success' | 'warning' | 'error' | 'selection'): void {
  const tg = getTelegramWebApp();
  if (!tg?.HapticFeedback) return;
  
  try {
    if (type === 'success' || type === 'warning' || type === 'error') {
      tg.HapticFeedback.notificationOccurred(type);
    } else if (type === 'selection') {
      tg.HapticFeedback.selectionChanged();
    }
  } catch (e) {
    // Ignore non-fatal haptic error
  }
}

/**
 * Manage Telegram BackButton visibility and click handler
 */
let currentBackCallback: (() => void) | null = null;

export function setupTelegramBackButton(onBack?: () => void): void {
  const tg = getTelegramWebApp();
  if (!tg?.BackButton) return;

  try {
    if (currentBackCallback) {
      tg.BackButton.offClick(currentBackCallback);
      currentBackCallback = null;
    }

    if (onBack) {
      currentBackCallback = onBack;
      tg.BackButton.onClick(onBack);
      tg.BackButton.show();
    } else {
      tg.BackButton.hide();
    }
  } catch (e) {
    console.warn('Error configuring Telegram BackButton:', e);
  }
}

