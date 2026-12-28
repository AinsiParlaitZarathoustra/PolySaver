// SPDX-License-Identifier: GPL-3.0-only
// Copyright (C) 2026 PolySaver contributors

import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { SettingsDrawer } from '../../src/components/SettingsDrawer';
import { DownloadOptionsDialog } from '../../src/components/DownloadOptionsDialog';
import { Header } from '../../src/components/Header';
import { defaultIpcClient } from '../../src/ipc/client';
import type { AppSettingsDto, HealthStatus, ProbeResult } from '../../src/ipc/contracts';
import { fr } from '../../src/i18n/locales/fr';
import { en } from '../../src/i18n/locales/en';
import i18n from 'i18next';
import { initReactI18next } from 'react-i18next';

void i18n.use(initReactI18next).init({
  lng: 'fr',
  fallbackLng: 'fr',
  resources: {
    fr: { translation: fr },
    en: { translation: en },
  },
  interpolation: { escapeValue: false },
});

const baseSettings: AppSettingsDto = {
  downloadDirectory: '/tmp/downloads',
  themeMode: 'system',
  defaultPreset: {
    format: 'mp4',
    videoQuality: 'p1080',
  },
  language: 'fr',
  notificationsEnabled: true,
};

const readyHealth: HealthStatus = {
  coreStatus: 'ready',
  ytdlp: { isReady: true, version: '2026.12.12', statusMessage: 'ready' },
  ffmpeg: { isReady: true, version: 'ffmpeg version 9.1', statusMessage: 'ready' },
  jsRuntime: { isReady: true, kind: 'deno', version: '2.9.10', statusMessage: 'deno 2.9.10 detected' },
};

describe('SettingsDrawer diagnostics and nightly removal', () => {
  beforeEach(() => {
    void i18n.changeLanguage('fr');
    vi.restoreAllMocks();
  });

  it('shows checking state instead of unavailable while initial health probe is pending', () => {
    vi.spyOn(defaultIpcClient, 'healthCheck').mockReturnValue(new Promise(() => {}));
    vi.spyOn(defaultIpcClient, 'checkEngineUpdate').mockReturnValue(new Promise(() => {}));

    render(
      <SettingsDrawer
        open
        onClose={vi.fn()}
        settings={baseSettings}
        onUpdateSettings={vi.fn()}
      />,
    );

    expect(screen.getAllByText('Vérification…')).toHaveLength(3);
    expect(screen.queryByText('Indisponible')).not.toBeInTheDocument();
    expect(screen.queryByText('Non installé')).not.toBeInTheDocument();
  });

  it('shows ready badges immediately from preloaded health without nightly channel selector', async () => {
    vi.spyOn(defaultIpcClient, 'healthCheck').mockResolvedValue(readyHealth);
    vi.spyOn(defaultIpcClient, 'checkEngineUpdate').mockResolvedValue({
      currentVersion: '2026.12.12',
      latestVersion: '2026.12.12',
      channel: 'stable',
      outdated: false,
      canUpdate: false,
      canRollback: false,
    });

    render(
      <SettingsDrawer
        open
        onClose={vi.fn()}
        settings={baseSettings}
        onUpdateSettings={vi.fn()}
        initialHealth={readyHealth}
      />,
    );

    expect(screen.getAllByText('Prêt')).toHaveLength(3);
    expect(screen.queryByText('Indisponible')).not.toBeInTheDocument();
    expect(screen.queryByText('Nightly')).not.toBeInTheDocument();
    expect(screen.queryByText('Canal')).not.toBeInTheDocument();

    await waitFor(() => {
      expect(defaultIpcClient.healthCheck).toHaveBeenCalledTimes(1);
    });
  });
});

