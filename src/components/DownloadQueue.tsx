// SPDX-License-Identifier: GPL-3.0-only
// Copyright (C) 2026 PolySaver contributors

import React, { useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  ChevronUp,
  Film,
  FolderOpen,
  Hourglass,
  Info,
  ListVideo,
  Music,
  Play,
  RefreshCw,
  X,
} from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { Alert } from '@/components/ui/alert';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { Collapsible, CollapsibleContent } from '@/components/ui/collapsible';
import { Progress } from '@/components/ui/progress';
import {
  Tooltip,
  TooltipContent,
  TooltipProvider,
  TooltipTrigger,
} from '@/components/ui/tooltip';
import { cn } from '@/lib/utils';
import type { DownloadErrorCode, DownloadJobDto, DownloadStatus, Language } from '../ipc/contracts';
import { MAX_RETRY_ATTEMPTS } from '../ipc/contracts';
import { defaultIpcClient } from '../ipc/client';
import { EmptyQueue } from './EmptyQueue';
import { formatTransferRate } from '../utils/formatTransferRate';

interface DownloadQueueProps {
  jobs: DownloadJobDto[];
  onDismissJob?: (id: string) => Promise<void>;
  onCancelJob?: (id: string) => Promise<void>;
  onRetryJob?: (id: string) => void;
  onUpdateEngine?: () => void;
  isUpdatingEngine?: boolean;
  hideEmptyQueue?: boolean;
  /** Surfaces action failures to the app-level toast instead of console-only. */
  onError?: (message: string) => void;
}

export const DownloadQueue: React.FC<DownloadQueueProps> = ({
  jobs,
  onDismissJob,
  onCancelJob,
  onRetryJob,
  onUpdateEngine,
  isUpdatingEngine = false,
  hideEmptyQueue = false,
  onError,
}) => {
  const { t } = useTranslation();

  if (jobs.length === 0) {
    return hideEmptyQueue ? null : <EmptyQueue />;
  }

  return (
    <TooltipProvider delayDuration={300}>
      <section className="mt-6 flex flex-col gap-4">
        <h2 className="text-lg font-bold tracking-tight text-foreground">
          {t('queue.title')} ({jobs.length})
        </h2>

        {groupQueueItems(jobs).map((item) =>
          item.kind === 'playlist' ? (
            <PlaylistGroupCard
              key={`playlist-${item.id}`}
              title={item.title}
              jobs={item.jobs}
              onDismissJob={onDismissJob}
              onCancelJob={onCancelJob}
              onRetryJob={onRetryJob}
              onUpdateEngine={onUpdateEngine}
              isUpdatingEngine={isUpdatingEngine}
              onError={onError}
            />
          ) : (
            <DownloadJobCard
              key={item.job.id}
              job={item.job}
              onDismiss={onDismissJob ? () => onDismissJob(item.job.id) : undefined}
              onCancel={onCancelJob ? () => onCancelJob(item.job.id) : undefined}
              onRetry={onRetryJob ? () => onRetryJob(item.job.id) : undefined}
              onUpdateEngine={onUpdateEngine}
              isUpdatingEngine={isUpdatingEngine}
              onError={onError}
            />
          ),
        )}
      </section>
    </TooltipProvider>
  );
};

type QueueItem =
  | { kind: 'job'; job: DownloadJobDto }
  | { kind: 'playlist'; id: string; title: string; jobs: DownloadJobDto[] };

/**
 * Folds the videos of one playlist submission into a single queue item, placed
 * where its first video appears, with its videos in playlist order.
 */
