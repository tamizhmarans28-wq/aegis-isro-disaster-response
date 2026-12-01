import { RotateCcw } from 'lucide-react';
import type {
  AccuracyEvaluation,
  CameraIntrinsics,
  UavTelemetry,
} from '../lib/types';

interface GeoreferencingPanelProps {
  telemetry: UavTelemetry;
  defaultTelemetry: UavTelemetry;
  intrinsics: CameraIntrinsics;
  accuracy: AccuracyEvaluation;
  onChangeTelemetry: (next: UavTelemetry) => void;
  onResetCalibration: () => void;
}

export function GeoreferencingPanel({
  telemetry,
  defaultTelemetry,
  intrinsics,
  accuracy,
  onChangeTelemetry,
  onResetCalibration,
}: GeoreferencingPanelProps) {
  const isModified =
    Math.abs(telemetry.yawDeg - defaultTelemetry.yawDeg) > 0.01 ||
    Math.abs(telemetry.pitchDeg - defaultTelemetry.pitchDeg) > 0.01 ||
    Math.abs(telemetry.rollDeg - defaultTelemetry.rollDeg) > 0.01 ||
    Math.abs(telemetry.altMeters - defaultTelemetry.altMeters) > 0.01;

  return (
    <section
      id="georeferencing"
      aria-labelledby="georef-heading"
      className="bg-white border border-slate-200 rounded-lg p-6"
    >
      <div className="flex flex-wrap items-start justify-between gap-4 pb-5 border-b border-slate-200">
        <div>
          <h2 id="georef-heading" className="text-lg font-semibold text-slate-900">
            02. Pixel-to-Ground Georeferencing &amp; Accuracy Evaluation
          </h2>
          <p className="text-sm text-slate-600 mt-1">
            Ray-cast projection using Brown-Conrady lens undistortion, UAV GNSS position,
            and gimbal orientation benchmarked against surveyed Ground Control Points.
          </p>
        </div>
        <button
          type="button"
          onClick={onResetCalibration}
          disabled={!isModified}
          className="inline-flex items-center gap-2 px-3.5 py-2 text-xs font-medium rounded border border-slate-300 bg-white text-slate-800 hover:bg-slate-50 disabled:opacity-45 disabled:cursor-not-allowed whitespace-nowrap shrink-0 cursor-pointer"
        >
          <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
          Reset Calibration
        </button>
      </div>

      {/* Benchmark KPI Row */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4 py-5 border-b border-slate-200">
        <div>
          <p className="text-xs font-medium text-slate-500">Mean Positional Error (MPE)</p>
          <p className="text-2xl font-mono font-semibold tabular-nums text-slate-900 mt-1">
            {accuracy.meanPositionalErrorMeters.toFixed(2)}{' '}
            <span className="text-xs font-normal text-slate-500">m</span>
          </p>
          <p
            className={`text-xs font-mono font-medium mt-1 ${
              accuracy.meetsTarget ? 'text-emerald-700' : 'text-red-700'
            }`}
          >
            {accuracy.meetsTarget
              ? `PASS · Target <= ${accuracy.targetThresholdMeters.toFixed(1)} m`
              : `EXCEEDS · Target <= ${accuracy.targetThresholdMeters.toFixed(1)} m`}
          </p>
        </div>

        <div>
          <p className="text-xs font-medium text-slate-500">RMSE / CEP90</p>
          <p className="text-2xl font-mono font-semibold tabular-nums text-slate-900 mt-1">
            {accuracy.rmseMeters.toFixed(2)}{' '}
            <span className="text-xs font-normal text-slate-500">m</span>
          </p>
          <p className="text-xs font-mono tabular-nums text-slate-600 mt-1">
            CEP90: {accuracy.cep90Meters.toFixed(2)} m · Max: {accuracy.maxErrorMeters.toFixed(2)} m
          </p>
        </div>

        <div>
          <p className="text-xs font-medium text-slate-500">UAV GNSS &amp; Altitude AGL</p>
          <p className="text-base font-mono font-semibold tabular-nums text-slate-900 mt-1.5">
            {telemetry.lat.toFixed(4)}°N, {telemetry.lon.toFixed(4)}°E
          </p>
          <p className="text-xs font-mono tabular-nums text-slate-600 mt-1">
            {(telemetry.altMeters - telemetry.groundElevationMeters).toFixed(0)} m AGL ·{' '}
            {telemetry.altMeters.toFixed(0)} m MSL
          </p>
        </div>

        <div>
          <p className="text-xs font-medium text-slate-500">Camera Intrinsics</p>
          <p className="text-base font-mono font-semibold tabular-nums text-slate-900 mt-1.5">
            fx {intrinsics.fx} px · {intrinsics.widthPx}×{intrinsics.heightPx}
          </p>
          <p className="text-xs font-mono tabular-nums text-slate-600 mt-1">
            cx {intrinsics.cx}, cy {intrinsics.cy} · k1 {intrinsics.k1}
          </p>
        </div>
      </div>

      {/* Interactive Calibration Controls + GCP Table */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 pt-5">
        <div className="lg:col-span-5 space-y-4">
          <h3 className="text-sm font-semibold text-slate-900">
            Gimbal &amp; Altitude Sensitivity Controls
          </h3>

          <div>
            <div className="flex justify-between text-xs mb-1">
              <label htmlFor="yaw-slider" className="font-medium text-slate-700">
                Yaw (Heading from North)
              </label>
              <span className="font-mono tabular-nums text-slate-900">
                {telemetry.yawDeg.toFixed(1)}°
              </span>
            </div>
            <input
              id="yaw-slider"
              type="range"
              min={0}
              max={359}
              step={0.5}
              value={telemetry.yawDeg}
              onChange={(e) =>
                onChangeTelemetry({ ...telemetry, yawDeg: Number(e.target.value) })
              }
              className="w-full accent-blue-700 cursor-pointer"
            />
          </div>

          <div>
            <div className="flex justify-between text-xs mb-1">
              <label htmlFor="pitch-slider" className="font-medium text-slate-700">
                Pitch (-90° Nadir to -15° Oblique)
              </label>
              <span className="font-mono tabular-nums text-slate-900">
                {telemetry.pitchDeg.toFixed(1)}°
              </span>
            </div>
            <input
              id="pitch-slider"
              type="range"
              min={-90}
              max={-15}
              step={0.5}
              value={telemetry.pitchDeg}
              onChange={(e) =>
                onChangeTelemetry({ ...telemetry, pitchDeg: Number(e.target.value) })
              }
              className="w-full accent-blue-700 cursor-pointer"
            />
          </div>

          <div>
            <div className="flex justify-between text-xs mb-1">
              <label htmlFor="roll-slider" className="font-medium text-slate-700">
                Roll Compensation
              </label>
              <span className="font-mono tabular-nums text-slate-900">
                {telemetry.rollDeg.toFixed(1)}°
              </span>
            </div>
            <input
              id="roll-slider"
              type="range"
              min={-15}
              max={15}
              step={0.2}
              value={telemetry.rollDeg}
              onChange={(e) =>
                onChangeTelemetry({ ...telemetry, rollDeg: Number(e.target.value) })
              }
              className="w-full accent-blue-700 cursor-pointer"
            />
          </div>

          <div>
            <div className="flex justify-between text-xs mb-1">
              <label htmlFor="alt-slider" className="font-medium text-slate-700">
                UAV Altitude (MSL)
              </label>
              <span className="font-mono tabular-nums text-slate-900">
                {telemetry.altMeters.toFixed(0)} m
              </span>
            </div>
            <input
              id="alt-slider"
              type="range"
              min={Math.round(telemetry.groundElevationMeters + 40)}
              max={Math.round(telemetry.groundElevationMeters + 450)}
              step={2}
              value={telemetry.altMeters}
              onChange={(e) =>
                onChangeTelemetry({ ...telemetry, altMeters: Number(e.target.value) })
              }
              className="w-full accent-blue-700 cursor-pointer"
            />
          </div>
        </div>

        <div className="lg:col-span-7 overflow-x-auto">
          <h3 className="text-sm font-semibold text-slate-900 mb-3">
            Ground Control Point (GCP) Residual Audit
          </h3>
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="border-b border-slate-200 text-slate-500">
                <th scope="col" className="py-2 pr-3 font-medium">
                  Checkpoint
                </th>
                <th scope="col" className="py-2 pr-3 font-medium">
                  Predicted (WGS84)
                </th>
                <th scope="col" className="py-2 pr-3 font-medium">
                  Surveyed Truth
                </th>
                <th scope="col" className="py-2 text-right font-medium">
                  Error (m)
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 font-mono tabular-nums">
              {accuracy.samples.map((sample) => (
                <tr key={sample.id} className="hover:bg-slate-50">
                  <td className="py-2.5 pr-3 font-sans font-medium text-slate-900">
                    {sample.name}
                  </td>
                  <td className="py-2.5 pr-3 text-slate-700">
                    {sample.predictedLat.toFixed(5)}, {sample.predictedLon.toFixed(5)}
                  </td>
                  <td className="py-2.5 pr-3 text-slate-600">
                    {sample.surveyedLat.toFixed(5)}, {sample.surveyedLon.toFixed(5)}
                  </td>
                  <td
                    className={`py-2.5 text-right font-semibold ${
                      sample.errorMeters <= accuracy.targetThresholdMeters
                        ? 'text-emerald-700'
                        : 'text-red-700'
                    }`}
                  >
                    {sample.errorMeters.toFixed(2)} m
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </section>
  );
}
