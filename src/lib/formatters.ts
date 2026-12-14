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

  lines.push('## Transcript', '');
  if (note.segments && note.segments.length > 0) {
    note.segments.forEach((seg) => {
      lines.push(`**[${formatDuration(seg.startSec)}] ${seg.speaker}:** ${seg.text}`, '');
    });
  } else {
    lines.push(note.transcript, '');
  }
  return lines.join('\n');
}

export function downloadTextFile(filename: string, content: string, mime = 'text/markdown;charset=utf-8'): void {
  const blob = new Blob([content], { type: mime });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = filename;
  document.body.appendChild(anchor);
  anchor.click();
  document.body.removeChild(anchor);
  URL.revokeObjectURL(url);
}

function getNextMorningWindow(): { start: Date; end: Date } {
  const start = new Date();
  start.setDate(start.getDate() + 1);
  start.setHours(9, 0, 0, 0);
  const end = new Date(start.getTime() + 30 * 60 * 1000);
  return { start, end };
}

function formatIcsUtc(date: Date): string {
  return date.toISOString().replace(/[-:]/g, '').replace(/\.\d{3}Z$/, 'Z');
}

export function downloadActionIcs(noteTitle: string, actionText: string): void {
  const { start, end } = getNextMorningWindow();
  const uid = `sonote-${Date.now()}@sonote.app`;
  const esc = (s: string) => s.replace(/\\/g, '\\\\').replace(/\n/g, '\\n').replace(/,/g, '\\,').replace(/;/g, '\\;');
  const ics = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//Sonote//Voice Note Action//EN',
    'BEGIN:VEVENT',
    `UID:${uid}`,
    `DTSTAMP:${formatIcsUtc(new Date())}`,
    `DTSTART:${formatIcsUtc(start)}`,
    `DTEND:${formatIcsUtc(end)}`,
    `SUMMARY:${esc(actionText)}`,
    `DESCRIPTION:${esc(`Note: ${noteTitle}`)}`,
    'END:VEVENT',
    'END:VCALENDAR',
  ].join('\r\n');

  downloadTextFile('sonote-rappel.ics', ics, 'text/calendar;charset=utf-8');
}

export function buildGoogleCalendarUrl(noteTitle: string, actionText: string): string {
  const { start, end } = getNextMorningWindow();
  const params = new URLSearchParams({
    action: 'TEMPLATE',
    text: actionText,
    details: `${noteTitle} — Sonote`,
    dates: `${formatIcsUtc(start)}/${formatIcsUtc(end)}`,
  });
  return `https://calendar.google.com/calendar/render?${params.toString()}`;
}

export function buildMailtoUrl(note: VoiceNote): string {
  const subject = note.title;
  const parts: string[] = [note.summary || note.transcript];
  if (note.keyPoints.length > 0) {
    parts.push('', ...note.keyPoints.map((p) => `- ${p}`));
  }
  if (note.actionItems.length > 0) {
    parts.push('', ...note.actionItems.map((a) => `[${a.done ? 'x' : ' '}] ${a.text}`));
  }
  const body = parts.join('\n').slice(0, 1800);
  return `mailto:?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}`;
}