export function groupQueueItems(jobs: DownloadJobDto[]): QueueItem[] {
  const items: QueueItem[] = [];
  const groups = new Map<string, { kind: 'playlist'; id: string; title: string; jobs: DownloadJobDto[] }>();
  for (const job of jobs) {
    const playlist = job.playlist;
    if (!playlist) {
      items.push({ kind: 'job', job });
      continue;
    }
    let group = groups.get(playlist.id);
    if (!group) {
      group = { kind: 'playlist', id: playlist.id, title: playlist.title, jobs: [] };
      groups.set(playlist.id, group);
      items.push(group);
    }
    group.jobs.push(job);
  }
  for (const group of groups.values()) {
    group.jobs.sort((a, b) => (a.playlist?.position ?? 0) - (b.playlist?.position ?? 0));
  }
  return items;
}

const TERMINAL_STATUSES: DownloadStatus[] = ['completed', 'failed', 'canceled'];

/**
 * One playlist download: a header with overall progress and bulk actions, and
 * the videos themselves (each with its own progress bar) behind the arrow.
 */
const PlaylistGroupCard: React.FC<{
  title: string;
  jobs: DownloadJobDto[];
  onDismissJob?: (id: string) => Promise<void>;
  onCancelJob?: (id: string) => Promise<void>;
  onRetryJob?: (id: string) => void;
  onUpdateEngine?: () => void;
  isUpdatingEngine?: boolean;
  onError?: (message: string) => void;
}> = ({
  title,
  jobs,
  onDismissJob,
  onCancelJob,
  onRetryJob,
  onUpdateEngine,
  isUpdatingEngine = false,
  onError,
}) => {
  const { t } = useTranslation();
  const [expanded, setExpanded] = useState(false);

  const completed = jobs.filter((j) => j.status === 'completed');
  const failed = jobs.filter((j) => j.status === 'failed');
  const active = jobs.filter((j) => !TERMINAL_STATUSES.includes(j.status));
  const allDone = active.length === 0;
  // Finished videos count as 100 %, so the bar ends full even with failures.
  const overallPercent = Math.round(
    jobs.reduce(
      (sum, j) =>
        sum + (TERMINAL_STATUSES.includes(j.status) ? 100 : (j.progressPercent ?? 0)),
      0,
    ) / jobs.length,
  );

  const toggleLabel = expanded ? t('queue.playlist.collapseAria') : t('queue.playlist.expandAria');

  return (
    <Card
      className={cn(
        'rounded-2xl border bg-card p-5 shadow-xs transition-colors',
        allDone && failed.length > 0
          ? 'border-destructive'
          : allDone
            ? 'border-emerald-500'
            : 'border-border',
      )}
    >
      <CardContent className="p-0">
        <div className="flex flex-col gap-3">
          <div className="flex items-center gap-3">
            <Tooltip>
              <TooltipTrigger asChild>
                <Button
                  type="button"
                  variant="ghost"
                  size="icon"
                  onClick={() => setExpanded((open) => !open)}
                  aria-label={toggleLabel}
                  aria-expanded={expanded}
                  className="h-8 w-8 shrink-0"
                >
                  {expanded ? (
                    <ChevronDown className="h-4 w-4" />
                  ) : (
                    <ChevronRight className="h-4 w-4" />
                  )}
                </Button>
              </TooltipTrigger>
              <TooltipContent>{toggleLabel}</TooltipContent>
            </Tooltip>

            <ListVideo className="h-5 w-5 shrink-0 text-primary" />

            <div className="min-w-0 flex-1">
              <div className="truncate text-base font-semibold text-foreground">{title}</div>
              <div className="text-sm text-muted-foreground">
                {allDone
                  ? t('queue.playlist.summary', {
                      completed: completed.length,
                      failed: failed.length,
                    })
                  : [
                      t('queue.playlist.progress', { done: completed.length, total: jobs.length }),
                      failed.length > 0
                        ? t('queue.playlist.failedCount', { count: failed.length })
                        : null,
                    ]
                      .filter(Boolean)
                      .join(' · ')}
              </div>
            </div>

            <Badge
              variant="outline"
              className="shrink-0 border-primary/50 font-semibold text-primary"
            >
              {t('queue.playlist.label')}
            </Badge>

            {failed.length > 0 && onRetryJob && (
              <Button
                type="button"
                variant="ghost"
                size="sm"
                onClick={() => failed.forEach((j) => onRetryJob(j.id))}
                className="shrink-0 text-primary hover:text-primary"
              >
                <RefreshCw className="h-3.5 w-3.5" />
                {t('queue.playlist.retryFailed', { count: failed.length })}
              </Button>
            )}
            {active.length > 0 && onCancelJob && (
              <Button
                type="button"
                variant="ghost"
                size="sm"
                onClick={() => active.forEach((j) => void onCancelJob(j.id))}
                className="shrink-0"
              >
                {t('queue.playlist.cancelAll')}
              </Button>
            )}
            {allDone && onDismissJob && (
              <Tooltip>
                <TooltipTrigger asChild>
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon"
                    onClick={() => jobs.forEach((j) => void onDismissJob(j.id))}
                    aria-label={t('queue.playlist.dismiss')}
                    className="h-8 w-8 shrink-0 text-muted-foreground hover:text-destructive"
                  >
                    <X className="h-4 w-4" />
                  </Button>
                </TooltipTrigger>
                <TooltipContent>{t('queue.playlist.dismiss')}</TooltipContent>
              </Tooltip>
            )}
          </div>

          {!allDone && (
            <Progress
              value={overallPercent}
              aria-label={t('queue.playlist.progress', {
                done: completed.length,
                total: jobs.length,
              })}
              className="h-1.5"
            />
          )}

          <Collapsible open={expanded}>
            <CollapsibleContent>
              <div className="flex flex-col gap-3 pt-1">
                {jobs.map((job) => (
                  <DownloadJobCard
                    key={job.id}
                    job={job}
                    onDismiss={onDismissJob ? () => onDismissJob(job.id) : undefined}
                    onCancel={onCancelJob ? () => onCancelJob(job.id) : undefined}
                    onRetry={onRetryJob ? () => onRetryJob(job.id) : undefined}
                    onUpdateEngine={onUpdateEngine}
                    isUpdatingEngine={isUpdatingEngine}
                    onError={onError}
                  />
                ))}
              </div>
            </CollapsibleContent>
          </Collapsible>
        </div>
      </CardContent>
    </Card>
  );
};

