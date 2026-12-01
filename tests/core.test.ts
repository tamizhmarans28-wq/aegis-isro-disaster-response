import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import {
  evaluateGeoreferencingAccuracy,
  georeferenceDetection,
  projectPixelToGround,
  undistortNormalized,
} from '../src/lib/georeferencing';
import {
  exportDetectionsToCSV,
  exportDetectionsToGeoJSON,
} from '../src/lib/exporters';
import {
  sanitizeTelemetry,
  validateUploadedImagePayload,
} from '../src/lib/validation';
import { DISASTER_SCENARIOS } from '../src/lib/scenarios';
import { runDeterministicAgents } from '../src/lib/agents';
import { createApp } from '../server';
import type { CameraIntrinsics, UavTelemetry } from '../src/lib/types';

const TEST_INTRINSICS: CameraIntrinsics = {
  widthPx: 1280,
  heightPx: 720,
  fx: 980,
  fy: 980,
  cx: 640,
  cy: 360,
  k1: -0.065,
  k2: 0.012,
};

test('photogrammetric nadir ray-cast maps principal point directly below UAV', () => {
  const telemetry: UavTelemetry = {
    lat: 26.2,
    lon: 91.75,
    altMeters: 250,
    groundElevationMeters: 50,
    yawDeg: 0,
    pitchDeg: -90,
    rollDeg: 0,
  };

  const result = projectPixelToGround(640, 360, telemetry, TEST_INTRINSICS);
  assert.ok(result, 'Expected valid ground intersection at nadir');
  assert.ok(Math.abs(result.eastMeters) < 0.05);
  assert.ok(Math.abs(result.northMeters) < 0.05);
  assert.equal(result.altMeters, 50);
  assert.ok(Math.abs(result.slantRangeMeters - 200) < 0.1);
});

test('oblique yaw=90 projects east of UAV and skyward pitch returns null', () => {
  const eastOblique: UavTelemetry = {
    lat: 19.8,
    lon: 85.8,
    altMeters: 200,
    groundElevationMeters: 0,
    yawDeg: 90,
    pitchDeg: -45,
    rollDeg: 0,
  };
  const eastPt = projectPixelToGround(640, 360, eastOblique, TEST_INTRINSICS);
  assert.ok(eastPt);
  assert.ok(eastPt.eastMeters > 195 && eastPt.eastMeters < 205);
  assert.ok(Math.abs(eastPt.northMeters) < 0.1);

  const skyward = projectPixelToGround(
    640,
    360,
    { ...eastOblique, pitchDeg: 10 },
    TEST_INTRINSICS
  );
  assert.equal(skyward, null);

  const undistorted = undistortNormalized(0.1, -0.05, -0.065, 0.012);
  assert.ok(Number.isFinite(undistorted.x) && Number.isFinite(undistorted.y));
});

test('all four ISRO DMSP scenarios achieve MPE <= 10.0m and react to calibration drift', () => {
  for (const scenario of DISASTER_SCENARIOS) {
    const accuracy = evaluateGeoreferencingAccuracy(
      scenario.gcps,
      scenario.telemetry,
      scenario.intrinsics
    );
    assert.ok(
      accuracy.meetsTarget && accuracy.meanPositionalErrorMeters <= 10.0,
      `Expected ${scenario.id} MPE <= 10m, got ${accuracy.meanPositionalErrorMeters}m`
    );

    const drifted = evaluateGeoreferencingAccuracy(
      scenario.gcps,
      { ...scenario.telemetry, pitchDeg: scenario.telemetry.pitchDeg - 15 },
      scenario.intrinsics
    );
    assert.equal(drifted.meetsTarget, false);
    assert.ok(drifted.meanPositionalErrorMeters > 10.0);
  }
});

