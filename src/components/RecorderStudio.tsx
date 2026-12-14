import { useCallback, useEffect, useRef, useState } from 'react';
import {
  AlertCircle,
  CloudUpload,
  FileAudio,
  Loader2,
  Mic,
  Moon,
  Pause,
  Play,
  Square,
  Sun,
  Upload,
  Volume2,
  WifiOff,
  X,
} from 'lucide-react';
import { LiveWaveform } from './LiveWaveform';
import { formatDuration } from '../lib/formatters';
import {
  AUDIO_OUTPUT_LANGUAGES,
  type Translations,
  type UiLang,
} from '../lib/i18n';
import {
  enqueueOfflineRecording,
  listOfflineRecordings,
  removeOfflineRecording,
} from '../lib/offlineQueue';
import { useOnlineStatus } from '../lib/usePWAInstall';
import { VALID_SUMMARY_STYLES } from '../lib/validation';
import type { AudioSourceType, SummaryStyle, TranscribeAndSummarizeResponse } from '../types/note';

interface RecorderStudioProps {
  t: Translations;
  uiLang: UiLang;
  isDark: boolean;
  onToggleTheme: () => void;
  onNoteCreated: (
    result: TranscribeAndSummarizeResponse,
    audioBlob: Blob,
    durationSec: number,
    sourceType: AudioSourceType,
  ) => Promise<void>;
}

function selectSupportedMimeType(): string {
  const candidates = [
    'audio/webm;codecs=opus',
    'audio/webm',
    'audio/mp4',
    'audio/ogg;codecs=opus',
  ];
  if (typeof MediaRecorder === 'undefined') return '';
  for (const type of candidates) {
    if (MediaRecorder.isTypeSupported(type)) {
      return type;
    }
  }
  return '';
}

async function getAudioDurationFromBlob(blob: Blob): Promise<number> {
  return new Promise((resolve) => {
    const url = URL.createObjectURL(blob);
    const audio = new Audio();
    audio.preload = 'metadata';
    const cleanup = () => URL.revokeObjectURL(url);
    audio.onloadedmetadata = () => {
      const dur = Number.isFinite(audio.duration) ? audio.duration : 0;
      cleanup();
      resolve(dur);
    };
    audio.onerror = () => {
      cleanup();
      resolve(0);
    };
    audio.src = url;
  });
}

function base64ToBlob(base64: string, mimeType: string): Blob {
  const binStr = atob(base64);
  const bytes = new Uint8Array(binStr.length);
  for (let i = 0; i < binStr.length; i++) {
    bytes[i] = binStr.charCodeAt(i);
  }
  return new Blob([bytes], { type: mimeType });
}

