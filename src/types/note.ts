export type SummaryStyle = 'concise' | 'detailed' | 'action' | 'email';

export type NoteCategory = 'reunion' | 'idee' | 'tache' | 'perso' | 'autre';

export type AudioSourceType = 'recording' | 'upload';

export interface ActionItem {
  id: string;
  text: string;
  done: boolean;
}

export interface VoiceNote {
  id: string;
  ownerId: string;
  title: string;
  transcript: string;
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
  summary: string;
  summaryStyle: SummaryStyle;
  keyPoints: string[];
  actionItems: ActionItem[];
  category: NoteCategory;
  language: string;
  wordCount: number;
}
