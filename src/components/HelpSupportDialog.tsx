// SPDX-License-Identifier: GPL-3.0-only
// Copyright (C) 2026 PolySaver contributors

import React, { useState, useCallback } from 'react';
import {
  AlertCircle,
  AlertTriangle,
  ArrowUpRight,
  CheckCircle2,
  Download,
  Lightbulb,
  Mail,
  X,
} from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Progress } from '@/components/ui/progress';
import { Separator } from '@/components/ui/separator';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { MarkdownContent } from './MarkdownContent';
import appGuideFr from '../content/help/app-guide.fr.md?raw';
import appGuideEn from '../content/help/app-guide.en.md?raw';
import formatGuideFr from '../content/help/format-guide.fr.md?raw';
import formatGuideEn from '../content/help/format-guide.en.md?raw';
import type { IpcClient } from '../ipc/client';
import type { UpdateInfo } from '../ipc/contracts';

interface HelpSupportDialogProps {
  open: boolean;
  onClose: () => void;
  client: IpcClient;
  hasActiveDownloads: boolean;
  /** Opens the app preferences drawer from the in-guide shortcut link. */
  onOpenPreferences: () => void;
  /** Surfaces action failures to the app-level toast instead of console-only. */
  onError?: (message: string) => void;
}

export const HelpSupportDialog: React.FC<HelpSupportDialogProps> = ({
  open,
  onClose,
  client,
  hasActiveDownloads,
  onOpenPreferences,
  onError,
}) => {
  const { t, i18n } = useTranslation();
  const isEnglish = i18n.language === 'en';
  const [activeTab, setActiveTab] = useState<string>('appGuide');

  // Updater state
  const [updaterStatus, setUpdaterStatus] = useState<
    'idle' | 'checking' | 'upToDate' | 'available' | 'downloading' | 'ready' | 'error'
  >('idle');
  const [availableUpdate, setAvailableUpdate] = useState<UpdateInfo | null>(null);
  const [downloadProgress, setDownloadProgress] = useState<number | null>(null);
  const [updaterError, setUpdaterError] = useState<string | null>(null);

  const handleOpenSupport = useCallback(async () => {
    try {
      await client.openSupportPage();
    } catch (err) {
      console.error('Failed to open support page:', err);
      onError?.(t('errors.UNKNOWN_ERROR'));
    }
  }, [client, onError, t]);

  const handleContactEmail = useCallback(async () => {
    try {
      await client.openContactEmail();
    } catch (err) {
      console.error('Failed to open contact email:', err);
      onError?.(t('errors.UNKNOWN_ERROR'));
    }
  }, [client, onError, t]);

  const handleCheckForUpdates = useCallback(async () => {
    setUpdaterStatus('checking');
    setUpdaterError(null);
    try {
      const update = await client.checkForUpdates();
      if (update) {
        setAvailableUpdate(update);
        setUpdaterStatus('available');
      } else {
        setAvailableUpdate(null);
        setUpdaterStatus('upToDate');
      }
    } catch (err) {
      console.error('Failed to check for updates:', err);
      setUpdaterError(err instanceof Error ? err.message : t('help.updater.error'));
      setUpdaterStatus('error');
    }
  }, [client, t]);

  const handleInstallUpdate = useCallback(async () => {
    if (hasActiveDownloads) return;
    setUpdaterStatus('downloading');
    setDownloadProgress(0);
    try {
      await client.downloadAndInstallUpdate((downloaded, total) => {
        if (total && total > 0) {
          setDownloadProgress(Math.round((downloaded / total) * 100));
        } else {
          setDownloadProgress(null);
        }
      });
      setUpdaterStatus('ready');
    } catch (err) {
      console.error('Failed to install update:', err);
      setUpdaterError(err instanceof Error ? err.message : t('help.updater.error'));
      setUpdaterStatus('error');
    }
  }, [client, hasActiveDownloads, t]);

  const handleRestart = useCallback(async () => {
    try {
      await client.restartApp();
    } catch (err) {
      console.error('Failed to restart app:', err);
      setUpdaterError(err instanceof Error ? err.message : t('help.updater.error'));
      setUpdaterStatus('error');
    }
  }, [client, t]);

  return (
    <Dialog
      open={open}
      onOpenChange={(nextOpen) => {
        if (!nextOpen) onClose();
      }}
    >
      <DialogContent
        showCloseButton={false}
        className="flex max-h-[85vh] w-full flex-col gap-0 overflow-hidden rounded-2xl p-0 sm:max-w-2xl"
      >
        <DialogHeader className="flex flex-row items-start justify-between space-y-0 px-6 pt-5 pb-3">
          <div>
            <DialogTitle className="text-lg font-bold">{t('help.title')}</DialogTitle>
            <DialogDescription className="mt-0.5 text-sm text-muted-foreground">
              {t('help.subtitle')}
            </DialogDescription>
          </div>
          <Button
            type="button"
            variant="ghost"
            size="icon"
            onClick={onClose}
            aria-label={t('help.closeAria')}
            className="h-8 w-8 text-muted-foreground"
          >
            <X className="h-4 w-4" />
          </Button>
        </DialogHeader>

        <Tabs
          value={activeTab}
          onValueChange={setActiveTab}
          className="flex min-h-0 flex-1 flex-col"
        >
          <div className="border-b border-border px-6 pb-2">
            <TabsList aria-label={t('help.title')}>
              <TabsTrigger
                value="appGuide"
                onClick={() => setActiveTab('appGuide')}
              >
                {t('help.tabs.appGuide')}
              </TabsTrigger>
              <TabsTrigger
                value="formatGuide"
                onClick={() => setActiveTab('formatGuide')}
              >
                {t('help.tabs.formatGuide')}
              </TabsTrigger>
              <TabsTrigger
                value="support"
                onClick={() => setActiveTab('support')}
              >
                {t('help.tabs.support')}
              </TabsTrigger>
            </TabsList>
          </div>

          <div className="flex-1 overflow-y-auto px-6 py-5">
            {/* Tab 0: App Guide (Markdown) */}
            <TabsContent value="appGuide" className="mt-0">
              <MarkdownContent
                content={isEnglish ? appGuideEn : appGuideFr}
                actions={{
                  'polysaver://preferences': {
                    onClick: onOpenPreferences,
                    ariaLabel: t('header.preferencesButtonAria'),
                  },
                }}
              />
            </TabsContent>

            {/* Tab 1: Format Guide (Markdown) */}
            <TabsContent value="formatGuide" className="mt-0">
              <MarkdownContent content={isEnglish ? formatGuideEn : formatGuideFr} />
            </TabsContent>

            {/* Tab 2: Support & Updates */}
            <TabsContent value="support" className="mt-0 flex flex-col gap-6">
              {/* Support Actions */}
              <div className="flex flex-col gap-3">
                <div
                  role="button"
                  tabIndex={0}
                  onClick={handleOpenSupport}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' || e.key === ' ') {
                      e.preventDefault();
                      void handleOpenSupport();
                    }
                  }}
                  aria-label={t('help.support.reportIssueTitle')}
                  className="flex cursor-pointer items-center justify-between rounded-xl border border-border p-4 transition-colors hover:bg-muted/60"
                >
                  <div className="flex items-center gap-3.5">
                    <AlertTriangle className="h-5 w-5 shrink-0 text-muted-foreground" />
                    <div>
                      <div className="text-sm font-bold text-foreground">
                        {t('help.support.reportIssueTitle')}
                      </div>
                      <div className="text-sm text-muted-foreground">
                        {t('help.support.reportIssueDesc')}
                      </div>
                    </div>
                  </div>
                  <ArrowUpRight className="h-4 w-4 shrink-0 text-muted-foreground" />
                </div>

                <div
                  role="button"
                  tabIndex={0}
                  onClick={handleOpenSupport}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' || e.key === ' ') {
                      e.preventDefault();
                      void handleOpenSupport();
                    }
                  }}
                  aria-label={t('help.support.makeSuggestionTitle')}
                  className="flex cursor-pointer items-center justify-between rounded-xl border border-border p-4 transition-colors hover:bg-muted/60"
                >
                  <div className="flex items-center gap-3.5">
                    <Lightbulb className="h-5 w-5 shrink-0 text-muted-foreground" />
                    <div>
                      <div className="text-sm font-bold text-foreground">
                        {t('help.support.makeSuggestionTitle')}
                      </div>
                      <div className="text-sm text-muted-foreground">
                        {t('help.support.makeSuggestionDesc')}
                      </div>
                    </div>
                  </div>
                  <ArrowUpRight className="h-4 w-4 shrink-0 text-muted-foreground" />
                </div>

                <div
                  role="button"
                  tabIndex={0}
                  onClick={handleContactEmail}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' || e.key === ' ') {
                      e.preventDefault();
                      void handleContactEmail();
                    }
                  }}
                  aria-label={t('help.support.contactMeTitle')}
                  className="flex cursor-pointer items-center justify-between rounded-xl border border-border p-4 transition-colors hover:bg-muted/60"
                >
                  <div className="flex items-center gap-3.5">
                    <Mail className="h-5 w-5 shrink-0 text-muted-foreground" />
                    <div>
                      <div className="text-sm font-bold text-foreground">
                        {t('help.support.contactMeTitle')}
                      </div>
                      <div className="text-sm text-muted-foreground">
                        {t('help.support.contactMeDesc')}
                      </div>
                    </div>
                  </div>
                  <ArrowUpRight className="h-4 w-4 shrink-0 text-muted-foreground" />
                </div>
              </div>

              <Separator />

              {/* Software Updates */}
              <div>
                <h3 className="mb-2.5 text-base font-bold text-foreground">
                  {t('help.updater.title')}
                </h3>

                <div className="mb-4 flex flex-wrap items-center gap-3">
                  <Button
                    type="button"
                    variant="outline"
                    onClick={handleCheckForUpdates}
                    disabled={updaterStatus === 'checking' || updaterStatus === 'downloading'}
                  >
                    <Download className="h-4 w-4" />
                    {updaterStatus === 'checking'
                      ? t('help.updater.checking')
                      : t('help.updater.checkForUpdates')}
                  </Button>

                  {updaterStatus === 'upToDate' && (
                    <div className="flex items-center gap-1.5 text-sm font-medium text-emerald-600 dark:text-emerald-400">
                      <CheckCircle2 className="h-4 w-4" />
                      <span>{t('help.updater.upToDate')}</span>
                    </div>
                  )}

                  {updaterStatus === 'error' && (
                    <div className="flex items-center gap-1.5 text-sm font-medium text-destructive">
                      <AlertCircle className="h-4 w-4" />
                      <span>{updaterError ?? t('help.updater.error')}</span>
                    </div>
                  )}
                </div>

                {/* Update Available Card */}
                {updaterStatus === 'available' && availableUpdate && (
                  <div className="rounded-xl border border-primary/50 bg-primary/5 p-4">
                    <div className="mb-1 text-sm font-bold text-foreground">
                      {t('help.updater.updateAvailable', { version: availableUpdate.version })}
                    </div>
                    <p className="mb-3 text-sm text-muted-foreground">
                      {t('help.updater.updateAvailablePrompt')}
                    </p>

                    {hasActiveDownloads && (
                      <Alert className="mb-3 border-amber-500/50 bg-amber-500/10 text-amber-800 dark:text-amber-200">
                        <AlertDescription>
                          {t('help.updater.activeDownloadsWarning')}
                        </AlertDescription>
                      </Alert>
                    )}

                    <Button
                      type="button"
                      onClick={handleInstallUpdate}
                      disabled={hasActiveDownloads}
                    >
                      {t('help.updater.updateNow')}
                    </Button>
                  </div>
                )}

                {/* Downloading Progress */}
                {updaterStatus === 'downloading' && (
                  <div className="rounded-xl border border-border p-4">
                    <p className="mb-2 text-sm font-semibold text-foreground">
                      {t('help.updater.downloadingUpdate')}
                    </p>
                    <Progress
                      value={downloadProgress ?? 0}
                      indeterminate={downloadProgress === null}
                      className="h-2"
                    />
                    {downloadProgress !== null && (
                      <p className="mt-1.5 text-xs text-muted-foreground">
                        {downloadProgress}%
                      </p>
                    )}
                  </div>
                )}

                {/* Ready to restart */}
                {updaterStatus === 'ready' && (
                  <div className="rounded-xl border border-emerald-500/50 bg-emerald-500/5 p-4">
                    <div className="mb-2 text-sm font-bold text-foreground">
                      {t('help.updater.updateInstalled')}
                    </div>
                    <Button
                      type="button"
                      onClick={handleRestart}
                      className="bg-emerald-600 text-white hover:bg-emerald-700"
                    >
                      {t('help.updater.restartNow')}
                    </Button>
                  </div>
                )}
              </div>
            </TabsContent>
          </div>
        </Tabs>
      </DialogContent>
    </Dialog>
  );
};
