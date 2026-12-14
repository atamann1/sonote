import 'dotenv/config';
import express from 'express';
import fs from 'fs';
import http from 'http';
import multer from 'multer';
import path from 'path';
import { fileURLToPath } from 'url';
import { GoogleGenAI, ThinkingLevel, Type } from '@google/genai';
import {
  countWords,
  parseStructuredTranscriptOutput,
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
} from './src/lib/validation.ts';
import type {
  AskNotesResponse,
  SharedNoteRecord,
  SummaryStyle,
  TranscribeAndSummarizeResponse,
} from './src/types/note.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = 3000;
const MAX_AUDIO_BYTES = 25 * 1024 * 1024; // 25 MB

const ai = new GoogleGenAI({
  apiKey: process.env.GEMINI_API_KEY,
  httpOptions: {
    headers: {
      'User-Agent': 'aistudio-build',
    },
  },
});

const transcribeAi = new GoogleGenAI({
  apiKey: process.env.GEMINI_API_KEY,
  apiVersion: 'v1beta',
  httpOptions: {
    headers: {
      'User-Agent': 'aistudio-build',
    },
  },
});

const upload = multer({
  storage: multer.memoryStorage(),
  limits: {
    fileSize: MAX_AUDIO_BYTES,
  },
});

function normalizeAudioMimeType(rawMime: string, originalName?: string): string {
  const base = (rawMime || '').split(';')[0].trim().toLowerCase();
  const ext = originalName ? path.extname(originalName).toLowerCase() : '';

  if (base === 'audio/x-m4a' || base === 'audio/m4a' || ext === '.m4a') {
    return 'audio/mp4';
  }
  if (base === 'audio/x-wav' || base === 'audio/wave' || ext === '.wav') {
    return 'audio/wav';
  }
  if (base === 'audio/mp3' || ext === '.mp3') {
    return 'audio/mpeg';
  }
  if (base === 'video/webm' || ext === '.webm') {
    return 'audio/webm';
  }
  if (ext === '.ogg' || base === 'application/ogg') {
    return 'audio/ogg';
  }
  if (ext === '.flac') {
    return 'audio/flac';
  }
  if (ext === '.aac') {
    return 'audio/aac';
  }
  if (base.startsWith('audio/')) {
    return base;
  }
  return 'audio/webm';
}

async function withRetry<T>(fn: () => Promise<T>, retries = 2): Promise<T> {
  let lastError: unknown;
  for (let attempt = 0; attempt <= retries; attempt++) {
    try {
      return await fn();
    } catch (error) {
      lastError = error;
      const msg = error instanceof Error ? error.message : String(error);
      const isTransient =
        msg.includes('429') ||
        msg.includes('503') ||
        msg.includes('UNAVAILABLE') ||
        msg.includes('RESOURCE_EXHAUSTED');
      if (!isTransient || attempt === retries) {
        throw error;
      }
      await new Promise((resolve) => setTimeout(resolve, 750 * Math.pow(2, attempt)));
    }
  }
  throw lastError;
}

function formatGeminiError(error: unknown): { status: number; message: string } {
  const raw = error instanceof Error ? error.message : String(error);
  console.error('[Sonote Gemini Error]', raw);
  if (!process.env.GEMINI_API_KEY) {
    return {
      status: 500,
      message:
        'Clé API Gemini manquante sur le serveur. Configurez GEMINI_API_KEY dans Settings > Secrets.',
    };
  }
  if (raw.includes('PERMISSION_DENIED') || raw.includes('API_KEY_INVALID') || raw.includes('403')) {
    return {
      status: 403,
      message:
        'Clé API Gemini invalide ou refusée. Vérifiez votre clé dans le panneau Settings > Secrets.',
    };
  }
  if (raw.includes('RESOURCE_EXHAUSTED') || raw.includes('429')) {
    return {
      status: 429,
      message:
        'Quota API atteint temporairement. Réessayez dans quelques instants ou vérifiez votre quota dans Settings > Secrets.',
    };
  }
  if (raw.includes('NOT_FOUND') || raw.includes('404')) {
    return {
      status: 404,
      message: 'Modèle de retranscription introuvable ou indisponible.',
    };
  }
  return {
    status: 500,
    message: `Erreur lors du traitement audio : ${raw}`,
  };
}

