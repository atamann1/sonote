import type {
  ActionItem,
  AudioSourceType,
  NoteCategory,
  SummaryStyle,
  TranscriptSegment,
} from '../types/note';

// Synchronized verbatim with firebase-blueprint.json & firestore.rules
export const NOTE_LIMITS = {
  ID_PATTERN: /^[a-zA-Z0-9_-]+$/,
  ID_MAX_LEN: 128,
  TITLE_MIN_LEN: 1,
  TITLE_MAX_LEN: 160,
  TRANSCRIPT_MIN_LEN: 1,
  TRANSCRIPT_MAX_LEN: 100000,
  SUMMARY_MAX_LEN: 12000,
  LANGUAGE_MIN_LEN: 1,
  LANGUAGE_MAX_LEN: 40,
  KEY_POINTS_MAX_COUNT: 20,
  KEY_POINT_MAX_LEN: 500,
  ACTION_ITEMS_MAX_COUNT: 30,
  ACTION_ITEM_ID_MAX_LEN: 64,
  ACTION_ITEM_TEXT_MAX_LEN: 500,
  SEGMENTS_MAX_COUNT: 200,
  SPEAKER_MAX_LEN: 48,
  SEGMENT_TEXT_MAX_LEN: 2000,
  DURATION_MAX_SEC: 86400,
  WORD_COUNT_MAX: 50000,
} as const;

export const VALID_SUMMARY_STYLES: readonly SummaryStyle[] = [
  'concise',
  'detailed',
  'action',
  'email',
  'social',
  'study',
];

export const VALID_CATEGORIES: readonly NoteCategory[] = [
  'reunion',
  'idee',
  'tache',
  'perso',
  'autre',
];

export const VALID_SOURCE_TYPES: readonly AudioSourceType[] = ['recording', 'upload'];

export const CATEGORY_LABELS: Record<NoteCategory, string> = {
  reunion: 'Réunion',
  idee: 'Idée',
  tache: 'Tâches',
  perso: 'Personnel',
  autre: 'Autre',
};

export const SUMMARY_STYLE_LABELS: Record<SummaryStyle, string> = {
  concise: 'Synthèse courte',
  detailed: 'Résumé détaillé',
  action: 'Plan d’action',
  email: 'Brouillon d’e-mail',
  social: 'Post X / Thread',
  study: 'Fiche de révision',
};

export function countWords(text: string): number {
  const cleaned = text.trim();
  if (!cleaned) return 0;
  return Math.min(NOTE_LIMITS.WORD_COUNT_MAX, cleaned.split(/\s+/).length);
}

export function sanitizeNoteId(rawId: string): string {
  const cleaned = rawId.replace(/[^a-zA-Z0-9_-]/g, '').slice(0, NOTE_LIMITS.ID_MAX_LEN);
  return cleaned || `note_${Date.now()}`;
}

export function sanitizeSummaryStyle(value: unknown): SummaryStyle {
  if (typeof value === 'string' && VALID_SUMMARY_STYLES.includes(value as SummaryStyle)) {
    return value as SummaryStyle;
  }
  return 'concise';
}

export function sanitizeCategory(value: unknown): NoteCategory {
  if (typeof value === 'string' && VALID_CATEGORIES.includes(value as NoteCategory)) {
    return value as NoteCategory;
  }
  return 'autre';
}

export function sanitizeKeyPoints(items: unknown): string[] {
  if (!Array.isArray(items)) return [];
  return items
    .filter((item): item is string => typeof item === 'string')
    .map((item) => item.trim().slice(0, NOTE_LIMITS.KEY_POINT_MAX_LEN))
    .filter((item) => item.length > 0)
    .slice(0, NOTE_LIMITS.KEY_POINTS_MAX_COUNT);
}

export function sanitizeActionItems(items: unknown): ActionItem[] {
  if (!Array.isArray(items)) return [];
  const result: ActionItem[] = [];
  for (let i = 0; i < items.length && result.length < NOTE_LIMITS.ACTION_ITEMS_MAX_COUNT; i++) {
    const raw = items[i];
    if (typeof raw === 'string') {
      const text = raw.trim().slice(0, NOTE_LIMITS.ACTION_ITEM_TEXT_MAX_LEN);
      if (text) {
        result.push({ id: `act_${i + 1}`, text, done: false });
      }
    } else if (raw && typeof raw === 'object') {
      const obj = raw as Record<string, unknown>;
      const rawText = typeof obj.text === 'string' ? obj.text.trim() : '';
      const text = rawText.slice(0, NOTE_LIMITS.ACTION_ITEM_TEXT_MAX_LEN);
      if (text) {
        const rawId = typeof obj.id === 'string' ? obj.id.trim() : `act_${i + 1}`;
        const id = (rawId.replace(/[^a-zA-Z0-9_-]/g, '') || `act_${i + 1}`).slice(
          0,
          NOTE_LIMITS.ACTION_ITEM_ID_MAX_LEN,
        );
        result.push({
          id,
          text,
          done: Boolean(obj.done),
        });
      }
    }
  }
  return result;
}

