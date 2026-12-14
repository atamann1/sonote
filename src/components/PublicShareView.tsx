import { useEffect, useState } from 'react';
import {
  Check,
  CheckSquare,
  Copy,
  Image as ImageIcon,
  Loader2,
  Mic,
  Moon,
  Square,
  Sun,
} from 'lucide-react';
import { formatDuration, formatFullDateTime } from '../lib/formatters';
import type { Translations } from '../lib/i18n';
import { fetchPublicShare } from '../lib/notesStore';
import { downloadNoteShareCardPng } from '../lib/shareCard';
import type { SharedNoteRecord, VoiceNote } from '../types/note';

interface PublicShareViewProps {
  shareId: string;
  t: Translations;
  isDark: boolean;
  onToggleTheme: () => void;
  onExitShare: () => void;
}

export function PublicShareView({
  shareId,
  t,
  isDark,
  onToggleTheme,
  onExitShare,
}: PublicShareViewProps) {
  const [sharedNote, setSharedNote] = useState<SharedNoteRecord | null>(null);
  const [loading, setLoading] = useState<boolean>(true);
  const [notFound, setNotFound] = useState<boolean>(false);
  const [copied, setCopied] = useState<'summary' | 'card' | null>(null);

  useEffect(() => {
    let active = true;
    setLoading(true);
    setNotFound(false);

    void fetchPublicShare(shareId)
      .then((res) => {
        if (!active) return;
        if (!res) {
          setNotFound(true);
        } else {
          setSharedNote(res);
        }
      })
      .catch(() => {
        if (active) setNotFound(true);
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
    };
  }, [shareId]);

  const handleCopySummary = async () => {
    if (!sharedNote) return;
    try {
      await navigator.clipboard.writeText(sharedNote.summary || sharedNote.transcript);
      setCopied('summary');
      window.setTimeout(() => setCopied(null), 1800);
    } catch {
      // Ignore
    }
  };

  const handleCardPng = () => {
    if (!sharedNote) return;
    const asVoiceNote: VoiceNote = {
      id: sharedNote.shareId,
      ownerId: sharedNote.ownerId,
      title: sharedNote.title,
      transcript: sharedNote.transcript,
      segments: sharedNote.segments,
      summary: sharedNote.summary,
      summaryStyle: sharedNote.summaryStyle,
      keyPoints: sharedNote.keyPoints,
      actionItems: sharedNote.actionItems,
      category: sharedNote.category,
      language: sharedNote.language,
      durationSec: sharedNote.durationSec,
      wordCount: sharedNote.wordCount,
      isFavorite: false,
      sourceType: 'recording',
      createdAtMs: sharedNote.createdAtMs,
      updatedAtMs: sharedNote.createdAtMs,
      storageMode: 'cloud',
    };
    downloadNoteShareCardPng(asVoiceNote, t, isDark);
    setCopied('card');
    window.setTimeout(() => setCopied(null), 1800);
  };

  return (
    <div className="min-h-dvh bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100 flex flex-col">
      {/* Clean 3-zone Top Bar */}
      <header className="h-16 px-4 sm:px-6 bg-white dark:bg-slate-900 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-4 shrink-0">
        <button
          type="button"
          onClick={onExitShare}
          className="font-display text-xl font-bold tracking-tight text-slate-900 dark:text-slate-100 cursor-pointer"
        >
          Sonote
        </button>

        <span className="hidden sm:inline text-xs font-medium text-slate-500 dark:text-slate-400 truncate">
          {t.shareBannerTitle}
        </span>

        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={onToggleTheme}
            aria-label={isDark ? t.themeLight : t.themeDark}
            className="min-h-[40px] min-w-[40px] rounded-xl bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200 flex items-center justify-center cursor-pointer"
          >
            {isDark ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
          </button>

          <button
            type="button"
            onClick={onExitShare}
            className="min-h-[40px] px-4 py-2 rounded-xl bg-slate-900 dark:bg-slate-100 hover:bg-slate-800 dark:hover:bg-white text-white dark:text-slate-900 text-xs font-semibold inline-flex items-center gap-2 cursor-pointer whitespace-nowrap"
          >
            <Mic className="w-3.5 h-3.5" />
            <span>{t.shareBannerCta}</span>
          </button>
        </div>
      </header>

      <main className="flex-1 max-w-3xl w-full mx-auto px-4 sm:px-8 py-8">
        {loading ? (
          <div className="py-20 flex flex-col items-center gap-3 text-sm text-slate-500 dark:text-slate-400">
            <Loader2 className="w-6 h-6 animate-spin text-blue-600 dark:text-blue-400" />
            <span>{t.shareLoading}</span>
          </div>
        ) : notFound || !sharedNote ? (
          <div className="py-20 text-center space-y-3">
            <h1 className="font-display text-2xl font-semibold text-slate-900 dark:text-slate-100">
              {t.shareNotFoundTitle}
            </h1>
            <p className="text-sm text-slate-600 dark:text-slate-400 max-w-sm mx-auto">
              {t.shareNotFoundDesc}
            </p>
            <button
              type="button"
              onClick={onExitShare}
              className="mt-4 min-h-[44px] px-5 py-2.5 rounded-xl bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900 text-sm font-semibold cursor-pointer"
            >
              {t.shareBannerCta}
            </button>
          </div>
        ) : (
          <article className="space-y-6">
            <div className="space-y-2">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <h1 className="font-display text-2xl sm:text-3xl font-semibold tracking-tight text-slate-900 dark:text-slate-100">
                  {sharedNote.title}
                </h1>

                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={handleCardPng}
                    className="min-h-[38px] px-3 py-1.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-medium text-slate-700 dark:text-slate-200 inline-flex items-center gap-1.5 cursor-pointer"
                  >
                    {copied === 'card' ? (
                      <Check className="w-3.5 h-3.5 text-emerald-600" />
                    ) : (
                      <ImageIcon className="w-3.5 h-3.5" />
                    )}
                    <span>{copied === 'card' ? t.shareCardSaved : t.shareCardBtn}</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => void handleCopySummary()}
                    className="min-h-[38px] px-3 py-1.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-medium text-slate-700 dark:text-slate-200 inline-flex items-center gap-1.5 cursor-pointer"
                  >
                    {copied === 'summary' ? (
                      <Check className="w-3.5 h-3.5 text-emerald-600" />
                    ) : (
                      <Copy className="w-3.5 h-3.5" />
                    )}
                    <span>{copied === 'summary' ? t.copied : t.copy}</span>
                  </button>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-2 text-xs sm:text-sm text-slate-500 dark:text-slate-400 tabular-nums">
                <span>{formatFullDateTime(sharedNote.createdAtMs, t.locale)}</span>
                <span aria-hidden="true">·</span>
                <span>{formatDuration(sharedNote.durationSec)}</span>
                <span aria-hidden="true">·</span>
                <span>
                  {sharedNote.wordCount} {t.wordsLabel}
                </span>
                <span aria-hidden="true">·</span>
                <span>{t.categories[sharedNote.category]}</span>
              </div>
            </div>

            <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-6 space-y-2">
              <h2 className="text-xs font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">
                {t.summaryStyles[sharedNote.summaryStyle]}
              </h2>
              <div className="text-base text-slate-800 dark:text-slate-200 leading-relaxed whitespace-pre-wrap">
                {sharedNote.summary}
              </div>
            </section>

            {(sharedNote.keyPoints.length > 0 || sharedNote.actionItems.length > 0) && (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
                {sharedNote.keyPoints.length > 0 && (
                  <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-5 space-y-3">
                    <h2 className="font-display text-base font-semibold text-slate-900 dark:text-slate-100">
                      {t.keyPointsTitle}
                    </h2>
                    <ol className="space-y-2">
                      {sharedNote.keyPoints.map((pt, i) => (
                        <li
                          key={`${i}_${pt.slice(0, 10)}`}
                          className="flex items-start gap-2.5 text-sm text-slate-700 dark:text-slate-300"
                        >
                          <span className="font-mono text-xs text-slate-400 pt-0.5">
                            {String(i + 1).padStart(2, '0')}.
                          </span>
                          <span>{pt}</span>
                        </li>
                      ))}
                    </ol>
                  </section>
                )}

                {sharedNote.actionItems.length > 0 && (
                  <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-5 space-y-3">
                    <h2 className="font-display text-base font-semibold text-slate-900 dark:text-slate-100">
                      {t.actionItemsTitle}
                    </h2>
                    <ul className="space-y-2">
                      {sharedNote.actionItems.map((act) => (
                        <li
                          key={act.id}
                          className="flex items-start gap-2.5 text-sm text-slate-700 dark:text-slate-300"
                        >
                          {act.done ? (
                            <CheckSquare className="w-4 h-4 text-blue-600 shrink-0 mt-0.5" />
                          ) : (
                            <Square className="w-4 h-4 text-slate-400 shrink-0 mt-0.5" />
                          )}
                          <span className={act.done ? 'line-through text-slate-400' : ''}>
                            {act.text}
                          </span>
                        </li>
                      ))}
                    </ul>
                  </section>
                )}
              </div>
            )}

            <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-6 space-y-3">
              <h2 className="font-display text-base font-semibold text-slate-900 dark:text-slate-100">
                {t.tabTranscript}
              </h2>
              {sharedNote.segments && sharedNote.segments.length > 0 ? (
                <div className="space-y-3">
                  {sharedNote.segments.map((seg, i) => (
                    <div key={`${i}_${seg.startSec}`} className="space-y-0.5">
                      <div className="flex items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
                        <span className="font-mono tabular-nums">
                          {formatDuration(seg.startSec)}
                        </span>
                        <span className="font-semibold text-slate-700 dark:text-slate-300">
                          {seg.speaker}
                        </span>
                      </div>
                      <p className="text-sm sm:text-base text-slate-800 dark:text-slate-200 leading-relaxed">
                        {seg.text}
                      </p>
                    </div>
                  ))}
                </div>
              ) : (
                <p className="text-sm sm:text-base text-slate-800 dark:text-slate-200 leading-relaxed whitespace-pre-wrap">
                  {sharedNote.transcript}
                </p>
              )}
            </section>
          </article>
        )}
      </main>
    </div>
  );
}