export function RecorderStudio({
  t,
  uiLang,
  isDark,
  onToggleTheme,
  onNoteCreated,
}: RecorderStudioProps) {
  const [status, setStatus] = useState<'idle' | 'recording' | 'paused' | 'processing'>('idle');
  const [processingStage, setProcessingStage] = useState<string>('');
  const [elapsedSec, setElapsedSec] = useState<number>(0);
  const [summaryStyle, setSummaryStyle] = useState<SummaryStyle>('concise');
  const [spokenLanguage, setSpokenLanguage] = useState<string>('auto');
  const [targetLanguage, setTargetLanguage] = useState<string>('auto');
  const isOnline = useOnlineStatus();
  const [pendingOfflineCount, setPendingOfflineCount] = useState<number>(0);
  const [offlineNotice, setOfflineNotice] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [isDragging, setIsDragging] = useState<boolean>(false);
  const [analyser, setAnalyser] = useState<AnalyserNode | null>(null);

  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const audioContextRef = useRef<AudioContext | null>(null);
  const chunksRef = useRef<Blob[]>([]);
  const timerRef = useRef<number | null>(null);
  const elapsedRef = useRef<number>(0);
  const cancelledRef = useRef<boolean>(false);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const stopTimer = useCallback(() => {
    if (timerRef.current !== null) {
      window.clearInterval(timerRef.current);
      timerRef.current = null;
    }
  }, []);

  const releaseAudioResources = useCallback(() => {
    stopTimer();
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((track) => track.stop());
      streamRef.current = null;
    }
    if (audioContextRef.current) {
      void audioContextRef.current.close().catch(() => undefined);
      audioContextRef.current = null;
    }
    setAnalyser(null);
  }, [stopTimer]);

  useEffect(() => {
    return () => {
      releaseAudioResources();
    };
  }, [releaseAudioResources]);

  const uploadAudioPayload = useCallback(
    async (
      blob: Blob,
      filename: string,
      durationSec: number,
      sourceType: AudioSourceType,
      styleToUse: SummaryStyle,
      spokenLangToUse: string,
      targetLangToUse: string,
    ) => {
      const formData = new FormData();
      formData.append('audio', blob, filename);
      formData.append('summaryStyle', styleToUse);
      formData.append('spokenLanguage', spokenLangToUse);
      formData.append('targetLanguage', targetLangToUse);
      formData.append('durationSec', String(durationSec));

      const response = await fetch('/api/transcribe-and-summarize', {
        method: 'POST',
        body: formData,
      });
      const data = (await response.json()) as TranscribeAndSummarizeResponse & { error?: string };
      if (!response.ok) {
        throw new Error(data.error || t.errTranscribeFailed);
      }
      await onNoteCreated(data, blob, durationSec, sourceType);
    },
    [onNoteCreated, t.errTranscribeFailed],
  );

  const flushOfflineQueue = useCallback(async () => {
    if (!navigator.onLine) return;
    const jobs = await listOfflineRecordings();
    setPendingOfflineCount(jobs.length);
    if (jobs.length === 0) return;

    setStatus('processing');
    setProcessingStage(t.stageProcessing);
    for (const job of jobs) {
      try {
        await uploadAudioPayload(
          job.blob,
          job.filename,
          job.durationSec,
          job.sourceType,
          job.summaryStyle,
          job.spokenLanguage,
          job.targetLanguage,
        );
        await removeOfflineRecording(job.id);
      } catch {
        break;
      }
    }
    const remaining = await listOfflineRecordings();
    setPendingOfflineCount(remaining.length);
    setStatus('idle');
    setProcessingStage('');
  }, [t.stageProcessing, uploadAudioPayload]);

  useEffect(() => {
    void listOfflineRecordings().then((jobs) => setPendingOfflineCount(jobs.length));
  }, []);

  useEffect(() => {
    if (isOnline && pendingOfflineCount > 0 && status === 'idle') {
      void flushOfflineQueue();
    }
  }, [flushOfflineQueue, isOnline, pendingOfflineCount, status]);

  const submitAudioForTranscription = useCallback(
    async (blob: Blob, filename: string, durationSec: number, sourceType: AudioSourceType) => {
      setErrorMsg(null);
      setOfflineNotice(null);

      if (!navigator.onLine) {
        await enqueueOfflineRecording({
          blob,
          filename,
          durationSec,
          sourceType,
          summaryStyle,
          spokenLanguage,
          targetLanguage,
        });
        const jobs = await listOfflineRecordings();
        setPendingOfflineCount(jobs.length);
        setElapsedSec(0);
        elapsedRef.current = 0;
        setOfflineNotice(t.offlineSavedQueue);
        return;
      }

      setStatus('processing');
      setProcessingStage(t.stageSending);

      try {
        const stageTimer = window.setTimeout(() => {
          setProcessingStage(t.stageProcessing);
        }, 400);

        await uploadAudioPayload(
          blob,
          filename,
          durationSec,
          sourceType,
          summaryStyle,
          spokenLanguage,
          targetLanguage,
        );
        window.clearTimeout(stageTimer);

        setStatus('idle');
        setElapsedSec(0);
        elapsedRef.current = 0;
        setProcessingStage('');
      } catch (err) {
        if (!navigator.onLine || (err instanceof TypeError && err.message.includes('fetch'))) {
          await enqueueOfflineRecording({
            blob,
            filename,
            durationSec,
            sourceType,
            summaryStyle,
            spokenLanguage,
            targetLanguage,
          });
          const jobs = await listOfflineRecordings();
          setPendingOfflineCount(jobs.length);
          setStatus('idle');
          setProcessingStage('');
          setOfflineNotice(t.offlineSavedQueue);
          return;
        }
        setStatus('idle');
        setProcessingStage('');
        setErrorMsg(err instanceof Error ? err.message : t.errTranscribeFailed);
      }
    },
    [
      spokenLanguage,
      summaryStyle,
      t.errTranscribeFailed,
      t.offlineSavedQueue,
      t.stageProcessing,
      t.stageSending,
      targetLanguage,
      uploadAudioPayload,
    ],
  );

  const handleRunDemoSample = async () => {
    setStatus('processing');
    setErrorMsg(null);
    setProcessingStage(t.tryDemoLoading);

    try {
      const sampleRes = await fetch(`/api/demo-sample?lang=${encodeURIComponent(uiLang)}`);
      const sampleData = (await sampleRes.json()) as {
        audioBase64: string | null;
        durationSec: number;
        fallbackTranscript: string;
      };

      if (sampleData.audioBase64) {
        const wavBlob = base64ToBlob(sampleData.audioBase64, 'audio/wav');
        await submitAudioForTranscription(
          wavBlob,
          'exemple-sonote.wav',
          sampleData.durationSec,
          'upload',
        );
        return;
      }

      // Fallback path using text summarization if TTS audio wasn't returned
      setProcessingStage(t.stageProcessing);
      const sumRes = await fetch('/api/summarize', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          transcript: sampleData.fallbackTranscript,
          summaryStyle,
          targetLanguage,
        }),
      });
      const data = (await sumRes.json()) as TranscribeAndSummarizeResponse & { error?: string };
      if (!sumRes.ok) {
        throw new Error(data.error || t.errTranscribeFailed);
      }
      await onNoteCreated(data, new Blob(), sampleData.durationSec, 'upload');
      setStatus('idle');
      setProcessingStage('');
    } catch (err) {
      setStatus('idle');
      setProcessingStage('');
      setErrorMsg(err instanceof Error ? err.message : t.errTranscribeFailed);
    }
  };

  const startRecording = async () => {
    setErrorMsg(null);
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      setErrorMsg(t.errNoMediaRecorder);
      return;
    }

    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      streamRef.current = stream;

      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (AudioCtx) {
        const audioCtx = new AudioCtx();
        audioContextRef.current = audioCtx;
        const source = audioCtx.createMediaStreamSource(stream);
        const node = audioCtx.createAnalyser();
        node.fftSize = 128;
        source.connect(node);
        setAnalyser(node);
      }

      const mimeType = selectSupportedMimeType();
      const recorder = mimeType
        ? new MediaRecorder(stream, { mimeType })
        : new MediaRecorder(stream);

      chunksRef.current = [];
      cancelledRef.current = false;
      elapsedRef.current = 0;
      setElapsedSec(0);

      recorder.ondataavailable = (event) => {
        if (event.data && event.data.size > 0) {
          chunksRef.current.push(event.data);
        }
      };

      recorder.onstop = async () => {
        const recordedDuration = Math.max(1, elapsedRef.current);
        const finalMime = recorder.mimeType || mimeType || 'audio/webm';
        const blob = new Blob(chunksRef.current, { type: finalMime });
        releaseAudioResources();

        if (cancelledRef.current) {
          chunksRef.current = [];
          setStatus('idle');
          setElapsedSec(0);
          elapsedRef.current = 0;
          return;
        }

        if (blob.size === 0) {
          setStatus('idle');
          setErrorMsg(t.errEmptyRecording);
          return;
        }

        const ext = finalMime.includes('mp4')
          ? 'm4a'
          : finalMime.includes('ogg')
            ? 'ogg'
            : 'webm';
        await submitAudioForTranscription(blob, `note-vocale.${ext}`, recordedDuration, 'recording');
      };

      mediaRecorderRef.current = recorder;
      recorder.start(250);
      setStatus('recording');

      timerRef.current = window.setInterval(() => {
        elapsedRef.current += 1;
        setElapsedSec(elapsedRef.current);
      }, 1000);
    } catch (err) {
      releaseAudioResources();
      setStatus('idle');
      const name = err instanceof Error ? err.name : '';
      if (name === 'NotAllowedError' || name === 'PermissionDeniedError') {
        setErrorMsg(t.errMicDenied);
      } else {
        setErrorMsg(t.errMicUnavailable);
      }
    }
  };

  const togglePause = () => {
    const recorder = mediaRecorderRef.current;
    if (!recorder) return;
    if (status === 'recording' && recorder.state === 'recording') {
      recorder.pause();
      stopTimer();
      setStatus('paused');
    } else if (status === 'paused' && recorder.state === 'paused') {
      recorder.resume();
      setStatus('recording');
      timerRef.current = window.setInterval(() => {
        elapsedRef.current += 1;
        setElapsedSec(elapsedRef.current);
      }, 1000);
    }
  };

  const finishRecording = () => {
    const recorder = mediaRecorderRef.current;
    if (!recorder) return;
    if (recorder.state !== 'inactive') {
      cancelledRef.current = false;
      recorder.stop();
    }
  };

  const cancelRecording = () => {
    const recorder = mediaRecorderRef.current;
    cancelledRef.current = true;
    if (recorder && recorder.state !== 'inactive') {
      recorder.stop();
    } else {
      releaseAudioResources();
      setStatus('idle');
      setElapsedSec(0);
    }
  };

  const handleSelectedFile = async (file: File | null | undefined) => {
    if (!file) return;
    setErrorMsg(null);
    if (file.size > 25 * 1024 * 1024) {
      setErrorMsg(t.errFileTooLarge);
      return;
    }
    const duration = await getAudioDurationFromBlob(file);
    await submitAudioForTranscription(file, file.name, duration, 'upload');
  };

  const isBusy = status === 'processing';
  const isActiveRecording = status === 'recording' || status === 'paused';

  return (
    <div className="h-full overflow-y-auto">
      <div className="min-h-full flex flex-col justify-between max-w-3xl mx-auto w-full px-4 sm:px-8 py-6 sm:py-10">
        {/* Top configuration row */}
        <div className="space-y-4">
          <div className="flex items-start justify-between gap-4">
            <div>
              <h1 className="font-display text-2xl sm:text-3xl font-semibold tracking-tight text-slate-900 dark:text-slate-100">
                {t.studioTitle}
              </h1>
              <p className="text-sm sm:text-base text-slate-600 dark:text-slate-400 mt-1">
                {t.studioSubtitle}
              </p>
            </div>

            <div className="hidden sm:flex items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={onToggleTheme}
                aria-label={isDark ? t.themeLight : t.themeDark}
                className="min-h-[40px] min-w-[40px] px-3 py-1.5 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 hover:border-slate-300 dark:hover:border-slate-600 text-slate-700 dark:text-slate-200 inline-flex items-center justify-center transition-colors cursor-pointer"
              >
                {isDark ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
              </button>
            </div>
          </div>

          {/* Summary style & spoken/output languages */}
          <div className="flex flex-col gap-3 pt-1">
            <div
              className="inline-flex flex-wrap items-center gap-1 p-1 bg-slate-100 dark:bg-slate-900 rounded-xl border border-slate-200/70 dark:border-slate-800 self-start"
              role="group"
              aria-label={t.tabSummary}
            >
              {VALID_SUMMARY_STYLES.map((styleKey) => {
                const active = summaryStyle === styleKey;
                return (
                  <button
                    key={styleKey}
                    type="button"
                    disabled={isBusy}
                    onClick={() => setSummaryStyle(styleKey)}
                    className={`min-h-[38px] px-3 py-1.5 text-xs font-medium rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                      active
                        ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 shadow-xs'
                        : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
                    } disabled:opacity-50`}
                  >
                    {t.summaryStyles[styleKey]}
                  </button>
                );
              })}
            </div>

            <div className="flex flex-wrap items-center gap-3">
              <label className="flex items-center gap-2 text-xs font-medium text-slate-600 dark:text-slate-400 shrink-0">
                <span>{t.spokenLangLabel}</span>
                <select
                  value={spokenLanguage}
                  disabled={isBusy || isActiveRecording}
                  onChange={(e) => setSpokenLanguage(e.target.value)}
                  className="min-h-[40px] px-3 py-1.5 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-xs font-medium text-slate-900 dark:text-slate-100 focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 cursor-pointer"
                >
                  {AUDIO_OUTPUT_LANGUAGES.map((opt) => (
                    <option key={opt.value} value={opt.value}>
                      {opt.autoLabelKey ? t.langAuto : opt.label}
                    </option>
                  ))}
                </select>
              </label>

              <label className="flex items-center gap-2 text-xs font-medium text-slate-600 dark:text-slate-400 shrink-0">
                <span>{t.summaryLangLabel}</span>
                <select
                  value={targetLanguage}
                  disabled={isBusy}
                  onChange={(e) => setTargetLanguage(e.target.value)}
                  className="min-h-[40px] px-3 py-1.5 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-xs font-medium text-slate-900 dark:text-slate-100 focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 cursor-pointer"
                >
                  {AUDIO_OUTPUT_LANGUAGES.map((opt) => (
                    <option key={opt.value} value={opt.value}>
                      {opt.autoLabelKey ? t.langSameAsAudio : opt.label}
                    </option>
                  ))}
                </select>
              </label>
            </div>
          </div>
        </div>

        {/* Offline & Pending Queue Banners */}
        {(!isOnline || pendingOfflineCount > 0 || offlineNotice) && (
          <div className="mt-4 space-y-2">
            {!isOnline && (
              <div className="p-3 rounded-xl bg-amber-50 dark:bg-amber-950/50 border border-amber-200 dark:border-amber-900 text-amber-900 dark:text-amber-200 text-xs font-medium flex items-center gap-2.5">
                <WifiOff className="w-4 h-4 shrink-0" />
                <span>{t.offlineBanner}</span>
              </div>
            )}
            {offlineNotice && (
              <div className="p-3 rounded-xl bg-blue-50 dark:bg-blue-950/50 border border-blue-200 dark:border-blue-900 text-blue-900 dark:text-blue-200 text-xs font-medium flex items-center justify-between gap-2">
                <span>{offlineNotice}</span>
                <button
                  type="button"
                  onClick={() => setOfflineNotice(null)}
                  className="p-0.5 cursor-pointer"
                  aria-label={t.closeBtn}
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>
            )}
            {pendingOfflineCount > 0 && (
              <div className="p-3 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-xs flex items-center justify-between gap-3">
                <span className="font-medium text-slate-700 dark:text-slate-300">
                  {pendingOfflineCount}{' '}
                  {pendingOfflineCount > 1
                    ? t.offlinePendingCountPlural
                    : t.offlinePendingCountSingular}
                </span>
                {isOnline && (
                  <button
                    type="button"
                    disabled={isBusy}
                    onClick={() => void flushOfflineQueue()}
                    className="px-3 py-1.5 rounded-lg bg-blue-600 hover:bg-blue-700 text-white font-semibold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                  >
                    <CloudUpload className="w-3.5 h-3.5" />
                    <span>{t.syncPendingBtn}</span>
                  </button>
                )}
              </div>
            )}
          </div>
        )}

        {/* Center recording deck */}
        <div className="my-6 sm:my-8 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-6 sm:p-10 shadow-xs flex flex-col items-center text-center">
          {errorMsg && (
            <div
              role="alert"
              className="w-full mb-6 p-3.5 rounded-xl bg-rose-50 dark:bg-rose-950/60 border border-rose-200 dark:border-rose-900 text-rose-800 dark:text-rose-200 text-sm flex items-start gap-2.5 text-left"
            >
              <AlertCircle className="w-4 h-4 text-rose-600 dark:text-rose-400 shrink-0 mt-0.5" />
              <span className="flex-1">{errorMsg}</span>
              <button
                type="button"
                onClick={() => setErrorMsg(null)}
                className="text-rose-600 dark:text-rose-400 hover:text-rose-800 p-1 cursor-pointer"
                aria-label={t.cancel}
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          )}

          <div className="flex items-center gap-2 text-xs font-medium text-slate-500 dark:text-slate-400 mb-3">
            {status === 'recording' && (
              <>
                <span className="w-2 h-2 rounded-full bg-rose-600 animate-pulse" aria-hidden="true" />
                <span className="text-rose-600 dark:text-rose-400">{t.statusRecording}</span>
              </>
            )}
            {status === 'paused' && <span>{t.statusPaused}</span>}
            {status === 'idle' && <span>{t.statusReady}</span>}
            {status === 'processing' && (
              <span className="text-blue-600 dark:text-blue-400">{processingStage}</span>
            )}
          </div>

          <div className="font-mono tabular-nums text-4xl sm:text-5xl font-semibold tracking-tight text-slate-900 dark:text-slate-100 mb-4">
            {formatDuration(elapsedSec)}
          </div>

          <LiveWaveform
            analyser={analyser}
            isRecording={status === 'recording' || status === 'paused'}
            isPaused={status === 'paused'}
            isDark={isDark}
          />

          <div className="mt-6 flex flex-col items-center gap-4">
            <div className="flex items-center justify-center gap-4">
              {status === 'idle' && (
                <button
                  type="button"
                  onClick={() => void startRecording()}
                  className="w-[72px] h-[72px] rounded-full bg-rose-600 hover:bg-rose-700 active:scale-95 text-white flex items-center justify-center shadow-md shadow-rose-600/20 transition-all cursor-pointer focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-rose-500/30"
                  aria-label={t.recordBtnShort}
                >
                  <Mic className="w-7 h-7" />
                </button>
              )}

              {isActiveRecording && (
                <>
                  <button
                    type="button"
                    onClick={cancelRecording}
                    className="min-w-[48px] min-h-[48px] px-4 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-700 text-sm font-medium inline-flex items-center gap-2 transition-colors cursor-pointer"
                    aria-label={t.cancel}
                  >
                    <X className="w-4 h-4" />
                    <span className="hidden sm:inline">{t.cancel}</span>
                  </button>

                  <button
                    type="button"
                    onClick={togglePause}
                    className="w-14 h-14 rounded-full border border-slate-200 dark:border-slate-700 bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-900 dark:text-slate-100 flex items-center justify-center transition-colors cursor-pointer"
                    aria-label={status === 'paused' ? 'Resume' : 'Pause'}
                  >
                    {status === 'paused' ? (
                      <Play className="w-5 h-5 fill-current ml-0.5" />
                    ) : (
                      <Pause className="w-5 h-5 fill-current" />
                    )}
                  </button>

                  <button
                    type="button"
                    onClick={finishRecording}
                    className="min-h-[56px] px-6 py-3 rounded-full bg-slate-900 dark:bg-slate-100 hover:bg-slate-800 dark:hover:bg-white active:scale-[0.98] text-white dark:text-slate-900 text-sm font-semibold inline-flex items-center gap-2.5 shadow-sm transition-all cursor-pointer whitespace-nowrap shrink-0"
                  >
                    <Square className="w-4 h-4 fill-current" />
                    <span>{t.finishAndSummarize}</span>
                  </button>
                </>
              )}

              {status === 'processing' && (
                <div className="inline-flex items-center gap-3 px-6 py-3.5 rounded-full bg-slate-100 dark:bg-slate-800 text-slate-800 dark:text-slate-200 text-sm font-medium">
                  <Loader2 className="w-5 h-5 animate-spin text-blue-600 dark:text-blue-400" />
                  <span>{t.analyzing}</span>
                </div>
              )}
            </div>

            {status === 'idle' && (
              <button
                type="button"
                onClick={() => void handleRunDemoSample()}
                className="min-h-[40px] px-4 py-1.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/70 hover:bg-slate-100 dark:hover:bg-slate-800 text-xs font-medium text-slate-700 dark:text-slate-300 inline-flex items-center gap-2 transition-colors cursor-pointer whitespace-nowrap"
              >
                <Volume2 className="w-3.5 h-3.5 text-blue-600 dark:text-blue-400" />
                <span>{t.tryDemoBtn}</span>
              </button>
            )}
          </div>
        </div>

        {/* Audio File Import Dropzone */}
        <div
          onDragOver={(e) => {
            e.preventDefault();
            if (!isActiveRecording && !isBusy) setIsDragging(true);
          }}
          onDragLeave={() => setIsDragging(false)}
          onDrop={(e) => {
            e.preventDefault();
            setIsDragging(false);
            if (isActiveRecording || isBusy) return;
            const file = e.dataTransfer.files?.[0];
            void handleSelectedFile(file);
          }}
          className={`rounded-2xl border border-dashed p-5 transition-colors flex flex-col sm:flex-row items-center justify-between gap-4 ${
            isDragging
              ? 'border-blue-600 bg-blue-50/50 dark:bg-blue-950/30'
              : 'border-slate-300 dark:border-slate-700 bg-slate-50/70 dark:bg-slate-900/50 hover:border-slate-400 dark:hover:border-slate-600'
          }`}
        >
          <div className="flex items-center gap-3.5 text-center sm:text-left">
            <div className="w-11 h-11 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 flex items-center justify-center text-slate-600 dark:text-slate-400 shrink-0 hidden sm:flex">
              <FileAudio className="w-5 h-5" />
            </div>
            <div>
              <p className="text-sm font-medium text-slate-900 dark:text-slate-100">{t.importTitle}</p>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">{t.importHint}</p>
            </div>
          </div>

          <input
            ref={fileInputRef}
            type="file"
            accept="audio/*,.mp3,.m4a,.wav,.webm,.ogg,.aac,.flac"
            className="hidden"
            onChange={(e) => {
              const file = e.target.files?.[0];
              e.target.value = '';
              void handleSelectedFile(file);
            }}
          />

          <button
            type="button"
            disabled={isActiveRecording || isBusy}
            onClick={() => fileInputRef.current?.click()}
            className="min-h-[44px] px-4 py-2 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-800 dark:text-slate-200 text-sm font-medium inline-flex items-center gap-2 transition-colors whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-50"
          >
            <Upload className="w-4 h-4" />
            <span>{t.chooseFile}</span>
          </button>
        </div>
      </div>
    </div>
  );
}
