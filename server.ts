import 'dotenv/config';
import express from 'express';
import fs from 'fs';
import multer from 'multer';
import path from 'path';
import { fileURLToPath } from 'url';
import { GoogleGenAI, ThinkingLevel, Type } from '@google/genai';
import {
  countWords,
  sanitizeActionItems,
  sanitizeCategory,
  sanitizeKeyPoints,
  sanitizeLanguage,
  sanitizeSummary,
  sanitizeSummaryStyle,
  sanitizeTitle,
  sanitizeTranscript,
} from './src/lib/validation.ts';
import type { SummaryStyle, TranscribeAndSummarizeResponse } from './src/types/note.ts';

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
    case 'concise':
    default:
      return 'Rédige un résumé exécutif concis, fluide et percutant en 3 à 5 phrases maximum.';
  }
}

async function generateStructuredSummary(
  transcript: string,
  summaryStyle: SummaryStyle,
  targetLanguage: string,
): Promise<Omit<TranscribeAndSummarizeResponse, 'transcript' | 'wordCount'>> {
  const langInstruction =
    targetLanguage && targetLanguage !== 'auto'
      ? `Rédige le titre, le résumé, les points clés et les tâches impérativement en : ${targetLanguage}.`
      : 'Rédige le titre, le résumé, les points clés et les tâches dans la même langue que la transcription (par défaut en français si la langue est ambiguë).';

  const styleInstruction = buildSummaryStylePrompt(summaryStyle);

  const response = await withRetry(() =>
    ai.models.generateContent({
      model: 'gemini-3.5-flash-lite',
      contents: [
        {
          role: 'user',
          parts: [
            {
              text: `Analyse la transcription de note vocale ci-dessous et produis un JSON structuré.\n\nTranscription :\n"""\n${transcript}\n"""`,
            },
          ],
        },
      ],
      config: {
        thinkingConfig: { thinkingLevel: ThinkingLevel.MINIMAL },
        systemInstruction: `Tu es un assistant éditorial expert en synthèse de notes vocales. ${langInstruction} ${styleInstruction} Catégories autorisées : "reunion", "idee", "tache", "perso", "autre". Extrais 2 à 6 points clés factuels et toutes les actions concrètes à réaliser (liste vide si aucune action explicite). Sois fidèle au contenu audio sans inventer d'informations.`,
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
          },
          required: ['title', 'summary', 'keyPoints', 'actionItems', 'category', 'language'],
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
  };
}

async function startServer() {
  const app = express();
  app.use(express.json({ limit: '5mb' }));

  app.get('/api/health', (_req, res) => {
    res.json({ ok: true });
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

      const transcript = sanitizeTranscript(transcribeResponse.text);
      if (!transcript) {
        res.status(422).json({
          error:
            'Aucune parole détectée dans cet audio. Vérifiez votre micro ou réessayez avec un enregistrement plus clair.',
        });
        return;
      }

      const structured = await generateStructuredSummary(transcript, summaryStyle, targetLanguage);

      const payload: TranscribeAndSummarizeResponse = {
        ...structured,
        transcript,
        wordCount: countWords(transcript),
      };

      res.json(payload);
    } catch (error) {
      const formatted = formatGeminiError(error);
      res.status(formatted.status).json({ error: formatted.message });
    }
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
      server: { middlewareMode: true },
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

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Sonote server listening on http://0.0.0.0:${PORT}`);
  });
}

startServer();
