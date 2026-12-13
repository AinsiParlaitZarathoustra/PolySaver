// SPDX-License-Identifier: GPL-3.0-only
// Copyright (C) 2026 PolySaver contributors

import React, { useCallback, useRef, useState } from 'react';
import { Code2, X } from 'lucide-react';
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
import type { JsRuntimeStatusDto } from '../ipc/contracts';

interface JsRuntimeSetupDialogProps {
  open: boolean;
  onClose: () => void;
  client: IpcClient;
  hasActiveDownloads: boolean;
  /** Called with the installed runtime after a successful installation. */
  onInstalled?: (status: JsRuntimeStatusDto) => void;
}

/**
 * First-launch prompt offering to install Node.js.
 *
 * Non-blocking by design: the user can dismiss it and still download (with a
 * degraded format list for YouTube). The primary action is auto-focused so
 * pressing Enter installs, as requested.
 */
export const JsRuntimeSetupDialog: React.FC<JsRuntimeSetupDialogProps> = ({
  open,
  onClose,
  client,
  hasActiveDownloads,
  onInstalled,
}) => {
  const { t } = useTranslation();
  const [isInstalling, setIsInstalling] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [installedVersion, setInstalledVersion] = useState<string | null>(null);
  const installBtnRef = useRef<HTMLButtonElement | null>(null);

  const handleInstall = useCallback(async () => {
    setIsInstalling(true);
    setError(null);
    try {
      const status = await client.installJsRuntime();
      setInstalledVersion(status.version ?? '');
      onInstalled?.(status);
    } catch (err) {
      setError(err instanceof Error ? err.message : t('jsRuntime.installFailed'));
    } finally {
      setIsInstalling(false);
    }
  }, [client, onInstalled, t]);

  const handleClose = useCallback(() => {
    if (isInstalling) return;
    setError(null);
    setInstalledVersion(null);
    onClose();
  }, [isInstalling, onClose]);

  return (
    <Dialog
      open={open}
      onOpenChange={(nextOpen) => {
        if (!nextOpen && !isInstalling) {
          handleClose();
        }
      }}
    >
      <DialogContent
        showCloseButton={false}
        onOpenAutoFocus={(e) => {
          if (installBtnRef.current && !installBtnRef.current.disabled) {
            e.preventDefault();
            installBtnRef.current.focus();
          }
        }}
        className="rounded-2xl sm:max-w-md"
        aria-describedby={undefined}
      >
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2.5 text-lg font-bold">
            <Code2 className="h-5 w-5 text-primary" />
            <span>{t('jsRuntime.title')}</span>
          </DialogTitle>
        </DialogHeader>

        <div className="space-y-3">
          <p className="text-sm text-muted-foreground">{t('jsRuntime.description')}</p>

          {isInstalling && (
            <div className="space-y-1.5 pt-1">
              <Progress indeterminate className="h-2" />
              <p className="text-xs text-muted-foreground">{t('jsRuntime.installing')}</p>
            </div>
          )}

          {installedVersion && (
            <Alert className="border-emerald-500/50 bg-emerald-500/10 text-emerald-800 dark:text-emerald-200">
              <AlertDescription>
                {t('jsRuntime.installed')}
                {installedVersion
                  ? ` - ${t('jsRuntime.currentVersion')}: ${installedVersion}`
                  : ''}
              </AlertDescription>
            </Alert>
          )}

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

          {hasActiveDownloads && !isInstalling && !installedVersion && (
            <Alert className="border-amber-500/50 bg-amber-500/10 text-amber-800 dark:text-amber-200">
              <AlertDescription>{t('help.updater.activeDownloadsWarning')}</AlertDescription>
            </Alert>
          )}
        </div>

        <DialogFooter>
          <Button
            type="button"
            variant="ghost"
            onClick={handleClose}
            disabled={isInstalling}
          >
            {t('jsRuntime.laterButton')}
          </Button>
          {installedVersion ? (
            <Button type="button" onClick={handleClose}>
              {t('common.close')}
            </Button>
          ) : (
            <Button
              ref={installBtnRef}
              type="button"
              onClick={handleInstall}
              disabled={isInstalling || hasActiveDownloads}
              autoFocus
            >
              {isInstalling ? t('jsRuntime.installing') : t('jsRuntime.installButton')}
            </Button>
          )}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
};

export default JsRuntimeSetupDialog;
