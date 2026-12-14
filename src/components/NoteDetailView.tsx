import { useEffect, useRef, useState } from 'react';
import {
  ArrowLeft,
  Check,
  Copy,
  Download,
  Edit3,
  Loader2,
  Pause,
  Play,
  RefreshCw,
  Star,
  Trash2,
} from 'lucide-react';
import { getAudioBlob } from '../lib/audioCache';
import {
  downloadTextFile,
  exportNoteAsMarkdown,
  formatDuration,
  formatFullDateTime,
} from '../lib/formatters';
import { AUDIO_OUTPUT_LANGUAGES, type Translations } from '../lib/i18n';
import { VALID_CATEGORIES, VALID_SUMMARY_STYLES } from '../lib/validation';
import type { NoteUpdatePatch } from '../lib/notesStore';
import type {
  NoteCategory,
  SummaryStyle,
  TranscribeAndSummarizeResponse,
  VoiceNote,
} from '../types/note';

interface NoteDetailViewProps {
  t: Translations;
  note: VoiceNote;
  onBackMobile: () => void;
  onUpdateNote: (noteId: string, patch: NoteUpdatePatch) => Promise<void>;
  onDeleteNote: (noteId: string) => Promise<void>;
}

export function NoteDetailView({
  t,
  note,
  onBackMobile,
  onUpdateNote,
  onDeleteNote,
}: NoteDetailViewProps) {
  const [activeTab, setActiveTab] = useState<'summary' | 'transcript'>('summary');
  const [titleDraft, setTitleDraft] = useState<string>(note.title);
  const [transcriptDraft, setTranscriptDraft] = useState<string>(note.transcript);
  const [summaryLang, setSummaryLang] = useState<string>(note.language || 'auto');
  const [isEditingTranscript, setIsEditingTranscript] = useState<boolean>(false);
  const [copiedTarget, setCopiedTarget] = useState<'summary' | 'transcript' | null>(null);
  const [isRegenerating, setIsRegenerating] = useState<boolean>(false);
  const [confirmDelete, setConfirmDelete] = useState<boolean>(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const [audioUrl, setAudioUrl] = useState<string | null>(null);
  const [isPlaying, setIsPlaying] = useState<boolean>(false);
  const [currentTime, setCurrentTime] = useState<number>(0);
  const [audioDuration, setAudioDuration] = useState<number>(note.durationSec);
  const audioRef = useRef<HTMLAudioElement | null>(null);

  useEffect(() => {
    setTitleDraft(note.title);
    setTranscriptDraft(note.transcript);
    setSummaryLang(note.language || 'auto');
    setIsEditingTranscript(false);
    setConfirmDelete(false);
    setErrorMsg(null);
    setCurrentTime(0);
    setIsPlaying(false);
    setAudioDuration(note.durationSec);
  }, [note.id, note.title, note.transcript, note.durationSec, note.language]);

  useEffect(() => {
    let active = true;
    let createdUrl: string | null = null;

    void getAudioBlob(note.id).then((blob) => {
      if (!active) return;
      if (blob) {
        createdUrl = URL.createObjectURL(blob);
        setAudioUrl(createdUrl);
      } else {
        setAudioUrl(null);
      }
    });

    return () => {
      active = false;
      if (createdUrl) {
        URL.revokeObjectURL(createdUrl);
      }
    };
  }, [note.id]);

  const handleSaveTitle = async () => {
    const trimmed = titleDraft.trim();
    if (!trimmed) {
      setTitleDraft(note.title);
      return;
    }
    if (trimmed !== note.title) {
      await onUpdateNote(note.id, { title: trimmed });
    }
  };

  const handleRegenerateSummary = async (
    nextStyle: SummaryStyle = note.summaryStyle,
    customTranscript?: string,
    overrideLanguage?: string,
  ) => {
    const langToUse = overrideLanguage ?? summaryLang ?? 'auto';
    setIsRegenerating(true);
    setErrorMsg(null);
    try {
      const response = await fetch('/api/summarize', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          transcript: customTranscript ?? note.transcript,
          summaryStyle: nextStyle,
          targetLanguage: langToUse,
        }),
      });
      const data = (await response.json()) as TranscribeAndSummarizeResponse & { error?: string };
      if (!response.ok) {
        throw new Error(data.error || t.errTranscribeFailed);
      }

      await onUpdateNote(note.id, {
        summary: data.summary,
        summaryStyle: nextStyle,
        keyPoints: data.keyPoints,
        actionItems: data.actionItems,
        category: data.category,
        language: langToUse !== 'auto' ? langToUse : data.language,
      });
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : t.errTranscribeFailed);
    } finally {
      setIsRegenerating(false);
    }
  };

  const handleSaveTranscript = async (alsoSummarize: boolean) => {
    const trimmed = transcriptDraft.trim();
    if (!trimmed) return;
    await onUpdateNote(note.id, { transcript: trimmed });
    setIsEditingTranscript(false);
    if (alsoSummarize) {
      await handleRegenerateSummary(note.summaryStyle, trimmed);
    }
  };

  const handleToggleActionItem = async (actionId: string) => {
    const updated = note.actionItems.map((item) =>
      item.id === actionId ? { ...item, done: !item.done } : item,
    );
    await onUpdateNote(note.id, { actionItems: updated });
  };

  const handleCopy = async (target: 'summary' | 'transcript', text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedTarget(target);
      window.setTimeout(() => setCopiedTarget(null), 1800);
    } catch {
      // Ignore clipboard failures
    }
  };

  const togglePlay = () => {
    const audio = audioRef.current;
    if (!audio) return;
    if (isPlaying) {
      audio.pause();
    } else {
      void audio.play();
    }
  };

  return (
    <div className="h-full overflow-y-auto">
      <div className="max-w-4xl mx-auto px-4 sm:px-8 py-5 sm:py-8 space-y-6">
        {/* Top Action Bar */}
        <div className="flex items-center justify-between gap-3">
          <button
            type="button"
            onClick={onBackMobile}
            className="lg:hidden min-h-[44px] px-3 -ml-2 rounded-xl text-sm font-medium text-slate-700 hover:bg-slate-100 inline-flex items-center gap-1.5 cursor-pointer"
          >
            <ArrowLeft className="w-4 h-4" />
            <span>{t.backNotes}</span>
          </button>

          <div className="flex items-center gap-2 ml-auto">
            <select
              value={note.category}
              onChange={(e) =>
                void onUpdateNote(note.id, { category: e.target.value as NoteCategory })
              }
              aria-label="Category"
              className="min-h-[40px] px-3 py-1.5 rounded-xl bg-white border border-slate-200 text-xs font-medium text-slate-700 hover:border-slate-300 focus:outline-none cursor-pointer"
            >
              {VALID_CATEGORIES.map((cat) => (
                <option key={cat} value={cat}>
                  {t.categories[cat]}
                </option>
              ))}
            </select>

            <button
              type="button"
              onClick={() => void onUpdateNote(note.id, { isFavorite: !note.isFavorite })}
              aria-label={t.filterFavorites}
              className={`min-w-[40px] min-h-[40px] rounded-xl border border-slate-200 bg-white flex items-center justify-center transition-colors cursor-pointer ${
                note.isFavorite
                  ? 'text-amber-500 hover:bg-amber-50'
                  : 'text-slate-500 hover:text-slate-800 hover:bg-slate-50'
              }`}
            >
              <Star className={`w-4 h-4 ${note.isFavorite ? 'fill-current' : ''}`} />
            </button>

            <button
              type="button"
              onClick={() =>
                downloadTextFile(
                  `${note.title.toLowerCase().replace(/[^a-z0-9]+/gi, '-') || 'note-vocale'}.md`,
                  exportNoteAsMarkdown(note, t.locale),
                )
              }
              aria-label={t.exportBtn}
              className="min-h-[40px] px-3.5 py-1.5 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-xs font-medium text-slate-700 inline-flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap"
            >
              <Download className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">{t.exportBtn}</span>
            </button>

            {confirmDelete ? (
              <div className="inline-flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => void onDeleteNote(note.id)}
                  className="min-h-[40px] px-3 py-1.5 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-xs font-semibold cursor-pointer whitespace-nowrap"
                >
                  {t.confirmDelete}
                </button>
                <button
                  type="button"
                  onClick={() => setConfirmDelete(false)}
                  className="min-h-[40px] px-2.5 py-1.5 rounded-xl border border-slate-200 bg-white text-xs text-slate-600 cursor-pointer"
                >
                  {t.cancel}
                </button>
              </div>
            ) : (
              <button
                type="button"
                onClick={() => setConfirmDelete(true)}
                aria-label="Delete"
                className="min-w-[40px] min-h-[40px] rounded-xl border border-slate-200 bg-white hover:bg-rose-50 text-slate-500 hover:text-rose-600 flex items-center justify-center transition-colors cursor-pointer"
              >
                <Trash2 className="w-4 h-4" />
              </button>
            )}
          </div>
        </div>

        {/* Title & Unboxed Metadata */}
        <div className="space-y-2">
          <input
            type="text"
            value={titleDraft}
            onChange={(e) => setTitleDraft(e.target.value)}
            onBlur={() => void handleSaveTitle()}
            onKeyDown={(e) => {
              if (e.key === 'Enter') {
                e.currentTarget.blur();
              }
            }}
            aria-label="Title"
            className="w-full font-display text-2xl sm:text-3xl font-semibold tracking-tight text-slate-900 bg-transparent border-0 border-b border-transparent focus:border-slate-300 focus:outline-none pb-1 transition-colors"
          />

          <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs sm:text-sm text-slate-500 tabular-nums">
            <span>{formatFullDateTime(note.createdAtMs, t.locale)}</span>
            <span aria-hidden="true">·</span>
            <span>{formatDuration(note.durationSec)}</span>
            <span aria-hidden="true">·</span>
            <span>
              {note.wordCount} {t.wordsLabel}
            </span>
            <span aria-hidden="true">·</span>
            <span>{note.language}</span>
          </div>
        </div>

        {/* Local Audio Playback Bar */}
        {audioUrl && (
          <div className="bg-white border border-slate-200 rounded-2xl px-4 py-3 flex items-center gap-3.5">
            <audio
              ref={audioRef}
              src={audioUrl}
              onPlay={() => setIsPlaying(true)}
              onPause={() => setIsPlaying(false)}
              onEnded={() => {
                setIsPlaying(false);
                setCurrentTime(0);
              }}
              onTimeUpdate={(e) => setCurrentTime(e.currentTarget.currentTime)}
              onLoadedMetadata={(e) => {
                if (Number.isFinite(e.currentTarget.duration)) {
                  setAudioDuration(e.currentTarget.duration);
                }
              }}
            />

            <button
              type="button"
              onClick={togglePlay}
              aria-label={isPlaying ? 'Pause' : 'Play'}
              className="w-11 h-11 rounded-full bg-slate-900 hover:bg-slate-800 text-white flex items-center justify-center shrink-0 transition-colors cursor-pointer"
            >
              {isPlaying ? (
                <Pause className="w-4 h-4 fill-current" />
              ) : (
                <Play className="w-4 h-4 fill-current ml-0.5" />
              )}
            </button>

            <input
              type="range"
              min={0}
              max={Math.max(1, audioDuration)}
              step={0.1}
              value={currentTime}
              onChange={(e) => {
                const next = Number(e.target.value);
                setCurrentTime(next);
                if (audioRef.current) {
                  audioRef.current.currentTime = next;
                }
              }}
              aria-label="Audio scrubber"
              className="flex-1 accent-blue-600 h-1.5 cursor-pointer"
            />

            <span className="font-mono tabular-nums text-xs text-slate-600 shrink-0">
              {formatDuration(currentTime)} / {formatDuration(audioDuration)}
            </span>
          </div>
        )}

        {errorMsg && (
          <div className="p-3.5 rounded-xl bg-rose-50 border border-rose-200 text-rose-800 text-sm">
            {errorMsg}
          </div>
        )}

        {/* Section Tabs */}
        <div className="flex items-center justify-between gap-4 border-b border-slate-200">
          <div className="flex items-center gap-6" role="tablist">
            <button
              type="button"
              role="tab"
              aria-selected={activeTab === 'summary'}
              onClick={() => setActiveTab('summary')}
              className={`min-h-[44px] py-2.5 text-sm font-semibold border-b-2 transition-colors whitespace-nowrap cursor-pointer ${
                activeTab === 'summary'
                  ? 'border-blue-600 text-slate-900'
                  : 'border-transparent text-slate-500 hover:text-slate-800'
              }`}
            >
              {t.tabSummary}
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={activeTab === 'transcript'}
              onClick={() => setActiveTab('transcript')}
              className={`min-h-[44px] py-2.5 text-sm font-semibold border-b-2 transition-colors whitespace-nowrap cursor-pointer ${
                activeTab === 'transcript'
                  ? 'border-blue-600 text-slate-900'
                  : 'border-transparent text-slate-500 hover:text-slate-800'
              }`}
            >
              {t.tabTranscript}
            </button>
          </div>
        </div>

        {/* Tab 1: Auto Summary + Instant Multilingual Translation */}
        {activeTab === 'summary' && (
          <div className="space-y-6">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="inline-flex flex-wrap items-center gap-1 p-1 bg-slate-100 rounded-xl">
                {VALID_SUMMARY_STYLES.map((styleKey) => {
                  const active = note.summaryStyle === styleKey;
                  return (
                    <button
                      key={styleKey}
                      type="button"
                      disabled={isRegenerating}
                      onClick={() => void handleRegenerateSummary(styleKey)}
                      className={`min-h-[36px] px-3 py-1.5 rounded-lg text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                        active
                          ? 'bg-white text-slate-900 shadow-xs'
                          : 'text-slate-600 hover:text-slate-900'
                      } disabled:opacity-50`}
                    >
                      {t.summaryStyles[styleKey]}
                    </button>
                  );
                })}
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <select
                  value={summaryLang}
                  disabled={isRegenerating}
                  onChange={(e) => {
                    const nextLang = e.target.value;
                    setSummaryLang(nextLang);
                    void handleRegenerateSummary(note.summaryStyle, undefined, nextLang);
                  }}
                  aria-label={t.targetSummaryLang}
                  className="min-h-[40px] px-3 py-1.5 rounded-xl border border-slate-200 bg-white text-xs font-medium text-slate-700 cursor-pointer focus:outline-none"
                >
                  {AUDIO_OUTPUT_LANGUAGES.map((opt) => (
                    <option key={opt.value} value={opt.value}>
                      {opt.autoLabelKey ? t.langSameAsAudio : opt.label}
                    </option>
                  ))}
                </select>

                <button
                  type="button"
                  disabled={isRegenerating}
                  onClick={() => void handleRegenerateSummary(note.summaryStyle)}
                  className="min-h-[40px] px-3.5 py-1.5 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-xs font-medium text-slate-700 inline-flex items-center gap-1.5 transition-colors cursor-pointer disabled:opacity-50 whitespace-nowrap"
                >
                  {isRegenerating ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin text-blue-600" />
                  ) : (
                    <RefreshCw className="w-3.5 h-3.5" />
                  )}
                  <span>{t.regenerate}</span>
                </button>

                <button
                  type="button"
                  onClick={() => void handleCopy('summary', note.summary)}
                  className="min-h-[40px] px-3.5 py-1.5 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-xs font-medium text-slate-700 inline-flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap"
                >
                  {copiedTarget === 'summary' ? (
                    <>
                      <Check className="w-3.5 h-3.5 text-emerald-600" />
                      <span>{t.copied}</span>
                    </>
                  ) : (
                    <>
                      <Copy className="w-3.5 h-3.5" />
                      <span>{t.copy}</span>
                    </>
                  )}
                </button>
              </div>
            </div>

            <section className="bg-white border border-slate-200 rounded-2xl p-5 sm:p-7">
              <div className="text-[15px] sm:text-base text-slate-800 leading-relaxed whitespace-pre-wrap">
                {note.summary || t.noSummary}
              </div>
            </section>

            {(note.keyPoints.length > 0 || note.actionItems.length > 0) && (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
                {note.keyPoints.length > 0 && (
                  <section className="bg-white border border-slate-200 rounded-2xl p-5 space-y-3.5">
                    <h2 className="font-display text-base font-semibold text-slate-900">
                      {t.keyPointsTitle}
                    </h2>
                    <ol className="space-y-2.5">
                      {note.keyPoints.map((point, index) => (
                        <li
                          key={`${index}_${point.slice(0, 12)}`}
                          className="flex items-start gap-3 text-sm text-slate-700 leading-relaxed"
                        >
                          <span className="font-mono tabular-nums text-xs text-slate-400 pt-0.5 shrink-0">
                            {String(index + 1).padStart(2, '0')}.
                          </span>
                          <span>{point}</span>
                        </li>
                      ))}
                    </ol>
                  </section>
                )}

                {note.actionItems.length > 0 && (
                  <section className="bg-white border border-slate-200 rounded-2xl p-5 space-y-3.5">
                    <h2 className="font-display text-base font-semibold text-slate-900">
                      {t.actionItemsTitle}
                    </h2>
                    <ul className="space-y-2">
                      {note.actionItems.map((item) => (
                        <li key={item.id}>
                          <label className="flex items-start gap-3 py-1.5 rounded-lg hover:bg-slate-50 px-1.5 -mx-1.5 cursor-pointer">
                            <input
                              type="checkbox"
                              checked={item.done}
                              onChange={() => void handleToggleActionItem(item.id)}
                              className="mt-0.5 w-4 h-4 rounded border-slate-300 text-blue-600 focus:ring-blue-600 cursor-pointer shrink-0"
                            />
                            <span
                              className={`text-sm leading-relaxed ${
                                item.done ? 'line-through text-slate-400' : 'text-slate-700'
                              }`}
                            >
                              {item.text}
                            </span>
                          </label>
                        </li>
                      ))}
                    </ul>
                  </section>
                )}
              </div>
            )}
          </div>
        )}

        {/* Tab 2: Full Transcript */}
        {activeTab === 'transcript' && (
          <div className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="text-xs text-slate-500">{t.transcriptSubtitle}</p>

              <div className="flex items-center gap-2">
                {!isEditingTranscript ? (
                  <>
                    <button
                      type="button"
                      onClick={() => setIsEditingTranscript(true)}
                      className="min-h-[40px] px-3.5 py-1.5 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-xs font-medium text-slate-700 inline-flex items-center gap-1.5 cursor-pointer"
                    >
                      <Edit3 className="w-3.5 h-3.5" />
                      <span>{t.edit}</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => void handleCopy('transcript', note.transcript)}
                      className="min-h-[40px] px-3.5 py-1.5 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-xs font-medium text-slate-700 inline-flex items-center gap-1.5 cursor-pointer"
                    >
                      {copiedTarget === 'transcript' ? (
                        <>
                          <Check className="w-3.5 h-3.5 text-emerald-600" />
                          <span>{t.copied}</span>
                        </>
                      ) : (
                        <>
                          <Copy className="w-3.5 h-3.5" />
                          <span>{t.copy}</span>
                        </>
                      )}
                    </button>
                  </>
                ) : (
                  <>
                    <button
                      type="button"
                      onClick={() => {
                        setTranscriptDraft(note.transcript);
                        setIsEditingTranscript(false);
                      }}
                      className="min-h-[40px] px-3.5 py-1.5 rounded-xl border border-slate-200 bg-white text-xs font-medium text-slate-600 cursor-pointer"
                    >
                      {t.cancel}
                    </button>
                    <button
                      type="button"
                      onClick={() => void handleSaveTranscript(false)}
                      className="min-h-[40px] px-3.5 py-1.5 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-xs font-semibold text-slate-900 cursor-pointer"
                    >
                      {t.save}
                    </button>
                    <button
                      type="button"
                      onClick={() => void handleSaveTranscript(true)}
                      className="min-h-[40px] px-4 py-1.5 rounded-xl bg-blue-600 hover:bg-blue-700 text-xs font-semibold text-white cursor-pointer"
                    >
                      {t.saveAndSummarize}
                    </button>
                  </>
                )}
              </div>
            </div>

            <section className="bg-white border border-slate-200 rounded-2xl p-5 sm:p-7">
              {isEditingTranscript ? (
                <textarea
                  value={transcriptDraft}
                  onChange={(e) => setTranscriptDraft(e.target.value)}
                  rows={12}
                  className="w-full text-[15px] text-slate-800 leading-relaxed focus:outline-none resize-y"
                />
              ) : (
                <div className="text-[15px] sm:text-base text-slate-800 leading-relaxed whitespace-pre-wrap">
                  {note.transcript}
                </div>
              )}
            </section>
          </div>
        )}
      </div>
    </div>
  );
}
