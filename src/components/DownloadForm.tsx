// SPDX-License-Identifier: GPL-3.0-only
// Copyright (C) 2026 PolySaver contributors

import React, { useState, useEffect, useRef } from 'react';
import { Download, Link2, Loader2, X, Zap } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import {
  Tooltip,
  TooltipContent,
  TooltipProvider,
  TooltipTrigger,
} from '@/components/ui/tooltip';
import { defaultIpcClient } from '../ipc/client';

interface DownloadFormProps {
  onFastDownload: (url: string) => Promise<boolean>;
  onGuidedDownload: (url: string) => void;
  isProcessing?: boolean;
}

/** Delay before asking the engine, so typing does not trigger a request per key. */
const DETECT_DEBOUNCE_MS = 500;

/**
 * Fast URL-shape guess, used only as instant feedback while the engine answer is
 * pending (and as a fallback if the engine cannot be reached).
 *
 * The authoritative answer comes from the engine through `detectPlaylist`: only
 * yt-dlp knows what an URL really resolves to.
 *
 * A listing is a `/playlist`, `/channel`, `/c/`, `/user/` or `/@handle` path, or a
 * bare `list=` parameter, which is a YouTube convention (elsewhere `list` is an
 * ordinary query parameter such as pagination). `watch?v=X&list=Y` is a single
 * video, because the backend strips the share parameter.
 */
export const isPlaylistLikeUrl = (raw: string): boolean => {
  const trimmed = raw.trim();
  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    return false;
  }

  const path = parsed.pathname.toLowerCase();
  if (path.startsWith('/@')) {
    // A post under a handle (`/@user/video/<id>` on TikTok) is a single item;
    // the handle itself and its sub-pages are listings. Mirrors the Rust rule.
    const [, kind, id] = path.slice(2).split('/');
    return !((kind === 'video' || kind === 'photo') && Boolean(id));
  }
  if (
    path.startsWith('/playlist') ||
    path.startsWith('/channel') ||
    path.startsWith('/c/') ||
    path.startsWith('/user/')
  ) {
    return true;
  }

  const host = parsed.hostname.toLowerCase();
  const isYouTube =
    host === 'youtube.com' ||
    host.endsWith('.youtube.com') ||
    host === 'youtu.be' ||
    host === 'youtube-nocookie.com' ||
    host.endsWith('.youtube-nocookie.com');
  if (!isYouTube) {
    return false;
  }

  const hasList = parsed.searchParams.has('list');
  const hasVideoId = parsed.searchParams.has('v');
  return hasList && !hasVideoId;
};

