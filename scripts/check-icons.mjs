// SPDX-License-Identifier: GPL-3.0-only
// Copyright (C) 2026 PolySaver contributors

/**
 * Validates that PolySaver's app icons match macOS sizing and centering rules
 * so the Dock icon never regresses to an undersized or off-center tile.
 *
 * Checks `src-tauri/icons/icon.png` on every OS, and also extracts and checks
 * `icon_512x512@2x.png` from `src-tauri/icons/icon.icns` when run on macOS.
 */

import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { inflateSync } from 'node:zlib';

const MIN_OPAQUE_RATIO = 0.72;
const MAX_OPAQUE_RATIO = 0.88;
const MAX_MARGIN_ASYMMETRY = 0.04;
const OPAQUE_ALPHA_THRESHOLD = 250;

function readPngRgba(filePath) {
  const data = readFileSync(filePath);
  const signature = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
  if (data.length < 8 || !data.subarray(0, 8).equals(signature)) {
    throw new Error(`${filePath} is not a valid PNG file`);
  }

  let pos = 8;
  let ihdr = null;
  const idatParts = [];
  while (pos < data.length) {
    const length = data.readUInt32BE(pos);
    const type = data.subarray(pos + 4, pos + 8).toString('ascii');
    const chunk = data.subarray(pos + 8, pos + 8 + length);
    if (type === 'IHDR') ihdr = chunk;
    if (type === 'IDAT') idatParts.push(chunk);
    if (type === 'IEND') break;
    pos += 12 + length;
  }

  if (!ihdr) throw new Error(`${filePath} is missing IHDR chunk`);
  const width = ihdr.readUInt32BE(0);
  const height = ihdr.readUInt32BE(4);
  const bitDepth = ihdr[8];
  const colorType = ihdr[9];
  if (bitDepth !== 8 || colorType !== 6) {
    throw new Error(
      `${filePath} must be 8-bit RGBA PNG (got bitDepth=${bitDepth}, colorType=${colorType})`,
    );
  }

  const raw = inflateSync(Buffer.concat(idatParts));
  const bpp = 4;
  const stride = width * bpp;
  const rows = [];
  let offset = 0;

  for (let y = 0; y < height; y += 1) {
    const filter = raw[offset++];
    const row = Buffer.from(raw.subarray(offset, offset + stride));
    offset += stride;
    const prev = rows[y - 1] ?? Buffer.alloc(stride);

    if (filter === 1) {
      for (let i = bpp; i < stride; i += 1) row[i] = (row[i] + row[i - bpp]) & 0xff;
    } else if (filter === 2) {
      for (let i = 0; i < stride; i += 1) row[i] = (row[i] + prev[i]) & 0xff;
    } else if (filter === 3) {
      for (let i = 0; i < stride; i += 1) {
        const left = i >= bpp ? row[i - bpp] : 0;
        row[i] = (row[i] + ((left + prev[i]) >> 1)) & 0xff;
      }
    } else if (filter === 4) {
      for (let i = 0; i < stride; i += 1) {
        const a = i >= bpp ? row[i - bpp] : 0;
        const b = prev[i];
        const c = i >= bpp ? prev[i - bpp] : 0;
        const p = a + b - c;
        const pa = Math.abs(p - a);
        const pb = Math.abs(p - b);
        const pc = Math.abs(p - c);
        const pred = pa <= pb && pa <= pc ? a : pb <= pc ? b : c;
        row[i] = (row[i] + pred) & 0xff;
      }
    } else if (filter !== 0) {
      throw new Error(`${filePath} uses unsupported PNG filter ${filter}`);
    }
    rows.push(row);
  }

  return { width, height, rows };
}

function measureOpaqueBounds(filePath, minSize) {
  const { width, height, rows } = readPngRgba(filePath);
  if (width !== height || width < minSize) {
    throw new Error(`${filePath} must be square and >= ${minSize}x${minSize} (got ${width}x${height})`);
  }

  let minX = width;
  let maxX = -1;
  let minY = height;
  let maxY = -1;
  for (let y = 0; y < height; y += 1) {
    const row = rows[y];
    for (let x = 0; x < width; x += 1) {
      if (row[x * 4 + 3] >= OPAQUE_ALPHA_THRESHOLD) {
        if (x < minX) minX = x;
        if (x > maxX) maxX = x;
        if (y < minY) minY = y;
        if (y > maxY) maxY = y;
      }
    }
  }

  if (maxX < minX || maxY < minY) {
    throw new Error(`${filePath} contains no opaque pixels`);
  }

  const boxW = maxX - minX + 1;
  const boxH = maxY - minY + 1;
  const ratioW = boxW / width;
  const ratioH = boxH / height;
  const marginL = minX;
  const marginR = width - 1 - maxX;
  const marginT = minY;
  const marginB = height - 1 - maxY;
  const asymX = Math.abs(marginL - marginR) / width;
  const asymY = Math.abs(marginT - marginB) / height;

  const summary =
    `${width}x${height} opaque=${boxW}x${boxH} (${(ratioW * 100).toFixed(1)}% x ${(ratioH * 100).toFixed(1)}%) ` +
    `margins L=${marginL} R=${marginR} T=${marginT} B=${marginB}`;

  if (
    ratioW < MIN_OPAQUE_RATIO ||
    ratioW > MAX_OPAQUE_RATIO ||
    ratioH < MIN_OPAQUE_RATIO ||
    ratioH > MAX_OPAQUE_RATIO
  ) {
    throw new Error(
      `${filePath} opaque tile ratio out of range [${MIN_OPAQUE_RATIO * 100}%, ${MAX_OPAQUE_RATIO * 100}%]: ${summary}`,
    );
  }

  if (asymX > MAX_MARGIN_ASYMMETRY || asymY > MAX_MARGIN_ASYMMETRY) {
    throw new Error(
      `${filePath} icon is off-center (max asymmetry ${MAX_MARGIN_ASYMMETRY * 100}%): ${summary}`,
    );
  }

  console.log(`[OK] ${summary} (${filePath})`);
}

const iconPng = resolve('src-tauri/icons/icon.png');
measureOpaqueBounds(iconPng, 512);

if (process.platform === 'darwin') {
  const tempDir = mkdtempSync(join(tmpdir(), 'polysaver-icon-check-'));
  try {
    const iconsetDir = join(tempDir, 'app.iconset');
    execFileSync('iconutil', ['-c', 'iconset', resolve('src-tauri/icons/icon.icns'), '-o', iconsetDir]);
    measureOpaqueBounds(join(iconsetDir, 'icon_512x512@2x.png'), 1024);
  } finally {
    rmSync(tempDir, { recursive: true, force: true });
  }
}
