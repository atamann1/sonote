import { formatDuration, formatShortDate } from './formatters';
import type { Translations } from './i18n';
import type { VoiceNote } from '../types/note';

function wrapLines(
  ctx: CanvasRenderingContext2D,
  text: string,
  maxWidth: number,
  maxLines: number,
): string[] {
  const words = text.replace(/\s+/g, ' ').trim().split(' ');
  const lines: string[] = [];
  let current = '';

  for (let i = 0; i < words.length; i++) {
    const word = words[i];
    const testLine = current ? `${current} ${word}` : word;
    if (ctx.measureText(testLine).width <= maxWidth) {
      current = testLine;
    } else {
      if (current) lines.push(current);
      current = word;
      if (lines.length === maxLines) {
        const last = lines[maxLines - 1];
        lines[maxLines - 1] = last.length > 3 ? `${last.slice(0, -1)}…` : `${last}…`;
        return lines;
      }
    }
  }
  if (current && lines.length < maxLines) {
    lines.push(current);
  }
  return lines;
}

export function downloadNoteShareCardPng(
  note: VoiceNote,
  t: Translations,
  isDark: boolean,
): void {
  const width = 1200;
  const height = 675;
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) return;

  // Palette respecting light/dark studio theme
  const bg = isDark ? '#090d16' : '#f8fafc';
  const cardBg = isDark ? '#111827' : '#ffffff';
  const border = isDark ? '#1e293b' : '#e2e8f0';
  const textPrimary = isDark ? '#f8fafc' : '#0f172a';
  const textSecondary = isDark ? '#cbd5e1' : '#334155';
  const textMuted = isDark ? '#94a3b8' : '#64748b';
  const accent = isDark ? '#60a5fa' : '#2563eb';

  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, width, height);

  // Outer studio card
  const pad = 48;
  const cardW = width - pad * 2;
  const cardH = height - pad * 2;
  ctx.fillStyle = cardBg;
  ctx.strokeStyle = border;
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.roundRect(pad, pad, cardW, cardH, 28);
  ctx.fill();
  ctx.stroke();

  const innerX = pad + 56;
  const maxContentW = cardW - 112;
  let y = pad + 64;

  // Top metadata line (unboxed)
  ctx.fillStyle = textMuted;
  ctx.font = '500 20px "Plus Jakarta Sans", sans-serif';
  const metaText = `${formatShortDate(note.createdAtMs, t.locale)}  ·  ${formatDuration(note.durationSec)}  ·  ${t.categories[note.category]}  ·  ${note.language}`;
  ctx.fillText(metaText, innerX, y);

  y += 52;

  // Title
  ctx.fillStyle = textPrimary;
  ctx.font = '700 40px "Outfit", sans-serif';
  const titleLines = wrapLines(ctx, note.title, maxContentW, 2);
  for (const line of titleLines) {
    ctx.fillText(line, innerX, y);
    y += 48;
  }

  y += 12;

  // Hairline divider
  ctx.strokeStyle = border;
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.moveTo(innerX, y);
  ctx.lineTo(innerX + maxContentW, y);
  ctx.stroke();

  y += 38;

  // Summary prose
  ctx.fillStyle = textSecondary;
  ctx.font = '400 24px "Plus Jakarta Sans", sans-serif';
  const summaryLines = wrapLines(ctx, note.summary || note.transcript, maxContentW, 5);
  for (const line of summaryLines) {
    ctx.fillText(line, innerX, y);
    y += 35;
  }

  // Up to 3 key points if space allows
  const remainingY = height - pad - 88 - y;
  if (note.keyPoints.length > 0 && remainingY > 70) {
    y += 18;
    const maxPts = Math.min(3, Math.floor(remainingY / 36));
    for (let i = 0; i < maxPts && i < note.keyPoints.length; i++) {
      ctx.fillStyle = accent;
      ctx.font = '600 20px "JetBrains Mono", monospace';
      ctx.fillText(`${String(i + 1).padStart(2, '0')}.`, innerX, y);

      ctx.fillStyle = textSecondary;
      ctx.font = '500 21px "Plus Jakarta Sans", sans-serif';
      const ptLine = wrapLines(ctx, note.keyPoints[i], maxContentW - 48, 1)[0] || '';
      ctx.fillText(ptLine, innerX + 46, y);
      y += 34;
    }
  }

  // Footer signature
  const footerY = height - pad - 36;
  ctx.fillStyle = textPrimary;
  ctx.font = '700 24px "Outfit", sans-serif';
  ctx.fillText('Sonote', innerX, footerY);

  ctx.fillStyle = textMuted;
  ctx.font = '500 18px "Plus Jakarta Sans", sans-serif';
  const styleLabel = t.summaryStyles[note.summaryStyle];
  const rightW = ctx.measureText(styleLabel).width;
  ctx.fillText(styleLabel, innerX + maxContentW - rightW, footerY);

  canvas.toBlob((blob) => {
    if (!blob) return;
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `${note.title.toLowerCase().replace(/[^a-z0-9]+/gi, '-') || 'sonote-card'}.png`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  }, 'image/png');
}
