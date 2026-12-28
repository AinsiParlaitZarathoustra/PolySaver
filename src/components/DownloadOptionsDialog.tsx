// SPDX-License-Identifier: GPL-3.0-only
// Copyright (C) 2026 PolySaver contributors

import React, { useState, useEffect, useMemo, useRef } from 'react';
import {
  Download,
  FolderOpen,
  Music,
  PlayCircle,
  Video,
  X,
} from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Label } from '@/components/ui/label';
import { RadioGroup, RadioGroupItem } from '@/components/ui/radio-group';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { Separator } from '@/components/ui/separator';
import { Skeleton } from '@/components/ui/skeleton';
import { ToggleGroup, ToggleGroupItem } from '@/components/ui/toggle-group';
import {
  Tooltip,
  TooltipContent,
  TooltipProvider,
  TooltipTrigger,
} from '@/components/ui/tooltip';
import { cn } from '@/lib/utils';
import { defaultIpcClient } from '../ipc/client';
import { estimateDownloadSize, formatBytes } from '../utils/sizeEstimate';
import type {
  DownloadPresetDto,
  Mp3Quality,
  OutputFormat,
  PlaylistEntry,
  ProbeResult,
  VideoQuality,
} from '../ipc/contracts';

interface DownloadOptionsDialogProps {
  open: boolean;
  onClose: () => void;
  probeResult: ProbeResult | null;
  isLoading: boolean;
  errorMessage?: string | null;
  defaultPreset: DownloadPresetDto;
  defaultDownloadDirectory?: string;
  defaultEmbedChapters?: boolean;
  onConfirmDownload: (
    preset: DownloadPresetDto,
    outputDirectory?: string,
    selectedUrls?: string[],
    subtitleLanguage?: string,
    embedChapters?: boolean,
  ) => Promise<void>;
  isSubmitting?: boolean;
}

const ALLOWED_THUMBNAIL_HOSTS = [
  'i.ytimg.com',
  'img.youtube.com',
  'i1.ytimg.com',
  'i2.ytimg.com',
  'i3.ytimg.com',
  'i4.ytimg.com',
];

function isSafeThumbnailUrl(urlStr?: string | null): boolean {
  if (!urlStr) return false;
  try {
    const parsed = new URL(urlStr);
    if (parsed.protocol !== 'https:') return false;
    return (
      ALLOWED_THUMBNAIL_HOSTS.includes(parsed.hostname) ||
      parsed.hostname.endsWith('.ytimg.com')
    );
  } catch {
    return false;
  }
}

function formatDuration(seconds?: number | null): string {
  if (seconds === undefined || seconds === null || seconds < 0) return '';
  const hrs = Math.floor(seconds / 3600);
  const mins = Math.floor((seconds % 3600) / 60);
  const secs = Math.floor(seconds % 60);

  if (hrs > 0) {
    return `${hrs}:${mins.toString().padStart(2, '0')}:${secs.toString().padStart(2, '0')}`;
  }
  return `${mins}:${secs.toString().padStart(2, '0')}`;
}

function getQualityMeta(
  quality: VideoQuality,
  bestLabel: string,
): { quality: VideoQuality; label: string; height: number } {
  switch (quality) {
    case 'best':
      return { quality: 'best', label: bestLabel, height: 9999 };
    case 'p2160':
      return { quality: 'p2160', label: '2160p · 4K', height: 2160 };
    case 'p1440':
      return { quality: 'p1440', label: '1440p · 2K', height: 1440 };
    case 'p1080':
      return { quality: 'p1080', label: '1080p · Full HD', height: 1080 };
    case 'p720':
      return { quality: 'p720', label: '720p · HD', height: 720 };
    case 'p480':
      return { quality: 'p480', label: '480p · SD', height: 480 };
    case 'p360':
      return { quality: 'p360', label: '360p', height: 360 };
    case 'p240':
      return { quality: 'p240', label: '240p', height: 240 };
    case 'p144':
      return { quality: 'p144', label: '144p', height: 144 };
  }
}

/**
 * Picks the offered quality closest to `wanted`, with the engine's rule: the
 * highest one not above it, else the lowest one above it (4K wanted, 1080p
 * max -> 1080p; 144p wanted, 240p min -> 240p). `best` takes the highest.
 */
