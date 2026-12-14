import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  limit,
  onSnapshot,
  query,
  serverTimestamp,
  setDoc,
  Timestamp,
  updateDoc,
  where,
  type Unsubscribe,
} from 'firebase/firestore';
import { auth, db } from './firebase';
import {
  countWords,
  sanitizeActionItems,
  sanitizeCategory,
  sanitizeDuration,
  sanitizeKeyPoints,
  sanitizeLanguage,
  sanitizeNoteId,
  sanitizeSummary,
  sanitizeSummaryStyle,
  sanitizeTitle,
  sanitizeTranscript,
  sanitizeTranscriptSegments,
} from './validation';
import type {
  ActionItem,
  AudioSourceType,
  NoteCategory,
  SharedNoteRecord,
  SummaryStyle,
  TranscriptSegment,
  VoiceNote,
} from '../types/note';

export enum OperationType {
  CREATE = 'create',
  UPDATE = 'update',
  DELETE = 'delete',
  LIST = 'list',
  GET = 'get',
  WRITE = 'write',
}

export interface FirestoreErrorInfo {
  error: string;
  operationType: OperationType;
  path: string | null;
  authInfo: {
    userId?: string | null;
    email?: string | null;
    emailVerified?: boolean | null;
    isAnonymous?: boolean | null;
    tenantId?: string | null;
    providerInfo?: {
      providerId?: string | null;
      email?: string | null;
    }[];
  };
}

export function handleFirestoreError(
  error: unknown,
  operationType: OperationType,
  path: string | null,
): never {
  const errInfo: FirestoreErrorInfo = {
    error: error instanceof Error ? error.message : String(error),
    authInfo: {
      userId: auth.currentUser?.uid,
      email: auth.currentUser?.email,
      emailVerified: auth.currentUser?.emailVerified,
      isAnonymous: auth.currentUser?.isAnonymous,
      tenantId: auth.currentUser?.tenantId,
      providerInfo:
        auth.currentUser?.providerData?.map((provider) => ({
          providerId: provider.providerId,
          email: provider.email,
        })) || [],
    },
    operationType,
    path,
  };
  console.error('Firestore Error: ', JSON.stringify(errInfo));
  throw new Error(JSON.stringify(errInfo));
}

export interface NewNoteInput {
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
  sourceType: AudioSourceType;
}

export type NoteUpdatePatch = Partial<{
  title: string;
  transcript: string;
  segments: TranscriptSegment[];
  summary: string;
  summaryStyle: SummaryStyle;
  keyPoints: string[];
  actionItems: ActionItem[];
  category: NoteCategory;
  language: string;
  wordCount: number;
  isFavorite: boolean;
}>;

const LOCAL_STORAGE_KEY = 'sonote_local_notes_v1';

function toMillis(ts: unknown): number {
  if (ts instanceof Timestamp) {
    return ts.toMillis();
  }
  if (
    ts &&
    typeof ts === 'object' &&
    'toMillis' in ts &&
    typeof (ts as { toMillis: () => number }).toMillis === 'function'
  ) {
    return (ts as { toMillis: () => number }).toMillis();
  }
  return Date.now();
}

export function subscribeToUserNotes(
  uid: string,
  onNotes: (notes: VoiceNote[]) => void,
  onError: (error: Error) => void,
): Unsubscribe {
  const path = 'notes';
  const q = query(collection(db, path), where('ownerId', '==', uid), limit(100));

  return onSnapshot(
    q,
    (snapshot) => {
      const notes: VoiceNote[] = snapshot.docs.map((docSnap) => {
        const data = docSnap.data();
        const transcript = sanitizeTranscript(data.transcript);
        const segments = sanitizeTranscriptSegments(data.segments);
        return {
          id: docSnap.id,
          ownerId: typeof data.ownerId === 'string' ? data.ownerId : uid,
          title: sanitizeTitle(data.title),
          transcript,
          segments: segments.length > 0 ? segments : undefined,
          summary: sanitizeSummary(data.summary),
          summaryStyle: sanitizeSummaryStyle(data.summaryStyle),
          keyPoints: sanitizeKeyPoints(data.keyPoints),
          actionItems: sanitizeActionItems(data.actionItems),
          category: sanitizeCategory(data.category),
          language: sanitizeLanguage(data.language),
          durationSec: sanitizeDuration(data.durationSec),
          wordCount:
            typeof data.wordCount === 'number' && Number.isInteger(data.wordCount)
              ? data.wordCount
              : countWords(transcript),
          isFavorite: Boolean(data.isFavorite),
          sourceType: data.sourceType === 'upload' ? 'upload' : 'recording',
          createdAtMs: toMillis(data.createdAt),
          updatedAtMs: toMillis(data.updatedAt),
          storageMode: 'cloud',
        };
      });

      notes.sort((a, b) => b.createdAtMs - a.createdAtMs);
      onNotes(notes);
    },
    (error) => {
      try {
        handleFirestoreError(error, OperationType.LIST, path);
      } catch (wrapped) {
        onError(wrapped instanceof Error ? wrapped : new Error(String(wrapped)));
      }
    },
  );
}

