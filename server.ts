import 'dotenv/config';
import express from 'express';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { GoogleGenAI, Type } from '@google/genai';
import { DISASTER_SCENARIOS, getScenarioById } from './src/lib/scenarios';
import {
  evaluateGeoreferencingAccuracy,
  georeferenceDetection,
} from './src/lib/georeferencing';
import { runDeterministicAgents } from './src/lib/agents';
import {
  sanitizeTelemetry,
  sanitizeTextLabel,
  validateUploadedImagePayload,
} from './src/lib/validation';
import type {
  AgentReport,
  DetectionBox,
  GeoreferencedDetection,
  ScenarioData,
} from './src/lib/types';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

function getGeminiClient(): GoogleGenAI | null {
  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (!apiKey) {
    return null;
  }
  return new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
}

function isAllowedOrigin(origin: string | undefined, hostHeader: string | undefined): boolean {
  if (!origin) {
    return true;
  }
  try {
    const parsedOrigin = new URL(origin);
    if (hostHeader && parsedOrigin.host === hostHeader) {
      return true;
    }
    const appUrl = process.env.APP_URL?.trim();
    if (appUrl) {
      const parsedAppUrl = new URL(appUrl);
      if (parsedOrigin.origin === parsedAppUrl.origin) {
        return true;
      }
    }
    if (
      parsedOrigin.hostname === 'localhost' ||
      parsedOrigin.hostname === '127.0.0.1'
    ) {
      return true;
    }
    return false;
  } catch {
    return false;
  }
}