export function closestAvailableQuality(
  wanted: VideoQuality,
  offered: { quality: VideoQuality; height: number }[],
): VideoQuality {
  if (offered.length === 0) return 'best';
  if (offered.some((q) => q.quality === wanted)) return wanted;
  const byHeight = [...offered].sort((a, b) => b.height - a.height);
  if (wanted === 'best') return byHeight[0].quality;
  const target = Number(wanted.slice(1));
  const notAbove = byHeight.find((q) => q.height <= target);
  return (notAbove ?? byHeight[byHeight.length - 1]).quality;
}

const PLAYLIST_QUALITY_ORDER: VideoQuality[] = [
  'best',
  'p2160',
  'p1440',
  'p1080',
  'p720',
  'p480',
  'p360',
  'p240',
  'p144',
];

export const DownloadOptionsDialog: React.FC<DownloadOptionsDialogProps> = ({
  open,
  onClose,
  probeResult,
  isLoading,
  errorMessage,
  defaultPreset,
  defaultDownloadDirectory = '',
  defaultEmbedChapters = false,
  onConfirmDownload,
  isSubmitting = false,
}) => {
  const { t, i18n } = useTranslation();
  const sizeLanguage = i18n.language === 'en' ? 'en' : 'fr';

  // Local preset & directory state
  const [category, setCategory] = useState<'video' | 'audio'>('video');
  const [videoFormat, setVideoFormat] = useState<OutputFormat>('mp4');
  const [videoQuality, setVideoQuality] = useState<VideoQuality>('best');
  const [audioFormat, setAudioFormat] = useState<OutputFormat>('mp3');
  const [mp3Quality, setMp3Quality] = useState<Mp3Quality>('k320');
  const [selectedDirectory, setSelectedDirectory] = useState<string>(defaultDownloadDirectory);
  const [imgError, setImgError] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);
  // URLs of the playlist entries the user checked. Empty in single mode.
  const [selectedUrls, setSelectedUrls] = useState<Set<string>>(() => new Set());
  // Single-video subtitle selection (disabled by default).
  const [subtitlesEnabled, setSubtitlesEnabled] = useState(false);
  const [subtitleLanguage, setSubtitleLanguage] = useState<string>('');
  // Chapter embedding follows the user's Settings default for each guided download.
  const [embedChapters, setEmbedChapters] = useState<boolean>(defaultEmbedChapters);

  // Safety net: if the dialog unmounts while an analysis is still running
  // (route/state change), make sure the process is aborted through onClose.
  const latestOnCloseRef = useRef(onClose);
  const latestIsLoadingRef = useRef(isLoading);
  useEffect(() => {
    latestOnCloseRef.current = onClose;
    latestIsLoadingRef.current = isLoading;
  }, [onClose, isLoading]);
  useEffect(
    () => () => {
      if (latestIsLoadingRef.current) {
        latestOnCloseRef.current();
      }
    },
    [],
  );

  // Derive dynamic video qualities based on probe result
  const videoQualities = useMemo(() => {
    if (probeResult?.kind === 'playlist') {
      return PLAYLIST_QUALITY_ORDER.map((q) => getQualityMeta(q, t('dialog.bestQuality')));
    }

    const list: { quality: VideoQuality; label: string; height: number }[] = [];

    if (probeResult?.availableVideoQualities && probeResult.availableVideoQualities.length > 0) {
      for (const q of probeResult.availableVideoQualities) {
        if (q !== 'best') {
          list.push(getQualityMeta(q, t('dialog.bestQuality')));
        }
      }
    } else if (probeResult?.formats) {
      const heights = new Set<number>();
      for (const f of probeResult.formats) {
        if (f.hasVideo && f.height && f.height > 0) {
          heights.add(f.height);
        }
      }
      const sortedHeights = Array.from(heights).sort((a, b) => b - a);
      for (const h of sortedHeights) {
        const qKey = `p${h}` as VideoQuality;
        if (
          ['p144', 'p240', 'p360', 'p480', 'p720', 'p1080', 'p1440', 'p2160'].includes(qKey)
        ) {
          list.push(getQualityMeta(qKey, t('dialog.bestQuality')));
        }
      }
    }

    if (list.length === 0) {
      list.push(getQualityMeta('best', t('dialog.bestQuality')));
    }
    return list;
  }, [probeResult, t]);

  const availableSubtitles = useMemo(
    () => (probeResult?.kind === 'playlist' ? [] : (probeResult?.availableSubtitles ?? [])),
    [probeResult],
  );

  // Initialize or reset when dialog opens or probeResult arrives
  useEffect(() => {
    if (open) {
      setImgError(false);
      setSubmitError(null);
      setSelectedDirectory(defaultDownloadDirectory);
      setSelectedUrls(new Set());
      setSubtitlesEnabled(false);
      setEmbedChapters(defaultEmbedChapters);
      if (availableSubtitles.length > 0) {
        const preferred =
          availableSubtitles.find((s) =>
            s.languageCode.toLowerCase().startsWith(sizeLanguage),
          ) ?? availableSubtitles[0];
        setSubtitleLanguage(preferred.languageCode);
      } else {
        setSubtitleLanguage('');
      }
      if (defaultPreset.format === 'mp3' || defaultPreset.format === 'flac') {
        setCategory('audio');
        setAudioFormat(defaultPreset.format);
        setMp3Quality(defaultPreset.mp3Quality ?? 'k320');
      } else {
        setCategory('video');
        setVideoFormat(defaultPreset.format);
        setVideoQuality(
          closestAvailableQuality(defaultPreset.videoQuality ?? 'best', videoQualities),
        );
      }
    }
  }, [
    open,
    defaultPreset,
    defaultDownloadDirectory,
    defaultEmbedChapters,
    videoQualities,
    probeResult,
    availableSubtitles,
    sizeLanguage,
  ]);

  const handlePickDirectory = async () => {
    try {
      const picked = await defaultIpcClient.pickDirectory(selectedDirectory);
      if (picked) {
        setSelectedDirectory(picked);
      }
    } catch {
      // Ignored: keep previous selection
    }
  };

  const handleConfirm = async () => {
    setSubmitError(null);
    let chosenPreset: DownloadPresetDto;

    if (category === 'video') {
      chosenPreset = {
        format: videoFormat,
        videoQuality,
      };
    } else {
      chosenPreset = {
        format: audioFormat,
        mp3Quality: audioFormat === 'mp3' ? mp3Quality : undefined,
      };
    }

    try {
      const chosenSubtitleLanguage =
        !isPlaylistMode && category === 'video' && subtitlesEnabled && subtitleLanguage
          ? subtitleLanguage
          : undefined;
      const canConfigureChapters =
        (isPlaylistMode && playlistEntries.length > 0) || Boolean(probeResult?.hasChapters);
      const chosenEmbedChapters = canConfigureChapters ? embedChapters : undefined;
      if (chosenEmbedChapters !== undefined) {
        await onConfirmDownload(
          chosenPreset,
          selectedDirectory,
          isPlaylistMode ? Array.from(selectedUrls) : undefined,
          chosenSubtitleLanguage,
          chosenEmbedChapters,
        );
      } else if (chosenSubtitleLanguage) {
        await onConfirmDownload(
          chosenPreset,
          selectedDirectory,
          undefined,
          chosenSubtitleLanguage,
        );
      } else {
        await onConfirmDownload(
          chosenPreset,
          selectedDirectory,
          isPlaylistMode ? Array.from(selectedUrls) : undefined,
        );
      }
    } catch (err) {
      setSubmitError(
        err instanceof Error ? err.message : t('errors.DOWNLOAD_PROCESS_FAILED'),
      );
    }
  };

  const toggleEntry = (entry: PlaylistEntry, checked: boolean) => {
    setSelectedUrls((previous) => {
      const next = new Set(previous);
      if (checked) {
        next.add(entry.url);
      } else {
        next.delete(entry.url);
      }
      return next;
    });
  };

  const selectAllEntries = () => {
    setSelectedUrls(
      new Set(playlistEntries.filter((entry) => entry.available).map((entry) => entry.url)),
    );
  };

  const getApproxSizeForQuality = (quality: VideoQuality): string | null => {
    if (isPlaylistMode) return null;
    if (!probeResult?.formats) return null;

    const targetHeight =
      quality === 'best'
        ? 'best'
        : (videoQualities.find((q) => q.quality === quality)?.height ?? 0);

    const estimate = estimateDownloadSize(
      probeResult.formats,
      targetHeight,
      probeResult.durationSeconds,
    );
    return formatBytes(estimate, sizeLanguage) || null;
  };

  const hasSafeThumbnail =
    !imgError && isSafeThumbnailUrl(probeResult?.thumbnailUrl);

  const isPlaylistMode = probeResult?.kind === 'playlist';
  const playlistEntries = probeResult?.entries ?? [];
  const selectedCount = selectedUrls.size;
  const confirmDisabled =
    isSubmitting ||
    isLoading ||
    !probeResult ||
    (isPlaylistMode && (selectedCount === 0 || playlistEntries.length === 0));

  return (
    <TooltipProvider delayDuration={300}>
      <Dialog
        open={open}
        onOpenChange={(nextOpen) => {
          if (!nextOpen && !isSubmitting) {
            onClose();
          }
        }}
      >
        <DialogContent
          showCloseButton={false}
          className="flex max-h-[90vh] w-full flex-col gap-0 overflow-hidden rounded-2xl p-0 sm:max-w-2xl"
          aria-describedby={undefined}
        >
          <DialogHeader className="flex flex-row items-center justify-between space-y-0 border-b border-border px-5 py-4 sm:px-6">
            <DialogTitle className="text-lg font-bold">{t('dialog.title')}</DialogTitle>
            <Button
              type="button"
              variant="ghost"
              size="icon"
              aria-label={t('common.close')}
              onClick={onClose}
              disabled={isSubmitting}
              className="h-8 w-8 text-muted-foreground"
            >
              <X className="h-4 w-4" />
            </Button>
          </DialogHeader>

          <div className="flex-1 overflow-y-auto px-5 py-5 sm:px-6">
            <div className="flex flex-col gap-6">
              {/* Top Section: Thumbnail & Metadata */}
              {isLoading ? (
                <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-5">
                  <Skeleton className="h-[180px] w-full sm:h-[158px] sm:w-[280px] shrink-0 rounded-xl" />
                  <div className="flex-1 space-y-2.5">
                    <Skeleton className="h-7 w-[90%]" />
                    <Skeleton className="h-5 w-[60%]" />
                    <Skeleton className="h-4 w-[40%]" />
                  </div>
                </div>
              ) : errorMessage ? (
                <Alert variant="destructive">
                  <AlertDescription>{errorMessage}</AlertDescription>
                </Alert>
              ) : probeResult ? (
                <div className="flex flex-col sm:flex-row items-stretch sm:items-start gap-5">
                  {/* Large 16:9 Thumbnail or Safe Fallback */}
                  <div className="relative flex h-[170px] w-full sm:h-[169px] sm:w-[300px] shrink-0 items-center justify-center overflow-hidden rounded-xl border border-border bg-muted">
                    {hasSafeThumbnail && probeResult.thumbnailUrl ? (
                      <img
                        src={probeResult.thumbnailUrl}
                        alt={probeResult.title}
                        onError={() => setImgError(true)}
                        className="h-full w-full object-cover"
                      />
                    ) : (
                      <PlayCircle className="h-14 w-14 text-muted-foreground/60" />
                    )}
                    {probeResult.durationSeconds !== undefined && (
                      <div className="absolute right-2 bottom-2 rounded bg-black/80 px-2 py-0.5 text-xs font-semibold text-white">
                        {formatDuration(probeResult.durationSeconds)}
                      </div>
                    )}
                  </div>

                  {/* Title & Channel Info */}
                  <div className="min-w-0 flex-1">
                    <h3 className="mb-1.5 line-clamp-3 text-base sm:text-lg font-bold leading-snug text-foreground">
                      {probeResult.title}
                    </h3>
                    {probeResult.uploader && (
                      <p className="text-sm font-medium text-muted-foreground">
                        {probeResult.uploader}
                      </p>
                    )}
                  </div>
                </div>
              ) : null}

              {/* Playlist entry selection: one checkbox per video */}
              {isPlaylistMode && !isLoading && !errorMessage && (
                <div>
                  <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <span className="text-sm font-bold text-foreground">
                        {t('dialog.playlistVideosTitle')}
                      </span>
                      <Badge variant="outline">
                        {t('dialog.playlistSelectedCount', {
                          selected: selectedCount,
                          total: playlistEntries.length,
                        })}
                      </Badge>
                    </div>
                    {playlistEntries.length > 0 && (
                      <div className="flex gap-1.5">
                        <Button
                          type="button"
                          variant="ghost"
                          size="sm"
                          onClick={selectAllEntries}
                          disabled={isSubmitting}
                        >
                          {t('dialog.playlistSelectAll')}
                        </Button>
                        <Button
                          type="button"
                          variant="ghost"
                          size="sm"
                          onClick={() => setSelectedUrls(new Set())}
                          disabled={isSubmitting}
                        >
                          {t('dialog.playlistSelectNone')}
                        </Button>
                      </div>
                    )}
                  </div>

                  {playlistEntries.length === 0 ? (
                    <Alert>
                      <AlertDescription>{t('dialog.playlistEmpty')}</AlertDescription>
                    </Alert>
                  ) : (
                    <div className="max-h-[260px] overflow-y-auto rounded-[10px] border border-border p-1">
                      {playlistEntries.map((entry) => {
                        const checkboxId = `playlist-entry-${entry.index}`;
                        return (
                          <label
                            key={`${entry.index}-${entry.url}`}
                            htmlFor={checkboxId}
                            className={cn(
                              'flex w-full cursor-pointer items-center gap-2.5 rounded-md px-2 py-1.5 hover:bg-muted/60',
                              !entry.available && 'cursor-not-allowed opacity-55',
                            )}
                          >
                            <Checkbox
                              id={checkboxId}
                              checked={selectedUrls.has(entry.url)}
                              disabled={!entry.available || isSubmitting}
                              onCheckedChange={(checked) => toggleEntry(entry, checked === true)}
                            />
                            <span className="shrink-0 text-xs text-muted-foreground">
                              {entry.index}.
                            </span>
                            <span className="min-w-0 flex-1 truncate text-sm text-foreground">
                              {entry.available
                                ? entry.title
                                : t('dialog.playlistUnavailableEntry')}
                            </span>
                            {entry.durationSeconds ? (
                              <span className="shrink-0 text-xs text-muted-foreground">
                                {formatDuration(entry.durationSeconds)}
                              </span>
                            ) : null}
                          </label>
                        );
                      })}
                    </div>
                  )}

                  {playlistEntries.length > 0 &&
                    (playlistEntries.length >=
                      (probeResult?.entriesLimit ?? Number.POSITIVE_INFINITY) ||
                      (probeResult?.playlistTotal ?? 0) > playlistEntries.length) && (
                      <p className="mt-1.5 text-xs text-muted-foreground">
                        {t('dialog.playlistTruncated', {
                          count: probeResult?.entriesLimit ?? playlistEntries.length,
                        })}
                      </p>
                    )}

                  {selectedCount === 0 && playlistEntries.length > 0 && (
                    <p className="mt-1.5 text-xs text-muted-foreground">
                      {t('dialog.playlistNoSelection')}
                    </p>
                  )}
                </div>
              )}

              <Separator />

              {/* Type Selector: Video vs Audio */}
              <div>
                <div className="mb-2 text-sm font-bold text-foreground">
                  {t('dialog.typeSelector')}
                </div>
                <ToggleGroup
                  type="single"
                  variant="outline"
                  value={category}
                  onValueChange={(value) => {
                    if (value === 'video' || value === 'audio') {
                      setCategory(value);
                    }
                  }}
                  className="grid w-full grid-cols-2"
                >
                  <ToggleGroupItem value="video" className="gap-2 py-2.5 font-semibold">
                    <Video className="h-4 w-4" />
                    {t('common.video')}
                  </ToggleGroupItem>
                  <ToggleGroupItem value="audio" className="gap-2 py-2.5 font-semibold">
                    <Music className="h-4 w-4" />
                    {t('common.audio')}
                  </ToggleGroupItem>
                </ToggleGroup>
              </div>

              {/* Contextual Format Selector */}
              <div>
                <div className="mb-2 text-sm font-bold text-foreground">
                  {t('dialog.formatSelector')}
                </div>
                {category === 'video' ? (
                  <ToggleGroup
                    type="single"
                    variant="outline"
                    value={videoFormat}
                    onValueChange={(value) => {
                      if (value === 'mp4' || value === 'mov') {
                        setVideoFormat(value);
                      }
                    }}
                    className="grid w-full grid-cols-2"
                  >
                    <ToggleGroupItem value="mp4" className="font-semibold">
                      MP4
                    </ToggleGroupItem>
                    <ToggleGroupItem value="mov" className="font-semibold">
                      MOV
                    </ToggleGroupItem>
                  </ToggleGroup>
                ) : (
                  <ToggleGroup
                    type="single"
                    variant="outline"
                    value={audioFormat}
                    onValueChange={(value) => {
                      if (value === 'mp3' || value === 'flac') {
                        setAudioFormat(value);
                      }
                    }}
                    className="grid w-full grid-cols-2"
                  >
                    <ToggleGroupItem value="mp3" className="font-semibold">
                      MP3
                    </ToggleGroupItem>
                    <ToggleGroupItem value="flac" className="font-semibold">
                      FLAC
                    </ToggleGroupItem>
                  </ToggleGroup>
                )}
              </div>

              {/* Quality Options Section */}
              <div>
                <div className="mb-3 text-sm font-bold text-foreground">
                  {t('dialog.qualitySelector')}
                </div>

                {category === 'video' ? (
                  <RadioGroup
                    value={videoQuality}
                    onValueChange={(val) => setVideoQuality(val as VideoQuality)}
                    className="flex flex-col gap-2"
                  >
                    {videoQualities.map((vq) => {
                      const sizeStr = getApproxSizeForQuality(vq.quality);
                      const isSelected = videoQuality === vq.quality;
                      const itemId = `video-quality-${vq.quality}`;
                      return (
                        <div
                          key={vq.quality}
                          onClick={() => setVideoQuality(vq.quality)}
                          className={cn(
                            'flex cursor-pointer items-center justify-between rounded-[10px] border px-4 py-2.5 transition-colors hover:bg-muted/60',
                            isSelected
                              ? 'border-primary bg-primary/5'
                              : 'border-border bg-transparent',
                          )}
                        >
                          <div className="flex flex-1 items-center gap-3">
                            <RadioGroupItem value={vq.quality} id={itemId} />
                            <Label
                              htmlFor={itemId}
                              className={cn(
                                'cursor-pointer text-sm',
                                isSelected ? 'font-bold' : 'font-medium',
                              )}
                            >
                              {vq.label}
                            </Label>
                          </div>
                          {sizeStr && (
                            <span className="text-xs font-semibold text-muted-foreground">
                              {sizeStr}
                            </span>
                          )}
                        </div>
                      );
                    })}
                  </RadioGroup>
                ) : audioFormat === 'mp3' ? (
                  <RadioGroup
                    value={mp3Quality}
                    onValueChange={(val) => setMp3Quality(val as Mp3Quality)}
                    className="flex flex-col gap-2"
                  >
                    {[
                      { quality: 'k320' as Mp3Quality, label: '320 kb/s' },
                      { quality: 'k256' as Mp3Quality, label: '256 kb/s' },
                      { quality: 'k192' as Mp3Quality, label: '192 kb/s' },
                      { quality: 'k128' as Mp3Quality, label: '128 kb/s' },
                    ].map((mq) => {
                      const isSelected = mp3Quality === mq.quality;
                      const itemId = `mp3-quality-${mq.quality}`;
                      return (
                        <div
                          key={mq.quality}
                          onClick={() => setMp3Quality(mq.quality)}
                          className={cn(
                            'flex cursor-pointer items-center justify-between rounded-[10px] border px-4 py-2.5 transition-colors hover:bg-muted/60',
                            isSelected
                              ? 'border-primary bg-primary/5'
                              : 'border-border bg-transparent',
                          )}
                        >
                          <div className="flex flex-1 items-center gap-3">
                            <RadioGroupItem value={mq.quality} id={itemId} />
                            <Label
                              htmlFor={itemId}
                              className={cn(
                                'cursor-pointer text-sm',
                                isSelected ? 'font-bold' : 'font-medium',
                              )}
                            >
                              {mq.label}
                            </Label>
                          </div>
                        </div>
                      );
                    })}
                  </RadioGroup>
                ) : (
                  <div className="rounded-[10px] border border-border bg-muted/50 p-4">
                    <p className="text-sm font-semibold text-foreground">
                      FLAC · {t('dialog.losslessQuality')}
                    </p>
                  </div>
                )}
              </div>

              <Separator />

              {/* Location Selector (Per-download output directory) */}
              <div className="flex items-center justify-between gap-4 rounded-[10px] border border-border bg-muted/30 p-3">
                <div className="flex min-w-0 flex-1 items-center gap-3">
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={handlePickDirectory}
                    disabled={isSubmitting}
                    aria-label={t('dialog.chooseLocationAria')}
                    className="shrink-0 whitespace-nowrap font-semibold"
                  >
                    <FolderOpen className="h-4 w-4" />
                    {t('dialog.chooseLocation')}
                  </Button>
                  <Tooltip>
                    <TooltipTrigger asChild>
                      <span className="truncate text-sm text-muted-foreground">
                        {selectedDirectory}
                      </span>
                    </TooltipTrigger>
                    <TooltipContent>{selectedDirectory}</TooltipContent>
                  </Tooltip>
                </div>
              </div>

              {/* Chapters option (follows Settings default when chapters are available) */}
              {!isLoading &&
                !errorMessage &&
                ((isPlaylistMode && playlistEntries.length > 0) || probeResult?.hasChapters) && (
                  <div className="flex items-center rounded-[10px] border border-border bg-muted/30 p-3">
                    <label
                      htmlFor="enable-chapters-checkbox"
                      className="flex cursor-pointer items-center gap-2.5"
                    >
                      <Checkbox
                        id="enable-chapters-checkbox"
                        checked={embedChapters}
                        disabled={isSubmitting}
                        onCheckedChange={(checked) => setEmbedChapters(checked === true)}
                      />
                      <span className="text-sm font-medium text-foreground">
                        {t('dialog.chaptersEnable')}
                      </span>
                    </label>
                  </div>
                )}

              {/* Subtitles option (single video only, when subtitles are available) */}
              {!isPlaylistMode &&
                !isLoading &&
                !errorMessage &&
                category === 'video' &&
                availableSubtitles.length > 0 && (
                  <div className="flex flex-wrap items-center justify-between gap-3 rounded-[10px] border border-border bg-muted/30 p-3">
                    <label
                      htmlFor="enable-subtitles-checkbox"
                      className="flex cursor-pointer items-center gap-2.5"
                    >
                      <Checkbox
                        id="enable-subtitles-checkbox"
                        checked={subtitlesEnabled}
                        disabled={isSubmitting}
                        onCheckedChange={(checked) => setSubtitlesEnabled(checked === true)}
                      />
                      <span className="text-sm font-medium text-foreground">
                        {t('dialog.subtitlesEnable')}
                      </span>
                    </label>

                    <Select
                      value={subtitleLanguage}
                      onValueChange={setSubtitleLanguage}
                      disabled={!subtitlesEnabled || isSubmitting}
                    >
                      <SelectTrigger
                        aria-label={t('dialog.subtitlesLanguage')}
                        className="w-[200px]"
                      >
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        {availableSubtitles.map((track) => (
                          <SelectItem key={track.languageCode} value={track.languageCode}>
                            {track.name}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>
                )}

              {submitError && (
                <Alert variant="destructive" className="relative pr-10">
                  <AlertDescription>{submitError}</AlertDescription>
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon"
                    onClick={() => setSubmitError(null)}
                    aria-label={t('common.close')}
                    className="absolute top-2 right-2 h-6 w-6"
                  >
                    <X className="h-3.5 w-3.5" />
                  </Button>
                </Alert>
              )}
            </div>
          </div>

          <DialogFooter className="border-t border-border px-5 py-4 sm:px-6">
            <Button
              type="button"
              variant="outline"
              onClick={onClose}
              disabled={isSubmitting}
              className="rounded-[10px] px-5"
            >
              {t('common.cancel')}
            </Button>
            <Button
              type="button"
              onClick={handleConfirm}
              disabled={confirmDisabled}
              className="rounded-[10px] px-6 font-bold"
            >
              <Download className="h-4 w-4" />
              {isPlaylistMode
                ? t('dialog.playlistConfirm', { count: selectedCount })
                : t('dialog.startDownload')}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </TooltipProvider>
  );
};