export const DownloadForm: React.FC<DownloadFormProps> = ({
  onFastDownload,
  onGuidedDownload,
  isProcessing = false,
}) => {
  const { t } = useTranslation();
  const [url, setUrl] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [isFastDownloading, setIsFastDownloading] = useState(false);
  // Instant shape guess; replaced by the engine answer as soon as it lands.
  const [isPlaylistUrl, setIsPlaylistUrl] = useState(false);
  // Generation counter: only the newest detection may write state.
  const detectGenerationRef = useRef(0);

  useEffect(() => {
    const trimmed = url.trim();
    if (!trimmed.startsWith('http://') && !trimmed.startsWith('https://')) {
      setIsPlaylistUrl(false);
      return undefined;
    }

    detectGenerationRef.current += 1;
    const generation = detectGenerationRef.current;

    // Instant feedback from the URL shape while the engine is asked.
    setIsPlaylistUrl(isPlaylistLikeUrl(trimmed));
    // Only cancel on cleanup when a request was actually sent: before the
    // debounce fires there is nothing running to stop.
    let requestSent = false;

    const timer = setTimeout(() => {
      requestSent = true;
      void (async () => {
        try {
          const detection = await defaultIpcClient.detectPlaylist(trimmed);
          if (detectGenerationRef.current !== generation) return;
          setIsPlaylistUrl(detection.isPlaylist);
        } catch {
          // Engine unreachable or URL not resolvable: keep the shape-based guess
          // rather than showing a stale answer for another URL.
        }
      })();
    }, DETECT_DEBOUNCE_MS);

    return () => {
      clearTimeout(timer);
      if (requestSent) {
        void defaultIpcClient.cancelPlaylistDetection().catch(() => {
          // Nothing left to cancel, or the bridge is unavailable (tests).
        });
      }
    };
  }, [url]);

  const playlistMode = isPlaylistUrl;

  const validateUrl = (raw: string): string | null => {
    const trimmed = raw.trim();
    if (!trimmed) {
      setError(t('form.emptyUrlError'));
      return null;
    }

    if (!trimmed.startsWith('http://') && !trimmed.startsWith('https://')) {
      setError(t('form.invalidUrlError'));
      return null;
    }

    setError(null);
    return trimmed;
  };

  const handleFastDownload = async () => {
    const validUrl = validateUrl(url);
    if (!validUrl || isProcessing || isFastDownloading) return;

    setIsFastDownloading(true);
    try {
      const success = await onFastDownload(validUrl);
      if (success) {
        setUrl('');
      }
    } catch (err) {
      setError(
        err instanceof Error ? err.message : t('errors.DOWNLOAD_PROCESS_FAILED'),
      );
    } finally {
      setIsFastDownloading(false);
    }
  };

  const handleGuidedDownload = () => {
    const validUrl = validateUrl(url);
    if (!validUrl || isProcessing || isFastDownloading) return;

    onGuidedDownload(validUrl);
  };

  const isDisabled = isProcessing || isFastDownloading;

  return (
    <TooltipProvider delayDuration={300}>
      <Card className="rounded-2xl border border-border bg-gradient-to-br from-card to-background/80 p-4 sm:p-6 shadow-md">
        <CardContent className="p-0">
          <div className="flex flex-col gap-5">
            {/* Streamlined URL Input */}
            <div className="relative flex items-center">
              <Link2 className="pointer-events-none absolute left-3.5 h-4 w-4 text-muted-foreground" />
              <Input
                type="text"
                placeholder={t('form.urlPlaceholder')}
                value={url}
                onChange={(e) => {
                  setUrl(e.target.value);
                  if (error) setError(null);
                }}
                disabled={isDisabled}
                className="h-12 rounded-xl bg-background/80 pl-10 text-base dark:bg-black/20"
              />
            </div>

            {/* Action Buttons: Fast (Green) & Guided (Blue) */}
            <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-end gap-3 sm:gap-4">
              {playlistMode && (
                <Badge
                  variant="outline"
                  className="self-start sm:self-center border-primary/50 text-primary font-semibold"
                >
                  {t('form.playlistModeBadge')}
                </Badge>
              )}

              {/* Fast Download (Green with Zap) */}
              <Tooltip>
                <TooltipTrigger asChild>
                  <span className="inline-flex w-full sm:w-auto">
                    <Button
                      type="button"
                      size="lg"
                      onClick={handleFastDownload}
                      disabled={isDisabled || !url.trim() || playlistMode}
                      className="w-full sm:w-auto h-11 rounded-[10px] bg-emerald-600 px-6 text-[0.95rem] font-bold text-white hover:bg-emerald-700 dark:bg-emerald-600 dark:hover:bg-emerald-500"
                    >
                      {isFastDownloading ? (
                        <Loader2 className="h-4 w-4 animate-spin" />
                      ) : (
                        <Zap className="h-4 w-4" />
                      )}
                      {t('form.quickDownloadButton')}
                    </Button>
                  </span>
                </TooltipTrigger>
                <TooltipContent>
                  {playlistMode ? t('form.playlistFastUnavailable') : t('form.quickDownloadTooltip')}
                </TooltipContent>
              </Tooltip>

              {/* Guided Download (Blue with Download) */}
              <Tooltip>
                <TooltipTrigger asChild>
                  <span className="inline-flex w-full sm:w-auto">
                    <Button
                      type="button"
                      size="lg"
                      onClick={handleGuidedDownload}
                      disabled={isDisabled || !url.trim()}
                      className="w-full sm:w-auto h-11 rounded-[10px] px-6 text-[0.95rem] font-bold"
                    >
                      {isProcessing && !isFastDownloading ? (
                        <Loader2 className="h-4 w-4 animate-spin" />
                      ) : (
                        <Download className="h-4 w-4" />
                      )}
                      {t('form.downloadButton')}
                    </Button>
                  </span>
                </TooltipTrigger>
                <TooltipContent>{t('form.downloadTooltip')}</TooltipContent>
              </Tooltip>
            </div>

            {error && (
              <Alert variant="destructive" className="relative pr-10">
                <AlertDescription>{error}</AlertDescription>
                <Button
                  type="button"
                  variant="ghost"
                  size="icon"
                  onClick={() => setError(null)}
                  aria-label={t('common.close')}
                  className="absolute top-2 right-2 h-6 w-6"
                >
                  <X className="h-3.5 w-3.5" />
                </Button>
              </Alert>
            )}
          </div>
        </CardContent>
      </Card>
    </TooltipProvider>
  );
};
