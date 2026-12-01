import type {
  AccuracyEvaluation,
  CameraIntrinsics,
  DetectionBox,
  GcpErrorSample,
  GeoreferencedDetection,
  GroundControlPoint,
  GroundProjectionResult,
  UavTelemetry,
} from './types';

const DEG_TO_RAD = Math.PI / 180;
const RAD_TO_DEG = 180 / Math.PI;
const EARTH_RADIUS_M = 6371000;
const METERS_PER_DEG_LAT = 110574;

/**
 * Undistorts normalized image plane coordinates using Brown-Conrady radial model.
 * Uses fixed-point inversion (5 iterations) for high sub-pixel accuracy without heavy dependencies.
 */
export function undistortNormalized(
  xd: number,
  yd: number,
  k1: number,
  k2: number
): { x: number; y: number } {
  let x = xd;
  let y = yd;
  for (let i = 0; i < 5; i += 1) {
    const r2 = x * x + y * y;
    const radial = 1 + k1 * r2 + k2 * r2 * r2;
    if (Math.abs(radial) < 1e-6) {
      break;
    }
    x = xd / radial;
    y = yd / radial;
  }
  return { x, y };
}

/**
 * Rotates a camera-frame ray (OpenCV: +X right, +Y down, +Z forward) into local ENU (East, North, Up).
 * Convention:
 *   yawDeg: clockwise from True North (0 = N, 90 = E, 180 = S, 270 = W)
 *   pitchDeg: elevation angle (-90 = nadir straight down, 0 = horizon level)
 *   rollDeg: clockwise wing-down roll around optical axis
 */
export function cameraRayToEnu(
  xCam: number,
  yCam: number,
  zCam: number,
  telemetry: Pick<UavTelemetry, 'yawDeg' | 'pitchDeg' | 'rollDeg'>
): { east: number; north: number; up: number } {
  // Base mapping at yaw=0, pitch=0, roll=0:
  // +X_cam (right) -> East, +Z_cam (forward) -> North, -Y_cam (up in image) -> Up
  const e0 = xCam;
  const n0 = zCam;
  const u0 = -yCam;

  // 1. Roll around forward (N) axis
  const r = telemetry.rollDeg * DEG_TO_RAD;
  const cosR = Math.cos(r);
  const sinR = Math.sin(r);
  const e1 = e0 * cosR - u0 * sinR;
  const n1 = n0;
  const u1 = e0 * sinR + u0 * cosR;

  // 2. Pitch in (N, U) plane (-90 deg maps +N forward to -U nadir down)
  const p = telemetry.pitchDeg * DEG_TO_RAD;
  const cosP = Math.cos(p);
  const sinP = Math.sin(p);
  const e2 = e1;
  const n2 = n1 * cosP - u1 * sinP;
  const u2 = n1 * sinP + u1 * cosP;

  // 3. Yaw clockwise from North in (E, N) horizontal plane
  const y = telemetry.yawDeg * DEG_TO_RAD;
  const cosY = Math.cos(y);
  const sinY = Math.sin(y);
  const east = e2 * cosY + n2 * sinY;
  const north = -e2 * sinY + n2 * cosY;
  const up = u2;

  return { east, north, up };
}

/**
 * Converts a pixel coordinate (u, v) to a real-world WGS84 coordinate via ray-plane intersection.
 * Returns null if the ray points at or above the horizon (does not intersect ground).
 */
export function projectPixelToGround(
  u: number,
  v: number,
  telemetry: UavTelemetry,
  intrinsics: CameraIntrinsics
): GroundProjectionResult | null {
  const altAgl = Math.max(1, telemetry.altMeters - telemetry.groundElevationMeters);

  const xd = (u - intrinsics.cx) / intrinsics.fx;
  const yd = (v - intrinsics.cy) / intrinsics.fy;
  const { x, y } = undistortNormalized(xd, yd, intrinsics.k1, intrinsics.k2);

  const norm = Math.hypot(x, y, 1);
  const rayEnu = cameraRayToEnu(x / norm, y / norm, 1 / norm, telemetry);

  // Must point downward to intersect ground plane
  if (rayEnu.up >= -0.02) {
    return null;
  }

  const slantRangeMeters = -altAgl / rayEnu.up;
  const eastMeters = slantRangeMeters * rayEnu.east;
  const northMeters = slantRangeMeters * rayEnu.north;

  const metersPerDegLon = Math.max(
    1,
    111320 * Math.cos(telemetry.lat * DEG_TO_RAD)
  );
  const lat = telemetry.lat + northMeters / METERS_PER_DEG_LAT;
  const lon = telemetry.lon + eastMeters / metersPerDegLon;

  const incidenceAngleDeg = Math.acos(Math.min(1, Math.max(-1, -rayEnu.up))) * RAD_TO_DEG;
  const avgFocalPx = (intrinsics.fx + intrinsics.fy) / 2;
  const gsdCmPerPx = (slantRangeMeters / avgFocalPx) * 100;

  return {
    lat: Number(lat.toFixed(6)),
    lon: Number(lon.toFixed(6)),
    altMeters: Number(telemetry.groundElevationMeters.toFixed(2)),
    eastMeters: Number(eastMeters.toFixed(2)),
    northMeters: Number(northMeters.toFixed(2)),
    slantRangeMeters: Number(slantRangeMeters.toFixed(2)),
    gsdCmPerPx: Number(gsdCmPerPx.toFixed(2)),
    incidenceAngleDeg: Number(incidenceAngleDeg.toFixed(2)),
  };
}

