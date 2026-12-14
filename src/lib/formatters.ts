import { CATEGORY_LABELS, SUMMARY_STYLE_LABELS } from '../lib/validation';
import type { VoiceNote } from '../types/note';

export function formatDuration(totalSeconds: number): string {
  const safe = Math.max(0, Math.round(totalSeconds));
  const hours = Math.floor(safe / 3600);
  const mins = Math.floor((safe % 3600) / 60);
  const secs = safe % 60;
  const pad = (n: number) => String(n).padStart(2, '0');
  if (hours > 0) {
    return `${pad(hours)}:${pad(mins)}:${pad(secs)}`;
  }
  return `${pad(mins)}:${pad(secs)}`;
}

export function formatShortDate(ms: number, locale = 'fr-FR'): string {
  try {
    return new Intl.DateTimeFormat(locale, {
      day: 'numeric',
      month: 'short',
    }).format(new Date(ms));
  } catch {
    return '';
  }
}

export function formatFullDateTime(ms: number, locale = 'fr-FR'): string {
  try {
    return new Intl.DateTimeFormat(locale, {
      day: 'numeric',
      month: 'short',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    }).format(new Date(ms));
  } catch {
    return '';
  }
}

export function exportNoteAsMarkdown(note: VoiceNote, locale = 'fr-FR'): string {
  const lines: string[] = [
    `# ${note.title}`,
    '',
    `${formatFullDateTime(note.createdAtMs, locale)} · ${formatDuration(note.durationSec)} · ${note.wordCount} · ${CATEGORY_LABELS[note.category]} · ${note.language}`,
    '',
    `## ${SUMMARY_STYLE_LABELS[note.summaryStyle]}`,
    '',
    note.summary || '',
    '',
  ];

  if (note.keyPoints.length > 0) {
    lines.push('## Key Points', '');
    note.keyPoints.forEach((pt) => {
      lines.push(`- ${pt}`);
    });
    lines.push('');
  }

  if (note.actionItems.length > 0) {
    lines.push('## Action Items', '');
    note.actionItems.forEach((item) => {
      lines.push(`- [${item.done ? 'x' : ' '}] ${item.text}`);
    });
    lines.push('');
  }

  lines.push('## Transcript', '', note.transcript, '');
  return lines.join('\n');
}

export function downloadTextFile(filename: string, content: string): void {
  const blob = new Blob([content], { type: 'text/markdown;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = filename;
  document.body.appendChild(anchor);
  anchor.click();
  document.body.removeChild(anchor);
  URL.revokeObjectURL(url);
}
