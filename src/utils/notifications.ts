// SPDX-License-Identifier: GPL-3.0-only
// Copyright (C) 2026 PolySaver contributors

import {
  isPermissionGranted,
  requestPermission,
  sendNotification,
} from '@tauri-apps/plugin-notification';

/**
 * Sends an OS desktop notification when enabled and the app window is not focused.
 * Best-effort: silently ignored outside the Tauri runtime or when permission is denied.
 */
export async function notifyDownloadOutcome(
  title: string,
  body: string,
  enabled: boolean,
): Promise<void> {
  if (!enabled) return;
  if (typeof document !== 'undefined' && document.hasFocus()) return;

  try {
    let granted = await isPermissionGranted();
    if (!granted) {
      const permission = await requestPermission();
      granted = permission === 'granted';
    }
    if (granted) {
      sendNotification({ title, body });
    }
  } catch {
    // Ignored outside Tauri desktop runtime (browser preview / unit tests).
  }
}