/**
 * Projects a bounding box's bottom-center ground contact point (or center for area hazards)
 * into real-world coordinates.
 */
export function georeferenceDetection(
  detection: DetectionBox,
  telemetry: UavTelemetry,
  intrinsics: CameraIntrinsics
): GeoreferencedDetection {
  const anchorU = (detection.bbox.x + detection.bbox.width / 2) * intrinsics.widthPx;
  // Ground contact at bottom-center for standing objects; center for roads/zones
  const useBottomAnchor =
    detection.objectClass === 'person' ||
    detection.objectClass === 'vehicle' ||
    detection.objectClass === 'building_damaged' ||
    detection.objectClass === 'building_intact';

  const anchorV = useBottomAnchor
    ? (detection.bbox.y + detection.bbox.height) * intrinsics.heightPx
    : (detection.bbox.y + detection.bbox.height / 2) * intrinsics.heightPx;

  const projected =
    projectPixelToGround(anchorU, anchorV, telemetry, intrinsics) ??
    projectPixelToGround(intrinsics.cx, intrinsics.cy, telemetry, intrinsics) ?? {
      lat: telemetry.lat,
      lon: telemetry.lon,
      altMeters: telemetry.groundElevationMeters,
      eastMeters: 0,
      northMeters: 0,
      slantRangeMeters: Math.max(1, telemetry.altMeters - telemetry.groundElevationMeters),
      gsdCmPerPx: 5.0,
      incidenceAngleDeg: 0,
    };

  return {
    ...detection,
    pixelAnchor: {
      u: Number(anchorU.toFixed(1)),
      v: Number(anchorV.toFixed(1)),
    },
    geo: projected,
  };
}

/**
 * Computes great-circle horizontal distance in meters between two WGS84 coordinates.
 */
export function haversineDistanceMeters(
  lat1: number,
  lon1: number,
  lat2: number,
  lon2: number
): number {
  const dLat = (lat2 - lat1) * DEG_TO_RAD;
  const dLon = (lon2 - lon1) * DEG_TO_RAD;
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(lat1 * DEG_TO_RAD) *
      Math.cos(lat2 * DEG_TO_RAD) *
      Math.sin(dLon / 2) ** 2;
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  return EARTH_RADIUS_M * c;
}

/**
 * Benchmarks georeferencing accuracy against surveyed Ground Control Points (GCPs).
 * Evaluates Mean Positional Error (MPE) against the <= 10.0 m ISRO DMSP threshold.
 */
export function evaluateGeoreferencingAccuracy(
  gcps: GroundControlPoint[],
  telemetry: UavTelemetry,
  intrinsics: CameraIntrinsics,
  targetThresholdMeters = 10.0
): AccuracyEvaluation {
  if (gcps.length === 0) {
    return {
      targetThresholdMeters,
      meanPositionalErrorMeters: 0,
      rmseMeters: 0,
      maxErrorMeters: 0,
      cep90Meters: 0,
      meetsTarget: true,
      samples: [],
    };
  }

  const samples: GcpErrorSample[] = gcps.map((gcp) => {
    const projected = projectPixelToGround(
      gcp.pixelU,
      gcp.pixelV,
      telemetry,
      intrinsics
    );
    const predLat = projected ? projected.lat : telemetry.lat;
    const predLon = projected ? projected.lon : telemetry.lon;
    const err = projected
      ? haversineDistanceMeters(predLat, predLon, gcp.surveyedLat, gcp.surveyedLon)
      : 999.9;

    return {
      id: gcp.id,
      name: gcp.name,
      predictedLat: Number(predLat.toFixed(6)),
      predictedLon: Number(predLon.toFixed(6)),
      surveyedLat: gcp.surveyedLat,
      surveyedLon: gcp.surveyedLon,
      errorMeters: Number(err.toFixed(2)),
    };
  });

  const errors = samples.map((s) => s.errorMeters);
  const sum = errors.reduce((acc, v) => acc + v, 0);
  const sumSq = errors.reduce((acc, v) => acc + v * v, 0);
  const sorted = [...errors].sort((a, b) => a - b);
  const idx90 = Math.min(sorted.length - 1, Math.floor(sorted.length * 0.9));

  const mpe = sum / errors.length;
  const rmse = Math.sqrt(sumSq / errors.length);
  const maxErr = Math.max(...errors);
  const cep90 = sorted[idx90];

  return {
    targetThresholdMeters,
    meanPositionalErrorMeters: Number(mpe.toFixed(2)),
    rmseMeters: Number(rmse.toFixed(2)),
    maxErrorMeters: Number(maxErr.toFixed(2)),
    cep90Meters: Number(cep90.toFixed(2)),
    meetsTarget: mpe <= targetThresholdMeters,
    samples,
  };
}

/**
 * Computes the ground footprint polygon of the 4 image corners for GIS map visualization.
 */
export function computeCameraFootprintPolygon(
  telemetry: UavTelemetry,
  intrinsics: CameraIntrinsics
): Array<{ lat: number; lon: number }> {
  const corners: Array<[number, number]> = [
    [0, intrinsics.heightPx],
    [intrinsics.widthPx, intrinsics.heightPx],
    [intrinsics.widthPx, intrinsics.heightPx * 0.22],
    [0, intrinsics.heightPx * 0.22],
  ];
  const poly: Array<{ lat: number; lon: number }> = [];
  for (const [u, v] of corners) {
    const pt = projectPixelToGround(u, v, telemetry, intrinsics);
    if (pt) {
      poly.push({ lat: pt.lat, lon: pt.lon });
    }
  }
  return poly;
}