export async function createCloudNote(
  uid: string,
  input: NewNoteInput,
  preferredId?: string,
): Promise<string> {
  const noteId = sanitizeNoteId(
    preferredId || `note_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`,
  );
  const path = `notes/${noteId}`;
  const transcript = sanitizeTranscript(input.transcript) || ' ';
  const segments = sanitizeTranscriptSegments(input.segments);

  const payload: Record<string, unknown> = {
    ownerId: uid,
    title: sanitizeTitle(input.title),
    transcript,
    summary: sanitizeSummary(input.summary),
    summaryStyle: sanitizeSummaryStyle(input.summaryStyle),
    keyPoints: sanitizeKeyPoints(input.keyPoints),
    actionItems: sanitizeActionItems(input.actionItems),
    category: sanitizeCategory(input.category),
    language: sanitizeLanguage(input.language),
    durationSec: sanitizeDuration(input.durationSec),
    wordCount: countWords(transcript),
    isFavorite: false,
    sourceType: input.sourceType === 'upload' ? 'upload' : 'recording',
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };

  if (segments.length > 0) {
    payload.segments = segments;
  }

  try {
    await setDoc(doc(db, 'notes', noteId), payload);
    return noteId;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function updateCloudNote(noteId: string, patch: NoteUpdatePatch): Promise<void> {
  const safeId = sanitizeNoteId(noteId);
  const path = `notes/${safeId}`;
  const updatePayload: Record<string, unknown> = {
    updatedAt: serverTimestamp(),
  };

  if (patch.title !== undefined) {
    updatePayload.title = sanitizeTitle(patch.title);
  }
  if (patch.transcript !== undefined) {
    const cleanTranscript = sanitizeTranscript(patch.transcript) || ' ';
    updatePayload.transcript = cleanTranscript;
    updatePayload.wordCount = countWords(cleanTranscript);
  }
  if (patch.segments !== undefined) {
    updatePayload.segments = sanitizeTranscriptSegments(patch.segments);
  }
  if (patch.summary !== undefined) {
    updatePayload.summary = sanitizeSummary(patch.summary);
  }
  if (patch.summaryStyle !== undefined) {
    updatePayload.summaryStyle = sanitizeSummaryStyle(patch.summaryStyle);
  }
  if (patch.keyPoints !== undefined) {
    updatePayload.keyPoints = sanitizeKeyPoints(patch.keyPoints);
  }
  if (patch.actionItems !== undefined) {
    updatePayload.actionItems = sanitizeActionItems(patch.actionItems);
  }
  if (patch.category !== undefined) {
    updatePayload.category = sanitizeCategory(patch.category);
  }
  if (patch.language !== undefined) {
    updatePayload.language = sanitizeLanguage(patch.language);
  }
  if (patch.isFavorite !== undefined) {
    updatePayload.isFavorite = Boolean(patch.isFavorite);
  }

  try {
    await updateDoc(doc(db, 'notes', safeId), updatePayload);
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function deleteCloudNote(noteId: string): Promise<void> {
  const safeId = sanitizeNoteId(noteId);
  const path = `notes/${safeId}`;
  try {
    await deleteDoc(doc(db, 'notes', safeId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function publishPublicShare(note: VoiceNote): Promise<string> {
  const currentUser = auth.currentUser;
  const transcript = sanitizeTranscript(note.transcript) || ' ';
  const segments = sanitizeTranscriptSegments(note.segments);

  if (currentUser && currentUser.emailVerified) {
    const shareId = sanitizeNoteId(
      `shr_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 10)}`,
    );
    const path = `sharedNotes/${shareId}`;
    const payload: Record<string, unknown> = {
      ownerId: currentUser.uid,
      title: sanitizeTitle(note.title),
      transcript,
      summary: sanitizeSummary(note.summary),
      summaryStyle: sanitizeSummaryStyle(note.summaryStyle),
      keyPoints: sanitizeKeyPoints(note.keyPoints),
      actionItems: sanitizeActionItems(note.actionItems),
      category: sanitizeCategory(note.category),
      language: sanitizeLanguage(note.language),
      durationSec: sanitizeDuration(note.durationSec),
      wordCount: countWords(transcript),
      createdAt: serverTimestamp(),
    };
    if (segments.length > 0) {
      payload.segments = segments;
    }

    try {
      await setDoc(doc(db, 'sharedNotes', shareId), payload);
      return shareId;
    } catch (error) {
      handleFirestoreError(error, OperationType.CREATE, path);
    }
  }

  // Fallback for local/anonymous users
  const res = await fetch('/api/share', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      title: note.title,
      transcript,
      segments,
      summary: note.summary,
      summaryStyle: note.summaryStyle,
      keyPoints: note.keyPoints,
      actionItems: note.actionItems,
      category: note.category,
      language: note.language,
      durationSec: note.durationSec,
    }),
  });
  const data = (await res.json()) as { shareId?: string; error?: string };
  if (!res.ok || !data.shareId) {
    throw new Error(data.error || 'Share failed');
  }
  return data.shareId;
}

export async function fetchPublicShare(rawShareId: string): Promise<SharedNoteRecord | null> {
  const shareId = sanitizeNoteId(rawShareId);
  if (shareId.startsWith('loc_')) {
    const res = await fetch(`/api/share/${encodeURIComponent(shareId)}`);
    if (!res.ok) return null;
    return (await res.json()) as SharedNoteRecord;
  }

  const path = `sharedNotes/${shareId}`;
  try {
    const snap = await getDoc(doc(db, 'sharedNotes', shareId));
    if (!snap.exists()) return null;
    const data = snap.data();
    const transcript = sanitizeTranscript(data.transcript);
    const segments = sanitizeTranscriptSegments(data.segments);
    return {
      shareId: snap.id,
      ownerId: typeof data.ownerId === 'string' ? data.ownerId : '',
      title: sanitizeTitle(data.title),
      transcript,
      segments: segments.length > 0 ? segments : undefined,
      summary: sanitizeSummary(data.summary),
      summaryStyle: sanitizeSummaryStyle(data.summaryStyle),
      keyPoints: sanitizeKeyPoints(data.keyPoints),
      actionItems: sanitizeActionItems(data.actionItems),
      category: sanitizeCategory(data.category),
      language: sanitizeLanguage(data.language),
      durationSec: sanitizeDuration(data.durationSec),
      wordCount:
        typeof data.wordCount === 'number' && Number.isInteger(data.wordCount)
          ? data.wordCount
          : countWords(transcript),
      createdAtMs: toMillis(data.createdAt),
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, path);
  }
}

export function loadLocalNotes(): VoiceNote[] {
  try {
    const raw = localStorage.getItem(LOCAL_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter((item): item is VoiceNote => Boolean(item && typeof item === 'object' && item.id))
      .sort((a, b) => b.createdAtMs - a.createdAtMs);
  } catch {
    return [];
  }
}

export function saveLocalNotes(notes: VoiceNote[]): void {
  try {
    localStorage.setItem(LOCAL_STORAGE_KEY, JSON.stringify(notes.slice(0, 100)));
  } catch {
    // Ignore storage quota issues gracefully
  }
}

export function createLocalNoteObject(input: NewNoteInput): VoiceNote {
  const now = Date.now();
  const transcript = sanitizeTranscript(input.transcript) || ' ';
  const segments = sanitizeTranscriptSegments(input.segments);
  return {
    id: sanitizeNoteId(`local_${now}_${Math.random().toString(36).slice(2, 7)}`),
    ownerId: 'local',
    title: sanitizeTitle(input.title),
    transcript,
    segments: segments.length > 0 ? segments : undefined,
    summary: sanitizeSummary(input.summary),
    summaryStyle: sanitizeSummaryStyle(input.summaryStyle),
    keyPoints: sanitizeKeyPoints(input.keyPoints),
    actionItems: sanitizeActionItems(input.actionItems),
    category: sanitizeCategory(input.category),
    language: sanitizeLanguage(input.language),
    durationSec: sanitizeDuration(input.durationSec),
    wordCount: countWords(transcript),
    isFavorite: false,
    sourceType: input.sourceType === 'upload' ? 'upload' : 'recording',
    createdAtMs: now,
    updatedAtMs: now,
    storageMode: 'local',
  };
}
