import 'dotenv/config';
import express, { type Request, type Response } from 'express';
import fs from 'fs';
import path from 'path';
import { GoogleGenAI } from '@google/genai';

const PORT = Number(process.env.PORT) || 3000;
const IS_PROD = process.env.NODE_ENV === 'production';

const VALID_CATEGORIES = new Set([
  'roads',
  'lighting',
  'water',
  'waste',
  'facilities',
  'environment',
  'transport',
  'other',
]);

function getGeminiClient(): GoogleGenAI | null {
  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (!apiKey || apiKey === 'MY_GEMINI_API_KEY') return null;
  return new GoogleGenAI({
    apiKey,
    httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
  });
}

function isTransientUpstreamError(error: unknown): boolean {
  const status =
    typeof error === 'object' && error !== null && 'status' in error
      ? Number((error as { status?: unknown }).status)
      : NaN;
  if (status === 500 || status === 502 || status === 503 || status === 504) return true;
  const raw = error instanceof Error ? error.message : String(error);
  return (
    raw.includes('503') ||
    raw.includes('UNAVAILABLE') ||
    raw.includes('high demand') ||
    raw.includes('temporarily unavailable')
  );
}

type NonStreamingInteractionParams = Exclude<
  Parameters<GoogleGenAI['interactions']['create']>[0],
  { stream: true }
>;
type NonStreamingInteraction = Extract<
  Awaited<ReturnType<GoogleGenAI['interactions']['create']>>,
  { output_text?: string }
>;

async function callInteractionWithRetry(
  ai: GoogleGenAI,
  params: NonStreamingInteractionParams
): Promise<NonStreamingInteraction> {
  const maxAttempts = 2;
  let lastError: unknown;
  for (let attempt = 1; attempt <= maxAttempts; attempt += 1) {
    try {
      return (await ai.interactions.create(params)) as NonStreamingInteraction;
    } catch (error) {
      lastError = error;
      if (attempt < maxAttempts && isTransientUpstreamError(error)) {
        const delayMs = 600 * attempt;
        await new Promise((resolve) => setTimeout(resolve, delayMs));
        continue;
      }
      throw error;
    }
  }
  throw lastError;
}

function parseJsonObject<T>(rawText: string | undefined): T {
  const trimmed = rawText?.trim();
  if (!trimmed) return {} as T;
  const parsed: unknown = JSON.parse(trimmed);
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
    throw new Error('INVALID_JSON_OBJECT');
  }
  return parsed as T;
}

function handleUpstreamError(res: Response, error: unknown, context: string) {
  console.error(`[AI Proxy] ${context} failed:`, error instanceof Error ? error.message : 'unknown');
  const raw = error instanceof Error ? error.message : String(error);
  if (raw.includes('429') || raw.includes('RESOURCE_EXHAUSTED')) {
    return res.status(429).json({
      error: 'AI advisory quota reached. Please try again later.',
    });
  }
  if (raw.includes('403') || raw.includes('API_KEY_INVALID') || raw.includes('PERMISSION_DENIED')) {
    return res.status(503).json({
      error: 'Gemini API key is unavailable or invalid. Check Settings > Secrets.',
    });
  }
  if (isTransientUpstreamError(error)) {
    return res.status(503).json({
      error: 'The AI advisory model is temporarily busy due to high demand. Please try again shortly.',
    });
  }
  return res.status(502).json({
    error: 'Unable to generate AI advisory response right now.',
  });
}

const app = express();
app.disable('x-powered-by');
app.use((_req, res, next) => {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
  next();
});
app.use(express.json({ limit: '128kb' }));

app.get('/api/health', (_req: Request, res: Response) => {
  const apiKey = process.env.GEMINI_API_KEY?.trim();
  res.json({
    status: 'ok',
    aiConfigured: Boolean(apiKey && apiKey !== 'MY_GEMINI_API_KEY'),
  });
});

/**
 * Advisory Only: Suggests the most fitting civic issue category for a citizen report.
 * The citizen always retains final control over the selected category.
 */
