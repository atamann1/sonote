import { Mic, Moon, Search, Sparkles, Star, Sun } from 'lucide-react';
import { PWAInstallButton } from './PWAInstallButton';
import { formatDuration, formatShortDate } from '../lib/formatters';
import { UI_LANG_OPTIONS, type Translations, type UiLang } from '../lib/i18n';
import { VALID_CATEGORIES } from '../lib/validation';
import type { NoteCategory, VoiceNote } from '../types/note';

export type NoteFilter = 'all' | 'favorites' | NoteCategory;

interface NotesSidebarProps {
  t: Translations;
  uiLang: UiLang;
  onUiLangChange: (lang: UiLang) => void;
  isDark: boolean;
  onToggleTheme: () => void;
  notes: VoiceNote[];
  selectedNoteId: string | null;
  searchQuery: string;
  filter: NoteFilter;
  loading: boolean;
  isAskMode: boolean;
  onSearchChange: (q: string) => void;
  onFilterChange: (filter: NoteFilter) => void;
  onSelectNote: (noteId: string) => void;
  onToggleFavorite: (note: VoiceNote) => void;
  onNewRecording: () => void;
  onOpenAskNotes: () => void;
}

export function NotesSidebar({
  t,
  uiLang,
  onUiLangChange,
  isDark,
  onToggleTheme,
  notes,
  selectedNoteId,
  searchQuery,
  filter,
  loading,
  isAskMode,
  onSearchChange,
  onFilterChange,
  onSelectNote,
  onToggleFavorite,
  onNewRecording,
  onOpenAskNotes,
}: NotesSidebarProps) {
  const filterButtons: { key: NoteFilter; label: string }[] = [
    { key: 'all', label: t.filterAll },
    { key: 'favorites', label: t.filterFavorites },
    ...VALID_CATEGORIES.map((cat) => ({
      key: cat,
      label: t.categories[cat],
    })),
  ];

  return (
    <div className="flex flex-col h-full bg-white dark:bg-slate-900 lg:border-r lg:border-slate-200 dark:lg:border-slate-800">
      {/* Search + Site Language + Filters */}
      <div className="p-4 border-b border-slate-200/80 dark:border-slate-800 space-y-3">
        <div className="relative">
          <Search className="w-4 h-4 text-slate-400 dark:text-slate-500 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="search"
            value={searchQuery}
            onChange={(e) => onSearchChange(e.target.value)}
            placeholder={t.searchPlaceholder}
            className="w-full min-h-[44px] pl-10 pr-3 py-2 rounded-xl bg-slate-100/80 dark:bg-slate-800/80 border border-transparent focus:border-slate-300 dark:focus:border-slate-700 focus:bg-white dark:focus:bg-slate-800 text-sm text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:outline-none transition-colors"
          />
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          {filterButtons.map((btn) => {
            const active = filter === btn.key;
            return (
              <button
                key={btn.key}
                type="button"
                onClick={() => onFilterChange(btn.key)}
                className={`min-h-[36px] px-3 py-1.5 rounded-lg text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  active
                    ? 'bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900'
                    : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 hover:bg-slate-200/70 dark:hover:bg-slate-700 hover:text-slate-900 dark:hover:text-white'
                }`}
              >
                {btn.label}
              </button>
            );
          })}
        </div>

        <button
          type="button"
          onClick={onOpenAskNotes}
          className={`w-full min-h-[40px] px-3.5 py-2 rounded-xl border text-xs font-semibold inline-flex items-center justify-center gap-2 transition-colors cursor-pointer ${
            isAskMode
              ? 'bg-blue-600 border-blue-600 text-white'
              : 'bg-blue-50/70 dark:bg-blue-950/30 border-blue-200/80 dark:border-blue-900 text-blue-700 dark:text-blue-300 hover:bg-blue-100/80 dark:hover:bg-blue-950/60'
          }`}
        >
          <Sparkles className="w-3.5 h-3.5 shrink-0" />
          <span>{t.askBtn}</span>
        </button>
      </div>

      {/* Notes List */}
      <div className="flex-1 overflow-y-auto divide-y divide-slate-100 dark:divide-slate-800/80">
        {loading ? (
          <div className="p-4 space-y-4">
            {[1, 2, 3].map((idx) => (
              <div key={idx} className="space-y-2 animate-pulse py-2">
                <div className="h-4 bg-slate-200 dark:bg-slate-800 rounded w-3/4" />
                <div className="h-3 bg-slate-100 dark:bg-slate-800/60 rounded w-1/2" />
                <div className="h-3 bg-slate-100 dark:bg-slate-800/60 rounded w-full" />
              </div>
            ))}
          </div>
        ) : notes.length === 0 ? (
          <div className="px-6 py-12 text-center">
            <div className="w-12 h-12 rounded-2xl bg-slate-100 dark:bg-slate-800 text-slate-500 dark:text-slate-400 flex items-center justify-center mx-auto mb-3">
              <Mic className="w-5 h-5" />
            </div>
            <p className="text-sm font-semibold text-slate-900 dark:text-slate-100">
              {searchQuery || filter !== 'all' ? t.emptyListMatchTitle : t.emptyListTitle}
            </p>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-1 max-w-[240px] mx-auto">
              {searchQuery || filter !== 'all' ? t.emptyListMatchDesc : t.emptyListDesc}
            </p>
            {!searchQuery && filter === 'all' && (
              <button
                type="button"
                onClick={onNewRecording}
                className="mt-4 min-h-[44px] px-4 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold inline-flex items-center gap-2 transition-colors cursor-pointer whitespace-nowrap"
              >
                <Mic className="w-3.5 h-3.5" />
                <span>{t.newNoteBtn}</span>
              </button>
            )}
          </div>
        ) : (
          notes.map((note) => {
            const isSelected = note.id === selectedNoteId;
            return (
              <div
                key={note.id}
                onClick={() => onSelectNote(note.id)}
                role="button"
                tabIndex={0}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' || e.key === ' ') {
                    e.preventDefault();
                    onSelectNote(note.id);
                  }
                }}
                className={`w-full text-left px-4 py-3.5 transition-colors cursor-pointer flex items-start gap-3 ${
                  isSelected
                    ? 'bg-blue-50/70 dark:bg-blue-950/40'
                    : 'hover:bg-slate-50 dark:hover:bg-slate-800/50'
                }`}
              >
                <div className="flex-1 min-w-0">
                  <div className="flex items-center justify-between gap-2">
                    <h3
                      className={`text-sm font-semibold truncate ${
                        isSelected
                          ? 'text-blue-950 dark:text-blue-200'
                          : 'text-slate-900 dark:text-slate-100'
                      }`}
                    >
                      {note.title}
                    </h3>
                  </div>

                  {/* Zero-Pill Metadata Line */}
                  <div className="flex items-center gap-1.5 text-xs text-slate-500 dark:text-slate-400 mt-1 tabular-nums truncate">
                    <span>{formatShortDate(note.createdAtMs, t.locale)}</span>
                    <span aria-hidden="true">·</span>
                    <span>{formatDuration(note.durationSec)}</span>
                    <span aria-hidden="true">·</span>
                    <span>{t.categories[note.category]}</span>
                    <span aria-hidden="true">·</span>
                    <span>{note.language}</span>
                  </div>

                  <p className="text-xs text-slate-600 dark:text-slate-300 line-clamp-2 mt-1.5 leading-relaxed">
                    {note.summary || note.transcript}
                  </p>
                </div>

                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    onToggleFavorite(note);
                  }}
                  aria-label={t.filterFavorites}
                  className={`min-w-[36px] min-h-[36px] flex items-center justify-center rounded-lg transition-colors shrink-0 cursor-pointer ${
                    note.isFavorite
                      ? 'text-amber-500 hover:bg-amber-50 dark:hover:bg-amber-950/40'
                      : 'text-slate-300 dark:text-slate-600 hover:text-slate-500 dark:hover:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
                  }`}
                >
                  <Star className={`w-4 h-4 ${note.isFavorite ? 'fill-current' : ''}`} />
                </button>
              </div>
            );
          })
        )}
      </div>

      {/* Footer: Theme, Install & Language */}
      <div className="px-4 py-2.5 border-t border-slate-200/80 dark:border-slate-800 bg-slate-50/60 dark:bg-slate-900 flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={onToggleTheme}
            className="min-h-[34px] px-2.5 py-1 rounded-lg bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-xs font-medium text-slate-700 dark:text-slate-200 inline-flex items-center gap-1.5 hover:bg-slate-100 dark:hover:bg-slate-700 transition-colors cursor-pointer whitespace-nowrap"
          >
            {isDark ? <Sun className="w-3.5 h-3.5" /> : <Moon className="w-3.5 h-3.5" />}
            <span>{isDark ? t.themeLight : t.themeDark}</span>
          </button>

          <PWAInstallButton t={t} compact />
        </div>

        <select
          value={uiLang}
          onChange={(e) => onUiLangChange(e.target.value as UiLang)}
          aria-label={t.interfaceLangLabel}
          className="min-h-[34px] px-2.5 py-1 rounded-lg bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-xs font-medium text-slate-700 dark:text-slate-200 cursor-pointer focus:outline-none"
        >
          {UI_LANG_OPTIONS.map((opt) => (
            <option key={opt.code} value={opt.code}>
              {opt.label}
            </option>
          ))}
        </select>
      </div>
    </div>
  );
}
