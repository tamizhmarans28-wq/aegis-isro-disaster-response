import { useMemo, useState } from 'react';
import type { MouseEvent } from 'react';
import { RotateCcw } from 'lucide-react';
import { computeCameraFootprintPolygon } from '../lib/georeferencing';
import type {
  CameraIntrinsics,
  EoSensorMode,
  GeoreferencedDetection,
  GisFacility,
  RoadSegment,
  TemporalPhase,
  UavTelemetry,
} from '../lib/types';

interface GisTacticalMapProps {
  telemetry: UavTelemetry;
  intrinsics: CameraIntrinsics;
  detections: GeoreferencedDetection[];
  facilities: GisFacility[];
  roads: RoadSegment[];
  affectedPolygon: Array<{ lat: number; lon: number }>;
  recommendedRouteCoords: Array<{ lat: number; lon: number }>;
  selectedDetectionId: string | null;
  onSelectDetection: (id: string | null) => void;
  sensorMode: EoSensorMode;
  temporalPhase: TemporalPhase;
}

const VIEWBOX_W = 680;
const VIEWBOX_H = 420;
const PADDING = 42;

export function GisTacticalMap({
  telemetry,
  intrinsics,
  detections,
  facilities,
  roads,
  affectedPolygon,
  recommendedRouteCoords,
  selectedDetectionId,
  onSelectDetection,
  sensorMode,
  temporalPhase,
}: GisTacticalMapProps) {
  const [zoom, setZoom] = useState(1);
  const [showFrustum, setShowFrustum] = useState(true);
  const [showEoSwath, setShowEoSwath] = useState(true);
  const [showRescueRoute, setShowRescueRoute] = useState(true);
  const [hoverCoord, setHoverCoord] = useState<{ lat: number; lon: number } | null>(
    null
  );

  const footprint = useMemo(
    () => computeCameraFootprintPolygon(telemetry, intrinsics),
    [telemetry, intrinsics]
  );

  // Compute deterministic bounding box across UAV, detections, roads, and facilities
  const bounds = useMemo(() => {
    const lats: number[] = [telemetry.lat];
    const lons: number[] = [telemetry.lon];

    detections.forEach((d) => {
      lats.push(d.geo.lat);
      lons.push(d.geo.lon);
    });
    facilities.forEach((f) => {
      lats.push(f.lat);
      lons.push(f.lon);
    });
    roads.forEach((r) =>
      r.points.forEach((pt) => {
        lats.push(pt.lat);
        lons.push(pt.lon);
      })
    );
    affectedPolygon.forEach((pt) => {
      lats.push(pt.lat);
      lons.push(pt.lon);
    });

    const minLat = Math.min(...lats);
    const maxLat = Math.max(...lats);
    const minLon = Math.min(...lons);
    const maxLon = Math.max(...lons);

    const spanLat = Math.max(0.002, maxLat - minLat);
    const spanLon = Math.max(0.002, maxLon - minLon);
    const padLat = spanLat * 0.16;
    const padLon = spanLon * 0.16;

    const baseMinLat = minLat - padLat;
    const baseMaxLat = maxLat + padLat;
    const baseMinLon = minLon - padLon;
    const baseMaxLon = maxLon + padLon;

    const centerLat = (baseMinLat + baseMaxLat) / 2;
    const centerLon = (baseMinLon + baseMaxLon) / 2;
    const halfLat = (baseMaxLat - baseMinLat) / (2 * zoom);
    const halfLon = (baseMaxLon - baseMinLon) / (2 * zoom);

    return {
      minLat: centerLat - halfLat,
      maxLat: centerLat + halfLat,
      minLon: centerLon - halfLon,
      maxLon: centerLon + halfLon,
    };
  }, [telemetry, detections, facilities, roads, affectedPolygon, zoom]);

  const projectPoint = (lat: number, lon: number) => {
    const x =
      PADDING +
      ((lon - bounds.minLon) / Math.max(1e-7, bounds.maxLon - bounds.minLon)) *
        (VIEWBOX_W - PADDING * 2);
    const y =
      VIEWBOX_H -
      PADDING -
      ((lat - bounds.minLat) / Math.max(1e-7, bounds.maxLat - bounds.minLat)) *
        (VIEWBOX_H - PADDING * 2);
    return { x, y };
  };

  const handleMouseMove = (event: MouseEvent<SVGSVGElement>) => {
    const rect = event.currentTarget.getBoundingClientRect();
    const svgX = ((event.clientX - rect.left) / rect.width) * VIEWBOX_W;
    const svgY = ((event.clientY - rect.top) / rect.height) * VIEWBOX_H;

    const lon =
      bounds.minLon +
      ((svgX - PADDING) / (VIEWBOX_W - PADDING * 2)) *
        (bounds.maxLon - bounds.minLon);
    const lat =
      bounds.minLat +
      ((VIEWBOX_H - PADDING - svgY) / (VIEWBOX_H - PADDING * 2)) *
        (bounds.maxLat - bounds.minLat);

    setHoverCoord({ lat, lon });
  };

  const uavPt = projectPoint(telemetry.lat, telemetry.lon);

  const toPolygonPoints = (pts: Array<{ lat: number; lon: number }>) =>
    pts
      .map((p) => {
        const projected = projectPoint(p.lat, p.lon);
        return `${projected.x.toFixed(1)},${projected.y.toFixed(1)}`;
      })
      .join(' ');

  const eoSwathFill =
    sensorMode === 'sar'
      ? 'fill-cyan-600/15 stroke-cyan-700'
      : sensorMode === 'hyperspectral'
      ? 'fill-amber-500/20 stroke-amber-700'
      : 'fill-rose-500/15 stroke-rose-700';

  return (
    <div className="flex flex-col bg-white border border-slate-200 rounded-lg overflow-hidden">
      <div className="flex flex-wrap items-center justify-between gap-2 px-4 py-3 border-b border-slate-200 bg-slate-50/80">
        <div>
          <h2 className="text-sm font-semibold text-slate-900">
            Interactive GIS &amp; EO Tactical Map
          </h2>
          <p className="text-xs text-slate-600">
            Georeferenced ray-cast targets, road passability, and rescue corridor
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          <button
            type="button"
            onClick={() => setShowEoSwath((v) => !v)}
            aria-pressed={showEoSwath}
            className={`px-2.5 py-1 text-xs font-medium rounded border transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              showEoSwath
                ? 'bg-slate-900 text-white border-slate-900'
                : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-100'
            }`}
          >
            EO Swath
          </button>
          <button
            type="button"
            onClick={() => setShowFrustum((v) => !v)}
            aria-pressed={showFrustum}
            className={`px-2.5 py-1 text-xs font-medium rounded border transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              showFrustum
                ? 'bg-slate-900 text-white border-slate-900'
                : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-100'
            }`}
          >
            UAV Footprint
          </button>
          <button
            type="button"
            onClick={() => setShowRescueRoute((v) => !v)}
            aria-pressed={showRescueRoute}
            className={`px-2.5 py-1 text-xs font-medium rounded border transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              showRescueRoute
                ? 'bg-blue-700 text-white border-blue-700'
                : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-100'
            }`}
          >
            Rescue Route
          </button>
          <button
            type="button"
            onClick={() => setZoom((z) => (z >= 1.8 ? 1 : Number((z + 0.4).toFixed(1))))}
            aria-label="Cycle map zoom level"
            className="px-2.5 py-1 text-xs font-mono font-medium rounded border border-slate-300 bg-white text-slate-700 hover:bg-slate-100 whitespace-nowrap shrink-0 cursor-pointer"
          >
            {zoom.toFixed(1)}x
          </button>
          <button
            type="button"
            onClick={() => {
              setZoom(1);
              onSelectDetection(null);
            }}
            aria-label="Reset map view and clear selection"
            className="p-1.5 rounded border border-slate-300 bg-white text-slate-700 hover:bg-slate-100 cursor-pointer"
          >
            <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
          </button>
        </div>
      </div>

      <div className="relative bg-slate-50">
        <svg
          viewBox={`0 0 ${VIEWBOX_W} ${VIEWBOX_H}`}
          role="img"
          aria-label="Interactive tactical GIS map showing UAV camera footprint, georeferenced detections, road passability, critical facilities, and accessible response route"
          onMouseMove={handleMouseMove}
          onMouseLeave={() => setHoverCoord(null)}
          className="w-full h-auto block cursor-crosshair"
        >
          {/* Coordinate Grid */}
          <defs>
            <pattern
              id="gis-grid"
              width="40"
              height="40"
              patternUnits="userSpaceOnUse"
            >
              <path
                d="M 40 0 L 0 0 0 40"
                fill="none"
                stroke="#e2e8f0"
                strokeWidth="1"
              />
            </pattern>
          </defs>
          <rect width={VIEWBOX_W} height={VIEWBOX_H} fill="url(#gis-grid)" />

          {/* EO Satellite Impact Polygon */}
          {showEoSwath && temporalPhase !== 'pre' && affectedPolygon.length >= 3 && (
            <polygon
              points={toPolygonPoints(affectedPolygon)}
              className={`${eoSwathFill} stroke-[1.5]`}
              strokeDasharray="6 4"
            />
          )}

          {/* UAV Camera Ground Footprint */}
          {showFrustum && footprint.length >= 3 && (
            <polygon
              points={toPolygonPoints(footprint)}
              className="fill-blue-600/10 stroke-blue-700 stroke-[1.5]"
              strokeDasharray="4 3"
            />
          )}

          {/* Road Network */}
          {roads.map((road) => {
            const ptsStr = toPolygonPoints(road.points);
            const isBlocked = road.status === 'blocked';
            return (
              <g key={road.id}>
                <polyline
                  points={ptsStr}
                  fill="none"
                  stroke={isBlocked ? '#dc2626' : '#059669'}
                  strokeWidth={isBlocked ? 3.5 : 3}
                  strokeDasharray={isBlocked ? '7 5' : undefined}
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />
                {road.points.length >= 2 && (
                  <text
                    x={projectPoint(road.points[1].lat, road.points[1].lon).x + 6}
                    y={projectPoint(road.points[1].lat, road.points[1].lon).y - 6}
                    className="fill-slate-700 text-[10px] font-mono font-medium"
                  >
                    {road.name} ({isBlocked ? 'BLOCKED' : 'CLEAR'})
                  </text>
                )}
              </g>
            );
          })}

          {/* Agent Recommended Accessible Rescue Route */}
          {showRescueRoute && recommendedRouteCoords.length >= 2 && (
            <polyline
              points={toPolygonPoints(recommendedRouteCoords)}
              fill="none"
              stroke="#1d4ed8"
              strokeWidth={4.5}
              strokeOpacity={0.85}
              strokeDasharray="10 5"
              strokeLinecap="round"
            />
          )}

          {/* Critical Facilities */}
          {facilities.map((fac) => {
            const p = projectPoint(fac.lat, fac.lon);
            const fill =
              fac.kind === 'hospital'
                ? '#0284c7'
                : fac.kind === 'ndrf_depot'
                ? '#d97706'
                : fac.kind === 'helipad'
                ? '#7c3aed'
                : '#0f766e';
            const tag =
              fac.kind === 'hospital'
                ? 'H'
                : fac.kind === 'ndrf_depot'
                ? 'N'
                : fac.kind === 'helipad'
                ? 'P'
                : 'S';
            return (
              <g key={fac.id} transform={`translate(${p.x}, ${p.y})`}>
                <rect
                  x={-9}
                  y={-9}
                  width={18}
                  height={18}
                  rx={3}
                  fill={fill}
                  stroke="#ffffff"
                  strokeWidth={1.5}
                />
                <text
                  textAnchor="middle"
                  dy="3.5"
                  className="fill-white text-[10px] font-mono font-semibold"
                >
                  {tag}
                </text>
                <text
                  x={13}
                  y={4}
                  className="fill-slate-800 text-[10px] font-sans font-medium"
                >
                  {fac.name}
                </text>
              </g>
            );
          })}

          {/* UAV Position & Heading Vector */}
          <g transform={`translate(${uavPt.x}, ${uavPt.y})`}>
            <circle
              r={8}
              fill="#0f172a"
              stroke="#ffffff"
              strokeWidth={2}
            />
            <line
              x1={0}
              y1={0}
              x2={Math.sin((telemetry.yawDeg * Math.PI) / 180) * 22}
              y2={-Math.cos((telemetry.yawDeg * Math.PI) / 180) * 22}
              stroke="#1d4ed8"
              strokeWidth={2.5}
              strokeLinecap="round"
            />
            <text
              x={12}
              y={-8}
              className="fill-slate-900 text-[10px] font-mono font-semibold"
            >
              UAV ({telemetry.altMeters}m MSL)
            </text>
          </g>

          {/* Georeferenced Detection Pins */}
          {detections.map((det) => {
            const pt = projectPoint(det.geo.lat, det.geo.lon);
            const isSelected = det.id === selectedDetectionId;
            const color =
              det.objectClass === 'person'
                ? '#e11d48'
                : det.objectClass === 'road_blocked'
                ? '#dc2626'
                : det.objectClass === 'building_damaged'
                ? '#ea580c'
                : det.objectClass === 'vehicle'
                ? '#d97706'
                : det.objectClass === 'road_passable'
                ? '#0891b2'
                : '#059669';

            return (
              <g
                key={det.id}
                transform={`translate(${pt.x}, ${pt.y})`}
                role="button"
                tabIndex={0}
                aria-label={`Select ${det.label} at ${det.geo.lat.toFixed(
                  5
                )} north, ${det.geo.lon.toFixed(5)} east`}
                onClick={() => onSelectDetection(isSelected ? null : det.id)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' || e.key === ' ') {
                    e.preventDefault();
                    onSelectDetection(isSelected ? null : det.id);
                  }
                }}
                className="cursor-pointer focus:outline-none"
              >
                {isSelected && (
                  <circle
                    r={14}
                    fill="none"
                    stroke="#1d4ed8"
                    strokeWidth={2.5}
                  />
                )}
                <circle
                  r={isSelected ? 7.5 : 6}
                  fill={color}
                  stroke="#ffffff"
                  strokeWidth={1.75}
                />
                {isSelected && (
                  <g transform="translate(11, -12)">
                    <rect
                      x={0}
                      y={-12}
                      width={190}
                      height={34}
                      rx={4}
                      fill="#0f172a"
                      fillOpacity={0.92}
                    />
                    <text
                      x={7}
                      y={1}
                      className="fill-white text-[10px] font-sans font-medium"
                    >
                      {det.label.slice(0, 28)}
                    </text>
                    <text
                      x={7}
                      y={14}
                      className="fill-cyan-300 text-[9px] font-mono"
                    >
                      {det.geo.lat.toFixed(5)}°N, {det.geo.lon.toFixed(5)}°E
                    </text>
                  </g>
                )}
              </g>
            );
          })}
        </svg>

        {/* Live Cursor Coordinate Readout */}
        <div className="absolute bottom-2.5 left-2.5 bg-white/95 border border-slate-200 px-2.5 py-1 rounded text-[11px] font-mono tabular-nums text-slate-700">
          {hoverCoord
            ? `Cursor: ${hoverCoord.lat.toFixed(5)}°N, ${hoverCoord.lon.toFixed(5)}°E`
            : `Center: ${telemetry.lat.toFixed(5)}°N, ${telemetry.lon.toFixed(5)}°E`}
        </div>
      </div>

      {/* Compact Non-Hue Legend */}
      <div className="px-4 py-2.5 border-t border-slate-200 bg-slate-50 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-slate-700">
        <span>
          <strong className="font-mono text-emerald-700">━━</strong> Passable Road
        </span>
        <span>
          <strong className="font-mono text-red-700">╌╌</strong> Blocked Road
        </span>
        <span>
          <strong className="font-mono text-blue-700">┄┄</strong> Rescue Route
        </span>
        <span>
          <strong className="font-mono text-sky-700">[H]</strong> Hospital
        </span>
        <span>
          <strong className="font-mono text-amber-700">[N]</strong> NDRF Depot
        </span>
        <span>
          <strong className="font-mono text-teal-700">[S]</strong> Shelter
        </span>
      </div>
    </div>
  );
}