const DownloadJobCard: React.FC<{
  job: DownloadJobDto;
  onDismiss?: () => void;
  onCancel?: () => void;
  onRetry?: () => void;
  onUpdateEngine?: () => void;
  isUpdatingEngine?: boolean;
  onError?: (message: string) => void;
}> = ({
  job,
  onDismiss,
  onCancel,
  onRetry,
  onUpdateEngine,
  isUpdatingEngine = false,
  onError,
}) => {
  const { t, i18n } = useTranslation();
  const currentLang = (i18n.language === 'en' ? 'en' : 'fr') as Language;
  const [detailsOpen, setDetailsOpen] = useState(false);

  const isVideo =
    job.preset.format === 'mp4' || job.preset.format === 'mov';

  const formatLabel = job.preset.format.toUpperCase();
  const rawQuality = job.preset.videoQuality ?? job.preset.mp3Quality;
  const qualityLabel = rawQuality
    ? rawQuality === 'best'
      ? t('dialog.bestQuality')
      : rawQuality.startsWith('p')
        ? `${rawQuality.slice(1)}p`
        : `${rawQuality.slice(1)} kb/s`
    : '';

  const isCompleted = job.status === 'completed';
  const isFailed = job.status === 'failed';
  const isDownloading = job.status === 'downloading';
  const isCancellable =
    job.status === 'queued' ||
    job.status === 'preparing' ||
    job.status === 'probing' ||
    job.status === 'downloading' ||
    job.status === 'converting' ||
    job.status === 'finalizing';
  const isTerminal =
    job.status === 'completed' ||
    job.status === 'failed' ||
    job.status === 'canceled';
  const isIndeterminateProgress =
    job.status === 'preparing' ||
    job.status === 'probing' ||
    job.status === 'converting' ||
    job.status === 'finalizing';

  const displaySpeed = isDownloading
    ? formatTransferRate(job.speedBytesPerSecond, currentLang)
    : null;

  const errorCode = job.errorDetails?.code as DownloadErrorCode | undefined;

  const errorMessage =
    errorCode && t(`errors.${errorCode}`) !== `errors.${errorCode}`
      ? t(`errors.${errorCode}`)
      : job.errorDetails?.message || job.errorMessage || t('errors.UNKNOWN_ERROR');

  const handleReveal = async () => {
    try {
      await defaultIpcClient.revealDownloadedFile(job.id);
    } catch (err) {
      console.error('Failed to reveal file:', err);
      onError?.(t('errors.OUTPUT_FILE_NOT_FOUND'));
    }
  };

  const handleOpen = async () => {
    try {
      await defaultIpcClient.openDownloadedFile(job.id);
    } catch (err) {
      console.error('Failed to open file:', err);
      onError?.(t('errors.OUTPUT_FILE_NOT_FOUND'));
    }
  };

  const handleOpenSourceUrl = async (e: React.MouseEvent) => {
    e.stopPropagation();
    try {
      await defaultIpcClient.openDownloadSourceUrl(job.id);
    } catch (err) {
      console.error('Failed to open download source URL:', err);
      onError?.(t('errors.SOURCE_URL_INVALID'));
    }
  };

  return (
    <Card
      className={cn(
        'relative rounded-2xl border bg-card p-5 shadow-xs transition-all',
        isFailed
          ? 'border-destructive'
          : isCompleted
            ? 'border-emerald-500'
            : 'border-border',
      )}
    >
      <CardContent className="p-0">
        <div className="flex flex-col gap-3">
          {/* Top Row: Icon + Title/URL + Format Badge + Status / Actions */}
          <div className="flex items-center justify-between gap-4">
            <div className="flex min-w-0 flex-1 items-center gap-3">
              {isVideo ? (
                <Film className="h-5 w-5 shrink-0 text-primary" />
              ) : (
                <Music className="h-5 w-5 shrink-0 text-muted-foreground" />
              )}
              <div className="min-w-0 flex-1">
                <div className="truncate text-base font-semibold text-foreground">
                  {job.title || job.url}
                </div>
                <button
                  type="button"
                  onClick={handleOpenSourceUrl}
                  className="block max-w-full cursor-pointer truncate text-left text-xs leading-snug text-muted-foreground hover:underline focus-visible:rounded-xs focus-visible:outline-2 focus-visible:outline-primary"
                >
                  {job.url}
                </button>
              </div>
            </div>

            <div className="flex shrink-0 items-center gap-2">
              <Badge
                variant="outline"
                className="border-primary/50 font-semibold text-primary"
              >
                {`${formatLabel}${qualityLabel ? ` • ${qualityLabel}` : ''}`}
              </Badge>

              {/* Automatic retry counter (transient failures) */}
              {!isTerminal && (job.retryCount ?? 0) > 0 && (
                <Badge
                  variant="outline"
                  className="border-amber-500/60 text-xs text-amber-600 dark:text-amber-400"
                >
                  {t('queue.retryAttempt', {
                    current: job.retryCount,
                    max: MAX_RETRY_ATTEMPTS,
                  })}
                </Badge>
              )}

              <StatusChip status={job.status} />

              {/* Completed Action Buttons */}
              {isCompleted && (
                <div className="ml-1 flex items-center gap-1">
                  <Tooltip>
                    <TooltipTrigger asChild>
                      <Button
                        type="button"
                        variant="outline"
                        size="icon"
                        onClick={handleReveal}
                        aria-label={t('queue.actions.showInFolderAria')}
                        className="h-8 w-8"
                      >
                        <FolderOpen className="h-4 w-4" />
                      </Button>
                    </TooltipTrigger>
                    <TooltipContent>{t('queue.actions.showInFolder')}</TooltipContent>
                  </Tooltip>

                  <Tooltip>
                    <TooltipTrigger asChild>
                      <Button
                        type="button"
                        variant="outline"
                        size="icon"
                        onClick={handleOpen}
                        aria-label={t('queue.actions.openFileAria')}
                        className="h-8 w-8 border-primary text-primary hover:bg-primary hover:text-primary-foreground"
                      >
                        <Play className="h-4 w-4" />
                      </Button>
                    </TooltipTrigger>
                    <TooltipContent>{t('queue.actions.openFile')}</TooltipContent>
                  </Tooltip>
                </div>
              )}

              {/* Retry Action Button (failed jobs only) */}
              {isFailed && onRetry && (
                <Tooltip>
                  <TooltipTrigger asChild>
                    <Button
                      type="button"
                      variant="outline"
                      size="icon"
                      onClick={onRetry}
                      aria-label={t('queue.actions.retryAria')}
                      className="h-8 w-8 border-primary text-primary hover:bg-primary/10"
                    >
                      <RefreshCw className="h-4 w-4" />
                    </Button>
                  </TooltipTrigger>
                  <TooltipContent>{t('queue.actions.retryAria')}</TooltipContent>
                </Tooltip>
              )}

              {/* Cancel Action Button (for active / queued jobs) */}
              {isCancellable && onCancel && (
                <Tooltip>
                  <TooltipTrigger asChild>
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon"
                      onClick={onCancel}
                      aria-label={t('queue.actions.cancelAria')}
                      className="h-8 w-8 text-muted-foreground hover:text-destructive"
                    >
                      <X className="h-4 w-4" />
                    </Button>
                  </TooltipTrigger>
                  <TooltipContent>{t('queue.actions.cancelAria')}</TooltipContent>
                </Tooltip>
              )}

              {/* Dismiss Action Button (for terminal jobs) */}
              {isTerminal && onDismiss && (
                <Tooltip>
                  <TooltipTrigger asChild>
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon"
                      onClick={onDismiss}
                      aria-label={t('queue.actions.dismissAria')}
                      className="h-8 w-8 text-muted-foreground hover:text-destructive"
                    >
                      <X className="h-4 w-4" />
                    </Button>
                  </TooltipTrigger>
                  <TooltipContent>{t('queue.actions.dismissAria')}</TooltipContent>
                </Tooltip>
              )}
            </div>
          </div>

          {/* Progress Bar (Determinate for Downloading, Indeterminate for Preparing/Converting) */}
          {(isDownloading || isIndeterminateProgress) && (
            <div className="mt-1 w-full">
              <Progress
                value={isDownloading ? (job.progressPercent ?? 0) : undefined}
                indeterminate={isIndeterminateProgress}
                className="h-1.5"
              />
            </div>
          )}

          {/* Downloading Stats: Percentage on left, Speed on right */}
          {isDownloading && (
            <div className="mt-1 flex items-center justify-between text-sm text-muted-foreground">
              <span className="font-semibold text-foreground">
                {job.progressPercent ?? 0}
                {currentLang === 'fr' ? ' %' : '%'}
              </span>

              {displaySpeed && <span className="font-medium">{displaySpeed}</span>}
            </div>
          )}

          {/* Error Alert if Failed */}
          {isFailed && (
            <Alert variant="destructive" role="alert" className="mt-2">
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div className="flex-1 space-y-1">
                  <p className="text-sm font-medium">{errorMessage}</p>

                  {/* Consultable technical details: component, exit code, stderr tail */}
                  {job.errorDetails &&
                    (job.errorDetails.component ||
                      job.errorDetails.exitCode !== undefined ||
                      job.errorDetails.stderrTail) && (
                      <div className="pt-1">
                        <Button
                          type="button"
                          variant="ghost"
                          size="sm"
                          onClick={() => setDetailsOpen((v) => !v)}
                          className="h-auto p-0 text-xs text-destructive hover:bg-transparent hover:underline"
                        >
                          {detailsOpen ? (
                            <ChevronUp className="h-3.5 w-3.5" />
                          ) : (
                            <ChevronDown className="h-3.5 w-3.5" />
                          )}
                          {t('queue.errorDetails')}
                        </Button>
                        <Collapsible open={detailsOpen}>
                          <CollapsibleContent>
                            <div className="mt-1.5 space-y-0.5 pl-1 text-xs text-muted-foreground">
                              {job.errorDetails.component && (
                                <div>
                                  {t('queue.errorDetailsComponent')}: {job.errorDetails.component}
                                </div>
                              )}
                              {job.errorDetails.exitCode !== undefined && (
                                <div>
                                  {t('queue.errorDetailsExitCode')}: {job.errorDetails.exitCode}
                                </div>
                              )}
                              {job.errorDetails.stderrTail && (
                                <pre className="mt-1 max-h-40 overflow-y-auto whitespace-pre-wrap break-words rounded-md bg-muted p-2 font-mono text-[0.72rem] text-foreground">
                                  {job.errorDetails.stderrTail}
                                </pre>
                              )}
                            </div>
                          </CollapsibleContent>
                        </Collapsible>
                      </div>
                    )}

                  {errorCode === 'YTDLP_UPDATE_REQUIRED' && onUpdateEngine && (
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      onClick={onUpdateEngine}
                      disabled={isUpdatingEngine}
                      className="mt-2 border-destructive text-destructive hover:bg-destructive/10"
                    >
                      <RefreshCw className="h-3.5 w-3.5" />
                      {isUpdatingEngine ? t('engine.updating') : t('engine.updateButton')}
                    </Button>
                  )}
                </div>

                {errorCode && (
                  <Tooltip>
                    <TooltipTrigger asChild>
                      <Badge
                        variant="outline"
                        className="shrink-0 gap-1 border-destructive/60 text-[0.72rem] text-destructive"
                      >
                        <Info className="h-3 w-3" />
                        {errorCode}
                      </Badge>
                    </TooltipTrigger>
                    <TooltipContent>{`Code: ${errorCode}`}</TooltipContent>
                  </Tooltip>
                )}
              </div>
            </Alert>
          )}
        </div>
      </CardContent>
    </Card>
  );
};

