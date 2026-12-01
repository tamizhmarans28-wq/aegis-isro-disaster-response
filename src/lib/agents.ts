import type {
  AccuracyEvaluation,
  AgentReport,
  DispatchOrder,
  GeoreferencedDetection,
  PriorityZone,
  ScenarioData,
} from './types';

function pickResourceForDisaster(
  scenario: ScenarioData
): Array<{
  unitName: string;
  resourceType: DispatchOrder['resourceType'];
  etaMinutes: number;
}> {
  switch (scenario.disasterType) {
    case 'flood':
      return [
        { unitName: 'NDRF Boat Squad Alpha-2', resourceType: 'rescue_boat', etaMinutes: 11 },
        { unitName: '108 Trauma Ambulance Unit-4', resourceType: 'ambulance', etaMinutes: 14 },
        { unitName: 'ALH Dhruv Winch Airlift', resourceType: 'airlift', etaMinutes: 18 },
      ];
    case 'cyclone':
      return [
        { unitName: 'ODRAF Corridor Clearance Crew', resourceType: 'earthmover', etaMinutes: 9 },
        { unitName: '108 Mobile ICU Ambulance', resourceType: 'ambulance', etaMinutes: 12 },
        { unitName: 'NDRF Structural Rescue Team-3', resourceType: 'ndrf_team', etaMinutes: 16 },
      ];
    case 'earthquake':
      return [
        { unitName: 'SDRF Canine & Acoustic USAR-1', resourceType: 'ndrf_team', etaMinutes: 13 },
        { unitName: 'Mi-17 Heavy Medevac Sortie', resourceType: 'airlift', etaMinutes: 15 },
        { unitName: 'High-Altitude Trauma Ambulance', resourceType: 'ambulance', etaMinutes: 21 },
      ];
    case 'landslide':
      return [
        { unitName: 'PWD Excavator & Breaker Convoy', resourceType: 'earthmover', etaMinutes: 14 },
        { unitName: 'NDRF Slope Search Team-5', resourceType: 'ndrf_team', etaMinutes: 16 },
        { unitName: 'Meppadi Trauma Ambulance-2', resourceType: 'ambulance', etaMinutes: 12 },
      ];
  }
}

