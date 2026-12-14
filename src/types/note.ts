export type SummaryStyle = 'concise' | 'detailed' | 'action' | 'email' | 'social' | 'study';

export type NoteCategory = 'reunion' | 'idee' | 'tache' | 'perso' | 'autre';

export type AudioSourceType = 'recording' | 'upload';

export interface ActionItem {
  id: string;
  text: string;
  done: boolean;
}

export interface TranscriptSegment {
  speaker: string;
  startSec: number;
  text: string;
}

export interface VoiceNote {
  id: string;
  ownerId: string;
  title: string;
  transcript: string;
  segments?: TranscriptSegment[];
  summary: string;
  summaryStyle: SummaryStyle;
  keyPoints: string[];
  actionItems: ActionItem[];
  category: NoteCategory;
  language: string;
  durationSec: number;
  wordCount: number;
  isFavorite: boolean;
  sourceType: AudioSourceType;
  createdAtMs: number;
  updatedAtMs: number;
  storageMode: 'cloud' | 'local';
}

export interface TranscribeAndSummarizeResponse {
  title: string;
  transcript: string;
  segments?: TranscriptSegment[];
  summary: string;
  summaryStyle: SummaryStyle;
  keyPoints: string[];
  actionItems: ActionItem[];
  category: NoteCategory;
  language: string;
  wordCount: number;
}

export interface SharedNoteRecord {
  shareId: string;
  ownerId: string;
  title: string;
  summary: string;
  summaryStyle: SummaryStyle;
  keyPoints: string[];
  actionItems: ActionItem[];
  transcript: string;
  segments?: TranscriptSegment[];
  category: NoteCategory;
  language: string;
  durationSec: number;
  wordCount: number;
  createdAtMs: number;
}

export interface AskNotesResponse {
  answer: string;
  citedNoteIds: string[];
}