test('GeoJSON and CSV exporters produce valid RFC 7946 and formula-safe CSV outputs', () => {
  const scenario = DISASTER_SCENARIOS[0];
  const georef = scenario.detections.map((d) =>
    georeferenceDetection(d, scenario.telemetry, scenario.intrinsics)
  );
  // Inject formula prefix to verify CSV sanitization
  georef[0] = { ...georef[0], label: '=HYPERLINK("http://evil")' };

  const geojsonRaw = exportDetectionsToGeoJSON(georef, scenario);
  const geojson = JSON.parse(geojsonRaw);
  assert.equal(geojson.type, 'FeatureCollection');
  assert.equal(geojson.features.length, georef.length);
  assert.equal(geojson.features[0].geometry.type, 'Point');
  assert.equal(geojson.features[0].geometry.coordinates.length, 3);
  assert.equal(geojson.features[0].geometry.coordinates[0], georef[0].geo.lon);
  assert.equal(geojson.features[0].geometry.coordinates[1], georef[0].geo.lat);

  const csv = exportDetectionsToCSV(georef, scenario.id);
  const lines = csv.split('\n');
  assert.equal(lines.length, georef.length + 1);
  assert.ok(lines[1].includes("'=HYPERLINK"));
});

test('input validation rejects spoofed MIME types, path traversal filenames, and clamps telemetry', () => {
  const fakeJpeg = Buffer.from('not-a-real-jpeg-header').toString('base64');
  const badSig = validateUploadedImagePayload(fakeJpeg, 'image/jpeg', 'frame.jpg');
  assert.equal(badSig.valid, false);

  const validPngHeader = Buffer.from([
    0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00,
  ]).toString('base64');
  const badName = validateUploadedImagePayload(
    validPngHeader,
    'image/png',
    '../etc/passwd.png'
  );
  assert.equal(badName.valid, false);

  const goodPng = validateUploadedImagePayload(
    validPngHeader,
    'image/png',
    'uav_frame_01.png'
  );
  assert.equal(goodPng.valid, true);

  const clamped = sanitizeTelemetry(
    { lat: 500, lon: -999, pitchDeg: 25, altMeters: -100 },
    DISASTER_SCENARIOS[0].telemetry
  );
  assert.equal(clamped.lat, 90);
  assert.equal(clamped.lon, -180);
  assert.equal(clamped.pitchDeg, -10);
  assert.equal(clamped.altMeters, 20);
});

test('deterministic multi-agent engine and HTTP API endpoints work end-to-end', async () => {
  const scenario = DISASTER_SCENARIOS[1];
  const georef = scenario.detections.map((d) =>
    georeferenceDetection(d, scenario.telemetry, scenario.intrinsics)
  );
  const accuracy = evaluateGeoreferencingAccuracy(
    scenario.gcps,
    scenario.telemetry,
    scenario.intrinsics
  );
  const report = runDeterministicAgents(scenario, georef, accuracy);
  assert.equal(report.mode, 'deterministic');
  assert.ok(report.priorityZones.length >= 1);
  assert.ok(report.dispatchOrders.length >= 2);
  assert.ok(report.recommendedRouteCoords.length >= 2);

  // HTTP Integration test with Express app
  const app = await createApp({ skipVite: true });
  const server = http.createServer(app);
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));

  try {
    const address = server.address();
    assert.ok(address && typeof address === 'object');
    const baseUrl = `http://127.0.0.1:${address.port}`;

    const healthRes = await fetch(`${baseUrl}/api/health`);
    assert.equal(healthRes.status, 200);
    assert.equal(healthRes.headers.get('x-content-type-options'), 'nosniff');
    const healthJson = (await healthRes.json()) as { status: string };
    assert.equal(healthJson.status, 'ok');

    const analyzeRes = await fetch(`${baseUrl}/api/analyze`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        scenarioId: 'landslide-wayanad',
        forceDeterministic: true,
      }),
    });
    assert.equal(analyzeRes.status, 200);
    const analyzeJson = (await analyzeRes.json()) as {
      detections: unknown[];
      accuracy: { meetsTarget: boolean };
      report: { mode: string; dispatchOrders: unknown[] };
    };
    assert.equal(analyzeJson.report.mode, 'deterministic');
    assert.equal(analyzeJson.accuracy.meetsTarget, true);
    assert.ok(analyzeJson.detections.length > 0);

    const badUploadRes = await fetch(`${baseUrl}/api/analyze`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        scenarioId: 'flood-assam',
        forceDeterministic: true,
        customImage: {
          base64: Buffer.from('plain-text').toString('base64'),
          mimeType: 'image/jpeg',
          filename: 'bad.jpg',
        },
      }),
    });
    assert.equal(badUploadRes.status, 400);
  } finally {
    await new Promise<void>((resolve) => server.close(() => resolve()));
  }
});
