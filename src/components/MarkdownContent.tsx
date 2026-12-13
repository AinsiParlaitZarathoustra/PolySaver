// SPDX-License-Identifier: GPL-3.0-only
// Copyright (C) 2026 PolySaver contributors

import React from 'react';
import { Badge } from '@/components/ui/badge';
import { Separator } from '@/components/ui/separator';

interface MarkdownAction {
  onClick: () => void;
  ariaLabel?: string;
}

interface MarkdownContentProps {
  content: string;
  /** Map of custom action links (e.g. "polysaver://preferences") to handlers. */
  actions?: Record<string, MarkdownAction>;
}

type InlineToken =
  | { kind: 'text'; text: string }
  | { kind: 'bold'; text: string }
  | { kind: 'italic'; text: string }
  | { kind: 'code'; text: string }
  | { kind: 'action'; label: string; href: string };

const INLINE_RE = /\[([^\]]+)\]\(([^)]+)\)|\*\*([^*]+)\*\*|\*([^*]+)\*|`([^`]+)`/g;

function parseInline(raw: string): InlineToken[] {
  const tokens: InlineToken[] = [];
  let lastIndex = 0;

  for (const match of raw.matchAll(INLINE_RE)) {
    const idx = match.index ?? 0;
    if (idx > lastIndex) {
      tokens.push({ kind: 'text', text: raw.slice(lastIndex, idx) });
    }
    if (match[1] !== undefined && match[2] !== undefined) {
      tokens.push({ kind: 'action', label: match[1], href: match[2] });
    } else if (match[3] !== undefined) {
      tokens.push({ kind: 'bold', text: match[3] });
    } else if (match[4] !== undefined) {
      tokens.push({ kind: 'italic', text: match[4] });
    } else if (match[5] !== undefined) {
      tokens.push({ kind: 'code', text: match[5] });
    }
    lastIndex = idx + match[0].length;
  }

  if (lastIndex < raw.length) {
    tokens.push({ kind: 'text', text: raw.slice(lastIndex) });
  }
  return tokens;
}

const InlineTokens: React.FC<{
  text: string;
  actions?: Record<string, MarkdownAction>;
}> = ({ text, actions }) => {
  const tokens = parseInline(text);
  return (
    <>
      {tokens.map((tok, i) => {
        switch (tok.kind) {
          case 'bold':
            return <strong key={i}>{tok.text}</strong>;
          case 'italic':
            return <em key={i}>{tok.text}</em>;
          case 'code':
            return (
              <code
                key={i}
                className="rounded bg-muted px-1 py-0.5 font-mono text-xs text-foreground"
              >
                {tok.text}
              </code>
            );
          case 'action': {
            const action = actions?.[tok.href];
            if (action) {
              return (
                <button
                  key={i}
                  type="button"
                  onClick={action.onClick}
                  aria-label={action.ariaLabel}
                  className="cursor-pointer font-medium text-primary hover:underline"
                >
                  {tok.label}
                </button>
              );
            }
            return <React.Fragment key={i}>{tok.label}</React.Fragment>;
          }
          default:
            return <React.Fragment key={i}>{tok.text}</React.Fragment>;
        }
      })}
    </>
  );
};

interface HeadingBadge {
  tone: 'primary' | 'muted';
  label: string;
}

const BADGE_RE = /\s*\{badge:(primary|muted):([^}]+)\}\s*$/;

function extractHeadingBadge(raw: string): { title: string; badge?: HeadingBadge } {
  const match = raw.match(BADGE_RE);
  if (!match) return { title: raw };
  return {
    title: raw.slice(0, match.index).trimEnd(),
    badge: {
      tone: match[1] as 'primary' | 'muted',
      label: match[2],
    },
  };
}

type Block =
  | { kind: 'h2'; text: string; badge?: HeadingBadge }
  | { kind: 'h3'; text: string; badge?: HeadingBadge }
  | { kind: 'h4'; text: string; badge?: HeadingBadge }
  | { kind: 'hr' }
  | { kind: 'ul'; items: string[] }
  | { kind: 'p'; lines: string[] };

function parseBlocks(markdown: string): Block[] {
  const blocks: Block[] = [];
  const rawLines = markdown.replace(/\r\n/g, '\n').split('\n');

  let i = 0;
  while (i < rawLines.length) {
    const trimmed = rawLines[i].trim();
    if (!trimmed) {
      i += 1;
      continue;
    }

    if (/^-{3,}$/.test(trimmed)) {
      blocks.push({ kind: 'hr' });
      i += 1;
      continue;
    }

    const headingMatch = trimmed.match(/^(#{2,4})\s+(.+)$/);
    if (headingMatch) {
      const level = headingMatch[1].length;
      const { title, badge } = extractHeadingBadge(headingMatch[2]);
      blocks.push({
        kind: level === 2 ? 'h2' : level === 3 ? 'h3' : 'h4',
        text: title,
        badge,
      });
      i += 1;
      continue;
    }

    if (/^[-*]\s+/.test(trimmed)) {
      const items: string[] = [];
      while (i < rawLines.length && /^[-*]\s+/.test(rawLines[i].trim())) {
        items.push(rawLines[i].trim().replace(/^[-*]\s+/, ''));
        i += 1;
      }
      blocks.push({ kind: 'ul', items });
      continue;
    }

    // Group contiguous non-empty text lines into one paragraph block (each line
    // rendered individually so numbered steps stay cleanly separated).
    const lines: string[] = [];
    while (
      i < rawLines.length &&
      rawLines[i].trim() !== '' &&
      !/^#{2,4}\s+/.test(rawLines[i].trim()) &&
      !/^-{3,}$/.test(rawLines[i].trim()) &&
      !/^[-*]\s+/.test(rawLines[i].trim())
    ) {
      lines.push(rawLines[i].trim());
      i += 1;
    }
    blocks.push({ kind: 'p', lines });
  }

  return blocks;
}

/**
 * Safe, zero-dependency Markdown renderer for in-app documentation.
 * Never injects raw HTML; renders headings, badges, dividers, lists, and
 * whitelisted in-app action links using official shadcn/ui primitives.
 */
export const MarkdownContent: React.FC<MarkdownContentProps> = ({ content, actions }) => {
  const blocks = parseBlocks(content);

  return (
    <div className="flex flex-col gap-3 [&>*:first-child]:mt-0">
      {blocks.map((block, idx) => {
        if (block.kind === 'hr') {
          return <Separator key={idx} className="my-2" />;
        }

        if (block.kind === 'h2') {
          return (
            <h3 key={idx} className="mt-2 text-lg font-bold text-foreground">
              {block.text}
            </h3>
          );
        }

        if (block.kind === 'h3') {
          return (
            <h4 key={idx} className="mt-2 text-base font-bold text-foreground">
              {block.text}
            </h4>
          );
        }

        if (block.kind === 'h4') {
          return (
            <div key={idx} className="mt-1 flex items-center gap-2">
              <h4 className="text-sm font-bold text-foreground">{block.text}</h4>
              {block.badge && (
                <Badge
                  variant="outline"
                  className={
                    block.badge.tone === 'primary'
                      ? 'h-5 border-primary/50 text-[0.7rem] font-semibold text-primary'
                      : 'h-5 text-[0.7rem] font-semibold text-muted-foreground'
                  }
                >
                  {block.badge.label}
                </Badge>
              )}
            </div>
          );
        }

        if (block.kind === 'ul') {
          return (
            <ul key={idx} className="list-disc space-y-1 pl-5 text-sm text-muted-foreground">
              {block.items.map((item, j) => (
                <li key={j}>
                  <InlineTokens text={item} actions={actions} />
                </li>
              ))}
            </ul>
          );
        }

        return (
          <div key={idx} className="space-y-1">
            {block.lines.map((line, j) => (
              <p key={j} className="text-sm text-muted-foreground">
                <InlineTokens text={line} actions={actions} />
              </p>
            ))}
          </div>
        );
      })}
    </div>
  );
};
