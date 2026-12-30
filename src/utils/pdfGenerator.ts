import type { Brief, Priority } from '../types';
import { formatShortDate, slugifyFilename } from './formatters';
import { OFFICIAL_LOGO_CREAM, OFFICIAL_MARK_WHITE } from './officialLogoAsset';

function base64ToBytes(base64: string): Uint8Array {
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

function asciiToBytes(text: string): Uint8Array {
  const bytes = new Uint8Array(text.length);
  for (let i = 0; i < text.length; i++) {
    bytes[i] = text.charCodeAt(i) & 0xff;
  }
  return bytes;
}

function concatBytes(chunks: Uint8Array[]): Uint8Array {
  let total = 0;
  for (const c of chunks) total += c.length;
  const out = new Uint8Array(total);
  let pos = 0;
  for (const c of chunks) {
    out.set(c, pos);
    pos += c.length;
  }
  return out;
}

function bytesToLatin1String(bytes: Uint8Array): string {
  const parts: string[] = [];
  const chunkSize = 0x8000;
  for (let i = 0; i < bytes.length; i += chunkSize) {
    parts.push(String.fromCharCode(...bytes.subarray(i, i + chunkSize)));
  }
  return parts.join('');
}

function drawImageXObject(
  cmds: string[],
  name: string,
  x: number,
  y: number,
  w: number,
  h: number
): void {
  cmds.push(`q ${fmt(w)} 0 0 ${fmt(h)} ${fmt(x)} ${fmt(y)} cm /${name} Do Q`);
}

const PAGE_WIDTH = 595.28; // A4 width (pt)
const PAGE_HEIGHT = 841.89; // A4 height (pt)
const MARGIN_X = 46;
const CONTENT_WIDTH = PAGE_WIDTH - MARGIN_X * 2;
const CONTENT_TOP_Y = 772;
const BOTTOM_LIMIT = 60;

// Approximate Helvetica advance widths in 1/1000 em for accurate point-based wrapping.
const HELVETICA_WIDTHS: Record<string, number> = {
  ' ': 278, '!': 278, '"': 355, '#': 556, '$': 556, '%': 889, '&': 667, "'": 191,
  '(': 333, ')': 333, '*': 389, '+': 584, ',': 278, '-': 333, '.': 278, '/': 278,
  '0': 556, '1': 556, '2': 556, '3': 556, '4': 556, '5': 556, '6': 556, '7': 556,
  '8': 556, '9': 556, ':': 278, ';': 278, '<': 584, '=': 584, '>': 584, '?': 556,
  '@': 1015,
  'A': 667, 'B': 667, 'C': 722, 'D': 722, 'E': 667, 'F': 611, 'G': 778, 'H': 722,
  'I': 278, 'J': 500, 'K': 667, 'L': 556, 'M': 833, 'N': 722, 'O': 778, 'P': 667,
  'Q': 778, 'R': 722, 'S': 667, 'T': 611, 'U': 722, 'V': 667, 'W': 944, 'X': 667,
  'Y': 667, 'Z': 611,
  '[': 278, '\\': 278, ']': 278, '^': 469, '_': 556, '`': 333,
  'a': 556, 'b': 556, 'c': 500, 'd': 556, 'e': 556, 'f': 278, 'g': 556, 'h': 556,
  'i': 222, 'j': 222, 'k': 500, 'l': 222, 'm': 833, 'n': 556, 'o': 556, 'p': 556,
  'q': 556, 'r': 333, 's': 500, 't': 278, 'u': 556, 'v': 500, 'w': 722, 'x': 500,
  'y': 500, 'z': 500,
  '{': 334, '|': 260, '}': 334, '~': 584,
};

function sanitizePdfText(input: string): string {
  return input
    .replace(/[\u2018\u2019\u2032]/g, "'")
    .replace(/[\u201C\u201D\u2033]/g, '"')
    .replace(/[\u2013\u2014\u2212]/g, '-')
    .replace(/\u2022|\u00B7/g, '-')
    .replace(/\u2026/g, '...')
    .replace(/\u2192/g, '->')
    .replace(/\u00A0/g, ' ')
    .replace(/[^\x20-\x7E\r\n]/g, ' ');
}

function escapePdfString(input: string): string {
  return sanitizePdfText(input)
    .replace(/\r?\n/g, ' ')
    .replace(/\\/g, '\\\\')
    .replace(/\(/g, '\\(')
    .replace(/\)/g, '\\)');
}

function fmt(n: number): string {
  return Number.isInteger(n) ? String(n) : n.toFixed(2).replace(/\.?0+$/, '');
}

function measureTextWidth(text: string, fontSize: number, bold = false): number {
  const clean = sanitizePdfText(text).replace(/\r?\n/g, ' ');
  let units = 0;
  for (let i = 0; i < clean.length; i++) {
    units += HELVETICA_WIDTHS[clean[i]] ?? 556;
  }
  const scale = bold ? 1.045 : 1.0;
  return (units / 1000) * fontSize * scale;
}

function truncateToWidth(text: string, maxWidth: number, fontSize: number, bold = false): string {
  const clean = sanitizePdfText(text).replace(/\r?\n/g, ' ').trim();
  if (measureTextWidth(clean, fontSize, bold) <= maxWidth) return clean;
  const ellipsis = '...';
  let result = clean;
  while (result.length > 0 && measureTextWidth(result + ellipsis, fontSize, bold) > maxWidth) {
    result = result.slice(0, -1).trimEnd();
  }
  return result ? result + ellipsis : ellipsis;
}

function splitLongToken(token: string, maxWidth: number, fontSize: number, bold: boolean): string[] {
  const chunks: string[] = [];
  let part = '';
  for (let i = 0; i < token.length; i++) {
    const next = part + token[i];
    if (part && measureTextWidth(next, fontSize, bold) > maxWidth) {
      chunks.push(part);
      part = token[i];
    } else {
      part = next;
    }
  }
  if (part) chunks.push(part);
  return chunks;
}

function wrapTextByWidth(
  text: string,
  maxWidth: number,
  fontSize: number,
  bold = false
): string[] {
  const clean = sanitizePdfText(text).replace(/\r\n/g, '\n').replace(/\r/g, '\n');
  if (!clean.trim()) return [];
  const paragraphs = clean.split('\n');
  const lines: string[] = [];

  for (const para of paragraphs) {
    const trimmed = para.trim();
    if (!trimmed) {
      if (lines.length > 0 && lines[lines.length - 1] !== '') {
        lines.push('');
      }
      continue;
    }
    const words = trimmed.split(/\s+/);
    let currentLine = '';

    for (const word of words) {
      const candidate = currentLine ? `${currentLine} ${word}` : word;
      if (measureTextWidth(candidate, fontSize, bold) <= maxWidth) {
        currentLine = candidate;
        continue;
      }

      if (currentLine) {
        lines.push(currentLine);
        currentLine = '';
      }

      if (measureTextWidth(word, fontSize, bold) <= maxWidth) {
        currentLine = word;
      } else {
        const chunks = splitLongToken(word, maxWidth, fontSize, bold);
        for (let i = 0; i < chunks.length - 1; i++) {
          lines.push(chunks[i]);
        }
        currentLine = chunks[chunks.length - 1] || '';
      }
    }
    if (currentLine) lines.push(currentLine);
  }

  while (lines.length > 0 && lines[lines.length - 1] === '') lines.pop();
  return lines;
}

function roundedRectPath(x: number, y: number, w: number, h: number, r: number): string {
  const cr = Math.min(r, w / 2, h / 2);
  const k = 0.55228475 * cr;
  return [
    `${fmt(x + cr)} ${fmt(y)} m`,
    `${fmt(x + w - cr)} ${fmt(y)} l`,
    `${fmt(x + w - cr + k)} ${fmt(y)} ${fmt(x + w)} ${fmt(y + cr - k)} ${fmt(x + w)} ${fmt(y + cr)} c`,
    `${fmt(x + w)} ${fmt(y + h - cr)} l`,
    `${fmt(x + w)} ${fmt(y + h - cr + k)} ${fmt(x + w - cr + k)} ${fmt(y + h)} ${fmt(x + w - cr)} ${fmt(y + h)} c`,
    `${fmt(x + cr)} ${fmt(y + h)} l`,
    `${fmt(x + cr - k)} ${fmt(y + h)} ${fmt(x)} ${fmt(y + h - cr + k)} ${fmt(x)} ${fmt(y + h - cr)} c`,
    `${fmt(x)} ${fmt(y + cr)} l`,
    `${fmt(x)} ${fmt(y + cr - k)} ${fmt(x + cr - k)} ${fmt(y)} ${fmt(x + cr)} ${fmt(y)} c`,
    'h',
  ].join(' ');
}

function circlePath(cx: number, cy: number, r: number): string {
  const k = 0.55228475 * r;
  return [
    `${fmt(cx + r)} ${fmt(cy)} m`,
    `${fmt(cx + r)} ${fmt(cy + k)} ${fmt(cx + k)} ${fmt(cy + r)} ${fmt(cx)} ${fmt(cy + r)} c`,
    `${fmt(cx - k)} ${fmt(cy + r)} ${fmt(cx - r)} ${fmt(cy + k)} ${fmt(cx - r)} ${fmt(cy)} c`,
    `${fmt(cx - r)} ${fmt(cy - k)} ${fmt(cx - k)} ${fmt(cy - r)} ${fmt(cx)} ${fmt(cy - r)} c`,
    `${fmt(cx + k)} ${fmt(cy - r)} ${fmt(cx + r)} ${fmt(cy - k)} ${fmt(cx + r)} ${fmt(cy)} c`,
    'h',
  ].join(' ');
}

function drawText(
  cmds: string[],
  text: string,
  x: number,
  y: number,
  font: 'F1' | 'F2' | 'F3',
  size: number,
  rgb: string
): void {
  cmds.push(`BT /${font} ${fmt(size)} Tf ${rgb} rg ${fmt(x)} ${fmt(y)} Td (${escapePdfString(text)}) Tj ET`);
}

function drawRightText(
  cmds: string[],
  text: string,
  rightX: number,
  y: number,
  font: 'F1' | 'F2' | 'F3',
  size: number,
  rgb: string
): void {
  const w = measureTextWidth(text, size, font === 'F2');
  drawText(cmds, text, rightX - w, y, font, size, rgb);
}

function drawFlowbriefLogo(cmds: string[], x: number, y: number, size: number): void {
  const r = size * 0.24;
  // Base purple square with blue lower-right layered accent
  cmds.push(`q ${roundedRectPath(x, y, size, size, r)} W n`);
  cmds.push(`0.545 0.361 0.965 rg ${fmt(x)} ${fmt(y)} ${fmt(size)} ${fmt(size)} re f`);
  cmds.push(`0.231 0.510 0.965 rg ${fmt(x)} ${fmt(y)} m ${fmt(x + size)} ${fmt(y)} l ${fmt(x + size)} ${fmt(y + size * 0.78)} l ${fmt(x + size * 0.16)} ${fmt(y)} l h f`);
  cmds.push(`0.427 0.251 0.902 rg ${fmt(x + size * 0.42)} ${fmt(y + size * 0.55)} m ${fmt(x + size)} ${fmt(y + size)} l ${fmt(x + size * 0.18)} ${fmt(y + size)} l h f`);
  cmds.push('Q');

  // Subtle white inner border highlight
  cmds.push(`0.85 0.88 1 RG 0.5 w ${roundedRectPath(x, y, size, size, r)} S`);

  // Minimal vector flow glyph (3 clean staggered rounded bars)
  const lx = x + size * 0.22;
  const lh = size * 0.1;
  cmds.push(`1 1 1 rg ${roundedRectPath(lx, y + size * 0.64, size * 0.56, lh, lh / 2)} f`);
  cmds.push(`1 1 1 rg ${roundedRectPath(lx, y + size * 0.45, size * 0.42, lh, lh / 2)} f`);
  cmds.push(`0.84 0.90 1 rg ${roundedRectPath(lx, y + size * 0.26, size * 0.28, lh, lh / 2)} f`);
}

function drawCheckmark(cmds: string[], x: number, y: number, size: number): void {
  cmds.push(
    `1 1 1 RG ${fmt(Math.max(1.2, size * 0.15))} w 1 J 1 j ` +
      `${fmt(x + size * 0.22)} ${fmt(y + size * 0.50)} m ` +
      `${fmt(x + size * 0.43)} ${fmt(y + size * 0.29)} l ` +
      `${fmt(x + size * 0.79)} ${fmt(y + size * 0.72)} l S`
  );
}

interface ChipStyle {
  bg: string;
  border: string;
  fg: string;
}

const PRIORITY_STYLES: Record<Priority, ChipStyle> = {
  High: { bg: '0.996 0.949 0.949', border: '0.973 0.757 0.757', fg: '0.725 0.110 0.110' },
  Medium: { bg: '1.000 0.984 0.922', border: '0.988 0.855 0.502', fg: '0.678 0.314 0.031' },
  Low: { bg: '0.937 0.965 1.000', border: '0.749 0.859 0.996', fg: '0.114 0.306 0.847' },
};

type StatusTone = 'purple' | 'blue' | 'green' | 'amber' | 'slate';

const TONE_STYLES: Record<StatusTone, ChipStyle> = {
  purple: { bg: '0.961 0.953 1.000', border: '0.827 0.769 0.988', fg: '0.427 0.157 0.851' },
  blue: { bg: '0.937 0.965 1.000', border: '0.749 0.859 0.996', fg: '0.114 0.306 0.847' },
  green: { bg: '0.925 0.992 0.957', border: '0.643 0.925 0.761', fg: '0.082 0.502 0.239' },
  amber: { bg: '1.000 0.984 0.922', border: '0.988 0.855 0.502', fg: '0.706 0.325 0.035' },
  slate: { bg: '0.957 0.965 0.976', border: '0.824 0.855 0.906', fg: '0.278 0.333 0.412' },
};

function drawChip(
  cmds: string[],
  x: number,
  y: number,
  label: string,
  style: ChipStyle,
  fontSize = 6.7,
  fixedWidth?: number,
  height = 14.5
): number {
  const text = label.toUpperCase();
  const tw = measureTextWidth(text, fontSize, true);
  const w = fixedWidth ?? tw + 12;
  cmds.push(`${style.bg} rg ${style.border} RG 0.6 w ${roundedRectPath(x, y, w, height, 3.2)} B`);
  const tx = x + (w - tw) / 2;
  const ty = y + (height - fontSize) / 2 + 1.1;
  drawText(cmds, text, tx, ty, 'F2', fontSize, style.fg);
  return w;
}

function formatRequirementSource(source: 'original' | 'clarification' | 'manual'): string {
  if (source === 'clarification') return 'Clarification Answer';
  if (source === 'manual') return 'Manual Entry';
  return 'Original Request';
}

function buildFactualExecutiveSummary(brief: Brief): string[] {
  const answeredCount = brief.questionsToAskClient.filter(
    (q) => q.status === 'answered' && q.answer.trim().length > 0
  ).length;
  const pendingCount = brief.questionsToAskClient.length - answeredCount;
  const openUnclear = brief.unclearRequirements.filter((u) => !u.resolved).length;
  const openDecisions = brief.decisionsStillNeeded.filter((d) => !d.resolved).length;
  const doneDeliverables = brief.deliverablesChecklist.filter((d) => d.completed).length;

  const cleanOrig = sanitizePdfText(brief.originalRequest).replace(/\s+/g, ' ').trim();
  const excerpt =
    cleanOrig.length > 260 ? `${cleanOrig.slice(0, 257).trimEnd()}...` : cleanOrig;

  const p1 = excerpt
    ? `This requirements brief documents "${brief.title}" based strictly on the submitted original request and confirmed client clarifications. Submitted request excerpt: "${excerpt}"`
    : `This requirements brief documents "${brief.title}" based strictly on the submitted project record.`;

  const statusParts: string[] = [
    `${brief.confirmedRequirements.length} confirmed requirement${brief.confirmedRequirements.length === 1 ? '' : 's'}`,
    `${openUnclear} open unclear item${openUnclear === 1 ? '' : 's'}`,
    `${openDecisions} pending decision${openDecisions === 1 ? '' : 's'}`,
    `${answeredCount} of ${brief.questionsToAskClient.length} client question${brief.questionsToAskClient.length === 1 ? '' : 's'} answered`,
  ];
  if (pendingCount > 0) {
    statusParts.push(`${pendingCount} awaiting client reply`);
  }
  if (brief.deliverablesChecklist.length > 0) {
    statusParts.push(
      `${doneDeliverables} of ${brief.deliverablesChecklist.length} deliverables marked done`
    );
  }

  const p2 = `Current status is ${brief.status}. Recorded snapshot: ${statusParts.join(', ')}.`;
  return [p1, p2];
}

function getBriefStatusTone(status: Brief['status']): StatusTone {
  if (status === 'Final Brief Ready') return 'green';
  if (status === 'Requirements Updated') return 'blue';
  if (status === 'Clarification Pending') return 'amber';
  return 'purple';
}

/**
 * Generates an agency-grade, print-ready A4 PDF 1.4 document with zero external dependencies.
 */
export function buildBriefPdfBytes(brief: Brief): Uint8Array {
  const pages: string[][] = [];
  let current: string[] = [];
  let y = CONTENT_TOP_Y;

  const preparedDate = formatShortDate(brief.updatedAt || brief.createdAt);
  const confirmedCount = brief.confirmedRequirements.length;
  const openUnclearCount = brief.unclearRequirements.filter((u) => !u.resolved).length;
  const openDecisionsCount = brief.decisionsStillNeeded.filter((d) => !d.resolved).length;
  const answeredQuestionsCount = brief.questionsToAskClient.filter(
    (q) => q.status === 'answered' && q.answer.trim().length > 0
  ).length;
  const totalQuestionsCount = brief.questionsToAskClient.length;
  const pendingQuestionsCount = totalQuestionsCount - answeredQuestionsCount;
  const completedDeliverables = brief.deliverablesChecklist.filter((d) => d.completed).length;
  const totalDeliverables = brief.deliverablesChecklist.length;

  const renderCoverPage = () => {
    current = [];
    pages.push(current);

    const heroHeight = 468;
    const heroBottom = PAGE_HEIGHT - heroHeight; // 373.89
    const headerRuleY = PAGE_HEIGHT - 112;
    const metaTopRuleY = heroBottom + 84;

    // Dark Midnight Intelligence cover hero block with clipped geometric vector motif
    current.push(`q 0 ${fmt(heroBottom)} ${fmt(PAGE_WIDTH)} ${fmt(heroHeight)} re W n`);
    current.push(`0.031 0.043 0.086 rg 0 ${fmt(heroBottom)} ${fmt(PAGE_WIDTH)} ${fmt(heroHeight)} re f`);

    // Subtle layered geometric arcs & diagonal architectural planes
    current.push(`0.058 0.072 0.152 rg ${circlePath(PAGE_WIDTH - 24, PAGE_HEIGHT - 70, 305)} f`);
    current.push(`0.084 0.068 0.215 rg ${circlePath(PAGE_WIDTH + 10, PAGE_HEIGHT - 60, 210)} f`);
    current.push(`0.044 0.088 0.188 rg ${circlePath(72, heroBottom + 8, 185)} f`);
    current.push(`0.190 0.130 0.390 RG 0.85 w ${circlePath(PAGE_WIDTH + 10, PAGE_HEIGHT - 60, 250)} S`);
    current.push(`0.125 0.215 0.415 RG 0.65 w ${circlePath(PAGE_WIDTH + 10, PAGE_HEIGHT - 60, 345)} S`);

    // Subtle top-right diagonal highlight ribbon
    current.push(`0.115 0.085 0.275 rg ${fmt(PAGE_WIDTH - 190)} ${fmt(PAGE_HEIGHT)} m ${fmt(PAGE_WIDTH)} ${fmt(PAGE_HEIGHT)} l ${fmt(PAGE_WIDTH)} ${fmt(PAGE_HEIGHT - 150)} l h f`);

    // Far-left electric purple -> blue vertical spine accent
    current.push(`0.545 0.361 0.965 rg 0 ${fmt(heroBottom + heroHeight * 0.42)} 4 ${fmt(heroHeight * 0.58)} re f`);
    current.push(`0.231 0.510 0.965 rg 0 ${fmt(heroBottom)} 4 ${fmt(heroHeight * 0.42)} re f`);

    // Hairline horizontal dividers inside cover hero
    current.push(`0.165 0.205 0.320 RG 0.55 w ${fmt(MARGIN_X)} ${fmt(headerRuleY)} m ${fmt(PAGE_WIDTH - MARGIN_X)} ${fmt(headerRuleY)} l S`);
    current.push(`0.165 0.205 0.320 RG 0.55 w ${fmt(MARGIN_X)} ${fmt(metaTopRuleY)} m ${fmt(PAGE_WIDTH - MARGIN_X)} ${fmt(metaTopRuleY)} l S`);
    current.push('Q');

    // Dual-tone electric purple + electric blue seam separating hero and white panel
    current.push(`0.545 0.361 0.965 rg 0 ${fmt(heroBottom - 4)} ${fmt(PAGE_WIDTH * 0.58)} 4 re f`);
    current.push(`0.231 0.510 0.965 rg ${fmt(PAGE_WIDTH * 0.58)} ${fmt(heroBottom - 4)} ${fmt(PAGE_WIDTH * 0.42)} 4 re f`);

    // Top Brand Lockup featuring the official uploaded FLOWBRIEF AI logo
    const badgeW = 60;
    const badgeH = 64;
    const badgeX = MARGIN_X;
    const badgeY = PAGE_HEIGHT - 96;
    current.push(
      `1 0.976 0.937 rg 0.910 0.871 0.788 RG 0.75 w ${roundedRectPath(badgeX, badgeY, badgeW, badgeH, 7)} B`
    );
    const logoAspect = OFFICIAL_LOGO_CREAM.width / OFFICIAL_LOGO_CREAM.height;
    const logoDrawW = 51;
    const logoDrawH = logoDrawW / logoAspect;
    drawImageXObject(
      current,
      'ImLogoCream',
      badgeX + (badgeW - logoDrawW) / 2,
      badgeY + (badgeH - logoDrawH) / 2,
      logoDrawW,
      logoDrawH
    );

    drawText(current, 'FLOWBRIEF AI', MARGIN_X + badgeW + 14, PAGE_HEIGHT - 61, 'F2', 16.5, '1 1 1');
    drawText(
      current,
      'Turn Vague Ideas into Clear Project Briefs.',
      MARGIN_X + badgeW + 14,
      PAGE_HEIGHT - 78,
      'F1',
      8.8,
      '0.78 0.82 0.90'
    );
    drawRightText(
      current,
      'CLIENT DELIVERABLE',
      PAGE_WIDTH - MARGIN_X,
      PAGE_HEIGHT - 66,
      'F2',
      7.4,
      '0.74 0.72 0.98'
    );

    // Vertically centered Project Title lockup inside main hero focal zone
    const titleMaxW = CONTENT_WIDTH - 22;
    const titleText = sanitizePdfText(brief.title).trim() || 'Untitled Project Brief';
    let titleSize = 33;
    let titleLines = wrapTextByWidth(titleText, titleMaxW, titleSize, true);
    if (titleLines.length > 2) {
      titleSize = 28;
      titleLines = wrapTextByWidth(titleText, titleMaxW, titleSize, true);
    }
    if (titleLines.length > 3) {
      titleSize = 23.5;
      titleLines = wrapTextByWidth(titleText, titleMaxW, titleSize, true);
    }
    if (titleLines.length > 4) {
      titleSize = 20;
      titleLines = wrapTextByWidth(titleText, titleMaxW, titleSize, true);
    }
    if (titleLines.length > 4) {
      titleLines = [
        ...titleLines.slice(0, 3),
        truncateToWidth(titleLines.slice(3).join(' '), titleMaxW, titleSize, true),
      ];
    }

    const titleLeading = titleSize * 1.2;
    const kickerBlockH = 22;
    const titleBlockH = titleLines.length * titleLeading;
    const subtitleBlockH = 22;
    const totalLockupH = kickerBlockH + titleBlockH + subtitleBlockH;
    const focalCenterY = (headerRuleY + metaTopRuleY) / 2;
    const lockupTopY = focalCenterY + totalLockupH / 2 - 4;
    const lockupBottomY = lockupTopY - totalLockupH + 6;
    const spineMidY = (lockupTopY + lockupBottomY) / 2;

    // Electric purple -> blue vertical accent bar framing the title lockup
    current.push(`0.545 0.361 0.965 rg ${fmt(MARGIN_X)} ${fmt(spineMidY)} 3.2 ${fmt(lockupTopY - spineMidY + 4)} re f`);
    current.push(`0.231 0.510 0.965 rg ${fmt(MARGIN_X)} ${fmt(lockupBottomY)} 3.2 ${fmt(spineMidY - lockupBottomY)} re f`);

    // Kicker
    drawText(
      current,
      'PROJECT REQUIREMENTS BRIEF',
      MARGIN_X + 18,
      lockupTopY - 4,
      'F2',
      8.5,
      '0.71 0.76 0.99'
    );

    // Project Title
    let ty = lockupTopY - 12 - titleSize;
    for (const line of titleLines) {
      drawText(current, line, MARGIN_X + 18, ty, 'F2', titleSize, '1 1 1');
      ty -= titleLeading;
    }

    // Concise subtitle below title
    drawText(
      current,
      'Structured Scope, Decisions & Client Clarification Record',
      MARGIN_X + 18,
      ty + titleLeading - 22,
      'F1',
      9.4,
      '0.74 0.79 0.88'
    );

    // Clean 3-column Metadata Band inside bottom of hero
    const metaLabelY = metaTopRuleY - 27;
    const metaValY = metaTopRuleY - 50;
    const col1X = MARGIN_X;
    const col2X = MARGIN_X + 186;
    const colDivider1X = MARGIN_X + 168;
    const colDivider2X = MARGIN_X + 344;

    current.push(`0.165 0.205 0.320 RG 0.55 w ${fmt(colDivider1X)} ${fmt(heroBottom + 24)} m ${fmt(colDivider1X)} ${fmt(heroBottom + 62)} l S`);
    current.push(`0.165 0.205 0.320 RG 0.55 w ${fmt(colDivider2X)} ${fmt(heroBottom + 24)} m ${fmt(colDivider2X)} ${fmt(heroBottom + 62)} l S`);

    const statusStyle: Record<StatusTone, ChipStyle> = {
      purple: { bg: '0.165 0.125 0.310', border: '0.545 0.361 0.965', fg: '0.880 0.830 1.000' },
      blue: { bg: '0.095 0.165 0.305', border: '0.320 0.560 0.950', fg: '0.780 0.880 1.000' },
      green: { bg: '0.070 0.215 0.145', border: '0.200 0.700 0.420', fg: '0.720 0.970 0.830' },
      amber: { bg: '0.245 0.165 0.065', border: '0.880 0.620 0.180', fg: '0.995 0.890 0.640' },
      slate: { bg: '0.130 0.160 0.230', border: '0.360 0.420 0.540', fg: '0.860 0.890 0.930' },
    };
    const tone = getBriefStatusTone(brief.status);

    drawText(current, 'DOCUMENT STATUS', col1X, metaLabelY, 'F2', 6.8, '0.62 0.67 0.79');
    drawChip(current, col1X, metaValY - 4, brief.status, statusStyle[tone], 7.1, undefined, 16.5);

    drawText(current, 'PREPARED DATE', col2X, metaLabelY, 'F2', 6.8, '0.62 0.67 0.79');
    drawText(current, preparedDate, col2X, metaValY, 'F2', 10.2, '1 1 1');

    drawRightText(current, 'DOCUMENT TYPE', PAGE_WIDTH - MARGIN_X, metaLabelY, 'F2', 6.8, '0.62 0.67 0.79');
    drawRightText(current, 'Project Requirements Brief', PAGE_WIDTH - MARGIN_X, metaValY, 'F2', 9.8, '0.94 0.96 1');

    // Lower white editorial section — Document Snapshot Grid
    drawText(current, 'DOCUMENT SNAPSHOT', MARGIN_X, heroBottom - 40, 'F2', 8.0, '0.380 0.140 0.780');
    current.push(`0.84 0.87 0.93 RG 0.6 w ${fmt(MARGIN_X)} ${fmt(heroBottom - 48)} m ${fmt(PAGE_WIDTH - MARGIN_X)} ${fmt(heroBottom - 48)} l S`);

    const metaCards: Array<{ label: string; value: string; accent: string }> = [
      { label: 'PREPARED DATE', value: preparedDate, accent: '0.545 0.361 0.965' },
      { label: 'DOCUMENT STATUS', value: brief.status, accent: '0.231 0.510 0.965' },
      {
        label: 'CONFIRMED REQUIREMENTS',
        value: `${confirmedCount} item${confirmedCount === 1 ? '' : 's'}`,
        accent: '0.086 0.639 0.290',
      },
      {
        label: 'UNCLEAR ITEMS',
        value: openUnclearCount > 0 ? `${openUnclearCount} open` : 'All addressed',
        accent: openUnclearCount > 0 ? '0.961 0.620 0.043' : '0.086 0.639 0.290',
      },
      {
        label: 'DELIVERABLES CHECKLIST',
        value: `${completedDeliverables} / ${totalDeliverables} done`,
        accent: '0.231 0.510 0.965',
      },
      {
        label: 'CLIENT QUESTIONS',
        value: `${answeredQuestionsCount} / ${totalQuestionsCount} answered`,
        accent: pendingQuestionsCount > 0 ? '0.961 0.620 0.043' : '0.086 0.639 0.290',
      },
    ];

    const colGap = 14;
    const rowGap = 13;
    const cols = 3;
    const cardW = (CONTENT_WIDTH - colGap * (cols - 1)) / cols;
    const cardH = 52;
    const gridTopY = heroBottom - 66;

    metaCards.forEach((card, idx) => {
      const col = idx % cols;
      const row = Math.floor(idx / cols);
      const cx = MARGIN_X + col * (cardW + colGap);
      const cy = gridTopY - row * (cardH + rowGap) - cardH;

      current.push(`0.976 0.980 0.992 rg 0.85 0.88 0.93 RG 0.6 w ${roundedRectPath(cx, cy, cardW, cardH, 4)} B`);
      current.push(`${card.accent} rg ${fmt(cx)} ${fmt(cy + cardH - 2.6)} ${fmt(cardW)} 2.6 re f`);
      drawText(current, card.label, cx + 11, cy + 33.5, 'F2', 6.5, '0.34 0.39 0.48');
      drawText(
        current,
        truncateToWidth(card.value, cardW - 22, 10.6, true),
        cx + 11,
        cy + 14,
        'F2',
        10.6,
        '0.06 0.08 0.14'
      );
    });

    // Contents Overview directory (compact, two columns)
    const tocTopY = gridTopY - 2 * (cardH + rowGap) - 28;
    drawText(current, 'INSIDE THIS BRIEF', MARGIN_X, tocTopY, 'F2', 8.0, '0.380 0.140 0.780');
    current.push(`0.84 0.87 0.93 RG 0.6 w ${fmt(MARGIN_X)} ${fmt(tocTopY - 8)} m ${fmt(PAGE_WIDTH - MARGIN_X)} ${fmt(tocTopY - 8)} l S`);

    const tocEntries = [
      ['00', 'Executive Summary'],
      ['01', 'Confirmed Requirements'],
      ['02', 'Unclear Requirements / Missing Details'],
      ['03', 'Decisions Still Needed'],
      ['04', 'Original Request (Verbatim)'],
      ['05', 'Deliverables Checklist'],
      ['06', 'Questions to Ask the Client'],
      ['+', 'Change Summary & Notes'],
    ];
    const tocColW = (CONTENT_WIDTH - 26) / 2;
    tocEntries.forEach(([num, label], idx) => {
      const col = idx < 4 ? 0 : 1;
      const row = idx % 4;
      const tx = MARGIN_X + col * (tocColW + 26);
      const lineY = tocTopY - 28 - row * 20;
      drawText(current, num, tx, lineY, 'F2', 8.3, '0.470 0.240 0.900');
      drawText(current, label, tx + 22, lineY, 'F1', 8.8, '0.15 0.19 0.27');
      current.push(`0.89 0.92 0.95 RG 0.45 w ${fmt(tx)} ${fmt(lineY - 5.5)} m ${fmt(tx + tocColW)} ${fmt(lineY - 5.5)} l S`);
    });

    // Cover Footer
    current.push(`0.84 0.87 0.93 RG 0.6 w ${fmt(MARGIN_X)} 48 m ${fmt(PAGE_WIDTH - MARGIN_X)} 48 l S`);
    drawText(
      current,
      'FLOWBRIEF AI  -  Turn Vague Ideas into Clear Project Briefs.',
      MARGIN_X,
      32,
      'F1',
      7.7,
      '0.34 0.39 0.48'
    );
    drawRightText(
      current,
      'Step 1 Local Prototype Export',
      PAGE_WIDTH - MARGIN_X,
      32,
      'F1',
      7.7,
      '0.34 0.39 0.48'
    );
  };

  const pushContentPage = () => {
    current = [];
    pages.push(current);

    // Running Header with official FLOWBRIEF AI mark
    const headerRuleY = PAGE_HEIGHT - 46;
    drawImageXObject(current, 'ImMarkWhite', MARGIN_X, PAGE_HEIGHT - 40.5, 14, 14);
    drawText(current, 'FLOWBRIEF AI', MARGIN_X + 18, PAGE_HEIGHT - 36, 'F2', 8.0, '0.427 0.157 0.851');
    current.push(`0.545 0.361 0.965 rg ${fmt(MARGIN_X + 84)} ${fmt(PAGE_HEIGHT - 35)} 2.5 2.5 re f`);
    const headerTitle = truncateToWidth(brief.title, 236, 7.8, false);
    drawText(current, headerTitle, MARGIN_X + 93, PAGE_HEIGHT - 36, 'F1', 7.8, '0.32 0.37 0.46');
    drawRightText(
      current,
      'PROJECT REQUIREMENTS BRIEF',
      PAGE_WIDTH - MARGIN_X,
      PAGE_HEIGHT - 36,
      'F2',
      7.0,
      '0.38 0.43 0.52'
    );

    // Dual subtle accent strip on header left
    current.push(`0.545 0.361 0.965 rg ${fmt(MARGIN_X)} ${fmt(headerRuleY)} 36 1.5 re f`);
    current.push(`0.231 0.510 0.965 rg ${fmt(MARGIN_X + 36)} ${fmt(headerRuleY)} 22 1.5 re f`);
    current.push(`0.85 0.88 0.93 RG 0.5 w ${fmt(MARGIN_X + 58)} ${fmt(headerRuleY + 0.5)} m ${fmt(PAGE_WIDTH - MARGIN_X)} ${fmt(headerRuleY + 0.5)} l S`);

    y = CONTENT_TOP_Y;
  };

  const ensureSpace = (needed: number) => {
    if (y - needed < BOTTOM_LIMIT) {
      pushContentPage();
    }
  };

  const addSectionHeading = (numLabel: string, title: string, subtitle?: string, minBodyHeight = 36) => {
    const headingHeight = subtitle ? 44 : 31;
    ensureSpace(headingHeight + minBodyHeight);

    y -= 6;
    drawText(current, numLabel, MARGIN_X, y, 'F2', 8.0, '0.470 0.240 0.900');
    drawText(current, title, MARGIN_X + (numLabel ? 22 : 0), y - 0.5, 'F2', 12.2, '0.05 0.07 0.13');
    y -= 7;
    current.push(`0.545 0.361 0.965 rg ${fmt(MARGIN_X)} ${fmt(y)} 24 1.8 re f`);
    current.push(`0.231 0.510 0.965 rg ${fmt(MARGIN_X + 24)} ${fmt(y)} 14 1.8 re f`);
    current.push(`0.84 0.87 0.92 RG 0.55 w ${fmt(MARGIN_X + 38)} ${fmt(y + 0.7)} m ${fmt(PAGE_WIDTH - MARGIN_X)} ${fmt(y + 0.7)} l S`);
    y -= 13;

    if (subtitle) {
      drawText(current, subtitle, MARGIN_X, y, 'F1', 8.2, '0.33 0.38 0.47');
      y -= 13;
    }
  };

  const addParagraph = (
    text: string,
    opts?: { font?: 'F1' | 'F2' | 'F3'; size?: number; leading?: number; color?: string; xOffset?: number; maxWidth?: number; gapAfter?: number }
  ) => {
    const font = opts?.font ?? 'F1';
    const size = opts?.size ?? 9.1;
    const leading = opts?.leading ?? 13.2;
    const color = opts?.color ?? '0.16 0.20 0.27';
    const xOffset = opts?.xOffset ?? 0;
    const maxWidth = opts?.maxWidth ?? CONTENT_WIDTH - xOffset;
    const lines = wrapTextByWidth(text, maxWidth, size, font === 'F2');
    if (lines.length === 0) return;

    for (const line of lines) {
      if (line === '') {
        ensureSpace(7);
        y -= 6.5;
        continue;
      }
      ensureSpace(leading + 2);
      drawText(current, line, MARGIN_X + xOffset, y, font, size, color);
      y -= leading;
    }
    y -= opts?.gapAfter ?? 5;
  };

  // --- PAGE 1: COVER ---
  renderCoverPage();

  // --- PAGE 2+: CONTENT ---
  pushContentPage();

  // Executive Summary (strictly factual, zero invented details)
  addSectionHeading(
    '00',
    'Executive Summary',
    'Compiled strictly from the submitted original request and confirmed clarification responses.',
    96
  );

  const summaryParagraphs = buildFactualExecutiveSummary(brief);
  const summaryLinesList = summaryParagraphs.map((p) => wrapTextByWidth(p, CONTENT_WIDTH - 28, 9.1, false));
  const summaryTextHeight =
    summaryLinesList.reduce((sum, lines) => sum + lines.length * 13.4, 0) + (summaryParagraphs.length - 1) * 7;
  const summaryBoxH = summaryTextHeight + 22;

  ensureSpace(summaryBoxH + 54);
  const boxBottom = y - summaryBoxH + 6;
  current.push(`0.973 0.976 0.996 rg 0.85 0.87 0.95 RG 0.6 w ${roundedRectPath(MARGIN_X, boxBottom, CONTENT_WIDTH, summaryBoxH, 4)} B`);
  current.push(`0.545 0.361 0.965 rg ${fmt(MARGIN_X)} ${fmt(boxBottom)} 3.2 ${fmt(summaryBoxH)} re f`);

  let sy = y - 11.5;
  summaryLinesList.forEach((lines, pIdx) => {
    for (const line of lines) {
      drawText(current, line, MARGIN_X + 15, sy, 'F1', 9.1, '0.15 0.19 0.27');
      sy -= 13.4;
    }
    if (pIdx < summaryLinesList.length - 1) sy -= 7;
  });
  y = boxBottom - 14;

  // Compact factual KPI strip below Executive Summary
  const kpiItems = [
    { label: 'CONFIRMED', value: String(confirmedCount), accent: '0.086 0.639 0.290' },
    { label: 'UNCLEAR OPEN', value: String(openUnclearCount), accent: openUnclearCount > 0 ? '0.961 0.620 0.043' : '0.086 0.639 0.290' },
    { label: 'DECISIONS OPEN', value: String(openDecisionsCount), accent: openDecisionsCount > 0 ? '0.961 0.620 0.043' : '0.086 0.639 0.290' },
    { label: 'QUESTIONS PENDING', value: String(pendingQuestionsCount), accent: pendingQuestionsCount > 0 ? '0.961 0.620 0.043' : '0.086 0.639 0.290' },
  ];
  const kpiGap = 10;
  const kpiW = (CONTENT_WIDTH - kpiGap * 3) / 4;
  const kpiH = 38;
  ensureSpace(kpiH + 16);
  kpiItems.forEach((kpi, idx) => {
    const kx = MARGIN_X + idx * (kpiW + kpiGap);
    const ky = y - kpiH + 6;
    current.push(`1 1 1 rg 0.87 0.90 0.94 RG 0.55 w ${roundedRectPath(kx, ky, kpiW, kpiH, 3.5)} B`);
    current.push(`${kpi.accent} rg ${fmt(kx + 8)} ${fmt(ky + kpiH - 2.5)} ${fmt(kpiW - 16)} 2 re f`);
    drawText(current, kpi.value, kx + 10, ky + 19, 'F2', 13, '0.07 0.09 0.15');
    drawText(current, kpi.label, kx + 10, ky + 7.5, 'F2', 6.3, '0.42 0.47 0.56');
  });
  y -= kpiH + 16;

  // --- SECTION 01: CONFIRMED REQUIREMENTS ---
  const drawReqTableHeader = () => {
    const h = 21;
    current.push(`0.067 0.094 0.153 rg ${fmt(MARGIN_X)} ${fmt(y - h + 6)} ${fmt(CONTENT_WIDTH)} ${fmt(h)} re f`);
    const textY = y - 8;
    drawText(current, '#', MARGIN_X + 9, textY, 'F2', 7.2, '0.88 0.91 0.98');
    drawText(current, 'REQUIREMENT', MARGIN_X + 34, textY, 'F2', 7.2, '0.88 0.91 0.98');
    drawText(current, 'SOURCE', MARGIN_X + 340, textY, 'F2', 7.2, '0.88 0.91 0.98');
    drawText(current, 'PRIORITY', MARGIN_X + 436, textY, 'F2', 7.2, '0.88 0.91 0.98');
    y -= h;
  };

  addSectionHeading(
    '01',
    'Confirmed Requirements',
    'Verified scope items from the original request, client clarifications, or manual additions.',
    52
  );

  if (brief.confirmedRequirements.length === 0) {
    addParagraph('No confirmed requirements recorded yet.', { font: 'F3', color: '0.42 0.47 0.56', gapAfter: 14 });
  } else {
    ensureSpace(50);
    drawReqTableHeader();
    brief.confirmedRequirements.forEach((req, idx) => {
      const descMaxW = 294;
      const lines = wrapTextByWidth(req.text, descMaxW, 8.9, false);
      const rowH = Math.max(25, lines.length * 12.2 + 11);
      if (y - rowH < BOTTOM_LIMIT) {
        pushContentPage();
        drawReqTableHeader();
      }
      const rowBottom = y - rowH + 6;
      const bg = idx % 2 === 0 ? '1 1 1' : '0.973 0.980 0.992';
      current.push(`${bg} rg ${fmt(MARGIN_X)} ${fmt(rowBottom)} ${fmt(CONTENT_WIDTH)} ${fmt(rowH)} re f`);
      current.push(`0.89 0.91 0.95 RG 0.45 w ${fmt(MARGIN_X)} ${fmt(rowBottom)} m ${fmt(PAGE_WIDTH - MARGIN_X)} ${fmt(rowBottom)} l S`);

      const topLineY = y - 8;
      drawText(current, String(idx + 1).padStart(2, '0'), MARGIN_X + 9, topLineY, 'F2', 8.0, '0.427 0.157 0.851');
      let ly = topLineY;
      for (const line of lines) {
        drawText(current, line, MARGIN_X + 34, ly, 'F1', 8.9, '0.12 0.16 0.23');
        ly -= 12.2;
      }

      const sourceLabel = formatRequirementSource(req.source);
      drawText(current, sourceLabel, MARGIN_X + 340, topLineY, 'F1', 7.8, '0.36 0.41 0.50');
      drawChip(current, MARGIN_X + 436, y - 12.8, req.priority, PRIORITY_STYLES[req.priority], 6.4, 54, 14);
      y -= rowH;
    });
    y -= 16;
  }

  // --- SECTION 02: UNCLEAR REQUIREMENTS / MISSING DETAILS ---
  const firstUnclearH =
    brief.unclearRequirements.length > 0
      ? Math.max(
          28,
          wrapTextByWidth(brief.unclearRequirements[0].text, CONTENT_WIDTH - 160, 8.9, false).length * 12.4 + 12
        ) + 8
      : 32;
  addSectionHeading(
    '02',
    'Unclear Requirements / Missing Details',
    'Items flagged as incomplete or ambiguous, kept strictly separate from confirmed requirements.',
    firstUnclearH
  );

  if (brief.unclearRequirements.length === 0) {
    addParagraph('No unclear requirements currently flagged.', { font: 'F3', color: '0.42 0.47 0.56', gapAfter: 14 });
  } else {
    brief.unclearRequirements.forEach((item) => {
      const textMaxW = CONTENT_WIDTH - 160;
      const lines = wrapTextByWidth(item.text, textMaxW, 8.9, false);
      const cardH = Math.max(28, lines.length * 12.4 + 12);
      ensureSpace(cardH + 6);

      const bottom = y - cardH + 6;
      const bg = item.resolved ? '0.969 0.988 0.976' : '1.000 0.988 0.953';
      const border = item.resolved ? '0.800 0.910 0.840' : '0.965 0.855 0.625';
      const bar = item.resolved ? '0.086 0.639 0.290' : '0.961 0.620 0.043';

      current.push(`${bg} rg ${border} RG 0.55 w ${roundedRectPath(MARGIN_X, bottom, CONTENT_WIDTH, cardH, 3.5)} B`);
      current.push(`${bar} rg ${fmt(MARGIN_X)} ${fmt(bottom)} 3 ${fmt(cardH)} re f`);

      let ly = y - 8.5;
      const textColor = item.resolved ? '0.36 0.42 0.48' : '0.16 0.19 0.26';
      for (const line of lines) {
        drawText(current, line, MARGIN_X + 12, ly, 'F1', 8.9, textColor);
        ly -= 12.4;
      }

      drawChip(
        current,
        PAGE_WIDTH - MARGIN_X - 134,
        y - 14.5,
        item.resolved ? 'Resolved' : 'Needs Detail',
        TONE_STYLES[item.resolved ? 'green' : 'amber'],
        6.2,
        66,
        14
      );
      drawChip(
        current,
        PAGE_WIDTH - MARGIN_X - 62,
        y - 14.5,
        item.priority,
        PRIORITY_STYLES[item.priority],
        6.2,
        52,
        14
      );
      y -= cardH + 6;
    });
    y -= 10;
  }

  // --- SECTION 03: DECISIONS STILL NEEDED ---
  const firstDecisionH = (() => {
    const dec = brief.decisionsStillNeeded[0];
    if (!dec) return 32;
    const textMaxW = CONTENT_WIDTH - 178;
    const mainLines = wrapTextByWidth(dec.text, textMaxW, 8.9, false);
    const noteLines =
      dec.resolved && dec.resolutionNote?.trim()
        ? wrapTextByWidth(`Decision: ${dec.resolutionNote.trim()}`, textMaxW, 8.2, false)
        : [];
    return Math.max(29, mainLines.length * 12.3 + (noteLines.length ? noteLines.length * 11.2 + 5 : 0) + 12) + 8;
  })();
  addSectionHeading(
    '03',
    'Decisions Still Needed',
    'Key product, scope, or delivery approvals requiring explicit client confirmation.',
    firstDecisionH
  );

  if (brief.decisionsStillNeeded.length === 0) {
    addParagraph('No open decisions remaining.', { font: 'F3', color: '0.42 0.47 0.56', gapAfter: 14 });
  } else {
    brief.decisionsStillNeeded.forEach((dec, idx) => {
      const textMaxW = CONTENT_WIDTH - 178;
      const mainLines = wrapTextByWidth(dec.text, textMaxW, 8.9, false);
      const noteLines =
        dec.resolved && dec.resolutionNote?.trim()
          ? wrapTextByWidth(`Decision: ${dec.resolutionNote.trim()}`, textMaxW, 8.2, false)
          : [];
      const rowH = Math.max(
        29,
        mainLines.length * 12.3 + (noteLines.length ? noteLines.length * 11.2 + 5 : 0) + 12
      );
      ensureSpace(rowH + 6);

      const bottom = y - rowH + 6;
      const bg = dec.resolved ? '0.969 0.988 0.976' : '1 1 1';
      const border = dec.resolved ? '0.785 0.905 0.830' : '0.865 0.895 0.935';
      current.push(`${bg} rg ${border} RG 0.55 w ${roundedRectPath(MARGIN_X, bottom, CONTENT_WIDTH, rowH, 3.5)} B`);
      drawText(current, `D${idx + 1}`, MARGIN_X + 10, y - 9, 'F2', 8.0, dec.resolved ? '0.082 0.502 0.239' : '0.427 0.157 0.851');

      let ly = y - 8.5;
      for (const line of mainLines) {
        drawText(current, line, MARGIN_X + 34, ly, 'F1', 8.9, dec.resolved ? '0.35 0.40 0.47' : '0.13 0.17 0.24');
        ly -= 12.3;
      }
      if (noteLines.length > 0) {
        ly -= 2;
        for (const nLine of noteLines) {
          drawText(current, nLine, MARGIN_X + 34, ly, 'F3', 8.2, '0.082 0.502 0.239');
          ly -= 11.2;
        }
      }

      drawChip(
        current,
        PAGE_WIDTH - MARGIN_X - 130,
        y - 14.5,
        dec.resolved ? 'Decided' : 'Pending',
        TONE_STYLES[dec.resolved ? 'green' : 'amber'],
        6.2,
        60,
        14
      );
      drawChip(
        current,
        PAGE_WIDTH - MARGIN_X - 62,
        y - 14.5,
        dec.priority,
        PRIORITY_STYLES[dec.priority],
        6.2,
        52,
        14
      );
      y -= rowH + 6;
    });
    y -= 10;
  }

  // --- SECTION 04: ORIGINAL REQUEST (VERBATIM, MULTI-PAGE SAFE) ---
  addSectionHeading(
    '04',
    'Original Request',
    'Preserved verbatim as originally submitted so source context is never lost.',
    56
  );

  const origLines = wrapTextByWidth(brief.originalRequest, CONTENT_WIDTH - 34, 9.2, false);
  if (origLines.length === 0) {
    addParagraph('No original request text recorded.', { font: 'F3', color: '0.42 0.47 0.56', gapAfter: 14 });
  } else {
    const lineStep = 13.4;
    let cursor = 0;
    let chunkIdx = 0;

    while (cursor < origLines.length) {
      const headerLabelH = 17;
      const available = y - BOTTOM_LIMIT - 22;
      if (available < headerLabelH + lineStep * 2) {
        pushContentPage();
        continue;
      }

      const maxLinesHere = Math.max(1, Math.floor((available - headerLabelH) / lineStep));
      const slice = origLines.slice(cursor, cursor + maxLinesHere);
      const isContinuation = chunkIdx > 0;
      const boxH =
        headerLabelH +
        slice.reduce((h, l) => h + (l === '' ? 7 : lineStep), 0) +
        14;
      const bottom = y - boxH + 6;

      current.push(`0.965 0.957 0.996 rg 0.855 0.825 0.965 RG 0.6 w ${roundedRectPath(MARGIN_X, bottom, CONTENT_WIDTH, boxH, 4)} B`);
      current.push(`0.545 0.361 0.965 rg ${fmt(MARGIN_X)} ${fmt(bottom)} 3.4 ${fmt(boxH)} re f`);

      const caption = isContinuation
        ? 'ORIGINAL REQUEST (CONTINUED)'
        : 'PRESERVED VERBATIM QUOTE';
      drawText(current, caption, MARGIN_X + 16, y - 9, 'F2', 6.8, '0.427 0.157 0.851');

      let qy = y - 24;
      for (const line of slice) {
        if (line === '') {
          qy -= 7;
          continue;
        }
        drawText(current, line, MARGIN_X + 16, qy, 'F1', 9.2, '0.14 0.16 0.24');
        qy -= lineStep;
      }

      y = bottom - 12;
      cursor += slice.length;
      chunkIdx++;
    }
    y -= 6;
  }

  // --- SECTION 05: DELIVERABLES CHECKLIST ---
  const drawDeliverablesHeader = () => {
    const h = 21;
    current.push(`0.067 0.094 0.153 rg ${fmt(MARGIN_X)} ${fmt(y - h + 6)} ${fmt(CONTENT_WIDTH)} ${fmt(h)} re f`);
    const textY = y - 8;
    drawText(current, 'DONE', MARGIN_X + 9, textY, 'F2', 7.2, '0.88 0.91 0.98');
    drawText(current, 'DELIVERABLE', MARGIN_X + 42, textY, 'F2', 7.2, '0.88 0.91 0.98');
    drawText(current, 'PRIORITY', MARGIN_X + 372, textY, 'F2', 7.2, '0.88 0.91 0.98');
    drawText(current, 'STATUS', MARGIN_X + 440, textY, 'F2', 7.2, '0.88 0.91 0.98');
    y -= h;
  };

  addSectionHeading(
    '05',
    'Deliverables Checklist',
    totalDeliverables > 0
      ? `${completedDeliverables} of ${totalDeliverables} deliverables currently completed.`
      : 'Actionable project deliverables tracked for handoff.',
    52
  );

  if (totalDeliverables === 0) {
    addParagraph('No deliverables added yet.', { font: 'F3', color: '0.42 0.47 0.56', gapAfter: 14 });
  } else {
    ensureSpace(50);
    drawDeliverablesHeader();
    brief.deliverablesChecklist.forEach((item, idx) => {
      const descMaxW = 318;
      const lines = wrapTextByWidth(item.text, descMaxW, 8.9, false);
      const rowH = Math.max(25, lines.length * 12.2 + 11);
      if (y - rowH < BOTTOM_LIMIT) {
        pushContentPage();
        drawDeliverablesHeader();
      }
      const bottom = y - rowH + 6;
      const bg = idx % 2 === 0 ? '1 1 1' : '0.973 0.980 0.992';
      current.push(`${bg} rg ${fmt(MARGIN_X)} ${fmt(bottom)} ${fmt(CONTENT_WIDTH)} ${fmt(rowH)} re f`);
      current.push(`0.89 0.91 0.95 RG 0.45 w ${fmt(MARGIN_X)} ${fmt(bottom)} m ${fmt(PAGE_WIDTH - MARGIN_X)} ${fmt(bottom)} l S`);

      // Vector Checkbox
      const bx = MARGIN_X + 12;
      const by = y - 12.5;
      if (item.completed) {
        current.push(`0.086 0.639 0.290 rg ${roundedRectPath(bx, by, 10.5, 10.5, 2)} f`);
        drawCheckmark(current, bx, by, 10.5);
      } else {
        current.push(`1 1 1 rg 0.58 0.64 0.72 RG 0.85 w ${roundedRectPath(bx, by, 10.5, 10.5, 2)} B`);
      }

      let ly = y - 8;
      const textColor = item.completed ? '0.40 0.45 0.52' : '0.12 0.16 0.23';
      for (const line of lines) {
        drawText(current, line, MARGIN_X + 42, ly, 'F1', 8.9, textColor);
        ly -= 12.2;
      }

      drawChip(current, MARGIN_X + 372, y - 12.8, item.priority, PRIORITY_STYLES[item.priority], 6.4, 54, 14);
      drawChip(
        current,
        MARGIN_X + 440,
        y - 12.8,
        item.completed ? 'Done' : 'Open',
        TONE_STYLES[item.completed ? 'green' : 'slate'],
        6.4,
        52,
        14
      );
      y -= rowH;
    });
    y -= 16;
  }

  // --- SECTION 06: QUESTIONS TO ASK THE CLIENT ---
  const firstQuestionH = (() => {
    const q = brief.questionsToAskClient[0];
    if (!q) return 36;
    const answered = q.status === 'answered' && q.answer.trim().length > 0;
    const innerW = CONTENT_WIDTH - 24;
    const qLines = wrapTextByWidth(q.question, innerW - 62, 9.1, true);
    const aLines = wrapTextByWidth(answered ? q.answer.trim() : 'Pending', innerW - 86, 8.9, false);
    return 19 + Math.max(15, qLines.length * 12.8) + Math.max(21, aLines.length * 12.5 + 10) + 28;
  })();
  addSectionHeading(
    '06',
    'Questions to Ask the Client',
    'Direct question-and-answer log. Unanswered items remain marked Pending with no invented answers.',
    firstQuestionH
  );

  if (brief.questionsToAskClient.length === 0) {
    addParagraph('No client questions listed.', { font: 'F3', color: '0.42 0.47 0.56', gapAfter: 14 });
  } else {
    brief.questionsToAskClient.forEach((q, idx) => {
      const answered = q.status === 'answered' && q.answer.trim().length > 0;
      const answerDisplay = answered ? q.answer.trim() : 'Pending';
      const innerW = CONTENT_WIDTH - 24;
      const qLines = wrapTextByWidth(q.question, innerW - 62, 9.1, true);
      const aLines = wrapTextByWidth(answerDisplay, innerW - 86, 8.9, false);

      const topBarH = 19;
      const qBlockH = Math.max(15, qLines.length * 12.8);
      const aBlockH = Math.max(21, aLines.length * 12.5 + 10);
      const cardH = topBarH + qBlockH + aBlockH + 22;

      // Keep normal cards intact across pages; only split if single card exceeds full page height
      if (cardH < CONTENT_TOP_Y - BOTTOM_LIMIT - 16) {
        ensureSpace(cardH + 8);
      } else {
        ensureSpace(80);
      }

      const bottom = y - cardH + 6;
      const borderColor = answered ? '0.785 0.905 0.830' : '0.865 0.895 0.935';
      const accentBar = answered ? '0.086 0.639 0.290' : '0.961 0.620 0.043';

      current.push(`1 1 1 rg ${borderColor} RG 0.6 w ${roundedRectPath(MARGIN_X, bottom, CONTENT_WIDTH, cardH, 4)} B`);
      current.push(`${accentBar} rg ${fmt(MARGIN_X)} ${fmt(bottom)} 3.2 ${fmt(cardH)} re f`);

      // Card meta strip
      drawText(current, `Q${idx + 1}`, MARGIN_X + 12, y - 9.5, 'F2', 7.6, '0.427 0.157 0.851');
      drawText(
        current,
        sanitizePdfText(q.category).toUpperCase(),
        MARGIN_X + 30,
        y - 9.5,
        'F2',
        7.0,
        '0.44 0.49 0.58'
      );
      drawChip(
        current,
        PAGE_WIDTH - MARGIN_X - 74,
        y - 13.8,
        answered ? 'Answered' : 'Pending',
        TONE_STYLES[answered ? 'green' : 'amber'],
        6.2,
        64,
        13.5
      );
      current.push(`0.91 0.93 0.96 RG 0.45 w ${fmt(MARGIN_X + 12)} ${fmt(y - 18)} m ${fmt(PAGE_WIDTH - MARGIN_X - 10)} ${fmt(y - 18)} l S`);

      // QUESTION line
      let qy = y - 31.5;
      drawText(current, 'QUESTION:', MARGIN_X + 12, qy, 'F2', 7.4, '0.32 0.37 0.46');
      for (const line of qLines) {
        drawText(current, line, MARGIN_X + 74, qy, 'F2', 9.0, '0.09 0.12 0.20');
        qy -= 12.8;
      }

      // CLIENT ANSWER tinted box directly underneath
      const ansBoxTop = qy + 4.5;
      const ansBoxBottom = ansBoxTop - aBlockH;
      const ansBg = answered ? '0.945 0.992 0.965' : '0.996 0.984 0.949';
      const ansBorder = answered ? '0.800 0.922 0.847' : '0.961 0.875 0.678';
      current.push(`${ansBg} rg ${ansBorder} RG 0.5 w ${roundedRectPath(MARGIN_X + 12, ansBoxBottom, innerW, aBlockH, 3)} B`);

      const firstAnsY = ansBoxTop - 13.5;
      drawText(
        current,
        'CLIENT ANSWER:',
        MARGIN_X + 20,
        firstAnsY,
        'F2',
        7.0,
        answered ? '0.082 0.502 0.239' : '0.706 0.325 0.035'
      );

      let ay = firstAnsY;
      for (const line of aLines) {
        drawText(
          current,
          line,
          MARGIN_X + 98,
          ay,
          answered ? 'F1' : 'F3',
          8.9,
          answered ? '0.10 0.18 0.13' : '0.58 0.40 0.12'
        );
        ay -= 12.5;
      }

      y = bottom - 9;
    });
    y -= 6;
  }

  // --- OPTIONAL CHANGE SUMMARY ---
  if (brief.changeSummaries.length > 0) {
    addSectionHeading('07', 'Change Summary', 'Chronological record of updates applied to this brief.', 38);
    brief.changeSummaries.forEach((entry) => {
      const dateStr = formatShortDate(entry.timestamp);
      const lines = wrapTextByWidth(entry.description, CONTENT_WIDTH - 80, 8.6, false);
      const rowH = Math.max(18, lines.length * 12 + 6);
      ensureSpace(rowH + 3);
      current.push(`0.545 0.361 0.965 rg ${fmt(MARGIN_X + 2)} ${fmt(y - 4)} 3.2 3.2 re f`);
      drawText(current, dateStr, MARGIN_X + 12, y - 4, 'F2', 7.6, '0.42 0.47 0.56');
      let ly = y - 4;
      for (const line of lines) {
        drawText(current, line, MARGIN_X + 76, ly, 'F1', 8.6, '0.16 0.20 0.27');
        ly -= 12;
      }
      y -= rowH;
    });
    y -= 10;
  }

  // --- OPTIONAL FINAL BRIEF NOTES ---
  if (brief.finalBriefNotes.trim()) {
    addSectionHeading('+', 'Final Brief Notes', undefined, 38);
    addParagraph(brief.finalBriefNotes.trim(), { size: 9.0, leading: 13.0, gapAfter: 14 });
  }

  // --- OPTIONAL PROTOTYPE INSIGHTS (clearly marked as demo estimates) ---
  addSectionHeading(
    '*',
    'Optional Insights (Demo Estimates)',
    'Automated Step 1 prototype estimates for discussion only - not confirmed client facts.',
    54
  );

  // Subtle disclaimer strip
  ensureSpace(26);
  const discBottom = y - 16;
  current.push(`0.976 0.980 0.992 rg 0.84 0.87 0.92 RG 0.5 w ${roundedRectPath(MARGIN_X, discBottom, CONTENT_WIDTH, 20, 3)} B`);
  drawText(
    current,
    'NOTE: The estimates below are generated by the local prototype and should be reviewed before committing to scope or timeline.',
    MARGIN_X + 10,
    discBottom + 6.5,
    'F3',
    7.6,
    '0.38 0.43 0.52'
  );
  y = discBottom - 12;

  addParagraph(`Project Summary: ${brief.insights.projectSummary}`, { size: 8.8, leading: 12.6, gapAfter: 4 });
  addParagraph(
    `Estimated Complexity: ${brief.insights.estimatedComplexity} - ${brief.insights.complexityRationale}`,
    { size: 8.8, leading: 12.6, gapAfter: 6 }
  );

  const insightGroups: Array<[string, string[]]> = [
    ['Potential Risks', brief.insights.potentialRisks],
    ['Suggested Functional Scope', brief.insights.functionalRequirements],
    ['Suggested Non-Functional Scope', brief.insights.nonFunctionalRequirements],
  ];
  for (const [label, items] of insightGroups) {
    if (items.length === 0) continue;
    const text = items.map((s) => s.trim().replace(/[.;]+$/, '')).join('; ');
    const lines = wrapTextByWidth(text, CONTENT_WIDTH - 16, 8.5, false);
    ensureSpace(16 + lines.length * 11.8);
    drawText(current, label.toUpperCase(), MARGIN_X, y, 'F2', 7.2, '0.427 0.157 0.851');
    y -= 12;
    for (const line of lines) {
      drawText(current, line, MARGIN_X + 8, y, 'F1', 8.5, '0.24 0.28 0.36');
      y -= 11.8;
    }
    y -= 5;
  }

  // --- RUNNING FOOTERS ON CONTENT PAGES (Pages 2+) ---
  const totalPages = pages.length;
  for (let i = 1; i < totalPages; i++) {
    const p = pages[i];
    p.push(`0.84 0.87 0.93 RG 0.55 w ${fmt(MARGIN_X)} 44 m ${fmt(PAGE_WIDTH - MARGIN_X)} 44 l S`);
    drawImageXObject(p, 'ImMarkWhite', MARGIN_X, 26.5, 11.5, 11.5);
    drawText(
      p,
      'Prepared with FLOWBRIEF AI  -  Step 1 Local Prototype Export',
      MARGIN_X + 16,
      30,
      'F1',
      7.5,
      '0.34 0.39 0.48'
    );
    drawRightText(p, `Page ${i + 1} of ${totalPages}`, PAGE_WIDTH - MARGIN_X, 30, 'F2', 7.5, '0.24 0.28 0.36');
  }

  // --- ASSEMBLE BINARY-SAFE PDF 1.4 STRUCTURE ---
  const objects: Array<string | Uint8Array> = [];
  const addObject = (body: string | Uint8Array): number => {
    objects.push(body);
    return objects.length;
  };

  const buildImageObject = (
    width: number,
    height: number,
    jpegBytes: Uint8Array
  ): Uint8Array => {
    const header = asciiToBytes(
      `<< /Type /XObject /Subtype /Image /Width ${width} /Height ${height} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ${jpegBytes.length} >>\nstream\n`
    );
    const footer = asciiToBytes('\nendstream');
    return concatBytes([header, jpegBytes, footer]);
  };

  const catalogId = addObject(''); // 1
  const pagesId = addObject(''); // 2
  const fontRegularId = addObject('<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>'); // 3
  const fontBoldId = addObject('<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold >>'); // 4
  const fontItalicId = addObject('<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Oblique >>'); // 5
  const imgLogoCreamId = addObject(
    buildImageObject(
      OFFICIAL_LOGO_CREAM.width,
      OFFICIAL_LOGO_CREAM.height,
      base64ToBytes(OFFICIAL_LOGO_CREAM.base64)
    )
  );
  const imgMarkWhiteId = addObject(
    buildImageObject(
      OFFICIAL_MARK_WHITE.width,
      OFFICIAL_MARK_WHITE.height,
      base64ToBytes(OFFICIAL_MARK_WHITE.base64)
    )
  );

  const pageIds: number[] = [];
  for (const streamLines of pages) {
    const stream = streamLines.join('\n');
    const contentId = addObject(
      `<< /Length ${stream.length} >>\nstream\n${stream}\nendstream`
    );
    const pageId = addObject(
      `<< /Type /Page /Parent ${pagesId} 0 R /MediaBox [0 0 ${fmt(PAGE_WIDTH)} ${fmt(PAGE_HEIGHT)}] /Resources << /Font << /F1 ${fontRegularId} 0 R /F2 ${fontBoldId} 0 R /F3 ${fontItalicId} 0 R >> /XObject << /ImLogoCream ${imgLogoCreamId} 0 R /ImMarkWhite ${imgMarkWhiteId} 0 R >> >> /Contents ${contentId} 0 R >>`
    );
    pageIds.push(pageId);
  }

  objects[catalogId - 1] = `<< /Type /Catalog /Pages ${pagesId} 0 R >>`;
  objects[pagesId - 1] = `<< /Type /Pages /Kids [${pageIds.map((id) => `${id} 0 R`).join(' ')}] /Count ${pageIds.length} >>`;

  const chunks: Uint8Array[] = [asciiToBytes('%PDF-1.4\n')];
  let bytePos = chunks[0].length;
  const offsets: number[] = [0];

  const pushChunk = (chunk: Uint8Array) => {
    chunks.push(chunk);
    bytePos += chunk.length;
  };

  for (let i = 0; i < objects.length; i++) {
    offsets.push(bytePos);
    pushChunk(asciiToBytes(`${i + 1} 0 obj\n`));
    const body = objects[i];
    pushChunk(typeof body === 'string' ? asciiToBytes(body) : body);
    pushChunk(asciiToBytes('\nendobj\n'));
  }

  const xrefOffset = bytePos;
  let xref = `xref\n0 ${objects.length + 1}\n`;
  xref += '0000000000 65535 f \n';
  for (let i = 1; i <= objects.length; i++) {
    xref += `${String(offsets[i]).padStart(10, '0')} 00000 n \n`;
  }
  xref += `trailer\n<< /Size ${objects.length + 1} /Root ${catalogId} 0 R >>\nstartxref\n${xrefOffset}\n%%EOF`;
  pushChunk(asciiToBytes(xref));

  return concatBytes(chunks);
}

export function buildBriefPdfString(brief: Brief): string {
  return bytesToLatin1String(buildBriefPdfBytes(brief));
}

export function buildBriefPdfBlob(brief: Brief): Blob {
  const bytes = buildBriefPdfBytes(brief);
  return new Blob([bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer], {
    type: 'application/pdf',
  });
}

export function downloadBriefPdf(brief: Brief): string {
  const blob = buildBriefPdfBlob(brief);
  const filename = `${slugifyFilename(brief.title)}-brief.pdf`;
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = filename;
  document.body.appendChild(anchor);
  anchor.click();
  document.body.removeChild(anchor);
  setTimeout(() => URL.revokeObjectURL(url), 1500);
  return filename;
}

export function downloadTextFile(
  content: string,
  filename: string,
  mimeType: string
): void {
  const blob = new Blob([content], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = filename;
  document.body.appendChild(anchor);
  anchor.click();
  document.body.removeChild(anchor);
  setTimeout(() => URL.revokeObjectURL(url), 1500);
}
