// SPDX-License-Identifier: GPL-3.0-only
// Copyright (C) 2026 PolySaver contributors

import React from 'react';
import type { InlineSpan, ReleaseNoteBlock } from '../utils/releaseNotes';

/** Renders text runs only: release texts never inject markup into the app. */
const Spans: React.FC<{ spans: InlineSpan[] }> = ({ spans }) => (
  <>
    {spans.map((span, i) =>
      span.bold ? (
        <strong key={i}>{span.text}</strong>
      ) : span.italic ? (
        <em key={i}>{span.text}</em>
      ) : (
        <React.Fragment key={i}>{span.text}</React.Fragment>
      ),
    )}
  </>
);

/** "What's new" blocks of a release: section headings, bullets, paragraphs. */
export const ReleaseNotes: React.FC<{ blocks: ReleaseNoteBlock[] }> = ({ blocks }) => {
  // Consecutive bullets share one list.
  const groups: ReleaseNoteBlock[][] = [];
  for (const block of blocks) {
    const previous = groups[groups.length - 1];
    if (block.kind === 'bullet' && previous?.[0].kind === 'bullet') previous.push(block);
    else groups.push([block]);
  }

  return (
    <div className="space-y-1 [&>*:first-child]:mt-0">
      {groups.map((group, i) => {
        const first = group[0];
        if (first.kind === 'heading') {
          return (
            <h4 key={i} className="mt-4 mb-1 text-base font-bold text-foreground">
              <Spans spans={first.spans} />
            </h4>
          );
        }
        if (first.kind === 'paragraph') {
          return (
            <p key={i} className="mb-2 text-sm text-foreground">
              <Spans spans={first.spans} />
            </p>
          );
        }
        return (
          <ul key={i} className="my-1 list-disc space-y-1.5 pl-5 text-sm text-foreground">
            {group.map((bullet, j) => (
              <li key={j}>
                <Spans spans={bullet.spans} />
              </li>
            ))}
          </ul>
        );
      })}
    </div>
  );
};
