// SPDX-License-Identifier: GPL-3.0-only
// Copyright (C) 2026 PolySaver contributors

import React, { useState, useCallback, useEffect } from 'react';
import { Download, Loader2 } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Progress } from '@/components/ui/progress';
import type { IpcClient } from '../ipc/client';
import type { UpdateInfo } from '../ipc/contracts';
import { extractWhatsNew, type WhatsNew } from '../utils/releaseNotes';
import { ReleaseNotes } from './ReleaseNotes';

interface UpdatePromptDialogProps {
  open: boolean;
  onClose: () => void;
  updateInfo: UpdateInfo | null;
  client: IpcClient;
  hasActiveDownloads: boolean;
}

export const UpdatePromptDialog: React.FC<UpdatePromptDialogProps> = ({
  open,
  onClose,
  updateInfo,
  client,
  hasActiveDownloads,
}) => {
  const { t } = useTranslation();
  const [isDownloading, setIsDownloading] = useState(false);
  const [downloadProgress, setDownloadProgress] = useState<number | null>(null);
  const [isReadyToRestart, setIsReadyToRestart] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [releaseName, setReleaseName] = useState<string | null>(null);
  const [whatsNew, setWhatsNew] = useState<WhatsNew | null>(null);
  const [notesLoading, setNotesLoading] = useState(false);

  const version = updateInfo?.version;

  // The release page holds the full "what's new" text (the updater manifest
  // only carries a one-line note). Without it, the dialog still works.
  useEffect(() => {
    if (!open || !version) return;
    let active = true;
    setNotesLoading(true);
    client
      .getReleaseNotes(version)
      .then((notes) => {
        if (!active) return;
        setReleaseName(notes.name ?? null);
        setWhatsNew(extractWhatsNew(notes.body));
      })
      .catch(() => {
        if (active) setWhatsNew(null);
      })
      .finally(() => {
        if (active) setNotesLoading(false);
      });
    return () => {
      active = false;
    };
  }, [open, version, client]);

  const handleInstall = useCallback(async () => {
    if (hasActiveDownloads) return;
    setIsDownloading(true);
    setError(null);
    setDownloadProgress(0);
    try {
      await client.downloadAndInstallUpdate((downloaded, total) => {
        if (total && total > 0) {
          setDownloadProgress(Math.round((downloaded / total) * 100));
        } else {
          setDownloadProgress(null);
        }
      });
      setIsDownloading(false);
      setIsReadyToRestart(true);
    } catch (err) {
      console.error('Failed to download update:', err);
      setIsDownloading(false);
      setError(err instanceof Error ? err.message : t('help.updater.error'));
    }
  }, [client, hasActiveDownloads, t]);

  const handleRestart = useCallback(async () => {
    try {
      await client.restartApp();
    } catch (err) {
      console.error('Failed to restart app:', err);
      setError(err instanceof Error ? err.message : t('help.updater.error'));
    }
  }, [client, t]);

  if (!updateInfo) return null;

  const title = whatsNew?.title || releaseName || `PolySaver ${updateInfo.version}`;
  const hasNotes = Boolean(whatsNew && whatsNew.blocks.length > 0);

  return (
    <Dialog
      open={open}
      onOpenChange={(nextOpen) => {
        if (!nextOpen && !isDownloading) {
          onClose();
        }
      }}
    >
      <DialogContent
        showCloseButton={false}
        className="max-h-[85vh] flex flex-col rounded-2xl sm:max-w-lg"
        aria-describedby={undefined}
      >
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2.5 text-lg font-bold">
            <Download className="h-5 w-5 shrink-0 text-emerald-600 dark:text-emerald-400" />
            <span>{title}</span>
          </DialogTitle>
        </DialogHeader>

        <div className="flex-1 overflow-y-auto py-1">
          {notesLoading ? (
            <div className="my-4 flex items-center gap-2.5 text-sm text-muted-foreground">
              <Loader2 className="h-4 w-4 animate-spin" />
              <span>{t('help.updater.notesLoading')}</span>
            </div>
          ) : hasNotes && whatsNew ? (
            <div className="mb-4">
              <ReleaseNotes blocks={whatsNew.blocks} />
            </div>
          ) : (
            <p className="mb-4 text-sm text-muted-foreground">
              {t('help.updater.updateAvailablePrompt')}
            </p>
          )}

          {hasActiveDownloads && !isReadyToRestart && (
            <Alert className="mb-3 border-amber-500/50 bg-amber-500/10 text-amber-800 dark:text-amber-200">
              <AlertDescription>{t('help.updater.activeDownloadsWarning')}</AlertDescription>
            </Alert>
          )}

          {error && (
            <Alert variant="destructive" className="mb-3">
              <AlertDescription>{error}</AlertDescription>
            </Alert>
          )}

          {isDownloading && (
            <div className="my-2 space-y-1.5">
              <p className="text-xs font-semibold text-foreground">
                {t('help.updater.downloadingUpdate')}
              </p>
              <Progress
                value={downloadProgress ?? 0}
                indeterminate={downloadProgress === null}
                className="h-2"
              />
              {downloadProgress !== null && (
                <p className="text-xs text-muted-foreground">{downloadProgress}%</p>
              )}
            </div>
          )}

          {isReadyToRestart && (
            <Alert className="my-2 border-emerald-500/50 bg-emerald-500/10 text-emerald-800 dark:text-emerald-200">
              <AlertDescription>{t('help.updater.updateInstalled')}</AlertDescription>
            </Alert>
          )}
        </div>

        <DialogFooter>
          {!isReadyToRestart ? (
            <>
              <Button
                type="button"
                variant="ghost"
                onClick={onClose}
                disabled={isDownloading}
              >
                {t('help.updater.updateLater')}
              </Button>
              <Button
                type="button"
                onClick={handleInstall}
                disabled={isDownloading || hasActiveDownloads}
              >
                {t('help.updater.updateNow')}
              </Button>
            </>
          ) : (
            <Button
              type="button"
              onClick={handleRestart}
              className="w-full bg-emerald-600 text-white hover:bg-emerald-700"
            >
              {t('help.updater.restartNow')}
            </Button>
          )}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
};