app.post('/api/ai/suggest-category', async (req: Request, res: Response) => {
  const ai = getGeminiClient();
  if (!ai) {
    return res.status(503).json({
      error: 'Gemini API key is not configured on the server.',
    });
  }

  const title = typeof req.body?.title === 'string' ? req.body.title.trim().slice(0, 140) : '';
  const description =
    typeof req.body?.description === 'string' ? req.body.description.trim().slice(0, 2000) : '';

  if (title.length < 3 && description.length < 10) {
    return res.status(400).json({
      error: 'Please enter a report title or description before requesting a suggestion.',
    });
  }

  try {
    const interaction = await callInteractionWithRetry(ai, {
      model: 'gemini-helium',
      store: false,
      system_instruction:
        'You are an advisory civic routing assistant for Sohag Governorate, Egypt. Suggest exactly ONE category ID from: roads, lighting, water, waste, facilities, environment, transport, other. Never fabricate facts. Provide a short 1-sentence rationale in both English and Arabic.',
      input: `Title: ${title}\nDescription: ${description}`,
      generation_config: { thinking_level: 'low' },
      response_format: {
        type: 'text',
        mime_type: 'application/json',
        schema: {
          type: 'object',
          properties: {
            suggestedCategory: {
              type: 'string',
              enum: [
                'roads',
                'lighting',
                'water',
                'waste',
                'facilities',
                'environment',
                'transport',
                'other',
              ],
            },
            confidence: { type: 'string', enum: ['low', 'medium', 'high'] },
            rationaleEn: { type: 'string' },
            rationaleAr: { type: 'string' },
          },
          required: ['suggestedCategory', 'confidence', 'rationaleEn', 'rationaleAr'],
        },
      },
    });

    const parsed = parseJsonObject<{
      suggestedCategory?: string;
      confidence?: string;
      rationaleEn?: string;
      rationaleAr?: string;
    }>(interaction.output_text);

    const suggestedCategory =
      parsed.suggestedCategory && VALID_CATEGORIES.has(parsed.suggestedCategory)
        ? parsed.suggestedCategory
        : 'other';

    return res.json({
      suggestedCategory,
      confidence: parsed.confidence || 'medium',
      rationaleEn: String(parsed.rationaleEn || '').slice(0, 260),
      rationaleAr: String(parsed.rationaleAr || '').slice(0, 260),
      advisoryOnly: true,
    });
  } catch (error) {
    return handleUpstreamError(res, error, 'suggest-category');
  }
});

/**
 * Advisory Only: Summarizes multiple citizen reports linked to a shared issue in AR & EN.
 */
app.post('/api/ai/summarize-issue', async (req: Request, res: Response) => {
  const ai = getGeminiClient();
  if (!ai) {
    return res.status(503).json({
      error: 'Gemini API key is not configured on the server.',
    });
  }

  const issueCode =
    typeof req.body?.issueCode === 'string' ? req.body.issueCode.trim().slice(0, 40) : 'ISSUE';
  const category =
    typeof req.body?.category === 'string' && VALID_CATEGORIES.has(req.body.category)
      ? req.body.category
      : 'other';
  const district =
    typeof req.body?.district === 'string' ? req.body.district.trim().slice(0, 80) : 'Sohag';
  const reportCount = Math.min(200, Math.max(1, Number(req.body?.reportCount) || 1));

  const rawReports = Array.isArray(req.body?.reports) ? req.body.reports.slice(0, 15) : [];
  const sanitizedReports = rawReports
    .map((r: unknown) => {
      if (!r || typeof r !== 'object') return null;
      const rec = r as { title?: unknown; description?: unknown };
      const t = typeof rec.title === 'string' ? rec.title.trim().slice(0, 140) : '';
      const d = typeof rec.description === 'string' ? rec.description.trim().slice(0, 400) : '';
      if (!t && !d) return null;
      return `- ${t}: ${d}`;
    })
    .filter((line: string | null): line is string => Boolean(line));

  if (sanitizedReports.length === 0) {
    return res.status(400).json({
      error: 'No linked report text was provided for summarization.',
    });
  }

  try {
    const interaction = await callInteractionWithRetry(ai, {
      model: 'gemini-helium',
      store: false,
      system_instruction:
        'You summarize multiple citizen reports linked to one municipal issue in Sohag Governorate. Never include any personal contact information, names, or phone numbers. Output concise 2-sentence operational summaries in both English and Arabic, clearly focused on the physical problem and resident impact.',
      input: `Issue: ${issueCode}\nCategory: ${category}\nDistrict: ${district}\nTotal linked reports: ${reportCount}\nReports:\n${sanitizedReports.join('\n')}`,
      generation_config: { thinking_level: 'low' },
      response_format: {
        type: 'text',
        mime_type: 'application/json',
        schema: {
          type: 'object',
          properties: {
            summaryEn: { type: 'string' },
            summaryAr: { type: 'string' },
          },
          required: ['summaryEn', 'summaryAr'],
        },
      },
    });

    const parsed = parseJsonObject<{
      summaryEn?: string;
      summaryAr?: string;
    }>(interaction.output_text);

    return res.json({
      summaryEn: String(parsed.summaryEn || '').slice(0, 800),
      summaryAr: String(parsed.summaryAr || '').slice(0, 800),
      advisoryOnly: true,
    });
  } catch (error) {
    return handleUpstreamError(res, error, 'summarize-issue');
  }
});