function buildSummaryStylePrompt(style: SummaryStyle): string {
  switch (style) {
    case 'detailed':
      return 'Rédige un résumé structuré et détaillé (2 à 3 paragraphes clairs couvrant le contexte, les arguments et les conclusions).';
    case 'action':
      return 'Rédige un résumé orienté exécution : synthèse brève suivie des décisions prises, priorités et prochaines étapes concrètes.';
    case 'email':
      return 'Rédige le résumé sous forme d’un brouillon d’e-mail professionnel prêt à envoyer (Objet clair en première ligne, salutation, synthèse structurée, prochaines étapes et formule de politesse).';
    case 'social':
      return 'Transforme cette note vocale en un post / mini-thread percutant prêt à publier sur X (Twitter) ou LinkedIn : commence par une accroche forte en 1 phrase, puis 3 à 4 points courts aérés et une question finale engageante. Pas de hashtags excessifs.';
    case 'study':
      return 'Transforme cette note vocale en une fiche de révision claire : notion centrale en 2 phrases, définitions ou concepts clés structurés, puis 2 questions d’auto-évaluation avec leur réponse courte.';
    case 'concise':
    default:
      return 'Rédige un résumé exécutif concis, fluide et percutant en 3 à 5 phrases maximum.';
  }
}

async function generateStructuredSummary(
  transcript: string,
  summaryStyle: SummaryStyle,
  targetLanguage: string,
  durationSec = 0,
): Promise<Omit<TranscribeAndSummarizeResponse, 'transcript' | 'wordCount'>> {
  const langInstruction =
    targetLanguage && targetLanguage !== 'auto'
      ? `Rédige le titre, le résumé, les points clés et les tâches impérativement en : ${targetLanguage}.`
      : 'Rédige le titre, le résumé, les points clés et les tâches dans la même langue que la transcription (par défaut en français si la langue est ambiguë).';

  const styleInstruction = buildSummaryStylePrompt(summaryStyle);
  const safeDuration = Math.max(1, Math.round(durationSec || 15));

  const response = await withRetry(() =>
    ai.models.generateContent({
      model: 'gemini-3.5-flash-lite',
      contents: [
        {
          role: 'user',
          parts: [
            {
              text: `Analyse la transcription de note vocale ci-dessous (durée totale : ${safeDuration} secondes) et produis un JSON structuré.\n\nTranscription :\n"""\n${transcript}\n"""`,
            },
          ],
        },
      ],
      config: {
        thinkingConfig: { thinkingLevel: ThinkingLevel.MINIMAL },
        systemInstruction: `Tu es un assistant éditorial expert en synthèse de notes vocales. ${langInstruction} ${styleInstruction} Catégories autorisées : "reunion", "idee", "tache", "perso", "autre". Extrais 2 à 6 points clés factuels et toutes les actions concrètes à réaliser (liste vide si aucune action explicite). Découpe également la transcription fidèlement en 1 à 12 segments chronologiques ("segments") avec "speaker" (ex: "Intervenant 1", "Intervenant 2" si dialogue détecté, ou le prénom s'il est cité), "startSec" (entier croissant de 0 à ${Math.max(0, safeDuration - 1)} réparti proportionnellement à la longueur des phrases) et "text" (texte exact du passage). Sois fidèle au contenu audio sans inventer d'informations.`,
        responseMimeType: 'application/json',
        responseSchema: {
          type: Type.OBJECT,
          properties: {
            title: {
              type: Type.STRING,
              description: 'Titre court, naturel et descriptif (max 80 caractères).',
            },
            summary: {
              type: Type.STRING,
              description: 'Résumé automatique structuré selon le style demandé.',
            },
            keyPoints: {
              type: Type.ARRAY,
              items: { type: Type.STRING },
              description: 'Points clés principaux extraits de la note vocale.',
            },
            actionItems: {
              type: Type.ARRAY,
              items: { type: Type.STRING },
              description: 'Tâches ou actions concrètes mentionnées dans la note vocale.',
            },
            category: {
              type: Type.STRING,
              enum: ['reunion', 'idee', 'tache', 'perso', 'autre'],
              description: 'Catégorie de la note.',
            },
            language: {
              type: Type.STRING,
              description: 'Nom lisible de la langue parlée (ex: Français, English, Español).',
            },
            segments: {
              type: Type.ARRAY,
              items: {
                type: Type.OBJECT,
                properties: {
                  speaker: { type: Type.STRING },
                  startSec: { type: Type.INTEGER },
                  text: { type: Type.STRING },
                },
                required: ['speaker', 'startSec', 'text'],
              },
              description: 'Découpage chronologique par intervenant et horodatage.',
            },
          },
          required: ['title', 'summary', 'keyPoints', 'actionItems', 'category', 'language', 'segments'],
        },
      },
    }),
  );

  const rawJson = (response.text ?? '{}').trim();
  const parsed = JSON.parse(rawJson) as Record<string, unknown>;

  return {
    title: sanitizeTitle(parsed.title, 'Note vocale'),
    summary: sanitizeSummary(parsed.summary),
    summaryStyle,
    keyPoints: sanitizeKeyPoints(parsed.keyPoints),
    actionItems: sanitizeActionItems(parsed.actionItems),
    category: sanitizeCategory(parsed.category),
    language: sanitizeLanguage(parsed.language),
    segments: sanitizeTranscriptSegments(parsed.segments),
  };
}

