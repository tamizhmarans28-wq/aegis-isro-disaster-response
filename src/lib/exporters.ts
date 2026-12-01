import type { GeoreferencedDetection } from './types';

function escapeCsvCell(value: string | number): string {
  const raw = String(value);
  // Neutralize spreadsheet formula injection characters (=, +, -, @, tab, CR)
  const neutralized = /^[=+\-@\t\r]/.test(raw) ? `'${raw}` : raw;
  if (/[",\n\r]/.test(neutralized)) {
    return `"${neutralized.replace(/"/g, '""')}"`;
  }
  return neutralized;
}

export function exportDetectionsToGeoJSON(
  detections: GeoreferencedDetection[],
  scenarioMeta: { id: string; name: string; disasterType: string }
): string {
  const collection = {
    type: 'FeatureCollection',
    name: `isro_dmsp_${scenarioMeta.id}_detections`,
    metadata: {
      scenarioId: scenarioMeta.id,
      scenarioName: scenarioMeta.name,
      disasterType: scenarioMeta.disasterType,
      exportedAtIso: new Date().toISOString(),
      crs: 'urn:ogc:def:crs:OGC:1.3:CRS84',
    },
    features: detections.map((det) => ({
      type: 'Feature',
      id: det.id,
      geometry: {
        type: 'Point',
        coordinates: [det.geo.lon, det.geo.lat, det.geo.altMeters],
      },
      properties: {
        objectClass: det.objectClass,
        label: det.label,
        confidence: Number(det.confidence.toFixed(3)),
        severity: det.severity,
        estimatedCount: det.estimatedCount ?? 1,
        bboxNormalized: {
          x: Number(det.bbox.x.toFixed(4)),
          y: Number(det.bbox.y.toFixed(4)),
          width: Number(det.bbox.width.toFixed(4)),
          height: Number(det.bbox.height.toFixed(4)),
        },
        pixelAnchor: det.pixelAnchor,
        slantRangeMeters: det.geo.slantRangeMeters,
        gsdCmPerPx: det.geo.gsdCmPerPx,
        incidenceAngleDeg: det.geo.incidenceAngleDeg,
        timestampIso: det.timestampIso,
      },
    })),
  };

  return JSON.stringify(collection, null, 2);
}

export function exportDetectionsToCSV(
  detections: GeoreferencedDetection[],
  scenarioId: string
): string {
  const headers = [
    'id',
    'scenario_id',
    'object_class',
    'label',
    'confidence',
    'severity',
    'estimated_count',
    'bbox_x',
    'bbox_y',
    'bbox_width',
    'bbox_height',
    'latitude',
    'longitude',
    'altitude_m',
    'slant_range_m',
    'gsd_cm_per_px',
    'timestamp_iso',
  ];

  const rows = detections.map((det) =>
    [
      det.id,
      scenarioId,
      det.objectClass,
      det.label,
      det.confidence.toFixed(3),
      det.severity,
      det.estimatedCount ?? 1,
      det.bbox.x.toFixed(4),
      det.bbox.y.toFixed(4),
      det.bbox.width.toFixed(4),
      det.bbox.height.toFixed(4),
      det.geo.lat.toFixed(6),
      det.geo.lon.toFixed(6),
      det.geo.altMeters.toFixed(2),
      det.geo.slantRangeMeters.toFixed(2),
      det.geo.gsdCmPerPx.toFixed(2),
      det.timestampIso,
    ]
      .map(escapeCsvCell)
      .join(',')
  );

  return [headers.join(','), ...rows].join('\n');
}