/**
 * Advisory Only: Generates concise AR & EN district trend notes from aggregated non-PII analytics.
 */
app.post('/api/ai/district-trends', async (req: Request, res: Response) => {
  const ai = getGeminiClient();
  if (!ai) {
    return res.status(503).json({
      error: 'Gemini API key is not configured on the server.',
    });
  }

  const isDemoData = Boolean(req.body?.isDemoData);
  const rawDistricts = Array.isArray(req.body?.districtStats)
    ? req.body.districtStats.slice(0, 15)
    : [];
  const rawCategories = Array.isArray(req.body?.topCategories)
    ? req.body.topCategories.slice(0, 10)
    : [];

  const districts = rawDistricts
    .map((d: unknown) => {
      if (!d || typeof d !== 'object') return null;
      const rec = d as { district?: unknown; reports?: unknown; issues?: unknown };
      const name = typeof rec.district === 'string' ? rec.district.trim().slice(0, 60) : '';
      const reports = Number(rec.reports) || 0;
      const issues = Number(rec.issues) || 0;
      if (!name) return null;
      return `${name}: ${reports} reports across ${issues} points`;
    })
    .filter((v: string | null): v is string => Boolean(v));

  const categories = rawCategories
    .map((c: unknown) => {
      if (!c || typeof c !== 'object') return null;
      const rec = c as { category?: unknown; reports?: unknown; avgHours?: unknown };
      const name = typeof rec.category === 'string' ? rec.category.trim().slice(0, 60) : '';
      const reports = Number(rec.reports) || 0;
      const avgHours = Number(rec.avgHours) || 0;
      if (!name) return null;
      return `${name}: ${reports} reports (avg ${avgHours}h resolution)`;
    })
    .filter((v: string | null): v is string => Boolean(v));

  if (districts.length === 0) {
    return res.status(400).json({
      error: 'Provide aggregated district analytics before requesting trend notes.',
    });
  }

  try {
    const demoDisclosure = isDemoData
      ? 'IMPORTANT: These statistics come from SEEDED DEMONSTRATION DATA, NOT live government records. Explicitly state that in both summaries.'
      : 'These statistics are aggregated non-PII records.';

    const interaction = await callInteractionWithRetry(ai, {
      model: 'gemini-helium',
      store: false,
      system_instruction: `You write brief, factual civic trend notes for Sohag Governorate analytics. ${demoDisclosure} Return 3 short bullet-free sentences or concise insights in English and Arabic. Never fabricate metrics outside the provided data.`,
      input: `District Volume:\n${districts.join('\n')}\n\nCategories:\n${categories.join('\n')}`,
      generation_config: { thinking_level: 'low' },
      response_format: {
        type: 'text',
        mime_type: 'application/json',
        schema: {
          type: 'object',
          properties: {
            notesEn: { type: 'string' },
            notesAr: { type: 'string' },
          },
          required: ['notesEn', 'notesAr'],
        },
      },
    });

    const parsed = parseJsonObject<{
      notesEn?: string;
      notesAr?: string;
    }>(interaction.output_text);

    return res.json({
      notesEn: String(parsed.notesEn || '').slice(0, 1000),
      notesAr: String(parsed.notesAr || '').slice(0, 1000),
      advisoryOnly: true,
    });
  } catch (error) {
    return handleUpstreamError(res, error, 'district-trends');
  }
});

async function startServer() {
  if (!IS_PROD) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    const indexHtml = path.join(distDir, 'index.html');
    app.use(
      '/assets',
      express.static(path.join(distDir, 'assets'), {
        maxAge: '1y',
        immutable: true,
      })
    );
    app.use(
      express.static(distDir, {
        maxAge: '7d',
        setHeaders: (res, filePath) => {
          if (filePath.endsWith('index.html')) {
            res.setHeader('Cache-Control', 'no-cache');
          }
        },
      })
    );
    app.get(/^(?!\/api\/).*/, (_req: Request, res: Response) => {
      if (fs.existsSync(indexHtml)) {
        res.setHeader('Cache-Control', 'no-cache');
        return res.sendFile(indexHtml);
      }
      return res.status(404).send('Build output not found. Run npm run build.');
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Sohag Pulse server running on http://0.0.0.0:${PORT}`);
  });
}

void startServer();
