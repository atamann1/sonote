import { useState } from 'react';
import type { User } from 'firebase/auth';
import { Cloud, Globe, Laptop, Loader2, LogOut, Smartphone, UploadCloud } from 'lucide-react';
import { UI_LANG_OPTIONS, type Translations, type UiLang } from '../lib/i18n';

interface SyncPanelProps {
  t: Translations;
  uiLang: UiLang;
  onUiLangChange: (lang: UiLang) => void;
  user: User | null;
  cloudNotesCount: number;
  localNotesCount: number;
  onSignIn: () => Promise<void>;
  onSignOut: () => Promise<void>;
  onMigrateLocalNotes: () => Promise<void>;
}

export function SyncPanel({
  t,
  uiLang,
  onUiLangChange,
  user,
  cloudNotesCount,
  localNotesCount,
  onSignIn,
  onSignOut,
  onMigrateLocalNotes,
}: SyncPanelProps) {
  const [busy, setBusy] = useState<boolean>(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [migratedSuccess, setMigratedSuccess] = useState<boolean>(false);

  const handleSignIn = async () => {
    setBusy(true);
    setErrorMsg(null);
    try {
      await onSignIn();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : t.errTranscribeFailed);
    } finally {
      setBusy(false);
    }
  };

  const handleMigrate = async () => {
    setBusy(true);
    setErrorMsg(null);
    try {
      await onMigrateLocalNotes();
      setMigratedSuccess(true);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : t.errTranscribeFailed);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="h-full overflow-y-auto">
      <div className="max-w-2xl mx-auto px-4 sm:px-8 py-6 sm:py-10 space-y-6">
        <div>
          <h1 className="font-display text-2xl sm:text-3xl font-semibold tracking-tight text-slate-900">
            {t.syncTitle}
          </h1>
          <p className="text-sm sm:text-base text-slate-600 mt-1">{t.syncSubtitle}</p>
        </div>

        {/* UI Language Card */}
        <section className="bg-white border border-slate-200 rounded-2xl p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-slate-100 text-slate-700 flex items-center justify-center shrink-0">
              <Globe className="w-5 h-5" />
            </div>
            <div>
              <p className="text-sm font-semibold text-slate-900">{t.interfaceLangLabel}</p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            {UI_LANG_OPTIONS.map((opt) => {
              const active = uiLang === opt.code;
              return (
                <button
                  key={opt.code}
                  type="button"
                  onClick={() => onUiLangChange(opt.code)}
                  className={`min-h-[38px] px-3 py-1.5 rounded-lg text-xs font-medium transition-colors cursor-pointer whitespace-nowrap ${
                    active
                      ? 'bg-slate-900 text-white'
                      : 'bg-slate-100 text-slate-600 hover:bg-slate-200/70 hover:text-slate-900'
                  }`}
                >
                  {opt.label}
                </button>
              );
            })}
          </div>
        </section>

        {errorMsg && (
          <div className="p-3.5 rounded-xl bg-rose-50 border border-rose-200 text-rose-800 text-sm">
            {errorMsg}
          </div>
        )}

        <section className="bg-white border border-slate-200 rounded-2xl p-6 space-y-5">
          {user ? (
            <>
              <div className="flex items-center justify-between gap-4">
                <div className="flex items-center gap-3.5 min-w-0">
                  {user.photoURL ? (
                    <img
                      src={user.photoURL}
                      alt={user.displayName || 'User'}
                      referrerPolicy="no-referrer"
                      className="w-12 h-12 rounded-full object-cover border border-slate-200 shrink-0"
                    />
                  ) : (
                    <div className="w-12 h-12 rounded-full bg-slate-900 text-white font-display font-semibold flex items-center justify-center shrink-0">
                      {(user.displayName || user.email || 'U').charAt(0).toUpperCase()}
                    </div>
                  )}
                  <div className="min-w-0">
                    <p className="text-base font-semibold text-slate-900 truncate">
                      {user.displayName || user.email}
                    </p>
                    <p className="text-xs text-slate-500 truncate">{user.email}</p>
                  </div>
                </div>

                <button
                  type="button"
                  onClick={() => void onSignOut()}
                  className="min-h-[44px] px-4 py-2 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-xs font-medium text-slate-700 inline-flex items-center gap-2 transition-colors cursor-pointer shrink-0 whitespace-nowrap"
                >
                  <LogOut className="w-3.5 h-3.5" />
                  <span>{t.signOut}</span>
                </button>
              </div>

              <div className="border-t border-slate-100 pt-4 flex flex-wrap items-center justify-between gap-3 text-sm text-slate-600">
                <div className="flex items-center gap-2">
                  <Cloud className="w-4 h-4 text-blue-600" />
                  <span>{t.cloudActive}</span>
                </div>
                <span className="font-mono tabular-nums text-xs text-slate-500">
                  {cloudNotesCount}{' '}
                  {cloudNotesCount > 1 ? t.syncedNotesPlural : t.syncedNotesSingular}
                </span>
              </div>

              {localNotesCount > 0 && (
                <div className="rounded-xl bg-slate-50 border border-slate-200 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div>
                    <p className="text-sm font-medium text-slate-900">
                      {localNotesCount}{' '}
                      {localNotesCount > 1 ? t.localUnsyncedPlural : t.localUnsyncedSingular}
                    </p>
                    <p className="text-xs text-slate-500 mt-0.5">{t.importCloudHint}</p>
                  </div>
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => void handleMigrate()}
                    className="min-h-[44px] px-4 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold inline-flex items-center justify-center gap-2 cursor-pointer disabled:opacity-50 whitespace-nowrap shrink-0"
                  >
                    {busy ? (
                      <Loader2 className="w-4 h-4 animate-spin" />
                    ) : (
                      <UploadCloud className="w-4 h-4" />
                    )}
                    <span>{t.importToCloud}</span>
                  </button>
                </div>
              )}

              {migratedSuccess && localNotesCount === 0 && (
                <p className="text-xs font-medium text-emerald-700">{t.migratedDone}</p>
              )}
            </>
          ) : (
            <div className="space-y-5">
              <div className="flex items-start gap-4">
                <div className="w-11 h-11 rounded-xl bg-blue-50 text-blue-600 flex items-center justify-center shrink-0">
                  <Cloud className="w-5 h-5" />
                </div>
                <div>
                  <h2 className="font-display text-lg font-semibold text-slate-900">
                    {t.connectGoogleTitle}
                  </h2>
                  <p className="text-sm text-slate-600 mt-1 leading-relaxed">
                    {t.connectGoogleDescPrefix}
                    <span className="font-mono tabular-nums">{localNotesCount}</span>{' '}
                    {localNotesCount > 1
                      ? t.connectGoogleDescLocalPlural
                      : t.connectGoogleDescLocalSingular}
                    {t.connectGoogleDescSuffix}
                  </p>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
                <div className="flex items-center gap-3 p-3.5 rounded-xl bg-slate-50 border border-slate-200/70">
                  <Smartphone className="w-4 h-4 text-slate-600 shrink-0" />
                  <span className="text-xs text-slate-700">{t.featurePhone}</span>
                </div>
                <div className="flex items-center gap-3 p-3.5 rounded-xl bg-slate-50 border border-slate-200/70">
                  <Laptop className="w-4 h-4 text-slate-600 shrink-0" />
                  <span className="text-xs text-slate-700">{t.featureDesktop}</span>
                </div>
              </div>

              <button
                type="button"
                disabled={busy}
                onClick={() => void handleSignIn()}
                className="w-full sm:w-auto min-h-[48px] px-6 py-3 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-sm font-semibold inline-flex items-center justify-center gap-2.5 transition-colors cursor-pointer disabled:opacity-50"
              >
                {busy && <Loader2 className="w-4 h-4 animate-spin" />}
                <span>{t.continueGoogle}</span>
              </button>
            </div>
          )}
        </section>
      </div>
    </div>
  );
}