export function sanitizeTranscriptSegments(items: unknown): TranscriptSegment[] {
  if (!Array.isArray(items)) return [];
  const result: TranscriptSegment[] = [];
  for (let i = 0; i < items.length && result.length < NOTE_LIMITS.SEGMENTS_MAX_COUNT; i++) {
    const raw = items[i];
    if (!raw || typeof raw !== 'object') continue;
    const obj = raw as Record<string, unknown>;
    const text = typeof obj.text === 'string' ? obj.text.trim().slice(0, NOTE_LIMITS.SEGMENT_TEXT_MAX_LEN) : '';
    if (!text) continue;
    const rawSpeaker = typeof obj.speaker === 'string' ? obj.speaker.trim() : '';
    const speaker = (rawSpeaker || 'Intervenant 1').slice(0, NOTE_LIMITS.SPEAKER_MAX_LEN);
    const numSec = typeof obj.startSec === 'number' ? obj.startSec : Number(obj.startSec);
    const startSec =
      Number.isFinite(numSec) && numSec >= 0
        ? Math.min(NOTE_LIMITS.DURATION_MAX_SEC, Math.round(numSec))
        : 0;
    result.push({ speaker, startSec, text });
  }
  return result;
}

export function parseTimestampToSeconds(ts: string): number {
  const parts = ts.split(':').map((p) => Number(p));
  if (parts.some((n) => !Number.isFinite(n) || n < 0)) return 0;
  if (parts.length === 2) return parts[0] * 60 + parts[1];
  if (parts.length === 3) return parts[0] * 3600 + parts[1] * 60 + parts[2];
  return 0;
}

/**
 * Parses model transcript text containing `[MM:SS] Speaker: Text` or `[MM:SS] Text` lines
 * into structured segments + clean plain transcript text.
 */
export function parseStructuredTranscriptOutput(
  rawText: string,
  defaultSpeakerLabel = 'Intervenant 1',
): { transcript: string; segments: TranscriptSegment[] } {
  const normalized = sanitizeTranscript(rawText);
  if (!normalized) {
    return { transcript: '', segments: [] };
  }

  const lines = normalized.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
  const segments: TranscriptSegment[] = [];
  const lineRegex = /^\[(\d{1,2}:\d{2}(?::\d{2})?)\]\s*(?:([^:\n]{1,40}):\s*)?(.+)$/;

  for (const line of lines) {
    const match = line.match(lineRegex);
    if (match) {
      const startSec = parseTimestampToSeconds(match[1]);
      const speaker = (match[2] ? match[2].trim() : defaultSpeakerLabel).slice(
        0,
        NOTE_LIMITS.SPEAKER_MAX_LEN,
      );
      const text = match[3].trim().slice(0, NOTE_LIMITS.SEGMENT_TEXT_MAX_LEN);
      if (text) {
        segments.push({ speaker, startSec, text });
      }
    }
  }

  if (segments.length > 0) {
    const cleanTranscript = sanitizeTranscript(
      segments.map((seg) => seg.text).join('\n\n'),
    );
    return {
      transcript: cleanTranscript,
      segments: segments.slice(0, NOTE_LIMITS.SEGMENTS_MAX_COUNT),
    };
  }

  return {
    transcript: normalized,
    segments: [],
  };
}

export function sanitizeTitle(raw: unknown, fallback = 'Note vocale'): string {
  const value = typeof raw === 'string' ? raw.trim() : '';
  return (value || fallback).slice(0, NOTE_LIMITS.TITLE_MAX_LEN);
}

export function sanitizeTranscript(raw: unknown): string {
  const value = typeof raw === 'string' ? raw.trim() : '';
  return value.slice(0, NOTE_LIMITS.TRANSCRIPT_MAX_LEN);
}

export function sanitizeSummary(raw: unknown): string {
  const value = typeof raw === 'string' ? raw.trim() : '';
  return value.slice(0, NOTE_LIMITS.SUMMARY_MAX_LEN);
}

export function sanitizeLanguage(raw: unknown): string {
  const value = typeof raw === 'string' ? raw.trim() : '';
  return (value || 'Français').slice(0, NOTE_LIMITS.LANGUAGE_MAX_LEN);
}

export function sanitizeDuration(raw: unknown): number {
  const num = typeof raw === 'number' ? raw : Number(raw);
  if (!Number.isFinite(num) || num < 0) return 0;
  return Math.min(NOTE_LIMITS.DURATION_MAX_SEC, Math.round(num * 10) / 10);
}
