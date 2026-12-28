// SPDX-License-Identifier: GPL-3.0-only
// Copyright (C) 2026 PolySaver contributors

import React, { useState, useEffect, useRef } from 'react';
import {
  AlertCircle,
  ArrowUpCircle,
  Bell,
  BellOff,
  CheckCircle2,
  FolderOpen,
  Laptop,
  Loader2,
  Moon,
  Music,
  RefreshCw,
  Sun,
  Video,
  X,
} from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Checkbox } from '@/components/ui/checkbox';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { Separator } from '@/components/ui/separator';
import {
  Sheet,
  SheetContent,
  SheetHeader,
  SheetTitle,
} from '@/components/ui/sheet';
import { ToggleGroup, ToggleGroupItem } from '@/components/ui/toggle-group';
import {
  Tooltip,
  TooltipContent,
  TooltipProvider,
  TooltipTrigger,
} from '@/components/ui/tooltip';
import type {
  AppSettingsDto,
  CookiesBrowser,
  EngineUpdateStatusDto,
  HealthStatus,
  Language,
  Mp3Quality,
  OutputFormat,
  ThemeMode,
  VideoQuality,
} from '../ipc/contracts';
import { defaultIpcClient } from '../ipc/client';

interface SettingsDrawerProps {
  open: boolean;
  onClose: () => void;
  settings: AppSettingsDto;
  onUpdateSettings: (
    update: Partial<AppSettingsDto> | ((prev: AppSettingsDto) => AppSettingsDto),
    immediate?: boolean,
  ) => void;
  errorMessage?: string | null;
  onBrowseDirectory?: (defaultPath?: string) => Promise<string | null>;
  /** Allows reopening the JavaScript runtime setup dialog from diagnostics. */
  onOpenJsRuntimeSetup?: () => void;
  /** Preloaded engine health status from app startup. */
  initialHealth?: HealthStatus | null;
  /** Keeps the app-level health cache synchronized after refreshes. */
  onHealthChange?: (health: HealthStatus) => void;
}

const COOKIES_NONE_VALUE = '__none__';

/** Extracts a concise version token from `ffmpeg -version` (e.g. "8.1.1" or "9.1"). */
function formatFfmpegVersion(raw?: string): string | null {
  if (!raw) return null;
  const match = raw.match(/\b(?:n)?(\d+\.\d+(?:\.\d+)?)\b/);
  return match ? `v${match[1]}` : raw.split(' ').slice(0, 3).join(' ');
}

