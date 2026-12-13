// SPDX-License-Identifier: GPL-3.0-only
// Copyright (C) 2026 PolySaver contributors

import React, { useEffect, useState } from 'react';
import { Film, FolderOpen, Music, Play, X } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import {
  Tooltip,
  TooltipContent,
  TooltipProvider,
  TooltipTrigger,
} from '@/components/ui/tooltip';
import type { DownloadHistoryEntryDto } from '../ipc/contracts';
import { defaultIpcClient } from '../ipc/client';

interface DownloadHistoryProps {
  entries: DownloadHistoryEntryDto[];
  onRemoveEntry: (id: string) => Promise<void>;
  /** Surfaces action failures to the app-level toast instead of console-only. */
  onError?: (message: string) => void;
}

export const DownloadHistory: React.FC<DownloadHistoryProps> = ({
  entries,
  onRemoveEntry,
  onError,
}) => {
  const { t } = useTranslation();

  if (entries.length === 0) {
    return null;
  }

  return (
    <TooltipProvider delayDuration={300}>
      <section className="mt-8 flex flex-col gap-4">
        <h2 className="text-lg font-bold tracking-tight text-foreground">
          {t('history.title')} ({entries.length})
        </h2>

        {entries.map((entry) => (
          <DownloadHistoryCard
            key={entry.id}
            entry={entry}
            onRemove={() => onRemoveEntry(entry.id)}
            onError={onError}
          />
        ))}
      </section>
    </TooltipProvider>
  );
};

const DownloadHistoryCard: React.FC<{
  entry: DownloadHistoryEntryDto;
  onRemove: () => void;
  onError?: (message: string) => void;
}> = ({ entry, onRemove, onError }) => {
  const { t } = useTranslation();
  const [thumbnail, setThumbnail] = useState<string | null>(null);

  // Local copy taken at download time; absent when the source exposed none.
  useEffect(() => {
    let active = true;
    defaultIpcClient
      .getHistoryThumbnail(entry.id)
      .then((url) => {
        if (active) setThumbnail(url);
      })
      .catch(() => {
        // Decoration only: keep the format icon.
      });
    return () => {
      active = false;
    };
  }, [entry.id]);

  const isVideo =
    entry.preset.format === 'mp4' || entry.preset.format === 'mov';

  const formatLabel = entry.preset.format.toUpperCase();
  const rawQuality = entry.preset.videoQuality ?? entry.preset.mp3Quality;
  const qualityLabel = rawQuality
    ? rawQuality === 'best'
      ? t('dialog.bestQuality')
      : rawQuality.startsWith('p')
        ? `${rawQuality.slice(1)}p`
        : `${rawQuality.slice(1)} kb/s`
    : '';

  const handleReveal = async () => {
    try {
      await defaultIpcClient.revealHistoryFile(entry.id);
    } catch (err) {
      console.error('Failed to reveal history file:', err);
      onError?.(t('errors.OUTPUT_FILE_NOT_FOUND'));
    }
  };

  const handleOpen = async () => {
    try {
      await defaultIpcClient.openHistoryFile(entry.id);
    } catch (err) {
      console.error('Failed to open history file:', err);
      onError?.(t('errors.OUTPUT_FILE_NOT_FOUND'));
    }
  };

  const handleOpenSourceUrl = async (e: React.MouseEvent) => {
    e.stopPropagation();
    try {
      await defaultIpcClient.openHistorySourceUrl(entry.id);
    } catch (err) {
      console.error('Failed to open history source URL:', err);
      onError?.(t('errors.SOURCE_URL_INVALID'));
    }
  };

  return (
    <Card className="relative rounded-2xl border border-border bg-card p-5 shadow-xs transition-all">
      <CardContent className="p-0">
        <div className="flex items-center justify-between gap-4">
          <div className="flex min-w-0 flex-1 items-center gap-3">
            {thumbnail ? (
              <img
                src={thumbnail}
                alt=""
                onError={() => setThumbnail(null)}
                className="h-9 w-16 shrink-0 rounded-md bg-muted object-cover"
              />
            ) : isVideo ? (
              <Film className="h-5 w-5 shrink-0 text-primary" data-testid="history-video-icon" />
            ) : (
              <Music className="h-5 w-5 shrink-0 text-muted-foreground" data-testid="history-audio-icon" />
            )}
            <div className="min-w-0 flex-1">
              <div className="truncate text-base font-semibold text-foreground">
                {entry.title || entry.sourceUrl}
              </div>
              <button
                type="button"
                onClick={handleOpenSourceUrl}
                className="block max-w-full cursor-pointer truncate text-left text-xs leading-snug text-muted-foreground hover:underline focus-visible:rounded-xs focus-visible:outline-2 focus-visible:outline-primary"
              >
                {entry.sourceUrl}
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

              <Tooltip>
                <TooltipTrigger asChild>
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon"
                    onClick={onRemove}
                    aria-label={t('history.removeFromHistoryAria')}
                    className="h-8 w-8 text-muted-foreground hover:text-destructive"
                  >
                    <X className="h-4 w-4" />
                  </Button>
                </TooltipTrigger>
                <TooltipContent>{t('history.removeFromHistory')}</TooltipContent>
              </Tooltip>
            </div>
          </div>
        </div>
      </CardContent>
    </Card>
  );
};
