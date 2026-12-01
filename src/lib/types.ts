export type DisasterType = 'flood' | 'cyclone' | 'earthquake' | 'landslide';

export type EoSensorMode = 'optical' | 'sar' | 'hyperspectral';

export type TemporalPhase = 'pre' | 'post' | 'change';

export type DetectionClass =
  | 'person'
  | 'vehicle'
  | 'building_damaged'
  | 'building_intact'
  | 'road_blocked'
  | 'road_passable'
  | 'hazard_zone';

export type SeverityLevel = 'critical' | 'high' | 'moderate' | 'low';

export interface UavTelemetry {
  lat: number;
  lon: number;
  altMeters: number; // MSL altitude in meters
  groundElevationMeters: number; // Local DEM elevation in meters
  yawDeg: number; // Heading clockwise from True North [0..360)
  pitchDeg: number; // Gimbal elevation angle (-90 = nadir, -35 = oblique)
  rollDeg: number; // Gimbal roll in degrees
}

export interface CameraIntrinsics {
  widthPx: number;
  heightPx: number;
  fx: number; // Focal length X in pixels
  fy: number; // Focal length Y in pixels
  cx: number; // Principal point X in pixels
  cy: number; // Principal point Y in pixels
  k1: number; // Radial distortion coefficient 1
  k2: number; // Radial distortion coefficient 2
}

export interface DetectionBox {
  id: string;
  objectClass: DetectionClass;
  label: string;
  confidence: number; // 0..1
  severity: SeverityLevel;
  // Normalized [0..1] bounding box coordinates in image space (top-left origin)
  bbox: {
    x: number;
    y: number;
    width: number;
    height: number;
  };
  estimatedCount?: number;
  timestampIso: string;
}

export interface GroundProjectionResult {
  lat: number;
  lon: number;
  altMeters: number;
  eastMeters: number;
  northMeters: number;
  slantRangeMeters: number;
  gsdCmPerPx: number;
  incidenceAngleDeg: number;
}

export interface GeoreferencedDetection extends DetectionBox {
  pixelAnchor: { u: number; v: number };
  geo: GroundProjectionResult;
}

export interface GroundControlPoint {
  id: string;
  name: string;
  pixelU: number;
  pixelV: number;
  surveyedLat: number;
  surveyedLon: number;
  surveyedAltMeters: number;
}

export interface GcpErrorSample {
  id: string;
  name: string;
  predictedLat: number;
  predictedLon: number;
  surveyedLat: number;
  surveyedLon: number;
  errorMeters: number;
}

export interface AccuracyEvaluation {
  targetThresholdMeters: number;
  meanPositionalErrorMeters: number;
  rmseMeters: number;
  maxErrorMeters: number;
  cep90Meters: number;
  meetsTarget: boolean;
  samples: GcpErrorSample[];
}

export interface GisFacility {
  id: string;
  name: string;
  kind: 'hospital' | 'shelter' | 'ndrf_depot' | 'helipad';
  lat: number;
  lon: number;
  capacityLabel: string;
  status: 'operational' | 'constrained' | 'isolated';
}

export interface RoadSegment {
  id: string;
  name: string;
  status: 'passable' | 'blocked';
  points: Array<{ lat: number; lon: number }>;
  obstructionNote?: string;
}

export interface EoLayerMetrics {
  satelliteMission: string;
  sarPassId: string;
  cloudCoverPct: number;
  sarBackscatterDeltaDb: number;
  hyperspectralIndexLabel: string;
  hyperspectralDelta: string;
  affectedAreaSqKm: number;
  exposedPopulation: number;
  damagedStructures: number;
  preTimestampIso: string;
  postTimestampIso: string;
}

export interface EdgeHardwareTelemetry {
  acceleratorModel: string;
  modelArchitecture: string;
  precisionMode: 'INT8' | 'FP16';
  inferenceLatencyMs: number;
  throughputFps: number;
  vramFootprintMb: number;
}

export interface PriorityZone {
  zoneId: string;
  title: string;
  rank: number;
  priorityScore: number;
  severity: SeverityLevel;
  rationale: string;
  affectedCivilians: number;
  centerLat: number;
  centerLon: number;
  recommendedAction: string;
}

export interface DispatchOrder {
  id: string;
  unitName: string;
  resourceType: 'ndrf_team' | 'rescue_boat' | 'ambulance' | 'earthmover' | 'airlift';
  targetZoneId: string;
  originFacility: string;
  routeSummary: string;
  etaMinutes: number;
  dispatched: boolean;
}

export interface AgentReport {
  mode: 'gemini' | 'deterministic';
  generatedAtIso: string;
  imageAndDamageSummary: string;
  spatialReasoningSummary: string;
  triageSummary: string;
  responsePlanSummary: string;
  priorityZones: PriorityZone[];
  recommendedRouteCoords: Array<{ lat: number; lon: number }>;
  dispatchOrders: DispatchOrder[];
}

export interface ScenarioData {
  id: string;
  name: string;
  region: string;
  disasterType: DisasterType;
  imageUrl: string;
  summary: string;
  telemetry: UavTelemetry;
  intrinsics: CameraIntrinsics;
  detections: DetectionBox[];
  gcps: GroundControlPoint[];
  facilities: GisFacility[];
  roads: RoadSegment[];
  eoMetrics: EoLayerMetrics;
  edgeHardware: EdgeHardwareTelemetry;
  affectedPolygon: Array<{ lat: number; lon: number }>;
}
