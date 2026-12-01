import type {
  DetectionClass,
  EdgeHardwareTelemetry,
  EoSensorMode,
  GeoreferencedDetection,
  TemporalPhase,
} from '../lib/types';

interface UavInferenceViewportProps {
  imageUrl: string;
  imageAlt: string;
  customImageName: string | null;
  detections: GeoreferencedDetection[];
  selectedDetectionId: string | null;
  onSelectDetection: (id: string | null) => void;
  sensorMode: EoSensorMode;
  temporalPhase: TemporalPhase;
  edgeHardware: EdgeHardwareTelemetry;
}

const CLASS_STYLE: Record<
  DetectionClass,
  { border: string; bg: string; tagBg: string; shortLabel: string }
> = {
  person: {
    border: 'border-rose-500',
    bg: 'bg-rose-500/15',
    tagBg: 'bg-rose-700 text-white',
    shortLabel: 'Person',
  },
  vehicle: {
    border: 'border-amber-500',
    bg: 'bg-amber-500/15',
    tagBg: 'bg-amber-700 text-white',
    shortLabel: 'Vehicle',
  },
  building_damaged: {
    border: 'border-orange-500',
    bg: 'bg-orange-500/15',
    tagBg: 'bg-orange-700 text-white',
    shortLabel: 'Damaged Bldg',
  },
  building_intact: {
    border: 'border-emerald-500',
    bg: 'bg-emerald-500/10',
    tagBg: 'bg-emerald-700 text-white',
    shortLabel: 'Intact Bldg',
  },
  road_blocked: {
    border: 'border-red-600',
    bg: 'bg-red-600/20',
    tagBg: 'bg-red-700 text-white',
    shortLabel: 'Blocked Road',
  },
  road_passable: {
    border: 'border-cyan-500',
    bg: 'bg-cyan-500/15',
    tagBg: 'bg-cyan-700 text-white',
    shortLabel: 'Passable Road',
  },
  hazard_zone: {
    border: 'border-fuchsia-500',
    bg: 'bg-fuchsia-500/15',
    tagBg: 'bg-fuchsia-700 text-white',
    shortLabel: 'Hazard',
  },
};

function getImageFilterClass(sensorMode: EoSensorMode, temporalPhase: TemporalPhase): string {
  if (sensorMode === 'sar') {
    return temporalPhase === 'change'
      ? 'grayscale contrast-150 brightness-95'
      : 'grayscale contrast-125 brightness-90';
  }
  if (sensorMode === 'hyperspectral') {
    return temporalPhase === 'change'
      ? 'hue-rotate-180 saturate-200 contrast-125'
      : 'hue-rotate-90 saturate-150 contrast-110';
  }
  if (temporalPhase === 'pre') {
    return 'saturate-75 brightness-105 contrast-95';
  }
  if (temporalPhase === 'change') {
    return 'contrast-115 saturate-125';
  }
  return '';
}

export function UavInferenceViewport({
  imageUrl,
  imageAlt,
  customImageName,
  detections,
  selectedDetectionId,
  onSelectDetection,
  sensorMode,
  temporalPhase,
  edgeHardware,
}: UavInferenceViewportProps) {
  const showBoxes = temporalPhase !== 'pre';

  return (
    <div className="flex flex-col bg-white border border-slate-200 rounded-lg overflow-hidden">
      <div className="flex flex-wrap items-center justify-between gap-2 px-4 py-3 border-b border-slate-200 bg-slate-50/80">
        <div>
          <h2 className="text-sm font-semibold text-slate-900">
            Edge-AI UAV Survey Feed
          </h2>
          <p className="text-xs text-slate-600">
            {customImageName
              ? `Custom Frame: ${customImageName}`
              : 'Synchronized bounding-box inference & pixel anchor projection'}
          </p>
        </div>
        <div className="text-xs font-mono tabular-nums text-slate-600">
          <span>{detections.length} targets</span>
          <span aria-hidden="true"> · </span>
          <span className="uppercase">{sensorMode}</span>
          <span aria-hidden="true"> / </span>
          <span className="uppercase">{temporalPhase}</span>
        </div>
      </div>

      <div className="relative aspect-video w-full bg-slate-900 overflow-hidden select-none">
        <img
          src={imageUrl}
          alt={imageAlt}
          referrerPolicy="no-referrer"
          className={`w-full h-full object-cover transition-[filter] duration-200 ${getImageFilterClass(
            sensorMode,
            temporalPhase
          )}`}
        />

        {/* Subtle SAR/Change spectral overlay when active */}
        {sensorMode === 'sar' && (
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-0 bg-cyan-950/20 mix-blend-multiply"
          />
        )}
        {temporalPhase === 'pre' && (
          <div className="pointer-events-none absolute top-3 left-3 bg-slate-900/85 text-white text-xs font-mono px-2.5 py-1 rounded">
            Baseline Pre-Event Reference (No Active Damage Overlays)
          </div>
        )}
        {temporalPhase === 'change' && (
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-0 bg-gradient-to-tr from-rose-900/20 via-transparent to-cyan-900/20"
          />
        )}

        {/* Interactive Bounding Box Overlays */}
        {showBoxes &&
          detections.map((det) => {
            const style = CLASS_STYLE[det.objectClass];
            const isSelected = det.id === selectedDetectionId;
            return (
              <button
                key={det.id}
                type="button"
                onClick={() =>
                  onSelectDetection(isSelected ? null : det.id)
                }
                aria-pressed={isSelected}
                aria-label={`${det.label}, ${style.shortLabel}, confidence ${Math.round(
                  det.confidence * 100
                )} percent, located at ${det.geo.lat.toFixed(5)} north, ${det.geo.lon.toFixed(
                  5
                )} east`}
                style={{
                  left: `${det.bbox.x * 100}%`,
                  top: `${det.bbox.y * 100}%`,
                  width: `${det.bbox.width * 100}%`,
                  height: `${det.bbox.height * 100}%`,
                }}
                className={`absolute text-left border-2 transition-transform duration-150 cursor-pointer focus-visible:outline-2 focus-visible:outline-white ${
                  style.border
                } ${style.bg} ${
                  isSelected
                    ? 'ring-2 ring-white ring-offset-1 ring-offset-slate-900 z-20 scale-[1.01]'
                    : 'z-10 hover:z-20'
                }`}
              >
                <span
                  className={`inline-block -translate-y-full px-1.5 py-0.5 text-[11px] font-mono font-medium whitespace-nowrap rounded-t ${style.tagBg}`}
                >
                  {style.shortLabel} {Math.round(det.confidence * 100)}%
                </span>
              </button>
            );
          })}
      </div>

      {/* Edge-Optimized Hardware Pipeline Summary */}
      <div className="px-4 py-2.5 border-t border-slate-200 bg-slate-50 text-xs text-slate-600 flex flex-wrap items-center justify-between gap-2">
        <div className="font-mono tabular-nums">
          <span className="font-medium text-slate-800">{edgeHardware.acceleratorModel}</span>
          <span aria-hidden="true"> · </span>
          <span>{edgeHardware.modelArchitecture}</span>
          <span aria-hidden="true"> · </span>
          <span>{edgeHardware.precisionMode}</span>
        </div>
        <div className="font-mono tabular-nums">
          <span>{edgeHardware.inferenceLatencyMs.toFixed(1)} ms/frame</span>
          <span aria-hidden="true"> · </span>
          <span>{edgeHardware.throughputFps} FPS</span>
          <span aria-hidden="true"> · </span>
          <span>{edgeHardware.vramFootprintMb} MB VRAM</span>
        </div>
      </div>
    </div>
  );
}
