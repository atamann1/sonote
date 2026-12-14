import { useCallback, useEffect, useMemo, useState } from 'react';
import { onAuthStateChanged, signInWithPopup, signOut, type User } from 'firebase/auth';
import { Cloud, FileText, Globe, Mic, Moon, Plus, Sparkles, Sun } from 'lucide-react';
import { AskNotesPanel } from './components/AskNotesPanel';
import { NoteDetailView } from './components/NoteDetailView';
import { NotesSidebar, type NoteFilter } from './components/NotesSidebar';
import { PublicShareView } from './components/PublicShareView';
import { RecorderStudio } from './components/RecorderStudio';
import { SyncPanel } from './components/SyncPanel';
import { deleteAudioBlob, saveAudioBlob } from './lib/audioCache';
import { auth, googleProvider } from './lib/firebase';
import {
  getInitialUiLang,
  persistUiLang,
  TRANSLATIONS,
  UI_LANG_OPTIONS,
  type UiLang,
} from './lib/i18n';
import {
  createCloudNote,
  createLocalNoteObject,
  deleteCloudNote,
  loadLocalNotes,
  saveLocalNotes,
  subscribeToUserNotes,
  updateCloudNote,
  type NoteUpdatePatch,
} from './lib/notesStore';
import { countWords } from './lib/validation';
import type { AudioSourceType, TranscribeAndSummarizeResponse, VoiceNote } from './types/note';

type WorkspaceMode = 'notes' | 'record' | 'ask' | 'sync';
const THEME_STORAGE_KEY = 'sonote_theme_v1';

function getShareIdFromUrl(): string | null {
  try {
    const params = new URLSearchParams(window.location.search);
    const val = params.get('share');
    return val ? val.trim() : null;
  } catch {
    return null;
  }
}

function getInitialDark(): boolean {
  try {
    const saved = localStorage.getItem(THEME_STORAGE_KEY);
    if (saved === 'dark') return true;
    if (saved === 'light') return false;
    return window.matchMedia('(prefers-color-scheme: dark)').matches;
  } catch {
    return false;
  }
}