export const SettingsDrawer: React.FC<SettingsDrawerProps> = ({
  open,
  onClose,
  settings,
  onUpdateSettings,
  errorMessage,
  onBrowseDirectory,
  onOpenJsRuntimeSetup,
  initialHealth,
  onHealthChange,
}) => {
  const { t, i18n } = useTranslation();

  // Session memory for category toggling
  const lastVideoPresetRef = useRef<{
    format: OutputFormat;
    videoQuality: VideoQuality;
  }>({
    format: settings.defaultPreset.format === 'mov' ? 'mov' : 'mp4',
    videoQuality: settings.defaultPreset.videoQuality ?? 'p1080',
  });

  const lastAudioPresetRef = useRef<{
    format: OutputFormat;
    mp3Quality?: Mp3Quality;
  }>({
    format: settings.defaultPreset.format === 'flac' ? 'flac' : 'mp3',
    mp3Quality: settings.defaultPreset.mp3Quality ?? 'k320',
  });

  const [health, setHealth] = useState<HealthStatus | null>(initialHealth ?? null);
  const [loadingHealth, setLoadingHealth] = useState(false);
  const [browseError, setBrowseError] = useState<string | null>(null);
  const [engineStatus, setEngineStatus] = useState<EngineUpdateStatusDto | null>(null);
  const [isUpdatingEngine, setIsUpdatingEngine] = useState(false);
  const [isRollingBackEngine, setIsRollingBackEngine] = useState(false);
  const [engineUpdateError, setEngineUpdateError] = useState<string | null>(null);
  const [engineUpdateDone, setEngineUpdateDone] = useState(false);
  const [healthError, setHealthError] = useState(false);
  const healthRequestIdRef = useRef(0);
  const isMountedRef = useRef(true);

  useEffect(() => {
    isMountedRef.current = true;
    return () => {
      isMountedRef.current = false;
    };
  }, []);

  // Derive active category from current preset
  const isAudio =
    settings.defaultPreset.format === 'mp3' ||
    settings.defaultPreset.format === 'flac';
  const category = isAudio ? 'audio' : 'video';

  useEffect(() => {
    if (initialHealth) {
      setHealth((prev) => prev ?? initialHealth);
    }
  }, [initialHealth]);

  useEffect(() => {
    if (open) {
      setBrowseError(null);
      void fetchHealth();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  // Keep session memory updated
  useEffect(() => {
    if (
      settings.defaultPreset.format === 'mp4' ||
      settings.defaultPreset.format === 'mov'
    ) {
      lastVideoPresetRef.current = {
        format: settings.defaultPreset.format,
        videoQuality: settings.defaultPreset.videoQuality ?? 'p1080',
      };
    } else {
      lastAudioPresetRef.current = {
        format: settings.defaultPreset.format,
        mp3Quality: settings.defaultPreset.mp3Quality ?? 'k320',
      };
    }
  }, [settings.defaultPreset]);

  const fetchHealth = async () => {
    const requestId = ++healthRequestIdRef.current;
    setLoadingHealth(true);
    setHealthError(false);
    try {
      const res = await defaultIpcClient.healthCheck();
      if (!isMountedRef.current || requestId !== healthRequestIdRef.current) return;
      if (res) {
        setHealth(res);
        onHealthChange?.(res);
      }
      try {
        const engine = await defaultIpcClient.checkEngineUpdate();
        if (!isMountedRef.current || requestId !== healthRequestIdRef.current) return;
        setEngineStatus(engine);
      } catch {
        if (!isMountedRef.current || requestId !== healthRequestIdRef.current) return;
        setEngineStatus(null);
      }
    } catch {
      if (!isMountedRef.current || requestId !== healthRequestIdRef.current) return;
      setHealthError(true);
      setEngineStatus(null);
    } finally {
      if (isMountedRef.current && requestId === healthRequestIdRef.current) {
        setLoadingHealth(false);
      }
    }
  };

  const handleUpdateEngine = async () => {
    setIsUpdatingEngine(true);
    setEngineUpdateError(null);
    setEngineUpdateDone(false);
    try {
      const result = await defaultIpcClient.updateEngine();
      setEngineUpdateDone(true);
      if (!result.updated) {
        setEngineUpdateError(null);
      }
      await fetchHealth();
    } catch (err) {
      setEngineUpdateError(
        err instanceof Error ? err.message : t('engine.updateFailed'),
      );
    } finally {
      setIsUpdatingEngine(false);
    }
  };

  const handleRollbackEngine = async () => {
    setIsRollingBackEngine(true);
    setEngineUpdateError(null);
    setEngineUpdateDone(false);
    try {
      await defaultIpcClient.rollbackEngine();
      await fetchHealth();
    } catch (err) {
      setEngineUpdateError(
        err instanceof Error ? err.message : t('engine.rollbackFailed'),
      );
    } finally {
      setIsRollingBackEngine(false);
    }
  };

  const handleCookiesChange = (value: string) => {
    const browser = value === COOKIES_NONE_VALUE ? undefined : (value as CookiesBrowser);
    onUpdateSettings({ cookiesFromBrowser: browser }, true);
  };

  const handleDirectoryChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    setBrowseError(null);
    onUpdateSettings({ downloadDirectory: e.target.value }, false);
  };

  const handleBrowseClick = async () => {
    setBrowseError(null);
    try {
      const pickerFn = onBrowseDirectory ?? ((path) => defaultIpcClient.pickDirectory(path));
      const selected = await pickerFn(settings.downloadDirectory);
      if (selected && selected.trim().length > 0) {
        onUpdateSettings({ downloadDirectory: selected }, true);
      }
    } catch {
      setBrowseError(t('settings.directory.browseError'));
    }
  };

  const handleCategoryChange = (newCategory: string) => {
    if (!newCategory || newCategory === category) return;

    if (newCategory === 'video') {
      const last = lastVideoPresetRef.current;
      onUpdateSettings(
        {
          defaultPreset: {
            format: last.format,
            videoQuality: last.videoQuality,
          },
        },
        true,
      );
    } else if (newCategory === 'audio') {
      const last = lastAudioPresetRef.current;
      onUpdateSettings(
        {
          defaultPreset: {
            format: last.format,
            mp3Quality: last.format === 'mp3' ? (last.mp3Quality ?? 'k320') : undefined,
          },
        },
        true,
      );
    }
  };

  const handleFormatChange = (newFormat: OutputFormat) => {
    if (newFormat === 'mp4' || newFormat === 'mov') {
      onUpdateSettings(
        {
          defaultPreset: {
            format: newFormat,
            videoQuality: settings.defaultPreset.videoQuality ?? 'p1080',
          },
        },
        true,
      );
    } else if (newFormat === 'mp3') {
      onUpdateSettings(
        {
          defaultPreset: {
            format: 'mp3',
            mp3Quality: settings.defaultPreset.mp3Quality ?? 'k320',
          },
        },
        true,
      );
    } else {
      onUpdateSettings(
        {
          defaultPreset: {
            format: 'flac',
          },
        },
        true,
      );
    }
  };

  const handleVideoQualityChange = (quality: VideoQuality) => {
    onUpdateSettings(
      {
        defaultPreset: {
          format: settings.defaultPreset.format,
          videoQuality: quality,
        },
      },
      true,
    );
  };

  const handleMp3QualityChange = (quality: Mp3Quality) => {
    onUpdateSettings(
      {
        defaultPreset: {
          format: 'mp3',
          mp3Quality: quality,
        },
      },
      true,
    );
  };

  const activeLanguage = settings.language ?? (i18n.language === 'en' ? 'en' : 'fr');
  const notificationsEnabled = settings.notificationsEnabled ?? true;

  return (
    <TooltipProvider delayDuration={300}>
      <Sheet
        open={open}
        onOpenChange={(nextOpen) => {
          if (!nextOpen) onClose();
        }}
      >
        <SheetContent
          side="right"
          showCloseButton={false}
          className="flex w-full flex-col gap-0 p-6 sm:max-w-[420px]"
          aria-describedby={undefined}
        >
          {/* Header with Title, Notification Bell Toggle & Close */}
          <SheetHeader className="flex flex-row items-center justify-between space-y-0 p-0 pb-4">
            <SheetTitle className="text-lg font-bold">{t('settings.title')}</SheetTitle>
            <div className="flex items-center gap-1">
              <Tooltip>
                <TooltipTrigger asChild>
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon"
                    onClick={() =>
                      onUpdateSettings(
                        { notificationsEnabled: !notificationsEnabled },
                        true,
                      )
                    }
                    aria-label={t('settings.notifications.toggleAria')}
                    aria-pressed={notificationsEnabled}
                    className="h-8 w-8 text-muted-foreground hover:text-foreground"
                  >
                    {notificationsEnabled ? (
                      <Bell className="h-4 w-4" />
                    ) : (
                      <BellOff className="h-4 w-4" />
                    )}
                  </Button>
                </TooltipTrigger>
                <TooltipContent>
                  {notificationsEnabled
                    ? t('settings.notifications.enabledTooltip')
                    : t('settings.notifications.disabledTooltip')}
                </TooltipContent>
              </Tooltip>

              <Button
                type="button"
                variant="ghost"
                size="icon"
                onClick={onClose}
                aria-label={t('settings.closeAria')}
                className="h-8 w-8 text-muted-foreground"
              >
                <X className="h-4 w-4" />
              </Button>
            </div>
          </SheetHeader>

          <Separator className="mb-5" />

          <div className="flex flex-1 flex-col gap-6 overflow-y-auto pr-1">
            {/* Language Selector [ Français ] [ English ] */}
            <div>
              <div className="mb-2 text-sm font-bold text-foreground">
                {t('settings.language.label')}
              </div>
              <ToggleGroup
                type="single"
                variant="outline"
                value={activeLanguage}
                onValueChange={(value) => {
                  if (value === 'fr' || value === 'en') {
                    onUpdateSettings({ language: value as Language }, true);
                  }
                }}
                aria-label={t('settings.language.label')}
                className="grid w-full grid-cols-2"
              >
                <ToggleGroupItem
                  value="fr"
                  aria-label={t('settings.language.frAria')}
                  className="gap-2"
                >
                  <span role="img" aria-label="France">🇫🇷</span>
                  <span className="text-sm">{t('settings.language.fr')}</span>
                </ToggleGroupItem>
                <ToggleGroupItem
                  value="en"
                  aria-label={t('settings.language.enAria')}
                  className="gap-2"
                >
                  <span role="img" aria-label="United Kingdom">🇬🇧</span>
                  <span className="text-sm">{t('settings.language.en')}</span>
                </ToggleGroupItem>
              </ToggleGroup>
            </div>

            {/* Theme Mode Toggle (Light, Dark, System) */}
            <div>
              <div className="mb-2 text-sm font-bold text-foreground">
                {t('settings.theme.label')}
              </div>
              <ToggleGroup
                type="single"
                variant="outline"
                value={settings.themeMode}
                onValueChange={(value) => {
                  if (value === 'light' || value === 'dark' || value === 'system') {
                    onUpdateSettings({ themeMode: value as ThemeMode }, true);
                  }
                }}
                aria-label={t('settings.theme.label')}
                className="grid w-full grid-cols-3"
              >
                <ToggleGroupItem
                  value="light"
                  aria-label={t('settings.theme.lightAria')}
                  className="gap-1.5"
                >
                  <Sun className="h-4 w-4" />
                  <span className="text-xs sm:text-sm">{t('settings.theme.light')}</span>
                </ToggleGroupItem>
                <ToggleGroupItem
                  value="dark"
                  aria-label={t('settings.theme.darkAria')}
                  className="gap-1.5"
                >
                  <Moon className="h-4 w-4" />
                  <span className="text-xs sm:text-sm">{t('settings.theme.dark')}</span>
                </ToggleGroupItem>
                <ToggleGroupItem
                  value="system"
                  aria-label={t('settings.theme.systemAria')}
                  className="gap-1.5"
                >
                  <Laptop className="h-4 w-4" />
                  <span className="text-xs sm:text-sm">{t('settings.theme.system')}</span>
                </ToggleGroupItem>
              </ToggleGroup>
            </div>

            {/* Download Directory with Native Browse Button */}
            <div>
              <div className="mb-2 text-sm font-bold text-foreground">
                {t('settings.directory.label')}
              </div>
              <div className="flex items-center gap-2">
                <Input
                  value={settings.downloadDirectory}
                  onChange={handleDirectoryChange}
                  placeholder={t('settings.directory.placeholder')}
                  aria-label={t('settings.directory.label')}
                  className="h-9 flex-1"
                />
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={handleBrowseClick}
                  aria-label={t('settings.directory.browseAria')}
                  className="h-9 shrink-0 whitespace-nowrap font-semibold"
                >
                  <FolderOpen className="h-4 w-4" />
                  {t('settings.directory.browseButton')}
                </Button>
              </div>
              {browseError && (
                <Alert variant="destructive" className="relative mt-2 pr-10">
                  <AlertDescription>{browseError}</AlertDescription>
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon"
                    onClick={() => setBrowseError(null)}
                    aria-label={t('common.close')}
                    className="absolute top-2 right-2 h-6 w-6"
                  >
                    <X className="h-3.5 w-3.5" />
                  </Button>
                </Alert>
              )}
            </div>

            {/* Default Format: Exclusive Category & Contextual Selectors */}
            <div>
              <div className="mb-2 text-sm font-bold text-foreground">
                {t('settings.defaultPreset.label')}
              </div>
              <div className="flex flex-col gap-3">
                <ToggleGroup
                  type="single"
                  variant="outline"
                  value={category}
                  onValueChange={handleCategoryChange}
                  className="grid w-full grid-cols-2"
                >
                  <ToggleGroupItem value="video" className="gap-1.5 font-semibold">
                    <Video className="h-4 w-4" />
                    {t('common.video')}
                  </ToggleGroupItem>
                  <ToggleGroupItem value="audio" className="gap-1.5 font-semibold">
                    <Music className="h-4 w-4" />
                    {t('common.audio')}
                  </ToggleGroupItem>
                </ToggleGroup>

                {category === 'video' && (
                  <>
                    <div className="space-y-1.5">
                      <Label htmlFor="drawer-video-format" className="text-xs text-muted-foreground">
                        {t('common.format')}
                      </Label>
                      <Select
                        value={settings.defaultPreset.format}
                        onValueChange={(v) => handleFormatChange(v as OutputFormat)}
                      >
                        <SelectTrigger id="drawer-video-format" className="w-full">
                          <SelectValue />
                        </SelectTrigger>
                        <SelectContent>
                          <SelectItem value="mp4">MP4</SelectItem>
                          <SelectItem value="mov">MOV</SelectItem>
                        </SelectContent>
                      </Select>
                    </div>

                    <div className="space-y-1.5">
                      <Label htmlFor="drawer-video-quality" className="text-xs text-muted-foreground">
                        {t('common.quality')}
                      </Label>
                      <Select
                        value={settings.defaultPreset.videoQuality ?? 'p1080'}
                        onValueChange={(v) => handleVideoQualityChange(v as VideoQuality)}
                      >
                        <SelectTrigger id="drawer-video-quality" className="w-full">
                          <SelectValue />
                        </SelectTrigger>
                        <SelectContent>
                          <SelectItem value="best">{t('dialog.bestQuality')}</SelectItem>
                          <SelectItem value="p2160">2160p · 4K</SelectItem>
                          <SelectItem value="p1440">1440p · 2K</SelectItem>
                          <SelectItem value="p1080">1080p · Full HD</SelectItem>
                          <SelectItem value="p720">720p · HD</SelectItem>
                          <SelectItem value="p480">480p · SD</SelectItem>
                          <SelectItem value="p360">360p</SelectItem>
                          <SelectItem value="p240">240p</SelectItem>
                          <SelectItem value="p144">144p</SelectItem>
                        </SelectContent>
                      </Select>
                    </div>
                  </>
                )}

                {category === 'audio' && (
                  <>
                    <div className="space-y-1.5">
                      <Label htmlFor="drawer-audio-format" className="text-xs text-muted-foreground">
                        {t('common.format')}
                      </Label>
                      <Select
                        value={settings.defaultPreset.format}
                        onValueChange={(v) => handleFormatChange(v as OutputFormat)}
                      >
                        <SelectTrigger id="drawer-audio-format" className="w-full">
                          <SelectValue />
                        </SelectTrigger>
                        <SelectContent>
                          <SelectItem value="mp3">MP3</SelectItem>
                          <SelectItem value="flac">FLAC</SelectItem>
                        </SelectContent>
                      </Select>
                    </div>

                    {settings.defaultPreset.format === 'mp3' && (
                      <div className="space-y-1.5">
                        <Label htmlFor="drawer-mp3-quality" className="text-xs text-muted-foreground">
                          {t('common.quality')}
                        </Label>
                        <Select
                          value={settings.defaultPreset.mp3Quality ?? 'k320'}
                          onValueChange={(v) => handleMp3QualityChange(v as Mp3Quality)}
                        >
                          <SelectTrigger id="drawer-mp3-quality" className="w-full">
                            <SelectValue />
                          </SelectTrigger>
                          <SelectContent>
                            <SelectItem value="k320">320 kb/s</SelectItem>
                            <SelectItem value="k256">256 kb/s</SelectItem>
                            <SelectItem value="k192">192 kb/s</SelectItem>
                            <SelectItem value="k128">128 kb/s</SelectItem>
                          </SelectContent>
                        </Select>
                      </div>
                    )}

                    {settings.defaultPreset.format === 'flac' && (
                      <p className="px-0.5 text-xs text-muted-foreground">
                        FLAC · {t('dialog.losslessQuality')}
                      </p>
                    )}
                  </>
                )}

                <label
                  htmlFor="settings-embed-chapters-checkbox"
                  className="flex cursor-pointer items-start gap-2.5 rounded-lg border border-border bg-muted/30 p-3"
                >
                  <Checkbox
                    id="settings-embed-chapters-checkbox"
                    checked={settings.embedChapters ?? false}
                    onCheckedChange={(checked) =>
                      onUpdateSettings({ embedChapters: checked === true }, true)
                    }
                    className="mt-0.5"
                  />
                  <div className="space-y-0.5">
                    <span className="block text-sm font-medium leading-none text-foreground">
                      {t('settings.chapters.label')}
                    </span>
                    <span className="block text-xs text-muted-foreground">
                      {t('settings.chapters.helperText')}
                    </span>
                  </div>
                </label>
              </div>
            </div>

            {/* Compact Diagnostics */}
            <div>
              <div className="mb-2 flex items-center justify-between">
                <span className="text-sm font-bold text-foreground">
                  {t('settings.diagnostics.label')}
                </span>
                <div className="flex items-center gap-1">
                  <Tooltip>
                    <TooltipTrigger asChild>
                      <Button
                        type="button"
                        variant="ghost"
                        size="icon"
                        onClick={handleUpdateEngine}
                        disabled={isUpdatingEngine || loadingHealth}
                        aria-label={t('engine.updateButton')}
                        className="h-7 w-7"
                      >
                        {isUpdatingEngine ? (
                          <Loader2 className="h-3.5 w-3.5 animate-spin" />
                        ) : (
                          <ArrowUpCircle className="h-3.5 w-3.5" />
                        )}
                      </Button>
                    </TooltipTrigger>
                    <TooltipContent>{t('engine.updateButton')}</TooltipContent>
                  </Tooltip>
                </div>
              </div>

              <div className="flex flex-col gap-2.5">
                {healthError && (
                  <Alert className="relative border-amber-500/50 bg-amber-500/10 pr-10 text-amber-800 dark:text-amber-200">
                    <AlertDescription>{t('engine.diagnosticsFailed')}</AlertDescription>
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon"
                      onClick={() => setHealthError(false)}
                      aria-label={t('common.close')}
                      className="absolute top-2 right-2 h-6 w-6"
                    >
                      <X className="h-3.5 w-3.5" />
                    </Button>
                  </Alert>
                )}

                {/* yt-dlp card */}
                <Card className="rounded-xl border border-border p-3 shadow-none">
                  <div className="flex items-center justify-between gap-2">
                    <div className="min-w-0">
                      <div className="flex items-baseline gap-1.5">
                        <span className="text-sm font-semibold text-foreground">yt-dlp</span>
                        {health?.ytdlp.version && (
                          <span className="truncate text-xs text-muted-foreground">
                            v{health.ytdlp.version}
                            {engineStatus?.outdated &&
                            engineStatus.latestVersion &&
                            engineStatus.latestVersion !== health.ytdlp.version
                              ? ` → v${engineStatus.latestVersion}`
                              : ''}
                          </span>
                        )}
                      </div>
                    </div>
                    <div className="flex shrink-0 items-center gap-1.5">
                      {engineStatus?.outdated && (
                        <Badge
                          variant="outline"
                          className="shrink-0 border-amber-500/60 text-xs text-amber-600 dark:text-amber-400"
                        >
                          {t('engine.outdatedTitle')}
                        </Badge>
                      )}
                      {health ? (
                        <Badge
                          variant="outline"
                          className={
                            health.ytdlp.isReady
                              ? 'shrink-0 gap-1 border-emerald-500/60 text-xs text-emerald-600 dark:text-emerald-400'
                              : 'shrink-0 gap-1 border-destructive/60 text-xs text-destructive'
                          }
                        >
                          {health.ytdlp.isReady ? (
                            <CheckCircle2 className="h-3 w-3" />
                          ) : (
                            <AlertCircle className="h-3 w-3" />
                          )}
                          {health.ytdlp.isReady
                            ? t('settings.diagnostics.ready')
                            : t('settings.diagnostics.unavailable')}
                        </Badge>
                      ) : healthError ? (
                        <Badge
                          variant="outline"
                          className="shrink-0 gap-1 border-destructive/60 text-xs text-destructive"
                        >
                          <AlertCircle className="h-3 w-3" />
                          {t('settings.diagnostics.unavailable')}
                        </Badge>
                      ) : (
                        <Badge
                          variant="outline"
                          className="shrink-0 gap-1 border-border text-xs text-muted-foreground"
                        >
                          <Loader2 className="h-3 w-3 animate-spin" />
                          {t('settings.diagnostics.checking')}
                        </Badge>
                      )}
                    </div>
                  </div>

                  {(engineStatus?.outdated || engineStatus?.canUpdate) && (
                    <div className="mt-2.5">
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        onClick={handleUpdateEngine}
                        disabled={isUpdatingEngine || isRollingBackEngine}
                        className="w-full font-semibold"
                      >
                        {isUpdatingEngine ? (
                          <Loader2 className="h-3.5 w-3.5 animate-spin" />
                        ) : (
                          <RefreshCw className="h-3.5 w-3.5" />
                        )}
                        {isUpdatingEngine ? t('engine.updating') : t('engine.updateButton')}
                      </Button>
                    </div>
                  )}

                  {engineStatus?.canRollback && (
                    <div className="mt-2">
                      <Button
                        type="button"
                        variant="ghost"
                        size="sm"
                        onClick={handleRollbackEngine}
                        disabled={isUpdatingEngine || isRollingBackEngine}
                        className="h-7 w-full text-xs font-semibold text-muted-foreground"
                      >
                        {t('engine.rollbackButton')}
                      </Button>
                    </div>
                  )}

                  {engineUpdateDone && (
                    <Alert className="relative mt-2 border-emerald-500/50 bg-emerald-500/10 py-2 pr-9 text-emerald-800 dark:text-emerald-200">
                      <AlertDescription className="text-xs">{t('engine.upToDate')}</AlertDescription>
                      <Button
                        type="button"
                        variant="ghost"
                        size="icon"
                        onClick={() => setEngineUpdateDone(false)}
                        aria-label={t('common.close')}
                        className="absolute top-1.5 right-1.5 h-6 w-6"
                      >
                        <X className="h-3.5 w-3.5" />
                      </Button>
                    </Alert>
                  )}

                  {engineUpdateError && (
                    <Alert variant="destructive" className="relative mt-2 py-2 pr-9">
                      <AlertDescription className="text-xs">{engineUpdateError}</AlertDescription>
                      <Button
                        type="button"
                        variant="ghost"
                        size="icon"
                        onClick={() => setEngineUpdateError(null)}
                        aria-label={t('common.close')}
                        className="absolute top-1.5 right-1.5 h-6 w-6"
                      >
                        <X className="h-3.5 w-3.5" />
                      </Button>
                    </Alert>
                  )}
                </Card>

                {/* Cookie source */}
                <Card className="rounded-xl border border-border p-3 shadow-none">
                  <div className="flex items-center justify-between gap-3">
                    <Label
                      htmlFor="cookies-browser-select"
                      className="shrink-0 text-xs font-medium text-foreground"
                    >
                      {t('settings.cookies.label')}
                    </Label>
                    <Select
                      value={settings.cookiesFromBrowser ?? COOKIES_NONE_VALUE}
                      onValueChange={handleCookiesChange}
                    >
                      <SelectTrigger id="cookies-browser-select" className="h-8 w-[150px] text-xs">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value={COOKIES_NONE_VALUE}>
                          {t('settings.cookies.none')}
                        </SelectItem>
                        <SelectItem value="firefox">Firefox</SelectItem>
                        <SelectItem value="chrome">Chrome</SelectItem>
                        <SelectItem value="chromium">Chromium</SelectItem>
                        <SelectItem value="brave">Brave</SelectItem>
                        <SelectItem value="edge">Edge</SelectItem>
                        <SelectItem value="vivaldi">Vivaldi</SelectItem>
                        <SelectItem value="opera">Opera</SelectItem>
                        <SelectItem value="safari">Safari</SelectItem>
                        <SelectItem value="whale">Whale</SelectItem>
                      </SelectContent>
                    </Select>
                  </div>
                  <p className="mt-1.5 text-[0.7rem] leading-snug text-muted-foreground">
                    {t('settings.cookies.helperText')}
                  </p>
                  {settings.cookiesFromBrowser === 'firefox' && (
                    <p className="mt-1 text-[0.7rem] text-emerald-600 dark:text-emerald-400">
                      {t('settings.cookies.firefoxHint')}
                    </p>
                  )}
                  {settings.cookiesFromBrowser &&
                    ['chrome', 'chromium', 'brave', 'edge', 'vivaldi'].includes(
                      settings.cookiesFromBrowser,
                    ) && (
                      <p className="mt-1 text-[0.7rem] text-amber-600 dark:text-amber-400">
                        {t('settings.cookies.chromiumHint')}
                      </p>
                    )}
                  {settings.cookiesFromBrowser === 'safari' && (
                    <p className="mt-1 text-[0.7rem] text-amber-600 dark:text-amber-400">
                      {t('settings.cookies.safariHint')}
                    </p>
                  )}
                </Card>

                {/* FFmpeg */}
                <Card className="rounded-xl border border-border p-3 shadow-none">
                  <div className="flex items-center justify-between gap-2">
                    <div className="min-w-0 flex items-baseline gap-1.5">
                      <span className="shrink-0 text-sm font-semibold text-foreground">FFmpeg</span>
                      {health?.ffmpeg.version && (
                        <span className="truncate text-xs text-muted-foreground">
                          {formatFfmpegVersion(health.ffmpeg.version)}
                        </span>
                      )}
                    </div>
                    {health ? (
                      <Badge
                        variant="outline"
                        className={
                          health.ffmpeg.isReady
                            ? 'shrink-0 gap-1 border-emerald-500/60 text-xs text-emerald-600 dark:text-emerald-400'
                            : 'shrink-0 gap-1 border-destructive/60 text-xs text-destructive'
                        }
                      >
                        {health.ffmpeg.isReady ? (
                          <CheckCircle2 className="h-3 w-3" />
                        ) : (
                          <AlertCircle className="h-3 w-3" />
                        )}
                        {health.ffmpeg.isReady
                          ? t('settings.diagnostics.ready')
                          : t('settings.diagnostics.unavailable')}
                      </Badge>
                    ) : healthError ? (
                      <Badge
                        variant="outline"
                        className="shrink-0 gap-1 border-destructive/60 text-xs text-destructive"
                      >
                        <AlertCircle className="h-3 w-3" />
                        {t('settings.diagnostics.unavailable')}
                      </Badge>
                    ) : (
                      <Badge
                        variant="outline"
                        className="shrink-0 gap-1 border-border text-xs text-muted-foreground"
                      >
                        <Loader2 className="h-3 w-3 animate-spin" />
                        {t('settings.diagnostics.checking')}
                      </Badge>
                    )}
                  </div>
                </Card>

                {/* JavaScript runtime */}
                <Card className="rounded-xl border border-border p-3 shadow-none">
                  <div className="flex items-center justify-between gap-2">
                    <div className="min-w-0 flex items-baseline gap-1.5">
                      <span className="shrink-0 text-sm font-semibold text-foreground">
                        {t('engine.jsRuntimeLabel')}
                      </span>
                      {health?.jsRuntime?.version ? (
                        <span className="truncate text-xs text-muted-foreground">
                          {health.jsRuntime.kind ?? ''} {health.jsRuntime.version}
                        </span>
                      ) : health ? (
                        <span className="truncate text-xs text-muted-foreground">
                          {t('engine.jsRuntimeMissing')}
                        </span>
                      ) : null}
                    </div>
                    <div className="flex shrink-0 items-center gap-1.5">
                      {health && !health.jsRuntime?.isReady && (
                        <Button
                          type="button"
                          size="sm"
                          variant="outline"
                          onClick={() => onOpenJsRuntimeSetup?.()}
                          className="h-7 text-xs font-semibold"
                        >
                          {t('engine.jsRuntimeSetupButton')}
                        </Button>
                      )}
                      {health ? (
                        <Badge
                          variant="outline"
                          className={
                            health.jsRuntime?.isReady
                              ? 'shrink-0 gap-1 border-emerald-500/60 text-xs text-emerald-600 dark:text-emerald-400'
                              : 'shrink-0 gap-1 border-amber-500/60 text-xs text-amber-600 dark:text-amber-400'
                          }
                        >
                          {health.jsRuntime?.isReady ? (
                            <CheckCircle2 className="h-3 w-3" />
                          ) : (
                            <AlertCircle className="h-3 w-3" />
                          )}
                          {health.jsRuntime?.isReady
                            ? t('settings.diagnostics.ready')
                            : t('settings.diagnostics.unavailable')}
                        </Badge>
                      ) : healthError ? (
                        <Badge
                          variant="outline"
                          className="shrink-0 gap-1 border-destructive/60 text-xs text-destructive"
                        >
                          <AlertCircle className="h-3 w-3" />
                          {t('settings.diagnostics.unavailable')}
                        </Badge>
                      ) : (
                        <Badge
                          variant="outline"
                          className="shrink-0 gap-1 border-border text-xs text-muted-foreground"
                        >
                          <Loader2 className="h-3 w-3 animate-spin" />
                          {t('settings.diagnostics.checking')}
                        </Badge>
                      )}
                    </div>
                  </div>
                </Card>
              </div>
            </div>

            {errorMessage && (
              <Alert variant="destructive">
                <AlertDescription>{errorMessage}</AlertDescription>
              </Alert>
            )}
          </div>
        </SheetContent>
      </Sheet>
    </TooltipProvider>
  );
};
