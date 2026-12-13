// SPDX-License-Identifier: GPL-3.0-only
// Copyright (C) 2026 PolySaver contributors

import type { ThemeMode } from '../ipc/contracts';

export const resolveThemeMode = (mode: ThemeMode): 'light' | 'dark' => {
  if (mode === 'system') {
    if (typeof window !== 'undefined' && window.matchMedia) {
      return window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
    }
    return 'dark';
  }
  return mode;
};

export const applyThemeClass = (resolvedMode: 'light' | 'dark'): void => {
  if (typeof document === 'undefined') return;
  document.documentElement.classList.toggle('dark', resolvedMode === 'dark');
  document.documentElement.style.colorScheme = resolvedMode;
};