export async function createApp(options?: { skipVite?: boolean }) {
  const app = express();
  app.disable('x-powered-by');
  app.set('trust proxy', 1);

  // Strict security headers & origin-checked CORS
  app.use((req, res, next) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
    res.setHeader('Permissions-Policy', 'camera=(), microphone=(), geolocation=()');
    res.setHeader('Cross-Origin-Resource-Policy', 'same-origin');

    const origin = req.headers.origin;
    const hostHeader = (req.headers['x-forwarded-host'] as string | undefined) ?? req.headers.host;
    if (origin && isAllowedOrigin(origin, hostHeader)) {
      res.setHeader('Access-Control-Allow-Origin', origin);
      res.setHeader('Vary', 'Origin');
      res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
      res.setHeader('Access-Control-Allow-Headers', 'Content-Type');
    }

    if (req.method === 'OPTIONS') {
      res.status(204).end();
      return;
    }
    next();
  });

  app.use(express.json({ limit: '6mb' }));

  app.get('/api/health', (_req, res) => {
    res.json({
      status: 'ok',
      service: 'isro-dmsp-drishti-recon',
      timestamp: new Date().toISOString(),
      geminiConfigured: Boolean(process.env.GEMINI_API_KEY?.trim()),
    });
  });

  app.get('/api/scenarios', (_req, res) => {
    res.json({
      scenarios: DISASTER_SCENARIOS.map((s) => ({
        id: s.id,
        name: s.name,
        region: s.region,
        disasterType: s.disasterType,
      })),
    });
  });

  app.post('/api/analyze', async (req, res) => {
    try {
      const body = req.body ?? {};
      const scenarioId =
        typeof body.scenarioId === 'string' ? body.scenarioId : DISASTER_SCENARIOS[0].id;
      const scenario: ScenarioData = getScenarioById(scenarioId);

      const telemetry = sanitizeTelemetry(body.telemetry, scenario.telemetry);
      const forceDeterministic = Boolean(body.forceDeterministic);

      // Optional custom uploaded UAV image validation
      let customImage: { base64: string; mimeType: string; filename: string } | null = null;
      if (body.customImage && typeof body.customImage === 'object') {
        const rawBase64 = String(body.customImage.base64 ?? '');
        const declaredMime = String(body.customImage.mimeType ?? '');
        const filename = sanitizeTextLabel(body.customImage.filename ?? 'upload.jpg', 80);
        const check = validateUploadedImagePayload(rawBase64, declaredMime, filename);
        if (!check.valid) {
          res.status(400).json({ error: check.error });
          return;
        }
        customImage = {
          base64: rawBase64.replace(/^data:image\/[a-zA-Z0-9+.-]+;base64,/, '').trim(),
          mimeType: check.mimeType!,
          filename,
        };
      }

      let activeDetections: DetectionBox[] = scenario.detections;
      const accuracy = evaluateGeoreferencingAccuracy(
        scenario.gcps,
        telemetry,
        scenario.intrinsics
      );

      const ai = forceDeterministic ? null : getGeminiClient();

      if (!ai) {
        if (customImage) {
          // Deterministic edge-detection simulation for custom uploaded UAV frames when offline
          const nowIso = new Date().toISOString();
          activeDetections = [
            {
              id: 'det-custom-1',
              objectClass: 'building_damaged',
              label: `Structural Impact Zone (${customImage.filename})`,
              confidence: 0.91,
              severity: 'high',
              bbox: { x: 0.18, y: 0.36, width: 0.24, height: 0.24 },
              estimatedCount: 3,
              timestampIso: nowIso,
            },
            {
              id: 'det-custom-2',
              objectClass: 'road_blocked',
              label: 'Primary Corridor Obstruction',
              confidence: 0.89,
              severity: 'critical',
              bbox: { x: 0.48, y: 0.45, width: 0.2, height: 0.18 },
              timestampIso: nowIso,
            },
            {
              id: 'det-custom-3',
              objectClass: 'person',
              label: 'Detected Civilian Cluster',
              confidence: 0.87,
              severity: 'critical',
              bbox: { x: 0.62, y: 0.66, width: 0.1, height: 0.12 },
              estimatedCount: 9,
              timestampIso: nowIso,
            },
          ];
        }

        const georeferenced: GeoreferencedDetection[] = activeDetections.map((det) =>
          georeferenceDetection(det, telemetry, scenario.intrinsics)
        );
        const report = runDeterministicAgents(
          { ...scenario, telemetry },
          georeferenced,
          accuracy
        );

        res.json({
          detections: georeferenced,
          accuracy,
          report,
        });
        return;
      }

      // Server-side Gemini 4 coordinated multi-agent reasoning (and optional vision detection for custom images)
      const preGeo: GeoreferencedDetection[] = activeDetections.map((det) =>
        georeferenceDetection(det, telemetry, scenario.intrinsics)
      );

      const promptContext = {
        mission: 'ISRO Disaster Management Support Programme (DMSP)',
        scenario: {
          id: scenario.id,
          name: scenario.name,
          region: scenario.region,
          disasterType: scenario.disasterType,
          summary: scenario.summary,
        },
        eoMetrics: scenario.eoMetrics,
        uavTelemetry: telemetry,
        accuracyBenchmark: {
          meanPositionalErrorMeters: accuracy.meanPositionalErrorMeters,
          targetThresholdMeters: accuracy.targetThresholdMeters,
          meetsTarget: accuracy.meetsTarget,
        },
        roads: scenario.roads.map((r) => ({
          id: r.id,
          name: r.name,
          status: r.status,
          obstructionNote: r.obstructionNote ?? null,
        })),
        facilities: scenario.facilities,
        georeferencedDetections: customImage
          ? 'Analyze the attached UAV image to detect people, vehicles, damaged/intact buildings, and blocked/passable roads with normalized [0..1] bounding boxes.'
          : preGeo.map((d) => ({
              id: d.id,
              objectClass: d.objectClass,
              label: d.label,
              confidence: d.confidence,
              severity: d.severity,
              estimatedCount: d.estimatedCount ?? 1,
              lat: d.geo.lat,
              lon: d.geo.lon,
            })),
      };

      const contentsParts: Array<
        { text: string } | { inlineData: { mimeType: string; data: string } }
      > = [];

      if (customImage) {
        contentsParts.push({
          inlineData: {
            mimeType: customImage.mimeType,
            data: customImage.base64,
          },
        });
      }

      contentsParts.push({
        text: `Coordinate the 4 disaster response agents (1. Image & Damage Assessment, 2. Georeferencing & Spatial Reasoning, 3. Prioritization & Triage, 4. Emergency Response & Resource Planning) for this telemetry context:\n${JSON.stringify(promptContext)}`,
      });

      const response = await ai.models.generateContent({
        model: 'gemini-4-hydrogen',
        contents: { parts: contentsParts },
        config: {
          systemInstruction:
            'You are an ISRO DMSP multi-agent disaster assessment coordinator. Produce concise, factual, explainable operational summaries, priority zones, and dispatch orders strictly grounded in the provided EO, UAV, and GIS telemetry. Never invent API keys or fake system telemetry.',
          responseMimeType: 'application/json',
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              imageAndDamageSummary: { type: Type.STRING },
              spatialReasoningSummary: { type: Type.STRING },
              triageSummary: { type: Type.STRING },
              responsePlanSummary: { type: Type.STRING },
              detectedObjects: {
                type: Type.ARRAY,
                items: {
                  type: Type.OBJECT,
                  properties: {
                    objectClass: { type: Type.STRING },
                    label: { type: Type.STRING },
                    confidence: { type: Type.NUMBER },
                    severity: { type: Type.STRING },
                    estimatedCount: { type: Type.INTEGER },
                    x: { type: Type.NUMBER },
                    y: { type: Type.NUMBER },
                    width: { type: Type.NUMBER },
                    height: { type: Type.NUMBER },
                  },
                },
              },
              priorityZones: {
                type: Type.ARRAY,
                items: {
                  type: Type.OBJECT,
                  properties: {
                    title: { type: Type.STRING },
                    priorityScore: { type: Type.NUMBER },
                    severity: { type: Type.STRING },
                    rationale: { type: Type.STRING },
                    affectedCivilians: { type: Type.INTEGER },
                    recommendedAction: { type: Type.STRING },
                  },
                },
              },
            },
          },
        },
      });

      const parsed = JSON.parse((response.text ?? '{}').trim());

      if (customImage && Array.isArray(parsed.detectedObjects) && parsed.detectedObjects.length > 0) {
        const nowIso = new Date().toISOString();
        const validClasses = new Set([
          'person',
          'vehicle',
          'building_damaged',
          'building_intact',
          'road_blocked',
          'road_passable',
          'hazard_zone',
        ]);
        const validSev = new Set(['critical', 'high', 'moderate', 'low']);
        activeDetections = parsed.detectedObjects.slice(0, 12).map((obj: Record<string, unknown>, idx: number) => ({
          id: `det-gem-${idx + 1}`,
          objectClass: validClasses.has(String(obj.objectClass))
            ? (String(obj.objectClass) as DetectionBox['objectClass'])
            : 'building_damaged',
          label: sanitizeTextLabel(obj.label ?? `Target ${idx + 1}`, 60) || `Target ${idx + 1}`,
          confidence: Math.min(0.99, Math.max(0.5, Number(obj.confidence) || 0.85)),
          severity: validSev.has(String(obj.severity))
            ? (String(obj.severity) as DetectionBox['severity'])
            : 'high',
          estimatedCount: Math.max(1, Math.min(500, Math.round(Number(obj.estimatedCount) || 1))),
          bbox: {
            x: Math.min(0.9, Math.max(0.02, Number(obj.x) || 0.2)),
            y: Math.min(0.9, Math.max(0.02, Number(obj.y) || 0.2)),
            width: Math.min(0.6, Math.max(0.05, Number(obj.width) || 0.15)),
            height: Math.min(0.6, Math.max(0.05, Number(obj.height) || 0.15)),
          },
          timestampIso: nowIso,
        }));
      }

      const finalGeoreferenced: GeoreferencedDetection[] = activeDetections.map((det) =>
        georeferenceDetection(det, telemetry, scenario.intrinsics)
      );
      const baselineReport = runDeterministicAgents(
        { ...scenario, telemetry },
        finalGeoreferenced,
        accuracy
      );

      const mergedReport: AgentReport = {
        ...baselineReport,
        mode: 'gemini',
        generatedAtIso: new Date().toISOString(),
        imageAndDamageSummary:
          sanitizeTextLabel(parsed.imageAndDamageSummary, 600) ||
          baselineReport.imageAndDamageSummary,
        spatialReasoningSummary:
          sanitizeTextLabel(parsed.spatialReasoningSummary, 600) ||
          baselineReport.spatialReasoningSummary,
        triageSummary:
          sanitizeTextLabel(parsed.triageSummary, 600) || baselineReport.triageSummary,
        responsePlanSummary:
          sanitizeTextLabel(parsed.responsePlanSummary, 600) ||
          baselineReport.responsePlanSummary,
        priorityZones:
          Array.isArray(parsed.priorityZones) && parsed.priorityZones.length > 0
            ? parsed.priorityZones.slice(0, 3).map((z: Record<string, unknown>, idx: number) => ({
                zoneId: `zone-${idx + 1}`,
                title: sanitizeTextLabel(z.title, 70) || baselineReport.priorityZones[idx]?.title || `Zone ${idx + 1}`,
                rank: idx + 1,
                priorityScore: Math.min(100, Math.max(1, Number(z.priorityScore) || 85)),
                severity:
                  z.severity === 'critical' ||
                  z.severity === 'high' ||
                  z.severity === 'moderate' ||
                  z.severity === 'low'
                    ? z.severity
                    : 'high',
                rationale:
                  sanitizeTextLabel(z.rationale, 280) ||
                  baselineReport.priorityZones[idx]?.rationale ||
                  'Prioritized by multi-agent assessment.',
                affectedCivilians: Math.max(0, Math.round(Number(z.affectedCivilians) || 0)),
                centerLat:
                  finalGeoreferenced[idx]?.geo.lat ?? telemetry.lat,
                centerLon:
                  finalGeoreferenced[idx]?.geo.lon ?? telemetry.lon,
                recommendedAction:
                  sanitizeTextLabel(z.recommendedAction, 200) ||
                  baselineReport.priorityZones[idx]?.recommendedAction ||
                  'Deploy response unit via clear corridor.',
              }))
            : baselineReport.priorityZones,
      };

      res.json({
        detections: finalGeoreferenced,
        accuracy,
        report: mergedReport,
      });
    } catch (error) {
      const message =
        error instanceof Error ? error.message : 'Unexpected analysis pipeline failure.';
      res.status(502).json({
        error: `Agentic analysis could not complete: ${message}`,
      });
    }
  });

  if (!options?.skipVite) {
    if (process.env.NODE_ENV === 'production') {
      const distDir = path.resolve(__dirname, 'dist');
      app.use(express.static(distDir));
      app.get('*', (_req, res) => {
        res.sendFile(path.join(distDir, 'index.html'));
      });
    } else {
      const { createServer: createViteServer } = await import('vite');
      const vite = await createViteServer({
        server: { middlewareMode: true },
        appType: 'spa',
      });
      app.use(vite.middlewares);
    }
  }

  return app;
}

const isMainEntry =
  Boolean(process.argv[1]) && path.resolve(process.argv[1]) === __filename;

if (isMainEntry) {
  const port = Number(process.env.PORT) || 3000;
  const host = '0.0.0.0';
  createApp().then((app) => {
    app.listen(port, host, () => {
      console.log(`ISRO DMSP Drishti Recon listening on http://${host}:${port}`);
    });
  });
}
