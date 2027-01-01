import { useEffect, useState } from 'react';
import type { LocaleCode } from '../types';

export interface DesktopNotificationActionItem {
  id: string;
  label: string;
  primary?: boolean;
}

export interface DesktopNotificationOptions {
  id?: string;
  title?: string;
  subtitle?: string;
  body?: string;
  tone?: 'info' | 'success' | 'warning' | 'error';
  icon?: string;
  actions?: DesktopNotificationActionItem[];
  customHtml?: string;
  width?: number;
  height?: number;
  durationMs?: number;
  sticky?: boolean;
  source?: string;
}

export interface DesktopNotificationActionEvent {
  id: string;
  actionId: string;
  payload?: unknown;
  source?: string;
}

interface OboxWindowBridge {
  commands?: {
    executeCommand: <T = unknown>(command: string, ...args: unknown[]) => Promise<T>;
  };
  window?: {
    showNotification?: (opts: DesktopNotificationOptions) => Promise<{ ok: boolean; id: string }>;
    closeNotification?: (id: string) => Promise<boolean>;
    onDidNotificationAction?: (
      cb: (event: DesktopNotificationActionEvent) => void,
    ) => { dispose: () => void };
  };
  env?: {
    getRuntimeInfo?: () => Promise<{ language?: string }>;
  };
}

declare global {
  interface Window {
    obox?: OboxWindowBridge;
  }
}

const TOKEN_CSS_MAP: Record<string, string> = {
  bg: '--wb-bg',
  surface: '--wb-surface',
  surfaceElevated: '--wb-surface-elevated',
  surfaceHover: '--wb-surface-hover',
  titlebar: '--wb-titlebar',
  activitybar: '--wb-activitybar',
  sidebar: '--wb-sidebar',
  statusbar: '--wb-statusbar',
  statusbarText: '--wb-statusbar-text',
  border: '--wb-border',
  borderStrong: '--wb-border-strong',
  text: '--wb-text',
  textSecondary: '--wb-text-secondary',
  textMuted: '--wb-text-muted',
  accent: '--wb-accent',
  accentHover: '--wb-accent-hover',
  accentFg: '--wb-accent-fg',
  accentSoft: '--wb-accent-soft',
  inputBg: '--wb-input-bg',
  glassBlur: '--wb-glass-blur',
  glassSaturate: '--wb-glass-saturate',
  glassSpecular: '--wb-glass-specular',
  glassRim: '--wb-glass-rim',
  glassTint: '--wb-glass-tint',
  glassCaustic: '--wb-glass-caustic',
  glassBackdrop: '--wb-glass-backdrop',
  glassShadow: '--wb-glass-shadow',
};

function normalizeLocale(raw?: string): LocaleCode {
  if (typeof raw === 'string' && raw.toLowerCase().startsWith('en')) return 'en-US';
  return 'zh-CN';
}

function applyThemePayload(msg: Record<string, unknown>): void {
  const root = document.documentElement;
  const tokens = msg.tokens as Record<string, string> | undefined;
  if (tokens && typeof tokens === 'object') {
    for (const [k, cssVar] of Object.entries(TOKEN_CSS_MAP)) {
      if (typeof tokens[k] === 'string' && tokens[k]) {
        root.style.setProperty(cssVar, tokens[k]);
      }
    }
  }
  if (typeof msg.fontSize === 'number' && Number.isFinite(msg.fontSize)) {
    root.style.setProperty('--wb-font-size', `${msg.fontSize}px`);
  }
  if (typeof msg.fontFamily === 'string' && msg.fontFamily.trim()) {
    root.style.setProperty('--wb-font-family', msg.fontFamily);
  }
  if (msg.themeType === 'light' || msg.themeType === 'dark') {
    root.setAttribute('data-theme', msg.themeType);
    root.style.colorScheme = msg.themeType;
  }
  if (msg.glass) {
    root.setAttribute('data-theme-glass', 'true');
    if (msg.glassDynamic !== false) {
      root.setAttribute('data-theme-glass-dynamic', 'true');
    } else {
      root.removeAttribute('data-theme-glass-dynamic');
    }
  } else if (msg.glass === false) {
    root.removeAttribute('data-theme-glass');
    root.removeAttribute('data-theme-glass-dynamic');
  }
}

export function useOboxHost() {
  const [locale, setLocale] = useState<LocaleCode>(() =>
    normalizeLocale(typeof navigator !== 'undefined' ? navigator.language : 'zh-CN'),
  );

  useEffect(() => {
    let mounted = true;
    const onMessage = (event: MessageEvent) => {
      const msg = event.data;
      if (!msg || typeof msg !== 'object') return;
      if (msg.type === 'obox:theme') {
        applyThemePayload(msg as Record<string, unknown>);
        if (typeof msg.locale === 'string') {
          setLocale(normalizeLocale(msg.locale));
        }
      } else if (msg.type === 'obox:i18n' && typeof msg.locale === 'string') {
        setLocale(normalizeLocale(msg.locale));
      }
    };
    window.addEventListener('message', onMessage);

    let rafId = 0;
    const onPointerMove = (ev: PointerEvent) => {
      if (document.documentElement.getAttribute('data-theme-glass-dynamic') !== 'true') return;
      if (rafId) return;
      const mx = Math.max(0, Math.min(100, (ev.clientX / (window.innerWidth || 1)) * 100));
      const my = Math.max(0, Math.min(100, (ev.clientY / (window.innerHeight || 1)) * 100));
      rafId = window.requestAnimationFrame(() => {
        rafId = 0;
        document.documentElement.style.setProperty('--wb-glass-mx', `${mx.toFixed(1)}%`);
        document.documentElement.style.setProperty('--wb-glass-my', `${my.toFixed(1)}%`);
        const angle = 115 + (mx - 50) * 0.45 - (my - 50) * 0.25;
        document.documentElement.style.setProperty('--wb-glass-angle', `${angle.toFixed(1)}deg`);
      });
    };
    window.addEventListener('pointermove', onPointerMove, { passive: true });

    if (window.obox?.env?.getRuntimeInfo) {
      void window.obox.env
        .getRuntimeInfo()
        .then((info) => {
          if (mounted && info?.language) {
            setLocale(normalizeLocale(info.language));
          }
        })
        .catch(() => {});
    }

    return () => {
      mounted = false;
      window.removeEventListener('message', onMessage);
      window.removeEventListener('pointermove', onPointerMove);
      if (rafId) window.cancelAnimationFrame(rafId);
    };
  }, []);

  return { locale };
}

export async function invokeTodoCommand<T = Record<string, unknown>>(
  command: string,
  payload?: Record<string, unknown>,
): Promise<T> {
  if (!window.obox?.commands?.executeCommand) {
    throw new Error('obox host runtime is not connected');
  }
  return window.obox.commands.executeCommand<T>(command, payload ?? {});
}

/**
 * Displays a native OS bottom-right reminder via obox's `window.showNotification` API,
 * falling back to the backend `todo.triggerReminder` command when running headless.
 */
export async function showOsBottomRightReminder(opts: DesktopNotificationOptions): Promise<void> {
  if (window.obox?.window?.showNotification) {
    await window.obox.window.showNotification({
      icon: 'Bell',
      durationMs: 12_000,
      source: 'todo.community',
      ...opts,
    });
    return;
  }
  await invokeTodoCommand('todo.triggerReminder', {
    title: opts.title,
    subtitle: opts.subtitle,
    body: opts.body,
    priority: opts.tone === 'warning' ? 'high' : opts.tone === 'success' ? 'low' : 'medium',
    custom: false,
  });
}
