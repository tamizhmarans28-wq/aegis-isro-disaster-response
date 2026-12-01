import { useEffect, useMemo, useRef, useState } from 'react';
import type { ChangeEvent } from 'react';
import { Upload } from 'lucide-react';
import { DISASTER_SCENARIOS, getScenarioById } from './lib/scenarios';
import {
  evaluateGeoreferencingAccuracy,
  georeferenceDetection,
} from './lib/georeferencing';
import { runDeterministicAgents } from './lib/agents';
import type {
  AgentReport,
  DetectionBox,
  EoSensorMode,
  PriorityZone,
  TemporalPhase,
  UavTelemetry,
} from './lib/types';
import { UavInferenceViewport } from './components/UavInferenceViewport';
import { GisTacticalMap } from './components/GisTacticalMap';
import { GeoreferencingPanel } from './components/GeoreferencingPanel';
import { AgenticWorkflowPanel } from './components/AgenticWorkflowPanel';
import { DetectionsExportSection } from './components/DetectionsExportSection';

const MAX_CLIENT_UPLOAD_BYTES = 5 * 1024 * 1024;
const ALLOWED_MIME = new Set(['image/jpeg', 'image/png', 'image/webp']);

export default function App() {
  const [scenarioId, setScenarioId] = useState<string>(DISASTER_SCENARIOS[0].id);
  const scenario = useMemo(() => getScenarioById(scenarioId), [scenarioId]);

  const [telemetry, setTelemetry] = useState<UavTelemetry>(scenario.telemetry);
  const [sensorMode, setSensorMode] = useState<EoSensorMode>('optical');
  const [temporalPhase, setTemporalPhase] = useState<TemporalPhase>('post');
  const [selectedDetectionId, setSelectedDetectionId] = useState<string | null>(
    scenario.detections[0]?.id ?? null
  );

  // Optional custom uploaded UAV image
  const [customImageDataUrl, setCustomImageDataUrl] = useState<string | null>(null);
  const [customImageMime, setCustomImageMime] = useState<string | null>(null);
  const [customImageName, setCustomImageName] = useState<string | null>(null);
  const [customDetections, setCustomDetections] = useState<DetectionBox[] | null>(
    null
  );

  const [isAnalyzing, setIsAnalyzing] = useState(false);
  const [statusError, setStatusError] = useState<string | null>(null);
  const [dispatchAnnouncement, setDispatchAnnouncement] = useState('');
  const [serverReport, setServerReport] = useState<AgentReport | null>(null);

  const fileInputRef = useRef<HTMLInputElement | null>(null);

  // Clear active selection on Escape for keyboard accessibility
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setSelectedDetectionId(null);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  const activeDetectionsRaw = customDetections ?? scenario.detections;

  const georeferencedDetections = useMemo(
    () =>
      activeDetectionsRaw.map((det) =>
        georeferenceDetection(det, telemetry, scenario.intrinsics)
      ),
    [activeDetectionsRaw, telemetry, scenario.intrinsics]
  );

  const accuracy = useMemo(
    () =>
      evaluateGeoreferencingAccuracy(
        scenario.gcps,
        telemetry,
        scenario.intrinsics
      ),
    [scenario.gcps, telemetry, scenario.intrinsics]
  );

  const activeReport = useMemo(() => {
    if (serverReport) {
      return serverReport;
    }
    return runDeterministicAgents(
      { ...scenario, telemetry },
      georeferencedDetections,
      accuracy
    );
  }, [serverReport, scenario, telemetry, georeferencedDetections, accuracy]);

  const handleSelectScenario = (nextId: string) => {
    const nextScenario = getScenarioById(nextId);
    setScenarioId(nextId);
    setTelemetry(nextScenario.telemetry);
    setCustomImageDataUrl(null);
    setCustomImageMime(null);
    setCustomImageName(null);
    setCustomDetections(null);
    setServerReport(null);
    setStatusError(null);
    setSelectedDetectionId(nextScenario.detections[0]?.id ?? null);
  };

  const runAnalysisPipeline = async (overrideImage?: {
    base64: string;
    mimeType: string;
    filename: string;
  }) => {
    setIsAnalyzing(true);
    setStatusError(null);
    try {
      const payload: Record<string, unknown> = {
        scenarioId,
        telemetry,
      };
      if (overrideImage) {
        payload.customImage = overrideImage;
      } else if (customImageDataUrl && customImageMime && customImageName) {
        payload.customImage = {
          base64: customImageDataUrl,
          mimeType: customImageMime,
          filename: customImageName,
        };
      }

      const res = await fetch('/api/analyze', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });

      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || `Server returned ${res.status}`);
      }

      if (Array.isArray(data.detections)) {
        setCustomDetections(data.detections);
        setSelectedDetectionId(data.detections[0]?.id ?? null);
      }
      if (data.report) {
        setServerReport(data.report);
      }
      setDispatchAnnouncement('Multi-agent assessment updated.');
    } catch (err) {
      setStatusError(
        err instanceof Error
          ? err.message
          : 'Unable to run server analysis. Using local telemetry calculation.'
      );
    } finally {
      setIsAnalyzing(false);
    }
  };

  const handleFileChange = (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (!file) {
      return;
    }
    setStatusError(null);

    if (!ALLOWED_MIME.has(file.type)) {
      setStatusError(
        'Unsupported file type. Please upload a JPEG, PNG, or WebP UAV frame.'
      );
      return;
    }
    if (file.size > MAX_CLIENT_UPLOAD_BYTES) {
      setStatusError('File exceeds the 5 MB maximum upload limit.');
      return;
    }

    const reader = new FileReader();
    reader.onload = () => {
      const dataUrl = String(reader.result ?? '');
      setCustomImageDataUrl(dataUrl);
      setCustomImageMime(file.type);
      setCustomImageName(file.name);
      setTemporalPhase('post');
      void runAnalysisPipeline({
        base64: dataUrl,
        mimeType: file.type,
        filename: file.name,
      });
    };
    reader.readAsDataURL(file);
  };

  const handleToggleDispatch = (orderId: string) => {
    const current = activeReport;
    const updatedOrders = current.dispatchOrders.map((order) =>
      order.id === orderId
        ? { ...order, dispatched: !order.dispatched }
        : order
    );
    const changed = updatedOrders.find((o) => o.id === orderId);
    setServerReport({
      ...current,
      dispatchOrders: updatedOrders,
    });
    if (changed) {
      setDispatchAnnouncement(
        `${changed.unitName} ${
          changed.dispatched ? 'dispatched' : 'recalled'
        }.`
      );
    }
  };

  const handleFocusZone = (zone: PriorityZone) => {
    const match = georeferencedDetections.find((d) => d.label === zone.title);
    if (match) {
      setSelectedDetectionId(match.id);
    }
    document.getElementById('assessment')?.scrollIntoView({ behavior: 'smooth' });
  };

  return (
    <div className="min-h-screen flex flex-col bg-slate-50 text-slate-900">
      <a
        href="#assessment"
        className="sr-only focus:not-sr-only focus:fixed focus:top-2 focus:left-2 focus:z-50 focus:bg-slate-900 focus:text-white focus:px-4 focus:py-2 focus:rounded"
      >
        Skip to assessment workspace
      </a>

      {/* Strict 3-Zone Top Bar Contract */}
      <header className="bg-white border-b border-slate-200 sticky top-0 z-30">
        <div className="max-w-[1440px] mx-auto px-6 py-3.5 flex items-center justify-between gap-8">
          <a
            href="#assessment"
            className="text-base font-bold tracking-tight text-slate-900 whitespace-nowrap shrink-0"
          >
            ISRO DMSP Drishti
          </a>

          <nav
            aria-label="Primary sections"
            className="hidden md:flex items-center gap-6 text-sm font-medium text-slate-600"
          >
            <a
              href="#assessment"
              className="hover:text-slate-900 hover:underline underline-offset-4 whitespace-nowrap shrink-0"
            >
              Assessment
            </a>
            <a
              href="#georeferencing"
              className="hover:text-slate-900 hover:underline underline-offset-4 whitespace-nowrap shrink-0"
            >
              Georeferencing
            </a>
            <a
              href="#agents"
              className="hover:text-slate-900 hover:underline underline-offset-4 whitespace-nowrap shrink-0"
            >
              Agentic Plan
            </a>
            <a
              href="#export"
              className="hover:text-slate-900 hover:underline underline-offset-4 whitespace-nowrap shrink-0"
            >
              Export
            </a>
          </nav>

          <div className="shrink-0">
            <button
              type="button"
              onClick={() => void runAnalysisPipeline()}
              disabled={isAnalyzing}
              className="px-4 py-2 text-xs font-medium rounded-lg bg-blue-700 text-white hover:bg-blue-800 disabled:opacity-60 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              {isAnalyzing ? 'Analyzing Telemetry...' : 'Run Agentic Analysis'}
            </button>
          </div>
        </div>
      </header>

      <main className="flex-1 max-w-[1440px] w-full mx-auto px-6 py-6 space-y-6">
        {/* Scenario & Multi-Source EO Control Bar */}
        <section
          aria-label="Mission scenario and Earth Observation controls"
          className="bg-white border border-slate-200 rounded-lg p-5 space-y-4"
        >
          <div className="flex flex-wrap items-start justify-between gap-4">
            <div className="max-w-2xl">
              <h1 className="text-2xl font-bold tracking-tight text-slate-900 text-balance">
                {scenario.name} · {scenario.region}
              </h1>
              <p className="text-sm text-slate-600 mt-1">{scenario.summary}</p>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <input
                ref={fileInputRef}
                type="file"
                accept="image/jpeg,image/png,image/webp"
                onChange={handleFileChange}
                className="sr-only"
                id="custom-uav-upload"
              />
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                className="inline-flex items-center gap-2 px-3.5 py-2 text-xs font-medium rounded border border-slate-300 bg-white text-slate-800 hover:bg-slate-50 whitespace-nowrap shrink-0 cursor-pointer"
              >
                <Upload className="w-3.5 h-3.5" aria-hidden="true" />
                Upload UAV Frame
              </button>
            </div>
          </div>

          {statusError && (
            <div
              role="alert"
              className="p-3 rounded border border-red-200 bg-red-50 text-xs text-red-800"
            >
              {statusError}
            </div>
          )}

          {/* Scenario Switcher + EO Sensor & Temporal Phase Controls */}
          <div className="flex flex-wrap items-center justify-between gap-4 pt-3 border-t border-slate-200">
            <div
              role="group"
              aria-label="Disaster scenarios"
              className="flex flex-wrap items-center gap-1 p-1 bg-slate-100 rounded-lg"
            >
              {DISASTER_SCENARIOS.map((item) => (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => handleSelectScenario(item.id)}
                  aria-pressed={item.id === scenarioId}
                  className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                    item.id === scenarioId
                      ? 'bg-white text-slate-900 shadow-sm'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {item.name}
                </button>
              ))}
            </div>

            <div className="flex flex-wrap items-center gap-3">
              <div
                role="group"
                aria-label="Earth Observation sensor mode"
                className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg"
              >
                {(
                  [
                    { id: 'optical', label: 'Optical' },
                    { id: 'sar', label: 'SAR (All-Weather)' },
                    { id: 'hyperspectral', label: 'Hyperspectral' },
                  ] as const
                ).map((mode) => (
                  <button
                    key={mode.id}
                    type="button"
                    onClick={() => setSensorMode(mode.id)}
                    aria-pressed={sensorMode === mode.id}
                    className={`px-2.5 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                      sensorMode === mode.id
                        ? 'bg-white text-slate-900 shadow-sm'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    {mode.label}
                  </button>
                ))}
              </div>

              <div
                role="group"
                aria-label="Temporal comparison phase"
                className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg"
              >
                {(
                  [
                    { id: 'pre', label: 'Pre-Event' },
                    { id: 'post', label: 'Post-Event' },
                    { id: 'change', label: 'Change Delta' },
                  ] as const
                ).map((phase) => (
                  <button
                    key={phase.id}
                    type="button"
                    onClick={() => setTemporalPhase(phase.id)}
                    aria-pressed={temporalPhase === phase.id}
                    className={`px-2.5 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                      temporalPhase === phase.id
                        ? 'bg-white text-slate-900 shadow-sm'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    {phase.label}
                  </button>
                ))}
              </div>
            </div>
          </div>

          {/* Multi-Source EO & Population Telemetry Strip */}
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-4 pt-3 border-t border-slate-200 text-xs">
            <div>
              <span className="text-slate-500 block">EO Satellite Fusion</span>
              <span className="font-mono font-medium text-slate-900">
                {scenario.eoMetrics.satelliteMission}
              </span>
            </div>
            <div>
              <span className="text-slate-500 block">Cloud Cover / SAR Pass</span>
              <span className="font-mono tabular-nums font-medium text-slate-900">
                {scenario.eoMetrics.cloudCoverPct}% · {scenario.eoMetrics.sarPassId}
              </span>
            </div>
            <div>
              <span className="text-slate-500 block">SAR Backscatter Delta</span>
              <span className="font-mono tabular-nums font-medium text-slate-900">
                {scenario.eoMetrics.sarBackscatterDeltaDb > 0 ? '+' : ''}
                {scenario.eoMetrics.sarBackscatterDeltaDb.toFixed(1)} dB
              </span>
            </div>
            <div>
              <span className="text-slate-500 block">
                {scenario.eoMetrics.hyperspectralIndexLabel}
              </span>
              <span className="font-mono tabular-nums font-medium text-slate-900">
                {scenario.eoMetrics.hyperspectralDelta}
              </span>
            </div>
            <div>
              <span className="text-slate-500 block">Impacted Extent</span>
              <span className="font-mono tabular-nums font-medium text-slate-900">
                {scenario.eoMetrics.affectedAreaSqKm.toFixed(1)} sq km ·{' '}
                {scenario.eoMetrics.damagedStructures} structures
              </span>
            </div>
            <div>
              <span className="text-slate-500 block">Exposed Population</span>
              <span className="font-mono tabular-nums font-medium text-slate-900">
                {scenario.eoMetrics.exposedPopulation.toLocaleString()} civilians
              </span>
            </div>
          </div>
        </section>

        {/* 01. Synchronized Dual Viewport: UAV Edge-AI Feed + Interactive GIS Map */}
        <section
          id="assessment"
          aria-label="Synchronized UAV edge inference and GIS tactical map"
          className="grid grid-cols-1 xl:grid-cols-2 gap-6 items-stretch"
        >
          <UavInferenceViewport
            imageUrl={customImageDataUrl ?? scenario.imageUrl}
            imageAlt={`Aerial UAV survey view of ${scenario.name} in ${scenario.region}`}
            customImageName={customImageName}
            detections={georeferencedDetections}
            selectedDetectionId={selectedDetectionId}
            onSelectDetection={setSelectedDetectionId}
            sensorMode={sensorMode}
            temporalPhase={temporalPhase}
            edgeHardware={scenario.edgeHardware}
          />

          <GisTacticalMap
            telemetry={telemetry}
            intrinsics={scenario.intrinsics}
            detections={georeferencedDetections}
            facilities={scenario.facilities}
            roads={scenario.roads}
            affectedPolygon={scenario.affectedPolygon}
            recommendedRouteCoords={activeReport.recommendedRouteCoords}
            selectedDetectionId={selectedDetectionId}
            onSelectDetection={setSelectedDetectionId}
            sensorMode={sensorMode}
            temporalPhase={temporalPhase}
          />
        </section>

        {/* 02. Georeferencing & Accuracy Evaluation */}
        <GeoreferencingPanel
          telemetry={telemetry}
          defaultTelemetry={scenario.telemetry}
          intrinsics={scenario.intrinsics}
          accuracy={accuracy}
          onChangeTelemetry={(next) => {
            setTelemetry(next);
            setServerReport(null);
          }}
          onResetCalibration={() => {
            setTelemetry(scenario.telemetry);
            setServerReport(null);
          }}
        />

        {/* 03. Coordinated Multi-Agent Triage & Interactive Dispatch */}
        <AgenticWorkflowPanel
          report={activeReport}
          isAnalyzing={isAnalyzing}
          onToggleDispatch={handleToggleDispatch}
          onFocusZone={handleFocusZone}
          dispatchAnnouncement={dispatchAnnouncement}
        />

        {/* 04. Georeferenced Detections & Export */}
        <DetectionsExportSection
          scenarioId={scenario.id}
          scenarioName={scenario.name}
          disasterType={scenario.disasterType}
          detections={georeferencedDetections}
          selectedDetectionId={selectedDetectionId}
          onSelectDetection={setSelectedDetectionId}
        />
      </main>

      <footer className="border-t border-slate-200 bg-white mt-8">
        <div className="max-w-[1440px] mx-auto px-6 py-4 flex flex-wrap items-center justify-between gap-4 text-xs text-slate-500">
          <span>
            ISRO DMSP Drishti Recon · Multi-Source EO, UAV Photogrammetry &amp;
            Agentic Response Console
          </span>
          <span>
            Keyboard navigation: Tab to focus targets, Enter or Space to select,
            Escape to clear selection
          </span>
        </div>
      </footer>
    </div>
  );
}
