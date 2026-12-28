// SPDX-License-Identifier: GPL-3.0-only
// Copyright (C) 2026 PolySaver contributors

import React, { useState, useEffect, useMemo, useCallback, useRef } from 'react';
import { X } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { TooltipProvider } from '@/components/ui/tooltip';
import { cn } from '@/lib/utils';
import { applyThemeClass, resolveThemeMode } from './theme';
import { Header } from '../components/Header';
import { DownloadForm } from '../components/DownloadForm';
import { DownloadQueue } from '../components/DownloadQueue';
import { DownloadHistory } from '../components/DownloadHistory';
import { SettingsDrawer } from '../components/SettingsDrawer';
import { DownloadOptionsDialog } from '../components/DownloadOptionsDialog';
import { HelpSupportDialog } from '../components/HelpSupportDialog';
import { UpdatePromptDialog } from '../components/UpdatePromptDialog';
import { JsRuntimeSetupDialog } from '../components/JsRuntimeSetupDialog';
import type {
  DownloadHistoryEntryDto,
  DownloadJobDto,
  DownloadPresetDto,
  DownloadProgressEvent,
  HealthStatus,
  ProbeResult,
  UpdateInfo,
} from '../ipc/contracts';
import { defaultIpcClient } from '../ipc/client';
import {
  onDownloadCanceled,
  onDownloadCompleted,
  onDownloadFailed,
  onDownloadProgress,
  onDownloadQueued,
  onDownloadWarning,
} from '../ipc/events';
import { useAutosaveSettings } from '../features/settings/useAutosaveSettings';
import { notifyDownloadOutcome } from '../utils/notifications';

/**
 * Localized failure message for a job: the i18n key for its error code when it
 * exists, otherwise the backend message or a generic fallback.
 */
function formatJobError(
  job: DownloadJobDto,
  translate: (key: string) => string,
): string {
  const code = job.errorDetails?.code;
  if (code) {
    const key = `errors.${code}`;
    const localized = translate(key);
    if (localized && localized !== key) {
      return localized;
    }
  }
  return job.errorMessage || translate('errors.UNKNOWN_ERROR');
}

/** Adapter so the strongly-typed i18next `t` can be passed where a loose lookup is expected. */
function asLookup(translate: (key: never) => string): (key: string) => string {
  return (key: string) => translate(key as never);
}

