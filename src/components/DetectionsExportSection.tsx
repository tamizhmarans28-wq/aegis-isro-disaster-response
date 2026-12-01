import { useMemo, useState } from 'react';
import { Download, Search } from 'lucide-react';
import {
  exportDetectionsToCSV,
  exportDetectionsToGeoJSON,
} from '../lib/exporters';
import type { DetectionClass, GeoreferencedDetection } from '../lib/types';

interface DetectionsExportSectionProps {
  scenarioId: string;
  scenarioName: string;
  disasterType: string;
  detections: GeoreferencedDetection[];
  selectedDetectionId: string | null;
  onSelectDetection: (id: string | null) => void;
}

const FILTER_OPTIONS: Array<{ value: 'all' | DetectionClass; label: string }> = [
  { value: 'all', label: 'All Classes' },
  { value: 'person', label: 'People' },
  { value: 'building_damaged', label: 'Damaged Bldgs' },
  { value: 'road_blocked', label: 'Blocked Roads' },
  { value: 'vehicle', label: 'Vehicles' },
  { value: 'road_passable', label: 'Clear Roads' },
];

function triggerDownload(filename: string, content: string, mimeType: string) {
  const blob = new Blob([content], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}

export function DetectionsExportSection({
  scenarioId,
  scenarioName,
  disasterType,
  detections,
  selectedDetectionId,
  onSelectDetection,
}: DetectionsExportSectionProps) {
  const [classFilter, setClassFilter] = useState<'all' | DetectionClass>('all');
  const [query, setQuery] = useState('');

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return detections.filter((det) => {
      const matchesClass =
        classFilter === 'all' || det.objectClass === classFilter;
      const matchesQuery =
        !q ||
        det.label.toLowerCase().includes(q) ||
        det.objectClass.toLowerCase().includes(q);
      return matchesClass && matchesQuery;
    });
  }, [detections, classFilter, query]);

  const handleExportGeoJson = () => {
    const json = exportDetectionsToGeoJSON(detections, {
      id: scenarioId,
      name: scenarioName,
      disasterType,
    });
    triggerDownload(
      `isro_dmsp_${scenarioId}_detections.geojson`,
      json,
      'application/geo+json;charset=utf-8'
    );
  };

  const handleExportCsv = () => {
    const csv = exportDetectionsToCSV(detections, scenarioId);
    triggerDownload(
      `isro_dmsp_${scenarioId}_detections.csv`,
      csv,
      'text/csv;charset=utf-8'
    );
  };

  return (
    <section
      id="export"
      aria-labelledby="export-heading"
      className="bg-white border border-slate-200 rounded-lg p-6"
    >
      <div className="flex flex-wrap items-start justify-between gap-4 pb-5 border-b border-slate-200">
        <div>
          <h2 id="export-heading" className="text-lg font-semibold text-slate-900">
            04. Georeferenced Detections &amp; GIS Export
          </h2>
          <p className="text-sm text-slate-600 mt-1">
            Inspect projected target coordinates and export mission detections as
            RFC 7946 GeoJSON or RFC 4180 CSV.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={handleExportGeoJson}
            className="inline-flex items-center gap-2 px-4 py-2 text-xs font-medium rounded border border-slate-300 bg-white text-slate-900 hover:bg-slate-50 whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Download className="w-3.5 h-3.5" aria-hidden="true" />
            Export GeoJSON
          </button>
          <button
            type="button"
            onClick={handleExportCsv}
            className="inline-flex items-center gap-2 px-4 py-2 text-xs font-medium rounded bg-slate-900 text-white hover:bg-slate-800 whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Download className="w-3.5 h-3.5" aria-hidden="true" />
            Export CSV
          </button>
        </div>
      </div>

      {/* Filter Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-3 py-4">
        <div
          role="group"
          aria-label="Filter detections by object class"
          className="flex flex-wrap items-center gap-1 p-1 bg-slate-100 rounded-lg"
        >
          {FILTER_OPTIONS.map((opt) => (
            <button
              key={opt.value}
              type="button"
              onClick={() => setClassFilter(opt.value)}
              aria-pressed={classFilter === opt.value}
              className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                classFilter === opt.value
                  ? 'bg-white text-slate-900 shadow-sm'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              {opt.label}
            </button>
          ))}
        </div>

        <div className="relative w-full sm:w-64">
          <label htmlFor="detection-search" className="sr-only">
            Search georeferenced detections
          </label>
          <Search
            className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
            aria-hidden="true"
          />
          <input
            id="detection-search"
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Filter by target label..."
            className="w-full pl-8 pr-3 py-1.5 text-xs border border-slate-300 rounded-md bg-white text-slate-900 placeholder:text-slate-400"
          />
        </div>
      </div>

      {/* Accessible Data Grid */}
      <div className="overflow-x-auto border border-slate-200 rounded-lg">
        <table className="w-full text-left border-collapse text-xs">
          <thead>
            <tr className="bg-slate-50 border-b border-slate-200 text-slate-600">
              <th scope="col" className="py-2.5 px-3 font-medium">
                Target Label
              </th>
              <th scope="col" className="py-2.5 px-3 font-medium">
                Class
              </th>
              <th scope="col" className="py-2.5 px-3 font-medium">
                Severity
              </th>
              <th scope="col" className="py-2.5 px-3 text-right font-medium">
                Confidence
              </th>
              <th scope="col" className="py-2.5 px-3 font-medium">
                Coordinates (WGS84)
              </th>
              <th scope="col" className="py-2.5 px-3 text-right font-medium">
                GSD
              </th>
              <th scope="col" className="py-2.5 px-3 font-medium">
                Timestamp (UTC)
              </th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {filtered.length === 0 ? (
              <tr>
                <td colSpan={7} className="py-6 text-center text-slate-500">
                  No detections match the active filter.
                </td>
              </tr>
            ) : (
              filtered.map((det) => {
                const isSelected = det.id === selectedDetectionId;
                return (
                  <tr
                    key={det.id}
                    onClick={() =>
                      onSelectDetection(isSelected ? null : det.id)
                    }
                    className={`cursor-pointer transition-colors ${
                      isSelected ? 'bg-blue-50' : 'hover:bg-slate-50'
                    }`}
                  >
                    <td className="py-2.5 px-3 font-medium text-slate-900">
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          onSelectDetection(isSelected ? null : det.id);
                        }}
                        className="text-left hover:underline cursor-pointer"
                      >
                        {det.label}
                      </button>
                    </td>
                    <td className="py-2.5 px-3 font-mono text-slate-700">
                      {det.objectClass}
                    </td>
                    <td
                      className={`py-2.5 px-3 font-mono font-semibold uppercase ${
                        det.severity === 'critical'
                          ? 'text-red-700'
                          : det.severity === 'high'
                          ? 'text-orange-700'
                          : det.severity === 'moderate'
                          ? 'text-amber-700'
                          : 'text-emerald-700'
                      }`}
                    >
                      {det.severity}
                    </td>
                    <td className="py-2.5 px-3 text-right font-mono tabular-nums text-slate-800">
                      {(det.confidence * 100).toFixed(1)}%
                    </td>
                    <td className="py-2.5 px-3 font-mono tabular-nums text-slate-800">
                      {det.geo.lat.toFixed(6)}°N, {det.geo.lon.toFixed(6)}°E
                    </td>
                    <td className="py-2.5 px-3 text-right font-mono tabular-nums text-slate-600">
                      {det.geo.gsdCmPerPx.toFixed(1)} cm/px
                    </td>
                    <td className="py-2.5 px-3 font-mono tabular-nums text-slate-600">
                      {det.timestampIso}
                    </td>
                  </tr>
                );
              })
            )}
          </tbody>
        </table>
      </div>
    </section>
  );
}
