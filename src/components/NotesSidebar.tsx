import { Globe, Mic, Search, Star } from 'lucide-react';
import { formatDuration, formatShortDate } from '../lib/formatters';
import { UI_LANG_OPTIONS, type Translations, type UiLang } from '../lib/i18n';
import { VALID_CATEGORIES } from '../lib/validation';
import type { NoteCategory, VoiceNote } from '../types/note';

export type NoteFilter = 'all' | 'favorites' | NoteCategory;

interface NotesSidebarProps {
  t: Translations;
  uiLang: UiLang;
  onUiLangChange: (lang: UiLang) => void;
  notes: VoiceNote[];
  selectedNoteId: string | null;
  searchQuery: string;
  filter: NoteFilter;
  loading: boolean;
  onSearchChange: (q: string) => void;
  onFilterChange: (filter: NoteFilter) => void;
  onSelectNote: (noteId: string) => void;
  onToggleFavorite: (note: VoiceNote) => void;
  onNewRecording: () => void;
}

export function NotesSidebar({
  t,
  uiLang,
  onUiLangChange,
  notes,
  selectedNoteId,
  searchQuery,
  filter,
  loading,
  onSearchChange,
  onFilterChange,
  onSelectNote,
  onToggleFavorite,
  onNewRecording,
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
    <div className="flex flex-col h-full bg-white lg:border-r lg:border-slate-200">
      {/* Search + Site Language + Filters */}
      <div className="p-4 border-b border-slate-200/80 space-y-3">
        <div className="flex items-center gap-2">
          <div className="relative flex-1 min-w-0">
            <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="search"
              value={searchQuery}
              onChange={(e) => onSearchChange(e.target.value)}
              placeholder={t.searchPlaceholder}
              className="w-full min-h-[44px] pl-10 pr-3 py-2 rounded-xl bg-slate-100/80 border border-transparent focus:border-slate-300 focus:bg-white text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none transition-colors"
            />
          </div>

          <label className="relative inline-flex items-center shrink-0">
            <Globe className="w-3.5 h-3.5 text-slate-500 absolute left-2.5 pointer-events-none" />
            <select
              value={uiLang}
              onChange={(e) => onUiLangChange(e.target.value as UiLang)}
              aria-label={t.interfaceLangLabel}
              className="min-h-[44px] pl-7 pr-2.5 py-2 rounded-xl bg-slate-100/80 hover:bg-slate-200/70 border border-transparent text-xs font-semibold text-slate-700 cursor-pointer focus:outline-none"
            >
              {UI_LANG_OPTIONS.map((opt) => (
                <option key={opt.code} value={opt.code}>
                  {opt.short}
                </option>
              ))}
            </select>
          </label>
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
                    ? 'bg-slate-900 text-white'
                    : 'bg-slate-100 text-slate-600 hover:bg-slate-200/70 hover:text-slate-900'
                }`}
              >
                {btn.label}
              </button>
            );
          })}
        </div>
      </div>

      {/* Notes List */}
      <div className="flex-1 overflow-y-auto divide-y divide-slate-100">
        {loading ? (
          <div className="p-4 space-y-4">
            {[1, 2, 3].map((idx) => (
              <div key={idx} className="space-y-2 animate-pulse py-2">
                <div className="h-4 bg-slate-200 rounded w-3/4" />
                <div className="h-3 bg-slate-100 rounded w-1/2" />
                <div className="h-3 bg-slate-100 rounded w-full" />
              </div>
            ))}
          </div>
        ) : notes.length === 0 ? (
          <div className="px-6 py-12 text-center">
            <div className="w-12 h-12 rounded-2xl bg-slate-100 text-slate-500 flex items-center justify-center mx-auto mb-3">
              <Mic className="w-5 h-5" />
            </div>
            <p className="text-sm font-semibold text-slate-900">
              {searchQuery || filter !== 'all' ? t.emptyListMatchTitle : t.emptyListTitle}
            </p>
            <p className="text-xs text-slate-500 mt-1 max-w-[240px] mx-auto">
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
                  isSelected ? 'bg-blue-50/70' : 'hover:bg-slate-50'
                }`}
              >
                <div className="flex-1 min-w-0">
                  <div className="flex items-center justify-between gap-2">
                    <h3
                      className={`text-sm font-semibold truncate ${
                        isSelected ? 'text-blue-950' : 'text-slate-900'
                      }`}
                    >
                      {note.title}
                    </h3>
                  </div>

                  {/* Zero-Pill Metadata Line */}
                  <div className="flex items-center gap-1.5 text-xs text-slate-500 mt-1 tabular-nums truncate">
                    <span>{formatShortDate(note.createdAtMs, t.locale)}</span>
                    <span aria-hidden="true">·</span>
                    <span>{formatDuration(note.durationSec)}</span>
                    <span aria-hidden="true">·</span>
                    <span>{t.categories[note.category]}</span>
                    <span aria-hidden="true">·</span>
                    <span>{note.language}</span>
                  </div>

                  <p className="text-xs text-slate-600 line-clamp-2 mt-1.5 leading-relaxed">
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
                      ? 'text-amber-500 hover:bg-amber-50'
                      : 'text-slate-300 hover:text-slate-500 hover:bg-slate-100'
                  }`}
                >
                  <Star className={`w-4 h-4 ${note.isFavorite ? 'fill-current' : ''}`} />
                </button>
              </div>
            );
          })
        )}
      </div>

      {/* Clean UI Language Selector Footer */}
      <div className="px-4 py-2.5 border-t border-slate-200/80 bg-slate-50/60 flex items-center justify-between gap-2">
        <label className="flex items-center gap-2 text-xs text-slate-500 w-full justify-between">
          <span className="inline-flex items-center gap-1.5">
            <Globe className="w-3.5 h-3.5 text-slate-400" />
            <span>{t.interfaceLangLabel}</span>
          </span>
          <select
            value={uiLang}
            onChange={(e) => onUiLangChange(e.target.value as UiLang)}
            aria-label={t.interfaceLangLabel}
            className="min-h-[34px] px-2.5 py-1 rounded-lg bg-white border border-slate-200 text-xs font-medium text-slate-700 cursor-pointer focus:outline-none"
          >
            {UI_LANG_OPTIONS.map((opt) => (
              <option key={opt.code} value={opt.code}>
                {opt.label}
              </option>
            ))}
          </select>
        </label>
      </div>
    </div>
  );
}