export const App: React.FC = () => {
  const { t } = useTranslation();
  const { settings, updateSettings, errorMessage: saveErrorMessage } =
    useAutosaveSettings(defaultIpcClient);

  const [jobs, setJobs] = useState<DownloadJobDto[]>([]);
  const [historyEntries, setHistoryEntries] = useState<DownloadHistoryEntryDto[]>([]);
  const [settingsOpen, setSettingsOpen] = useState<boolean>(false);
  const [helpOpen, setHelpOpen] = useState<boolean>(false);
  const [updatePromptOpen, setUpdatePromptOpen] = useState<boolean>(false);
  const [autoUpdateInfo, setAutoUpdateInfo] = useState<UpdateInfo | null>(null);
  const [toastMessage, setToastMessage] = useState<string | null>(null);
  const [toastSeverity, setToastSeverity] = useState<'success' | 'error' | 'warning'>('success');
  const [warningToast, setWarningToast] = useState<{ code: string; message: string } | null>(null);
  const [isUpdatingEngine, setIsUpdatingEngine] = useState<boolean>(false);
  const [healthStatus, setHealthStatus] = useState<HealthStatus | null>(null);
  const [jsRuntimeDialogOpen, setJsRuntimeDialogOpen] = useState<boolean>(false);
  // The setup prompt is offered at most once per session.
  const jsRuntimePromptedRef = useRef<boolean>(false);

  // Guided dialog state
  const [dialogOpen, setDialogOpen] = useState<boolean>(false);
  const [dialogUrl, setDialogUrl] = useState<string>('');
  const [probeResult, setProbeResult] = useState<ProbeResult | null>(null);
  const [isAnalyzing, setIsAnalyzing] = useState<boolean>(false);
  const [analyzeError, setAnalyzeError] = useState<string | null>(null);
  const [isSubmittingGuided, setIsSubmittingGuided] = useState<boolean>(false);

  // System OS theme listener
  const [systemScheme, setSystemScheme] = useState<'light' | 'dark'>(() =>
    resolveThemeMode('system'),
  );

  useEffect(() => {
    if (typeof window === 'undefined' || !window.matchMedia) return;
    const mediaQuery = window.matchMedia('(prefers-color-scheme: dark)');
    const handler = (e: MediaQueryListEvent) => {
      setSystemScheme(e.matches ? 'dark' : 'light');
    };
    mediaQuery.addEventListener('change', handler);
    return () => mediaQuery.removeEventListener('change', handler);
  }, []);

  const activeThemeMode = useMemo(() => {
    if (settings.themeMode === 'system') {
      return systemScheme;
    }
    return settings.themeMode;
  }, [settings.themeMode, systemScheme]);

  useEffect(() => {
    applyThemeClass(activeThemeMode);
  }, [activeThemeMode]);

  // Disable browser-style webview reload shortcuts (F5, Ctrl/Cmd+R) and the
  // default webview context menu (which exposes "Reload") outside text inputs.
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'F5' || ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'r')) {
        e.preventDefault();
      }
    };
    const handleContextMenu = (e: MouseEvent) => {
      const target = e.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.isContentEditable)
      ) {
        return;
      }
      e.preventDefault();
    };
    window.addEventListener('keydown', handleKeyDown);
    window.addEventListener('contextmenu', handleContextMenu);
    return () => {
      window.removeEventListener('keydown', handleKeyDown);
      window.removeEventListener('contextmenu', handleContextMenu);
    };
  }, []);

  // Auto-dismiss primary toast
  useEffect(() => {
    if (!toastMessage) return;
    const timer = setTimeout(() => setToastMessage(null), 4000);
    return () => clearTimeout(timer);
  }, [toastMessage]);

  // Auto-dismiss warning toast
  useEffect(() => {
    if (!warningToast) return;
    const timer = setTimeout(() => setWarningToast(null), 8000);
    return () => clearTimeout(timer);
  }, [warningToast]);

  const tRef = useRef(t);
  useEffect(() => {
    tRef.current = t;
  }, [t]);

  const notificationsEnabledRef = useRef<boolean>(settings.notificationsEnabled ?? true);
  useEffect(() => {
    notificationsEnabledRef.current = settings.notificationsEnabled ?? true;
  }, [settings.notificationsEnabled]);

  // Tracks playlist batch completion so a playlist emits a single summary
  // notification when its last video finishes instead of spamming per item.
  const playlistNotificationsRef = useRef<
    Map<
      string,
      {
        title: string;
        total: number;
        completed: Set<string>;
        failed: Set<string>;
        canceled: Set<string>;
        notified: boolean;
      }
    >
  >(new Map());

  const recordPlaylistOutcome = useCallback(
    (job: DownloadJobDto, outcome: 'completed' | 'failed' | 'canceled') => {
      const playlist = job.playlist;
      if (!playlist) return false;

      let tracker = playlistNotificationsRef.current.get(playlist.id);
      if (!tracker) {
        tracker = {
          title: playlist.title,
          total: playlist.total,
          completed: new Set(),
          failed: new Set(),
          canceled: new Set(),
          notified: false,
        };
        playlistNotificationsRef.current.set(playlist.id, tracker);
      }

      tracker[outcome].add(job.id);
      const finishedCount =
        tracker.completed.size + tracker.failed.size + tracker.canceled.size;

      if (finishedCount >= tracker.total && !tracker.notified) {
        tracker.notified = true;
        if (tracker.completed.size > 0 || tracker.failed.size > 0) {
          const body =
            tracker.failed.size > 0
              ? tRef.current('notifications.failed')
              : tRef.current('notifications.succeeded');
          void notifyDownloadOutcome(
            tracker.title,
            body,
            notificationsEnabledRef.current,
          );
        }
      }
      return true;
    },
    [],
  );

  // Load initial download jobs and history, and subscribe to real-time events once on mount
  useEffect(() => {
    let isMounted = true;
    const unlistenList: Array<() => void> = [];

    const init = async () => {
      try {
        const [initialJobs, initialHistory] = await Promise.all([
          defaultIpcClient.listDownloads(),
          defaultIpcClient.listDownloadHistory(),
        ]);
        if (!isMounted) return;
        setJobs(initialJobs.filter((j) => j.status !== 'completed'));
        setHistoryEntries(initialHistory);
      } catch {
        // Fallback to empty states
      }

      const uQueued = await onDownloadQueued((job) => {
        if (!isMounted) return;
        setJobs((prev) => {
          const idx = prev.findIndex((j) => j.id === job.id);
          if (idx >= 0) {
            const updated = [...prev];
            updated[idx] = job;
            return updated;
          }
          return [job, ...prev];
        });
      });
      if (isMounted) unlistenList.push(uQueued); else uQueued();

      const uProgress = await onDownloadProgress((event: DownloadProgressEvent) => {
        if (!isMounted) return;
        setJobs((prev) =>
          prev.map((job) => {
            if (job.id === event.downloadId) {
              return {
                ...job,
                status: event.phase,
                progressPercent: event.percent !== undefined && event.percent !== null ? event.percent : undefined,
                downloadedBytes: event.downloadedBytes !== undefined && event.downloadedBytes !== null ? event.downloadedBytes : undefined,
                totalBytes: event.totalBytes !== undefined && event.totalBytes !== null ? event.totalBytes : undefined,
                speedBytesPerSecond: event.speedBytesPerSecond !== undefined && event.speedBytesPerSecond !== null ? event.speedBytesPerSecond : undefined,
              };
            }
            return job;
          }),
        );
      });
      if (isMounted) unlistenList.push(uProgress); else uProgress();

      const uCompleted = await onDownloadCompleted((job) => {
        if (!isMounted) return;
        setJobs((prev) => prev.filter((j) => j.id !== job.id));
        void (async () => {
          try {
            const updatedHistory = await defaultIpcClient.listDownloadHistory();
            if (isMounted) {
              setHistoryEntries(updatedHistory);
            }
          } catch {
            const fallbackEntry: DownloadHistoryEntryDto = {
              id: job.id,
              downloadId: job.id,
              sourceUrl: job.url,
              title: job.title || job.url,
              preset: job.preset,
              destinationPath: job.destinationPath || '',
              completedAt: Date.now(),
            };
            if (isMounted) {
              setHistoryEntries((prev) => [
                fallbackEntry,
                ...prev.filter((h) => h.downloadId !== job.id),
              ]);
            }
          }
        })();

        setToastSeverity('success');
        setToastMessage(`${tRef.current('queue.status.completed')}: ${job.title || job.url}`);

        if (!recordPlaylistOutcome(job, 'completed')) {
          void notifyDownloadOutcome(
            job.title || job.url,
            tRef.current('notifications.succeeded'),
            notificationsEnabledRef.current,
          );
        }
      });
      if (isMounted) unlistenList.push(uCompleted); else uCompleted();

      const uFailed = await onDownloadFailed((job) => {
        if (!isMounted) return;
        setJobs((prev) =>
          prev.some((j) => j.id === job.id)
            ? prev.map((j) => (j.id === job.id ? job : j))
            : [job, ...prev],
        );
        setToastSeverity('error');
        setToastMessage(
          `${tRef.current('queue.status.failed')}: ${formatJobError(job, asLookup(tRef.current))}`,
        );

        if (!recordPlaylistOutcome(job, 'failed')) {
          void notifyDownloadOutcome(
            job.title || job.url,
            tRef.current('notifications.failed'),
            notificationsEnabledRef.current,
          );
        }
      });
      if (isMounted) unlistenList.push(uFailed); else uFailed();

      const uCanceled = await onDownloadCanceled((job) => {
        if (!isMounted) return;
        setJobs((prev) =>
          prev.some((j) => j.id === job.id)
            ? prev.map((j) => (j.id === job.id ? job : j))
            : [job, ...prev],
        );
        recordPlaylistOutcome(job, 'canceled');
      });
      if (isMounted) unlistenList.push(uCanceled); else uCanceled();

      const uWarning = await onDownloadWarning((warning) => {
        if (!isMounted) return;
        setWarningToast({ code: warning.code, message: warning.message });
      });
      if (isMounted) unlistenList.push(uWarning); else uWarning();
    };

    void init();

    return () => {
      isMounted = false;
      for (const unlisten of unlistenList) {
        unlisten();
      }
    };
  }, [recordPlaylistOutcome]);

  // Silent check on startup: an available update only shows the green button in the header.
  useEffect(() => {
    let isMounted = true;
    const checkUpdates = async () => {
      try {
        const update = await defaultIpcClient.checkForUpdates();
        if (isMounted && update) {
          setAutoUpdateInfo(update);
        }
      } catch {
        // Silent on startup network errors
      }
    };
    void checkUpdates();
    return () => {
      isMounted = false;
    };
  }, []);

  // Preload engine diagnostics on startup so Settings reflects detected
  // yt-dlp, FFmpeg, and JS runtime immediately when opened.
  useEffect(() => {
    let isMounted = true;
    const preloadHealth = async () => {
      try {
        const res = await defaultIpcClient.healthCheck();
        if (isMounted && res) {
          setHealthStatus((prev) => prev ?? res);
        }
      } catch {
        // SettingsDrawer will retry when opened.
      }
    };
    void preloadHealth();
    return () => {
      isMounted = false;
    };
  }, []);

  // Offer the JavaScript runtime once per session when none is usable.
  useEffect(() => {
    let isMounted = true;
    const checkRuntime = async () => {
      if (jsRuntimePromptedRef.current) return;
      try {
        const status = await defaultIpcClient.checkJsRuntime();
        if (!isMounted) return;
        if (!status.isReady) {
          jsRuntimePromptedRef.current = true;
          setJsRuntimeDialogOpen(true);
        }
      } catch {
        // Detection failure must never block startup.
      }
    };
    void checkRuntime();
    return () => {
      isMounted = false;
    };
  }, []);

  const hasActiveDownloads = useMemo(
    () =>
      jobs.some(
        (j) =>
          j.status === 'downloading' ||
          j.status === 'converting' ||
          j.status === 'preparing' ||
          j.status === 'probing',
      ),
    [jobs],
  );

  // 1. Fast Download
  const handleFastDownload = useCallback(
    async (url: string): Promise<boolean> => {
      const job = await defaultIpcClient.startDownload(url, undefined, undefined);
      setJobs((prev) => {
        if (prev.some((j) => j.id === job.id)) return prev;
        return [job, ...prev];
      });
      return true;
    },
    [],
  );

  // 2. Guided Download
  const analyzeGenerationRef = useRef<number>(0);

  const handleGuidedDownload = useCallback(async (url: string) => {
    const generation = analyzeGenerationRef.current + 1;
    analyzeGenerationRef.current = generation;

    setDialogUrl(url);
    setProbeResult(null);
    setAnalyzeError(null);
    setIsAnalyzing(true);
    setDialogOpen(true);

    try {
      const probe = await defaultIpcClient.analyzeUrl(url);
      if (analyzeGenerationRef.current !== generation) return;
      setProbeResult(probe);
    } catch (err) {
      if (analyzeGenerationRef.current !== generation) return;
      setAnalyzeError(
        err instanceof Error ? err.message : t('errors.DOWNLOAD_PROCESS_FAILED'),
      );
    } finally {
      if (analyzeGenerationRef.current === generation) {
        setIsAnalyzing(false);
      }
    }
  }, [t]);

  const handleCancelAnalyze = useCallback(async () => {
    analyzeGenerationRef.current += 1;
    setDialogOpen(false);
    setIsAnalyzing(false);
    setProbeResult(null);
    setAnalyzeError(null);
    try {
      await defaultIpcClient.cancelAnalyze();
    } catch (err) {
      console.error('Failed to cancel analysis:', err);
      setToastSeverity('error');
      setToastMessage(t('errors.DOWNLOAD_PROCESS_FAILED'));
    }
  }, [t]);

  const handleConfirmGuidedDownload = useCallback(
    async (
      chosenPreset: DownloadPresetDto,
      chosenOutputDirectory?: string,
      selectedUrls?: string[],
      subtitleLanguage?: string,
      embedChapters?: boolean,
    ) => {
      setIsSubmittingGuided(true);
      try {
        const outputDir =
          chosenOutputDirectory && chosenOutputDirectory !== settings.downloadDirectory
            ? chosenOutputDirectory
            : undefined;

        if (selectedUrls && selectedUrls.length > 0) {
          try {
            const positions = new Map(
              (probeResult?.entries ?? []).map((entry) => [entry.url, entry.index]),
            );
            const entries = selectedUrls.map((url, i) => ({
              url,
              position: positions.get(url) ?? i + 1,
            }));
            const queued = await defaultIpcClient.startPlaylistDownload(
              dialogUrl,
              chosenPreset,
              outputDir,
              entries,
              probeResult?.title ?? '',
              embedChapters,
            );
            setJobs((prev) => {
              const known = new Set(prev.map((j) => j.id));
              const additions = queued.filter((j) => !known.has(j.id));
              return [...additions, ...prev];
            });
            setToastSeverity('success');
            setToastMessage(t('queue.playlistQueued', { count: queued.length }));
            setDialogOpen(false);
          } catch (err) {
            setToastSeverity('error');
            setToastMessage(
              err instanceof Error ? err.message : t('errors.DOWNLOAD_PROCESS_FAILED'),
            );
          }
          return;
        }

        const job = await defaultIpcClient.startDownload(
          dialogUrl,
          chosenPreset,
          outputDir,
          subtitleLanguage,
          embedChapters,
        );
        setJobs((prev) => {
          if (prev.some((j) => j.id === job.id)) return prev;
          return [job, ...prev];
        });
        setDialogOpen(false);
      } finally {
        setIsSubmittingGuided(false);
      }
    },
    [dialogUrl, probeResult, settings.downloadDirectory, t],
  );

  const handleCancelJob = useCallback(async (jobId: string) => {
    try {
      const canceledJob = await defaultIpcClient.cancelDownload(jobId);
      setJobs((prev) =>
        prev.map((j) => (j.id === jobId ? canceledJob : j)),
      );
    } catch (err) {
      console.error('Failed to cancel job:', err);
      setToastSeverity('error');
      setToastMessage(
        err instanceof Error ? err.message : t('errors.DOWNLOAD_PROCESS_FAILED'),
      );
    }
  }, [t]);

  const handleDismissJob = useCallback(async (jobId: string) => {
    try {
      await defaultIpcClient.dismissDownload(jobId);
      setJobs((prev) => prev.filter((j) => j.id !== jobId));
    } catch (err) {
      console.error('Failed to dismiss job:', err);
      setToastSeverity('error');
      setToastMessage(
        err instanceof Error ? err.message : t('errors.DOWNLOAD_PROCESS_FAILED'),
      );
    }
  }, [t]);

  const handleRetryJob = useCallback(
    async (jobId: string) => {
      try {
        const newJob = await defaultIpcClient.retryDownload(jobId);
        setJobs((prev) => {
          const withoutOld = prev.filter((j) => j.id !== jobId);
          if (withoutOld.some((j) => j.id === newJob.id)) return withoutOld;
          return [newJob, ...withoutOld];
        });
      } catch (err) {
        setToastSeverity('error');
        setToastMessage(
          err instanceof Error ? err.message : t('errors.DOWNLOAD_PROCESS_FAILED'),
        );
      }
    },
    [t],
  );

  const handleUpdateEngine = useCallback(async () => {
    setIsUpdatingEngine(true);
    setWarningToast(null);
    try {
      await defaultIpcClient.updateEngine();
      setToastSeverity('success');
      setToastMessage(t('engine.upToDate'));
    } catch (err) {
      setToastSeverity('error');
      setToastMessage(
        err instanceof Error ? err.message : t('engine.updateFailed'),
      );
    } finally {
      setIsUpdatingEngine(false);
    }
  }, [t]);

  const handleRemoveHistoryEntry = useCallback(
    async (historyId: string) => {
      const previous = historyEntries;
      setHistoryEntries((prev) => prev.filter((e) => e.id !== historyId));
      try {
        await defaultIpcClient.removeDownloadHistoryEntry(historyId);
      } catch (err) {
        console.error('Failed to remove history entry:', err);
        setHistoryEntries(previous);
        setToastSeverity('error');
        setToastMessage(t('errors.HISTORY_SAVE_FAILED'));
      }
    },
    [historyEntries, t],
  );

  const handleComponentError = useCallback((message: string) => {
    setToastSeverity('error');
    setToastMessage(message);
  }, []);

  const activeJobs = useMemo(
    () => jobs.filter((j) => j.status !== 'completed'),
    [jobs],
  );

  return (
    <TooltipProvider delayDuration={300}>
      <div className="flex min-h-screen flex-col bg-background text-foreground">
        <Header
          onOpenSettings={() => setSettingsOpen(true)}
          onOpenHelp={() => setHelpOpen(true)}
          updateVersion={autoUpdateInfo?.version}
          onOpenUpdate={() => setUpdatePromptOpen(true)}
        />

        <main className="mx-auto w-full max-w-[900px] flex-1 px-4 py-6 sm:px-6 sm:py-8">
          <DownloadForm
            onFastDownload={handleFastDownload}
            onGuidedDownload={handleGuidedDownload}
            isProcessing={isAnalyzing}
          />

          <DownloadQueue
            jobs={activeJobs}
            onDismissJob={handleDismissJob}
            onCancelJob={handleCancelJob}
            onRetryJob={handleRetryJob}
            onUpdateEngine={handleUpdateEngine}
            isUpdatingEngine={isUpdatingEngine}
            onError={handleComponentError}
            hideEmptyQueue={historyEntries.length > 0 && activeJobs.length === 0}
          />

          <DownloadHistory
            entries={historyEntries}
            onRemoveEntry={handleRemoveHistoryEntry}
            onError={handleComponentError}
          />
        </main>

        {/* Guided Download Options Dialog */}
        <DownloadOptionsDialog
          open={dialogOpen}
          onClose={() => {
            void handleCancelAnalyze();
          }}
          probeResult={probeResult}
          isLoading={isAnalyzing}
          errorMessage={analyzeError}
          defaultPreset={settings.defaultPreset}
          defaultDownloadDirectory={settings.downloadDirectory}
          defaultEmbedChapters={settings.embedChapters ?? false}
          onConfirmDownload={handleConfirmGuidedDownload}
          isSubmitting={isSubmittingGuided}
        />

        {/* Help & Support Dialog */}
        <HelpSupportDialog
          open={helpOpen}
          onClose={() => setHelpOpen(false)}
          client={defaultIpcClient}
          hasActiveDownloads={hasActiveDownloads}
          onOpenPreferences={() => {
            setHelpOpen(false);
            setSettingsOpen(true);
          }}
          onError={handleComponentError}
        />

        {/* Software update dialog, opened from the header's green button */}
        <UpdatePromptDialog
          open={updatePromptOpen}
          onClose={() => setUpdatePromptOpen(false)}
          updateInfo={autoUpdateInfo}
          client={defaultIpcClient}
          hasActiveDownloads={hasActiveDownloads}
        />

        {/* JavaScript runtime first-launch setup (Deno/Node) */}
        <JsRuntimeSetupDialog
          open={jsRuntimeDialogOpen}
          onClose={() => setJsRuntimeDialogOpen(false)}
          client={defaultIpcClient}
          hasActiveDownloads={hasActiveDownloads}
          onInstalled={() => {
            setToastSeverity('success');
            setToastMessage(t('jsRuntime.installed'));
            void defaultIpcClient
              .healthCheck()
              .then((res) => {
                if (res) setHealthStatus(res);
              })
              .catch(() => {
                // SettingsDrawer refreshes health when opened.
              });
          }}
        />

        {/* Settings Drawer with Autosave and Folder Browse */}
        <SettingsDrawer
          open={settingsOpen}
          onClose={() => setSettingsOpen(false)}
          settings={settings}
          onUpdateSettings={updateSettings}
          errorMessage={saveErrorMessage}
          onBrowseDirectory={(path) => defaultIpcClient.pickDirectory(path)}
          onOpenJsRuntimeSetup={() => setJsRuntimeDialogOpen(true)}
          initialHealth={healthStatus}
          onHealthChange={setHealthStatus}
        />

        {/* Bottom toast notification */}
        {toastMessage && (
          <div className="fixed bottom-5 left-1/2 z-50 w-full max-w-md -translate-x-1/2 px-4">
            <Alert
              variant={toastSeverity === 'error' ? 'destructive' : 'default'}
              className={cn(
                'relative flex items-center justify-between gap-3 rounded-xl pr-10 shadow-lg',
                toastSeverity === 'success' &&
                  'border-emerald-500/50 bg-emerald-50 text-emerald-900 dark:bg-emerald-950/90 dark:text-emerald-100',
                toastSeverity === 'warning' &&
                  'border-amber-500/50 bg-amber-50 text-amber-900 dark:bg-amber-950/90 dark:text-amber-100',
              )}
            >
              <AlertDescription className="text-sm font-medium">
                {toastMessage}
              </AlertDescription>
              <Button
                type="button"
                variant="ghost"
                size="icon"
                onClick={() => setToastMessage(null)}
                aria-label={t('common.close')}
                className="absolute top-2 right-2 h-6 w-6"
              >
                <X className="h-3.5 w-3.5" />
              </Button>
            </Alert>
          </div>
        )}

        {/* Non-fatal warnings (e.g. outdated engine reported during a successful download) */}
        {warningToast && (
          <div className="fixed bottom-5 left-1/2 z-50 w-full max-w-lg -translate-x-1/2 px-4">
            <Alert className="flex items-center justify-between gap-3 rounded-xl border-amber-500/50 bg-amber-50 text-amber-900 shadow-lg dark:bg-amber-950/90 dark:text-amber-100">
              <AlertDescription className="text-sm font-medium">
                {warningToast.code === 'YTDLP_UPDATE_REQUIRED'
                  ? t('engine.outdatedMessage')
                  : warningToast.message}
              </AlertDescription>
              <div className="flex shrink-0 items-center gap-1.5">
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => {
                    void handleUpdateEngine();
                  }}
                  disabled={isUpdatingEngine}
                  className="font-semibold"
                >
                  {isUpdatingEngine ? t('engine.updating') : t('engine.updateButton')}
                </Button>
                <Button
                  type="button"
                  variant="ghost"
                  size="icon"
                  onClick={() => setWarningToast(null)}
                  aria-label={t('common.close')}
                  className="h-7 w-7"
                >
                  <X className="h-3.5 w-3.5" />
                </Button>
              </div>
            </Alert>
          </div>
        )}
      </div>
    </TooltipProvider>
  );
};

export default App;