const StatusChip: React.FC<{ status: DownloadStatus }> = ({ status }) => {
  const { t } = useTranslation();

  switch (status) {
    case 'queued':
      return (
        <Badge variant="secondary" className="gap-1">
          <Hourglass className="h-3 w-3" />
          {t('queue.status.queued')}
        </Badge>
      );
    case 'preparing':
      return (
        <Badge className="bg-sky-600 text-white hover:bg-sky-600">
          {t('queue.status.preparing')}
        </Badge>
      );
    case 'probing':
      return (
        <Badge className="bg-sky-600 text-white hover:bg-sky-600">
          {t('queue.status.probing')}
        </Badge>
      );
    case 'downloading':
      return <Badge>{t('queue.status.downloading')}</Badge>;
    case 'converting':
      return <Badge variant="secondary">{t('queue.status.converting')}</Badge>;
    case 'finalizing':
      return (
        <Badge className="bg-sky-600 text-white hover:bg-sky-600">
          {t('queue.status.finalizing')}
        </Badge>
      );
    case 'completed':
      return (
        <Badge className="gap-1 bg-emerald-600 text-white hover:bg-emerald-600">
          <CheckCircle2 className="h-3 w-3" />
          {t('queue.status.completed')}
        </Badge>
      );
    case 'failed':
      return (
        <Badge variant="destructive" className="gap-1">
          <AlertCircle className="h-3 w-3" />
          {t('queue.status.failed')}
        </Badge>
      );
    case 'canceled':
      return <Badge variant="secondary">{t('queue.status.canceled')}</Badge>;
    default:
      return <Badge variant="secondary">{status}</Badge>;
  }
};