describe('Header native window controls per OS', () => {
  const originalPlatform = Object.getOwnPropertyDescriptor(window.navigator, 'platform');
  const originalUserAgent = Object.getOwnPropertyDescriptor(window.navigator, 'userAgent');

  afterEach(() => {
    if (originalPlatform) {
      Object.defineProperty(window.navigator, 'platform', originalPlatform);
    }
    if (originalUserAgent) {
      Object.defineProperty(window.navigator, 'userAgent', originalUserAgent);
    }
  });

  it('hides custom window controls on macOS', () => {
    Object.defineProperty(window.navigator, 'platform', {
      value: 'MacIntel',
      configurable: true,
    });
    Object.defineProperty(window.navigator, 'userAgent', {
      value: 'Mozilla/5.0 (Macintosh; Intel Mac OS X 14_0) AppleWebKit/605.1.15',
      configurable: true,
    });

    render(<Header onOpenSettings={vi.fn()} onOpenHelp={vi.fn()} />);

    expect(screen.queryByLabelText('Réduire la fenêtre')).not.toBeInTheDocument();
    expect(screen.queryByLabelText('Agrandir ou restaurer la fenêtre')).not.toBeInTheDocument();
    expect(screen.queryByLabelText('Fermer la fenêtre')).not.toBeInTheDocument();
  });

  it('renders custom window controls on Windows', () => {
    Object.defineProperty(window.navigator, 'platform', {
      value: 'Win32',
      configurable: true,
    });
    Object.defineProperty(window.navigator, 'userAgent', {
      value: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36',
      configurable: true,
    });

    render(<Header onOpenSettings={vi.fn()} onOpenHelp={vi.fn()} />);

    expect(screen.getByLabelText('Réduire la fenêtre')).toBeInTheDocument();
    expect(screen.getByLabelText('Agrandir ou restaurer la fenêtre')).toBeInTheDocument();
    expect(screen.getByLabelText('Fermer la fenêtre')).toBeInTheDocument();
  });
});

describe('Chapter embedding setting and guided dialog default', () => {
  const sampleProbeWithChapters: ProbeResult = {
    url: 'https://www.youtube.com/watch?v=chapters1',
    title: 'Chaptered video',
    formats: [],
    availableVideoQualities: ['p1080'],
    hasChapters: true,
    kind: 'single',
  };

  beforeEach(() => {
    void i18n.changeLanguage('fr');
    vi.restoreAllMocks();
  });

  it('toggles embedChapters from SettingsDrawer', async () => {
    const user = userEvent.setup();
    const onUpdateSettings = vi.fn();
    vi.spyOn(defaultIpcClient, 'healthCheck').mockResolvedValue(readyHealth);
    vi.spyOn(defaultIpcClient, 'checkEngineUpdate').mockResolvedValue({
      currentVersion: '2026.12.12',
      latestVersion: '2026.12.12',
      channel: 'stable',
      outdated: false,
      canUpdate: false,
      canRollback: false,
    });

    render(
      <SettingsDrawer
        open
        onClose={vi.fn()}
        settings={{ ...baseSettings, embedChapters: false }}
        onUpdateSettings={onUpdateSettings}
        initialHealth={readyHealth}
      />,
    );

    const checkbox = screen.getByRole('checkbox', { name: /inclure les chapitres/i });
    expect(checkbox).not.toBeChecked();
    await user.click(checkbox);
    expect(onUpdateSettings).toHaveBeenCalledWith({ embedChapters: true }, true);
  });

  it('mirrors defaultEmbedChapters in DownloadOptionsDialog when chapters are available', async () => {
    const user = userEvent.setup();
    const onConfirm = vi.fn().mockResolvedValue(undefined);

    const { rerender } = render(
      <DownloadOptionsDialog
        open
        onClose={vi.fn()}
        probeResult={sampleProbeWithChapters}
        isLoading={false}
        defaultPreset={baseSettings.defaultPreset}
        defaultDownloadDirectory={baseSettings.downloadDirectory}
        defaultEmbedChapters={true}
        onConfirmDownload={onConfirm}
      />,
    );

    const checkedBox = screen.getByRole('checkbox', { name: /inclure les chapitres/i });
    expect(checkedBox).toBeChecked();
    await user.click(screen.getByRole('button', { name: /lancer le téléchargement/i }));
    expect(onConfirm).toHaveBeenCalledWith(
      { format: 'mp4', videoQuality: 'p1080' },
      '/tmp/downloads',
      undefined,
      undefined,
      true,
    );

    rerender(
      <DownloadOptionsDialog
        open
        onClose={vi.fn()}
        probeResult={sampleProbeWithChapters}
        isLoading={false}
        defaultPreset={baseSettings.defaultPreset}
        defaultDownloadDirectory={baseSettings.downloadDirectory}
        defaultEmbedChapters={false}
        onConfirmDownload={onConfirm}
      />,
    );
    expect(screen.getByRole('checkbox', { name: /inclure les chapitres/i })).not.toBeChecked();

    rerender(
      <DownloadOptionsDialog
        open
        onClose={vi.fn()}
        probeResult={{ ...sampleProbeWithChapters, hasChapters: false }}
        isLoading={false}
        defaultPreset={baseSettings.defaultPreset}
        defaultDownloadDirectory={baseSettings.downloadDirectory}
        defaultEmbedChapters={true}
        onConfirmDownload={onConfirm}
      />,
    );
    expect(screen.queryByRole('checkbox', { name: /inclure les chapitres/i })).not.toBeInTheDocument();
  });
});
