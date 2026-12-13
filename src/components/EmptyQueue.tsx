// SPDX-License-Identifier: GPL-3.0-only
// Copyright (C) 2026 PolySaver contributors

import React from 'react';
import { CloudDownload } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { Card } from '@/components/ui/card';

export const EmptyQueue: React.FC = () => {
  const { t } = useTranslation();

  return (
    <Card className="mt-5 sm:mt-6 flex flex-col items-center justify-center rounded-2xl border border-dashed border-border bg-card p-12 text-center shadow-none">
      <div className="mb-4 inline-flex rounded-full bg-muted p-4">
        <CloudDownload className="h-10 w-10 text-muted-foreground" />
      </div>
      <h3 className="mb-1 text-lg font-semibold text-foreground">
        {t('queue.emptyTitle')}
      </h3>
      <p className="mx-auto max-w-[460px] text-sm text-muted-foreground">
        {t('queue.emptySubtitle')}
      </p>
    </Card>
  );
};
