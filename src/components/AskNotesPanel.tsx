import { useState } from 'react';
import { ArrowRight, Loader2, MessageSquare, Send, Sparkles } from 'lucide-react';
import { formatShortDate } from '../lib/formatters';
import type { Translations, UiLang } from '../lib/i18n';
import type { AskNotesResponse, VoiceNote } from '../types/note';

interface ChatMessage {
  id: string;
  role: 'user' | 'assistant';
  text: string;
  citedNoteIds?: string[];
}

interface AskNotesPanelProps {
  t: Translations;
  uiLang: UiLang;
  notes: VoiceNote[];
  onSelectNote: (noteId: string) => void;
  onNewRecording: () => void;
}

export function AskNotesPanel({
  t,
  uiLang,
  notes,
  onSelectNote,
  onNewRecording,
}: AskNotesPanelProps) {
  const [question, setQuestion] = useState<string>('');
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [isLoading, setIsLoading] = useState<boolean>(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const askQuestion = async (rawQuery: string) => {
    const trimmed = rawQuery.trim();
    if (!trimmed || isLoading || notes.length === 0) return;

    const userMsg: ChatMessage = {
      id: `u_${Date.now()}`,
      role: 'user',
      text: trimmed,
    };
    setMessages((prev) => [...prev, userMsg]);
    setQuestion('');
    setIsLoading(true);
    setErrorMsg(null);

    try {
      const response = await fetch('/api/ask-notes', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          question: trimmed,
          uiLang,
          notes: notes.slice(0, 40).map((n) => ({
            id: n.id,
            title: n.title,
            createdAtMs: n.createdAtMs,
            category: n.category,
            summary: n.summary,
            keyPoints: n.keyPoints,
            transcript: n.transcript,
          })),
        }),
      });

      const data = (await response.json()) as AskNotesResponse & { error?: string };
      if (!response.ok) {
        throw new Error(data.error || t.errTranscribeFailed);
      }

      const assistantMsg: ChatMessage = {
        id: `a_${Date.now()}`,
        role: 'assistant',
        text: data.answer,
        citedNoteIds: data.citedNoteIds,
      };
      setMessages((prev) => [...prev, assistantMsg]);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : t.errTranscribeFailed);
    } finally {
      setIsLoading(false);
    }
  };

  if (notes.length === 0) {
    return (
      <div className="h-full flex flex-col items-center justify-center px-6 text-center">
        <div className="w-14 h-14 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-blue-600 dark:text-blue-400 flex items-center justify-center mb-4">
          <MessageSquare className="w-6 h-6" />
        </div>
        <h2 className="font-display text-xl font-semibold text-slate-900 dark:text-slate-100">
          {t.askTitle}
        </h2>
        <p className="text-sm text-slate-600 dark:text-slate-400 mt-1.5 max-w-sm">
          {t.askEmpty}
        </p>
        <button
          type="button"
          onClick={onNewRecording}
          className="mt-5 min-h-[44px] px-5 py-2.5 rounded-xl bg-slate-900 dark:bg-slate-100 hover:bg-slate-800 dark:hover:bg-white text-white dark:text-slate-900 text-sm font-semibold inline-flex items-center gap-2 transition-colors cursor-pointer"
        >
          <span>{t.openStudioBtn}</span>
        </button>
      </div>
    );
  }

  return (
    <div className="h-full flex flex-col max-w-3xl mx-auto w-full px-4 sm:px-8 py-6">
      <div className="pb-4 border-b border-slate-200 dark:border-slate-800 shrink-0">
        <h1 className="font-display text-2xl sm:text-3xl font-semibold tracking-tight text-slate-900 dark:text-slate-100 flex items-center gap-2.5">
          <Sparkles className="w-5 h-5 text-blue-600 dark:text-blue-400 shrink-0" />
          <span>{t.askTitle}</span>
        </h1>
        <p className="text-sm text-slate-600 dark:text-slate-400 mt-1">{t.askSubtitle}</p>
      </div>

      {/* Conversation Stream */}
      <div className="flex-1 overflow-y-auto py-5 space-y-4">
        {messages.length === 0 && (
          <div className="space-y-2.5 pt-2">
            {t.askSuggestions.map((suggestion) => (
              <button
                key={suggestion}
                type="button"
                onClick={() => void askQuestion(suggestion)}
                className="w-full text-left px-4 py-3 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 hover:border-blue-400 dark:hover:border-blue-500 text-sm text-slate-700 dark:text-slate-200 flex items-center justify-between gap-3 transition-colors cursor-pointer"
              >
                <span>{suggestion}</span>
                <ArrowRight className="w-4 h-4 text-slate-400 shrink-0" />
              </button>
            ))}
          </div>
        )}

        {messages.map((msg) => (
          <div
            key={msg.id}
            className={`flex flex-col ${
              msg.role === 'user' ? 'items-end' : 'items-start'
            }`}
          >
            <div
              className={`max-w-[90%] rounded-2xl px-4 py-3 text-sm leading-relaxed whitespace-pre-wrap ${
                msg.role === 'user'
                  ? 'bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900'
                  : 'bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-slate-800 dark:text-slate-200'
              }`}
            >
              {msg.text}

              {msg.role === 'assistant' && msg.citedNoteIds && msg.citedNoteIds.length > 0 && (
                <div className="mt-3 pt-3 border-t border-slate-100 dark:border-slate-800 space-y-1.5">
                  <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">
                    {t.askSources}
                  </p>
                  <div className="flex flex-wrap gap-1.5">
                    {msg.citedNoteIds.map((id) => {
                      const matched = notes.find((n) => n.id === id);
                      if (!matched) return null;
                      return (
                        <button
                          key={id}
                          type="button"
                          onClick={() => onSelectNote(matched.id)}
                          className="px-2.5 py-1 rounded-lg bg-slate-100 dark:bg-slate-800 hover:bg-blue-50 dark:hover:bg-blue-950/50 text-xs font-medium text-blue-700 dark:text-blue-400 inline-flex items-center gap-1.5 transition-colors cursor-pointer"
                        >
                          <span className="truncate max-w-[180px]">{matched.title}</span>
                          <span className="text-[11px] text-slate-400 tabular-nums">
                            ({formatShortDate(matched.createdAtMs, t.locale)})
                          </span>
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}
            </div>
          </div>
        ))}

        {isLoading && (
          <div className="inline-flex items-center gap-2.5 px-4 py-2.5 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-xs font-medium text-slate-600 dark:text-slate-300">
            <Loader2 className="w-4 h-4 animate-spin text-blue-600 dark:text-blue-400" />
            <span>{t.askThinking}</span>
          </div>
        )}

        {errorMsg && (
          <div className="p-3 rounded-xl bg-rose-50 dark:bg-rose-950/60 border border-rose-200 dark:border-rose-900 text-xs text-rose-800 dark:text-rose-200">
            {errorMsg}
          </div>
        )}
      </div>

      {/* Input Form */}
      <form
        onSubmit={(e) => {
          e.preventDefault();
          void askQuestion(question);
        }}
        className="pt-3 border-t border-slate-200 dark:border-slate-800 flex items-center gap-2 shrink-0"
      >
        <input
          type="text"
          value={question}
          onChange={(e) => setQuestion(e.target.value)}
          placeholder={t.askPlaceholder}
          disabled={isLoading}
          className="flex-1 min-h-[44px] px-4 py-2 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-sm text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:outline-none focus:border-blue-600"
        />
        <button
          type="submit"
          disabled={isLoading || !question.trim()}
          className="min-h-[44px] px-4 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-sm font-semibold inline-flex items-center gap-2 transition-colors cursor-pointer disabled:opacity-50 whitespace-nowrap shrink-0"
        >
          <Send className="w-4 h-4" />
          <span className="hidden sm:inline">{t.askSend}</span>
        </button>
      </form>
    </div>
  );
}