export default function App() {
  const [uiLang, setUiLang] = useState<UiLang>(() => getInitialUiLang());
  const [isDark, setIsDark] = useState<boolean>(() => getInitialDark());
  const t = TRANSLATIONS[uiLang];

  const [authReady, setAuthReady] = useState<boolean>(false);
  const [user, setUser] = useState<User | null>(null);

  const [cloudNotes, setCloudNotes] = useState<VoiceNote[]>([]);
  const [localNotes, setLocalNotes] = useState<VoiceNote[]>(() => loadLocalNotes());
  const [notesLoading, setNotesLoading] = useState<boolean>(false);
  const [syncError, setSyncError] = useState<string | null>(null);

  const [shareId, setShareId] = useState<string | null>(() => getShareIdFromUrl());
  const [mode, setMode] = useState<WorkspaceMode>('record');
  const [selectedNoteId, setSelectedNoteId] = useState<string | null>(null);
  const [mobileShowDetail, setMobileShowDetail] = useState<boolean>(false);
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [filter, setFilter] = useState<NoteFilter>('all');

  useEffect(() => {
    document.documentElement.lang = uiLang;
    document.documentElement.dir = uiLang === 'ar' ? 'rtl' : 'ltr';
    document.title = t.pageTitle;
  }, [t.pageTitle, uiLang]);

  useEffect(() => {
    document.documentElement.classList.toggle('dark', isDark);
    try {
      localStorage.setItem(THEME_STORAGE_KEY, isDark ? 'dark' : 'light');
    } catch {
      // Ignore
    }
  }, [isDark]);

  const handleUiLangChange = useCallback((nextLang: UiLang) => {
    setUiLang(nextLang);
    persistUiLang(nextLang);
  }, []);

  const toggleTheme = useCallback(() => {
    setIsDark((prev) => !prev);
  }, []);

  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, (nextUser) => {
      setUser(nextUser);
      setAuthReady(true);
    });
    return unsubscribe;
  }, []);

  useEffect(() => {
    if (!authReady || !user) {
      setCloudNotes([]);
      setNotesLoading(false);
      return;
    }

    setNotesLoading(true);
    setSyncError(null);
    const unsubscribe = subscribeToUserNotes(
      user.uid,
      (notes) => {
        setCloudNotes(notes);
        setNotesLoading(false);
      },
      (err) => {
        setSyncError(err.message);
        setNotesLoading(false);
      },
    );

    return unsubscribe;
  }, [authReady, user]);

  const activeNotes = user ? cloudNotes : localNotes;

  const filteredNotes = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return activeNotes.filter((note) => {
      if (filter === 'favorites' && !note.isFavorite) return false;
      if (filter !== 'all' && filter !== 'favorites' && note.category !== filter) return false;
      if (!q) return true;
      return (
        note.title.toLowerCase().includes(q) ||
        note.summary.toLowerCase().includes(q) ||
        note.transcript.toLowerCase().includes(q)
      );
    });
  }, [activeNotes, filter, searchQuery]);

  const selectedNote = useMemo(
    () => activeNotes.find((n) => n.id === selectedNoteId) ?? null,
    [activeNotes, selectedNoteId],
  );

  useEffect(() => {
    if (selectedNoteId && !selectedNote && activeNotes.length > 0 && mode === 'notes') {
      setSelectedNoteId(activeNotes[0].id);
    }
  }, [activeNotes, mode, selectedNote, selectedNoteId]);

  const handleNoteCreated = useCallback(
    async (
      result: TranscribeAndSummarizeResponse,
      audioBlob: Blob,
      durationSec: number,
      sourceType: AudioSourceType,
    ) => {
      const payload = {
        title: result.title,
        transcript: result.transcript,
        segments: result.segments,
        summary: result.summary,
        summaryStyle: result.summaryStyle,
        keyPoints: result.keyPoints,
        actionItems: result.actionItems,
        category: result.category,
        language: result.language,
        durationSec,
        sourceType,
      };

      if (user) {
        const createdId = await createCloudNote(user.uid, payload);
        if (audioBlob.size > 0) {
          await saveAudioBlob(createdId, audioBlob);
        }
        setSelectedNoteId(createdId);
      } else {
        const created = createLocalNoteObject(payload);
        if (audioBlob.size > 0) {
          await saveAudioBlob(created.id, audioBlob);
        }
        setLocalNotes((prev) => {
          const next = [created, ...prev];
          saveLocalNotes(next);
          return next;
        });
        setSelectedNoteId(created.id);
      }

      setMode('notes');
      setMobileShowDetail(true);
    },
    [user],
  );

  const handleUpdateNote = useCallback(
    async (noteId: string, patch: NoteUpdatePatch) => {
      if (user) {
        await updateCloudNote(noteId, patch);
      } else {
        setLocalNotes((prev) => {
          const next = prev.map((n) => {
            if (n.id !== noteId) return n;
            const updatedTranscript =
              patch.transcript !== undefined ? patch.transcript : n.transcript;
            return {
              ...n,
              ...patch,
              wordCount:
                patch.transcript !== undefined ? countWords(updatedTranscript) : n.wordCount,
              updatedAtMs: Date.now(),
            };
          });
          saveLocalNotes(next);
          return next;
        });
      }
    },
    [user],
  );

  const handleDeleteNote = useCallback(
    async (noteId: string) => {
      await deleteAudioBlob(noteId);
      if (user) {
        await deleteCloudNote(noteId);
      } else {
        setLocalNotes((prev) => {
          const next = prev.filter((n) => n.id !== noteId);
          saveLocalNotes(next);
          return next;
        });
      }
      if (selectedNoteId === noteId) {
        setSelectedNoteId(null);
        setMobileShowDetail(false);
      }
    },
    [selectedNoteId, user],
  );

  const handleToggleFavorite = useCallback(
    (note: VoiceNote) => {
      void handleUpdateNote(note.id, { isFavorite: !note.isFavorite });
    },
    [handleUpdateNote],
  );

  const handleSelectNote = (noteId: string) => {
    setSelectedNoteId(noteId);
    setMode('notes');
    setMobileShowDetail(true);
  };

  const handleSignIn = async () => {
    await signInWithPopup(auth, googleProvider);
  };

  const handleSignOut = async () => {
    await signOut(auth);
    setSelectedNoteId(null);
    setMobileShowDetail(false);
  };

  const handleMigrateLocalNotes = async () => {
    if (!user || localNotes.length === 0) return;
    for (const localNote of localNotes) {
      await createCloudNote(user.uid, {
        title: localNote.title,
        transcript: localNote.transcript,
        segments: localNote.segments,
        summary: localNote.summary,
        summaryStyle: localNote.summaryStyle,
        keyPoints: localNote.keyPoints,
        actionItems: localNote.actionItems,
        category: localNote.category,
        language: localNote.language,
        durationSec: localNote.durationSec,
        sourceType: localNote.sourceType,
      });
    }
    saveLocalNotes([]);
    setLocalNotes([]);
  };

  const openNewRecording = () => {
    setMode('record');
    setMobileShowDetail(false);
  };

  const handleExitShare = () => {
    setShareId(null);
    try {
      const url = new URL(window.location.href);
      url.searchParams.delete('share');
      window.history.replaceState({}, '', url.pathname + url.search);
    } catch {
      // Ignore
    }
    setMode('record');
  };

  if (shareId) {
    return (
      <PublicShareView
        shareId={shareId}
        t={t}
        isDark={isDark}
        onToggleTheme={toggleTheme}
        onExitShare={handleExitShare}
      />
    );
  }

  return (
    <div className="h-dvh flex flex-col bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100 overflow-hidden">
      {/* Desktop Top Bar (3-zone Top Bar Contract) */}
      <header className="hidden lg:flex items-center justify-between gap-8 h-16 px-6 bg-white dark:bg-slate-900 border-b border-slate-200 dark:border-slate-800 shrink-0">
        {/* Zone 1: Single-line Wordmark */}
        <button
          type="button"
          onClick={() => setMode('notes')}
          className="font-display text-xl font-bold tracking-tight text-slate-900 dark:text-slate-100 whitespace-nowrap shrink-0 cursor-pointer"
        >
          Sonote
        </button>

        {/* Zone 2: Clean single-line text nav links */}
        <nav className="flex items-center gap-7 text-sm font-medium">
          <button
            type="button"
            onClick={() => setMode('notes')}
            className={`py-1 border-b-2 transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              mode === 'notes'
                ? 'border-blue-600 dark:border-blue-400 text-slate-900 dark:text-slate-100'
                : 'border-transparent text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100'
            }`}
          >
            {t.navNotes}
          </button>
          <button
            type="button"
            onClick={() => setMode('record')}
            className={`py-1 border-b-2 transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              mode === 'record'
                ? 'border-blue-600 dark:border-blue-400 text-slate-900 dark:text-slate-100'
                : 'border-transparent text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100'
            }`}
          >
            {t.navStudio}
          </button>
          <button
            type="button"
            onClick={() => setMode('sync')}
            className={`py-1 border-b-2 transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              mode === 'sync'
                ? 'border-blue-600 dark:border-blue-400 text-slate-900 dark:text-slate-100'
                : 'border-transparent text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100'
            }`}
          >
            {user ? t.navSyncCloud : t.navSync}
          </button>
        </nav>

        {/* Zone 3: Single primary CTA */}
        <div className="shrink-0">
          <button
            type="button"
            onClick={openNewRecording}
            className="min-h-[40px] px-4 py-2 rounded-xl bg-slate-900 dark:bg-slate-100 hover:bg-slate-800 dark:hover:bg-white text-white dark:text-slate-900 text-xs font-semibold inline-flex items-center gap-2 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Plus className="w-4 h-4" />
            <span>{t.newNoteBtn}</span>
          </button>
        </div>
      </header>

      {/* Mobile Compact Top Bar (48px) */}
      <header className="lg:hidden flex items-center justify-between gap-2 h-12 px-4 bg-white dark:bg-slate-900 border-b border-slate-200 dark:border-slate-800 shrink-0">
        <span className="font-display text-lg font-bold tracking-tight text-slate-900 dark:text-slate-100 whitespace-nowrap shrink-0">
          Sonote
        </span>

        <div className="flex items-center gap-1.5 shrink-0">
          <button
            type="button"
            onClick={toggleTheme}
            aria-label={isDark ? t.themeLight : t.themeDark}
            className="min-h-[36px] min-w-[36px] rounded-lg bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200 flex items-center justify-center cursor-pointer"
          >
            {isDark ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
          </button>

          <label className="relative inline-flex items-center">
            <Globe className="w-3.5 h-3.5 text-slate-500 dark:text-slate-400 absolute left-2 pointer-events-none" />
            <select
              value={uiLang}
              onChange={(e) => handleUiLangChange(e.target.value as UiLang)}
              aria-label={t.interfaceLangLabel}
              className="min-h-[36px] pl-6 pr-2 py-1 rounded-lg bg-slate-100 dark:bg-slate-800 text-xs font-semibold text-slate-700 dark:text-slate-200 cursor-pointer focus:outline-none"
            >
              {UI_LANG_OPTIONS.map((opt) => (
                <option key={opt.code} value={opt.code}>
                  {opt.short}
                </option>
              ))}
            </select>
          </label>

          <button
            type="button"
            onClick={openNewRecording}
            className="min-h-[36px] px-3 py-1.5 rounded-lg bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900 text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>{t.recordBtnShort}</span>
          </button>
        </div>
      </header>

      {syncError && (
        <div className="bg-rose-50 dark:bg-rose-950/70 border-b border-rose-200 dark:border-rose-900 px-4 py-2 text-xs text-rose-800 dark:text-rose-200 text-center">
          {t.syncErrorPrefix} {syncError}
        </div>
      )}

      {/* Main Responsive Workspace */}
      <main className="flex-1 min-h-0 flex overflow-hidden pb-14 lg:pb-0">
        <aside
          className={`w-full lg:w-[340px] xl:w-[380px] shrink-0 h-full ${
            mode === 'notes' && !mobileShowDetail ? 'block' : 'hidden lg:block'
          }`}
        >
          <NotesSidebar
            t={t}
            uiLang={uiLang}
            onUiLangChange={handleUiLangChange}
            isDark={isDark}
            onToggleTheme={toggleTheme}
            notes={filteredNotes}
            selectedNoteId={selectedNote?.id ?? null}
            searchQuery={searchQuery}
            filter={filter}
            loading={notesLoading}
            isAskMode={mode === 'ask'}
            onSearchChange={setSearchQuery}
            onFilterChange={setFilter}
            onSelectNote={handleSelectNote}
            onToggleFavorite={handleToggleFavorite}
            onNewRecording={openNewRecording}
            onOpenAskNotes={() => {
              setMode('ask');
              setMobileShowDetail(true);
            }}
          />
        </aside>

        <section
          className={`flex-1 min-w-0 h-full bg-slate-50 dark:bg-slate-950 ${
            mode === 'notes' && !mobileShowDetail ? 'hidden lg:block' : 'block'
          }`}
        >
          {mode === 'record' && (
            <RecorderStudio
              t={t}
              uiLang={uiLang}
              isDark={isDark}
              onToggleTheme={toggleTheme}
              onNoteCreated={handleNoteCreated}
            />
          )}

          {mode === 'ask' && (
            <AskNotesPanel
              t={t}
              uiLang={uiLang}
              notes={activeNotes}
              onSelectNote={handleSelectNote}
              onNewRecording={openNewRecording}
            />
          )}

          {mode === 'sync' && (
            <SyncPanel
              t={t}
              uiLang={uiLang}
              onUiLangChange={handleUiLangChange}
              isDark={isDark}
              onToggleTheme={toggleTheme}
              user={user}
              cloudNotesCount={cloudNotes.length}
              localNotesCount={localNotes.length}
              onSignIn={handleSignIn}
              onSignOut={handleSignOut}
              onMigrateLocalNotes={handleMigrateLocalNotes}
            />
          )}

          {mode === 'notes' &&
            (selectedNote ? (
              <NoteDetailView
                t={t}
                isDark={isDark}
                note={selectedNote}
                onBackMobile={() => setMobileShowDetail(false)}
                onUpdateNote={handleUpdateNote}
                onDeleteNote={handleDeleteNote}
              />
            ) : (
              <div className="h-full flex flex-col items-center justify-center px-6 text-center">
                <div className="w-14 h-14 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-400 flex items-center justify-center mb-4">
                  <FileText className="w-6 h-6" />
                </div>
                <h2 className="font-display text-xl font-semibold text-slate-900 dark:text-slate-100">
                  {t.emptyDesktopTitle}
                </h2>
                <p className="text-sm text-slate-600 dark:text-slate-400 mt-1.5 max-w-sm">
                  {t.emptyDesktopDesc}
                </p>
                <button
                  type="button"
                  onClick={openNewRecording}
                  className="mt-5 min-h-[44px] px-5 py-2.5 rounded-xl bg-slate-900 dark:bg-slate-100 hover:bg-slate-800 dark:hover:bg-white text-white dark:text-slate-900 text-sm font-semibold inline-flex items-center gap-2 transition-colors cursor-pointer"
                >
                  <Mic className="w-4 h-4" />
                  <span>{t.openStudioBtn}</span>
                </button>
              </div>
            ))}
        </section>
      </main>

      {/* Mobile Bottom Navigation Bar */}
      <nav
        aria-label="Main navigation"
        className="lg:hidden fixed bottom-0 left-0 right-0 z-40 h-14 pb-safe bg-white/95 dark:bg-slate-900/95 backdrop-blur-md border-t border-slate-200 dark:border-slate-800 grid grid-cols-4 items-center"
      >
        <button
          type="button"
          onClick={() => {
            setMode('notes');
            setMobileShowDetail(false);
          }}
          className={`h-full flex flex-col items-center justify-center gap-0.5 text-[11px] font-medium transition-colors cursor-pointer ${
            mode === 'notes'
              ? 'text-blue-600 dark:text-blue-400'
              : 'text-slate-500 dark:text-slate-400'
          }`}
        >
          <FileText className="w-5 h-5" />
          <span>{t.mobileTabNotes}</span>
        </button>

        <button
          type="button"
          onClick={openNewRecording}
          className={`h-full flex flex-col items-center justify-center gap-0.5 text-[11px] font-medium transition-colors cursor-pointer ${
            mode === 'record'
              ? 'text-rose-600 dark:text-rose-400'
              : 'text-slate-500 dark:text-slate-400'
          }`}
        >
          <Mic className="w-5 h-5" />
          <span>{t.mobileTabRecord}</span>
        </button>

        <button
          type="button"
          onClick={() => {
            setMode('ask');
            setMobileShowDetail(true);
          }}
          className={`h-full flex flex-col items-center justify-center gap-0.5 text-[11px] font-medium transition-colors cursor-pointer ${
            mode === 'ask'
              ? 'text-blue-600 dark:text-blue-400'
              : 'text-slate-500 dark:text-slate-400'
          }`}
        >
          <Sparkles className="w-5 h-5" />
          <span>{t.askSend}</span>
        </button>

        <button
          type="button"
          onClick={() => {
            setMode('sync');
            setMobileShowDetail(false);
          }}
          className={`h-full flex flex-col items-center justify-center gap-0.5 text-[11px] font-medium transition-colors cursor-pointer ${
            mode === 'sync'
              ? 'text-blue-600 dark:text-blue-400'
              : 'text-slate-500 dark:text-slate-400'
          }`}
        >
          <Cloud className="w-5 h-5" />
          <span>{user ? t.mobileTabAccount : t.mobileTabSync}</span>
        </button>
      </nav>
    </div>
  );
}