export function runDeterministicAgents(
  scenario: ScenarioData,
  georeferenced: GeoreferencedDetection[],
  accuracy: AccuracyEvaluation
): AgentReport {
  const personDetections = georeferenced.filter((d) => d.objectClass === 'person');
  const damagedBuildings = georeferenced.filter(
    (d) => d.objectClass === 'building_damaged'
  );
  const blockedRoads = georeferenced.filter((d) => d.objectClass === 'road_blocked');
  const passableRoads = scenario.roads.filter((r) => r.status === 'passable');
  const blockedRoadNames = scenario.roads
    .filter((r) => r.status === 'blocked')
    .map((r) => r.name);

  const totalStranded = personDetections.reduce(
    (sum, d) => sum + (d.estimatedCount ?? 1),
    0
  );

  // Build explainable priority zones directly from georeferenced detections
  const candidateClusters = [
    ...personDetections.map((d, idx) => ({
      det: d,
      civilians: d.estimatedCount ?? 8,
      score: Math.min(99, 86 + (d.estimatedCount ?? 5) * 0.5 - idx * 3),
      reason: `Direct life-safety target: ${d.estimatedCount ?? 1} stranded individuals detected (${Math.round(d.confidence * 100)}% confidence) isolated near ${blockedRoadNames[0] ?? 'severed corridor'}.`,
      action:
        scenario.disasterType === 'flood'
          ? 'Dispatch shallow-draft OBM rescue craft and aerial sling check.'
          : 'Deploy USAR search-and-evacuation team via clear perimeter route.',
    })),
    ...damagedBuildings.map((d, idx) => ({
      det: d,
      civilians: (d.estimatedCount ?? 2) * 6,
      score: Math.min(94, 78 + (d.estimatedCount ?? 2) * 2 - idx * 4),
      reason: `Structural integrity alert: ${d.label} (${d.estimatedCount ?? 1} structures) shows severe post-event EO/UAV deformation.`,
      action: 'Perform structural triage, shut off local utilities, and evacuate occupants.',
    })),
    ...blockedRoads.map((d) => ({
      det: d,
      civilians: 0,
      score: 84,
      reason: `Logistics bottleneck: ${d.label} severs direct primary access; forces rerouting along ${passableRoads[0]?.name ?? 'secondary bypass'}.`,
      action: 'Stage heavy clearance equipment on passable approach edge.',
    })),
  ].sort((a, b) => b.score - a.score);

  const priorityZones: PriorityZone[] = candidateClusters.slice(0, 3).map((item, index) => ({
    zoneId: `zone-${index + 1}`,
    title: item.det.label,
    rank: index + 1,
    priorityScore: Number(item.score.toFixed(1)),
    severity: item.det.severity,
    rationale: item.reason,
    affectedCivilians: item.civilians,
    centerLat: item.det.geo.lat,
    centerLon: item.det.geo.lon,
    recommendedAction: item.action,
  }));

  const primaryPassableRoute = passableRoads[0]?.points ?? [];
  const depot =
    scenario.facilities.find((f) => f.kind === 'ndrf_depot') ??
    scenario.facilities[0];
  const hospital =
    scenario.facilities.find((f) => f.kind === 'hospital') ??
    scenario.facilities[0];

  const resources = pickResourceForDisaster(scenario);
  const dispatchOrders: DispatchOrder[] = resources.map((res, idx) => {
    const targetZone = priorityZones[idx % Math.max(1, priorityZones.length)];
    return {
      id: `dsp-${scenario.id}-${idx + 1}`,
      unitName: res.unitName,
      resourceType: res.resourceType,
      targetZoneId: targetZone?.zoneId ?? 'zone-1',
      originFacility: depot?.name ?? 'District Staging Hub',
      routeSummary: `Via ${passableRoads[0]?.name ?? 'verified clear corridor'} avoiding ${blockedRoadNames[0] ?? 'obstructed segment'} -> ${hospital?.name ?? 'Trauma Hospital'}`,
      etaMinutes: res.etaMinutes,
      dispatched: idx === 0,
    };
  });

  return {
    mode: 'deterministic',
    generatedAtIso: new Date().toISOString(),
    imageAndDamageSummary: `Edge inference (${scenario.edgeHardware.modelArchitecture}, ${scenario.edgeHardware.inferenceLatencyMs} ms/frame) identified ${georeferenced.length} tactical targets: ${totalStranded} civilians at risk, ${damagedBuildings.length} damaged structural clusters, and ${blockedRoads.length} severed road corridors. Pre/post ${scenario.eoMetrics.satelliteMission} fusion confirms ${scenario.eoMetrics.affectedAreaSqKm} sq km impacted under ${scenario.eoMetrics.cloudCoverPct}% cloud cover via SAR backscatter delta (${scenario.eoMetrics.sarBackscatterDeltaDb} dB).`,
    spatialReasoningSummary: `Ray-cast photogrammetric solver projected all ${georeferenced.length} detections onto WGS84 using UAV GNSS (${scenario.telemetry.lat.toFixed(4)}°N, ${scenario.telemetry.lon.toFixed(4)}°E, ${scenario.telemetry.altMeters} m MSL) and gimbal orientation (yaw ${scenario.telemetry.yawDeg}°, pitch ${scenario.telemetry.pitchDeg}°). Evaluated Mean Positional Error is ${accuracy.meanPositionalErrorMeters.toFixed(2)} m (${accuracy.meetsTarget ? 'within' : 'exceeds'} the <= ${accuracy.targetThresholdMeters.toFixed(1)} m ISRO benchmark).`,
    triageSummary: `Ranked ${priorityZones.length} intervention zones by stranded civilian density, structural collapse severity, and facility isolation. Top priority: ${priorityZones[0]?.title ?? 'Primary Impact Zone'} (${priorityZones[0]?.affectedCivilians ?? 0} civilians, priority index ${priorityZones[0]?.priorityScore ?? 90}).`,
    responsePlanSummary: `Computed obstacle-free staging route along ${passableRoads[0]?.name ?? 'secondary bypass'} bypassing ${blockedRoadNames.join(', ') || 'blocked arterials'}. ${dispatchOrders.length} multi-agency response units prepared for coordinated deployment to ${hospital?.name ?? 'receiving hospital'}.`,
    priorityZones,
    recommendedRouteCoords: primaryPassableRoute,
    dispatchOrders,
  };
}
