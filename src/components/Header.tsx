// SPDX-License-Identifier: GPL-3.0-only
// Copyright (C) 2026 PolySaver contributors

import React from 'react';
import {
  ArrowDown,
  HelpCircle,
  Minus,
  Settings,
  Square,
  X,
} from 'lucide-react';
import { getCurrentWindow } from '@tauri-apps/api/window';
import { useTranslation } from 'react-i18next';
import { Button } from '@/components/ui/button';
import { Separator } from '@/components/ui/separator';
import {
  Tooltip,
  TooltipContent,
  TooltipProvider,
  TooltipTrigger,
} from '@/components/ui/tooltip';
import logoIcon from '../assets/polysaver-icon.png';

interface HeaderProps {
  onOpenSettings: () => void;
  onOpenHelp: () => void;
  /** Version of the available update; the update button only shows then. */
  updateVersion?: string | null;
  onOpenUpdate?: () => void;
}

function isMacOs(): boolean {
  if (typeof navigator === 'undefined') return false;
  const ua = navigator.userAgent || '';
  const platform = navigator.platform || '';
  return /mac/i.test(platform) || /macintosh|mac os x/i.test(ua);
}

function invokeWindowAction(action: (win: ReturnType<typeof getCurrentWindow>) => Promise<void>) {
  try {
    void action(getCurrentWindow()).catch(() => {
      // Ignored outside the Tauri desktop runtime (browser preview / tests).
    });
  } catch {
    // Ignored outside the Tauri desktop runtime.
  }
}

export const Header: React.FC<HeaderProps> = ({
  onOpenSettings,
  onOpenHelp,
  updateVersion,
  onOpenUpdate,
}) => {
  const { t } = useTranslation();
  const useNativeMacControls = isMacOs();

  return (
    <TooltipProvider delayDuration={300}>
      <header
        data-tauri-drag-region
        className="sticky top-0 z-30 border-b border-border bg-background/80 backdrop-blur-md select-none"
      >
        <div
          data-tauri-drag-region
          className={`relative flex min-h-[72px] sm:min-h-[84px] items-center justify-end pr-3 sm:pr-5 ${
            useNativeMacControls ? 'pl-[88px]' : 'pl-3 sm:pl-5'
          }`}
        >
          {/* Centered brand block: title + logo, enlarged and non-interactive so dragging passes through */}
          <div className="pointer-events-none absolute left-1/2 -translate-x-1/2 flex items-center gap-3 sm:gap-4">
            <img
              src={logoIcon}
              alt={t('common.appName')}
              className="block h-11 w-11 sm:h-14 sm:w-14 object-contain"
            />
            <div className="whitespace-nowrap text-[1.6rem] sm:text-[2.125rem] font-extrabold leading-tight tracking-tight text-foreground">
              {t('common.appName')}
            </div>
          </div>

          <div className="flex items-center gap-1.5">
            {updateVersion && onOpenUpdate && (
              <Tooltip>
                <TooltipTrigger asChild>
                  <Button
                    type="button"
                    size="icon"
                    onClick={onOpenUpdate}
                    aria-label={t('header.updateTooltip', { version: updateVersion })}
                    className="h-9 w-9 rounded-full bg-emerald-600 text-white hover:bg-emerald-700 dark:bg-emerald-500 dark:hover:bg-emerald-600"
                  >
                    <ArrowDown className="h-4 w-4" />
                  </Button>
                </TooltipTrigger>
                <TooltipContent>
                  {t('header.updateTooltip', { version: updateVersion })}
                </TooltipContent>
              </Tooltip>
            )}

            <Tooltip>
              <TooltipTrigger asChild>
                <Button
                  type="button"
                  variant="ghost"
                  size="icon"
                  onClick={onOpenHelp}
                  aria-label={t('header.helpButtonAria')}
                  className="h-9 w-9 rounded-full bg-muted/60 hover:bg-muted"
                >
                  <HelpCircle className="h-4 w-4" />
                </Button>
              </TooltipTrigger>
              <TooltipContent>{t('header.helpTooltip')}</TooltipContent>
            </Tooltip>

            <Tooltip>
              <TooltipTrigger asChild>
                <Button
                  type="button"
                  variant="ghost"
                  size="icon"
                  onClick={onOpenSettings}
                  aria-label={t('header.preferencesButtonAria')}
                  className="h-9 w-9 rounded-full bg-muted/60 hover:bg-muted"
                >
                  <Settings className="h-4 w-4" />
                </Button>
              </TooltipTrigger>
              <TooltipContent>{t('header.preferencesTooltip')}</TooltipContent>
            </Tooltip>

            {!useNativeMacControls && (
              <>
                <Separator orientation="vertical" className="mx-1 h-5" />

                {/* Frameless window controls (Windows / Linux only; macOS uses native traffic lights) */}
                <div className="flex items-center gap-0.5">
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon"
                    onClick={() => invokeWindowAction((w) => w.minimize())}
                    aria-label={t('header.minimizeWindowAria')}
                    className="h-8 w-8 rounded-md text-muted-foreground hover:text-foreground"
                  >
                    <Minus className="h-4 w-4" />
                  </Button>
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon"
                    onClick={() => invokeWindowAction((w) => w.toggleMaximize())}
                    aria-label={t('header.maximizeWindowAria')}
                    className="h-8 w-8 rounded-md text-muted-foreground hover:text-foreground"
                  >
                    <Square className="h-3.5 w-3.5" />
                  </Button>
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon"
                    onClick={() => invokeWindowAction((w) => w.close())}
                    aria-label={t('header.closeWindowAria')}
                    className="h-8 w-8 rounded-md text-muted-foreground hover:bg-destructive hover:text-destructive-foreground"
                  >
                    <X className="h-4 w-4" />
                  </Button>
                </div>
              </>
            )}
          </div>
        </div>
      </header>
    </TooltipProvider>
  );
};