async function startServer() {
  const app = express();
  const httpServer = http.createServer(app);
  app.use(express.json({ limit: '5mb' }));

  app.get('/api/health', (_req, res) => {
    res.json({ ok: true });
  });

  const DEMO_SCRIPTS: Record<string, { text: string; durationSec: number }> = {
    fr: {
      text: 'Salut ! Petit point rapide après notre appel produit. Lancement de la nouvelle version prévu jeudi matin. Marc finalise la page d’accueil demain, Léa prépare les visuels de démonstration pour mercredi, et moi je publie le thread d’annonce dès que tout est en ligne.',
      durationSec: 14,
    },
    en: {
      text: 'Hey team, quick recap after our product call. We are shipping the new release on Thursday morning. Mark is polishing the landing page tomorrow, Mia is exporting the demo clips by Wednesday, and I will publish the launch thread as soon as it goes live.',
      durationSec: 14,
    },
    es: {
      text: 'Hola equipo, resumen rápido tras la llamada de producto. Lanzamos la nueva versión el jueves por la mañana. Marcos termina la página de inicio mañana, Lucía prepara los clips de demostración para el miércoles y yo publico el hilo de lanzamiento en cuanto esté listo.',
      durationSec: 14,
    },
    de: {
      text: 'Hallo Team, kurzes Update nach unserem Produkt-Call. Der Launch der neuen Version ist für Donnerstagmorgen geplant. Lukas schließt morgen die Startseite ab, Hannah bereitet bis Mittwoch die Demo-Clips vor und ich veröffentliche den Launch-Thread direkt zum Start.',
      durationSec: 14,
    },
  };

  const demoAudioCache = new Map<
    string,
    { audioBase64: string | null; durationSec: number; fallbackTranscript: string }
  >();

  app.get('/api/demo-sample', async (req, res) => {
    const rawLang = typeof req.query.lang === 'string' ? req.query.lang.slice(0, 2).toLowerCase() : 'fr';
    const langKey = DEMO_SCRIPTS[rawLang] ? rawLang : 'fr';
    const script = DEMO_SCRIPTS[langKey];

    const cached = demoAudioCache.get(langKey);
    if (cached) {
      res.json(cached);
      return;
    }

    try {
      const ttsResponse = await transcribeAi.models.generateContent({
        model: 'gemini-3.8-flash-lite-tts',
        contents: [
          {
            role: 'user',
            parts: [
              {
                text: script.text,
                speechMetadata: {
                  style: 'Natural, clear voice note recorded on a phone',
                },
              },
            ],
          },
        ],
        config: {
          responseModalities: ['AUDIO'],
          speechConfig: {
            voiceConfig: {
              prebuiltVoiceConfig: { voiceName: 'Kore' },
            },
          },
        },
      });

      const base64Audio =
        ttsResponse.candidates?.[0]?.content?.parts?.[0]?.inlineData?.data ?? null;

      let durationSec = script.durationSec;
      if (base64Audio) {
        const wavBytes = Buffer.from(base64Audio, 'base64').length;
        // 24kHz mono 16-bit PCM = 48000 bytes/sec after 44-byte header
        if (wavBytes > 44) {
          durationSec = Math.max(1, Math.round((wavBytes - 44) / 48000));
        }
      }

      const payload = {
        audioBase64: base64Audio,
        durationSec,
        fallbackTranscript: script.text,
      };
      if (base64Audio) {
        demoAudioCache.set(langKey, payload);
      }
      res.json(payload);
    } catch (error) {
      console.warn('[Sonote Demo TTS fallback]', error instanceof Error ? error.message : error);
      res.json({
        audioBase64: null,
        durationSec: script.durationSec,
        fallbackTranscript: script.text,
      });
    }
  });

  app.post('/api/transcribe-and-summarize', upload.single('audio'), async (req, res) => {
    try {
      if (!process.env.GEMINI_API_KEY) {
        res.status(500).json({
          error:
            'Clé API Gemini non configurée. Ajoutez GEMINI_API_KEY dans le panneau Settings > Secrets.',
        });
        return;
      }

      const file = req.file;
      if (!file || !file.buffer || file.buffer.length === 0) {
        res.status(400).json({
          error: 'Aucun fichier audio reçu. Enregistrez une note vocale ou sélectionnez un fichier audio.',
        });
        return;
      }

      const mimeType = normalizeAudioMimeType(file.mimetype, file.originalname);
      const summaryStyle = sanitizeSummaryStyle(req.body?.summaryStyle);
      const spokenLanguage =
        typeof req.body?.spokenLanguage === 'string' ? req.body.spokenLanguage.trim() : 'auto';
      const targetLanguage =
        typeof req.body?.targetLanguage === 'string' ? req.body.targetLanguage.trim() : 'auto';

      const durationSec = sanitizeDuration(req.body?.durationSec);
      const base64Audio = file.buffer.toString('base64');

      const transcribePrompt =
        spokenLanguage && spokenLanguage !== 'auto'
          ? `Transcribe this audio accurately in ${spokenLanguage}, with clean punctuation and natural paragraphs. Return only the transcription text without extra commentary.`
          : 'Transcribe this audio accurately in its original spoken language (any language), with clean punctuation and natural paragraphs. Return only the transcription text without extra commentary.';

      const transcribeResponse = await withRetry(() =>
        transcribeAi.models.generateContent({
          model: 'gemini-3.5-transcribe',
          contents: {
            parts: [
              {
                inlineData: {
                  mimeType,
                  data: base64Audio,
                },
              },
              {
                text: transcribePrompt,
              },
            ],
          },
        }),
      );

      const rawTranscript = sanitizeTranscript(transcribeResponse.text);
      const parsedOutput = parseStructuredTranscriptOutput(rawTranscript);
      const transcript = parsedOutput.transcript;
      if (!transcript) {
        res.status(422).json({
          error:
            'Aucune parole détectée dans cet audio. Vérifiez votre micro ou réessayez avec un enregistrement plus clair.',
        });
        return;
      }

      const structured = await generateStructuredSummary(
        transcript,
        summaryStyle,
        targetLanguage,
        durationSec,
      );

      const finalSegments =
        parsedOutput.segments.length > 0 ? parsedOutput.segments : structured.segments;

      const payload: TranscribeAndSummarizeResponse = {
        ...structured,
        transcript,
        segments: finalSegments,
        wordCount: countWords(transcript),
      };

      res.json(payload);
    } catch (error) {
      const formatted = formatGeminiError(error);
      res.status(formatted.status).json({ error: formatted.message });
    }
  });

  app.post('/api/ask-notes', async (req, res) => {
    try {
      if (!process.env.GEMINI_API_KEY) {
        res.status(500).json({
          error:
            'Clé API Gemini non configurée. Ajoutez GEMINI_API_KEY dans le panneau Settings > Secrets.',
        });
        return;
      }

      const question =
        typeof req.body?.question === 'string' ? req.body.question.trim().slice(0, 600) : '';
      if (!question) {
        res.status(400).json({ error: 'Veuillez poser une question.' });
        return;
      }

      const rawNotes = Array.isArray(req.body?.notes) ? req.body.notes.slice(0, 40) : [];
      if (rawNotes.length === 0) {
        res.status(400).json({ error: 'Aucune note disponible pour répondre.' });
        return;
      }

      const uiLang = typeof req.body?.uiLang === 'string' ? req.body.uiLang : 'fr';

      const contextBlocks = rawNotes
        .map((n: Record<string, unknown>) => {
          const id = typeof n.id === 'string' ? n.id : '';
          const title = sanitizeTitle(n.title, 'Note');
          const summary = sanitizeSummary(n.summary);
          const keyPoints = sanitizeKeyPoints(n.keyPoints).join(' ; ');
          const transcriptSnippet = sanitizeTranscript(n.transcript).slice(0, 2200);
          return `[ID: ${id}]\nTitre: ${title}\nRésumé: ${summary}\nPoints clés: ${keyPoints}\nExtrait transcription: ${transcriptSnippet}`;
        })
        .join('\n---\n');

      const askResponse = await withRetry(() =>
        ai.models.generateContent({
          model: 'gemini-3.5-flash-lite',
          contents: [
            {
              role: 'user',
              parts: [
                {
                  text: `Question de l'utilisateur : "${question}"\n\nNotes disponibles :\n${contextBlocks}`,
                },
              ],
            },
          ],
          config: {
            thinkingConfig: { thinkingLevel: ThinkingLevel.MINIMAL },
            systemInstruction: `Tu es Sonote AI. Réponds de manière précise, structurée et concise à la question en te basant UNIQUEMENT sur les notes fournies ci-dessus. Réponds dans la langue de la question (sinon langue par défaut: ${uiLang}). Indique dans citedNoteIds les IDs exacts des notes utilisées. Si l'information n'est pas dans les notes, dis-le clairement.`,
            responseMimeType: 'application/json',
            responseSchema: {
              type: Type.OBJECT,
              properties: {
                answer: {
                  type: Type.STRING,
                  description: 'Réponse claire et synthétique appuyée sur les notes.',
                },
                citedNoteIds: {
                  type: Type.ARRAY,
                  items: { type: Type.STRING },
                  description: 'Liste des IDs exacts des notes citées.',
                },
              },
              required: ['answer', 'citedNoteIds'],
            },
          },
        }),
      );

      const parsed = JSON.parse((askResponse.text ?? '{}').trim()) as Record<string, unknown>;
      const validIds = new Set(
        rawNotes
          .map((n: Record<string, unknown>) => (typeof n.id === 'string' ? n.id : ''))
          .filter(Boolean),
      );
      const citedNoteIds = Array.isArray(parsed.citedNoteIds)
        ? parsed.citedNoteIds.filter((id): id is string => typeof id === 'string' && validIds.has(id))
        : [];

      const payload: AskNotesResponse = {
        answer: typeof parsed.answer === 'string' ? parsed.answer.trim() : '',
        citedNoteIds,
      };
      res.json(payload);
    } catch (error) {
      const formatted = formatGeminiError(error);
      res.status(formatted.status).json({ error: formatted.message });
    }
  });

  // Lightweight local-mode public share store (cloud-signed users store directly in Firestore)
  const shareStoreDir = path.resolve(__dirname, '.data');
  const shareStoreFile = path.join(shareStoreDir, 'shared-notes.json');
  const localShareMap = new Map<string, SharedNoteRecord>();
  try {
    if (fs.existsSync(shareStoreFile)) {
      const raw = JSON.parse(fs.readFileSync(shareStoreFile, 'utf-8')) as SharedNoteRecord[];
      if (Array.isArray(raw)) {
        raw.forEach((item) => {
          if (item && item.shareId) localShareMap.set(item.shareId, item);
        });
      }
    }
  } catch {
    // Start with empty share map
  }

  function persistLocalShares() {
    try {
      fs.mkdirSync(shareStoreDir, { recursive: true });
      fs.writeFileSync(
        shareStoreFile,
        JSON.stringify(Array.from(localShareMap.values()).slice(-200)),
      );
    } catch {
      // Non-fatal
    }
  }

  app.post('/api/share', (req, res) => {
    const body = req.body as Record<string, unknown>;
    const transcript = sanitizeTranscript(body?.transcript);
    if (!transcript) {
      res.status(400).json({ error: 'Note vide.' });
      return;
    }
    const shareId = sanitizeNoteId(
      `loc_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`,
    );
    const record: SharedNoteRecord = {
      shareId,
      ownerId: 'local',
      title: sanitizeTitle(body?.title),
      summary: sanitizeSummary(body?.summary),
      summaryStyle: sanitizeSummaryStyle(body?.summaryStyle),
      keyPoints: sanitizeKeyPoints(body?.keyPoints),
      actionItems: sanitizeActionItems(body?.actionItems),
      transcript,
      segments: sanitizeTranscriptSegments(body?.segments),
      category: sanitizeCategory(body?.category),
      language: sanitizeLanguage(body?.language),
      durationSec: sanitizeDuration(body?.durationSec),
      wordCount: countWords(transcript),
      createdAtMs: Date.now(),
    };
    localShareMap.set(shareId, record);
    persistLocalShares();
    res.json({ shareId });
  });

  app.get('/api/share/:shareId', (req, res) => {
    const shareId = sanitizeNoteId(req.params.shareId || '');
    const found = localShareMap.get(shareId);
    if (!found) {
      res.status(404).json({ error: 'Note partagée introuvable.' });
      return;
    }
    res.json(found);
  });

  app.post('/api/summarize', async (req, res) => {
    try {
      if (!process.env.GEMINI_API_KEY) {
        res.status(500).json({
          error:
            'Clé API Gemini non configurée. Ajoutez GEMINI_API_KEY dans le panneau Settings > Secrets.',
        });
        return;
      }

      const transcript = sanitizeTranscript(req.body?.transcript);
      if (!transcript) {
        res.status(400).json({ error: 'La transcription ne peut pas être vide.' });
        return;
      }

      const summaryStyle = sanitizeSummaryStyle(req.body?.summaryStyle);
      const targetLanguage =
        typeof req.body?.targetLanguage === 'string' ? req.body.targetLanguage.trim() : 'auto';

      const structured = await generateStructuredSummary(transcript, summaryStyle, targetLanguage);

      res.json({
        ...structured,
        transcript,
        wordCount: countWords(transcript),
      });
    } catch (error) {
      const formatted = formatGeminiError(error);
      res.status(formatted.status).json({ error: formatted.message });
    }
  });

  // Handle Multer errors (e.g. file too large)
  app.use(
    (
      err: unknown,
      _req: express.Request,
      res: express.Response,
      next: express.NextFunction,
    ) => {
      if (err instanceof multer.MulterError) {
        if (err.code === 'LIMIT_FILE_SIZE') {
          res.status(413).json({
            error: 'Le fichier audio dépasse la taille maximale autorisée de 25 Mo.',
          });
          return;
        }
        res.status(400).json({ error: `Erreur d'envoi du fichier : ${err.message}` });
        return;
      }
      next(err);
    },
  );

  if (process.env.NODE_ENV !== 'production') {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: {
        middlewareMode: true,
        ws: { server: httpServer },
        hmr: false,
        allowedHosts: true,
      },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(__dirname, 'dist');
    if (fs.existsSync(distPath)) {
      app.use(express.static(distPath));
      app.get('*', (_req, res) => {
        res.sendFile(path.join(distPath, 'index.html'));
      });
    }
  }

  httpServer.listen(PORT, '0.0.0.0', () => {
    console.log(`Sonote server listening on http://0.0.0.0:${PORT}`);
  });
}

startServer();
