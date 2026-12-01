import { CheckCircle2, Navigation, Radio, ShieldAlert } from 'lucide-react';
import type { AgentReport, PriorityZone } from '../lib/types';

interface AgenticWorkflowPanelProps {
  report: AgentReport;
  isAnalyzing: boolean;
  onToggleDispatch: (orderId: string) => void;
  onFocusZone: (zone: PriorityZone) => void;
  dispatchAnnouncement: string;
}

export function AgenticWorkflowPanel({
  report,
  isAnalyzing,
  onToggleDispatch,
  onFocusZone,
  dispatchAnnouncement,
}: AgenticWorkflowPanelProps) {
  return (
    <section
      id="agents"
      aria-labelledby="agents-heading"
      className="bg-white border border-slate-200 rounded-lg p-6"
    >
      <div className="flex flex-wrap items-start justify-between gap-4 pb-5 border-b border-slate-200">
        <div>
          <h2 id="agents-heading" className="text-lg font-semibold text-slate-900">
            03. Coordinated Multi-Agent Triage &amp; Emergency Response
          </h2>
          <p className="text-sm text-slate-600 mt-1">
            Four specialized agents fuse UAV edge detections, georeferenced coordinates,
            EO change layers, and GIS road networks into explainable dispatch orders.
          </p>
        </div>
        <div className="text-xs font-mono tabular-nums text-slate-600">
          <span>
            Engine:{' '}
            {report.mode === 'gemini'
              ? 'Gemini 4 Multi-Agent'
              : 'Deterministic Offline Fallback'}
          </span>
          <span aria-hidden="true"> · </span>
          <span>Updated {new Date(report.generatedAtIso).toLocaleTimeString()}</span>
        </div>
      </div>

      {/* Live region for screen readers when dispatch or analysis state changes */}
      <div className="sr-only" aria-live="polite" aria-atomic="true">
        {isAnalyzing ? 'Running multi-agent assessment.' : dispatchAnnouncement}
      </div>

      {/* 4-Agent Reasoning Summaries */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-6 py-5 border-b border-slate-200">
        <div className="space-y-1.5">
          <h3 className="text-sm font-semibold text-slate-900">
            Agent 1 · Image &amp; Damage Assessment
          </h3>
          <p className="text-sm text-slate-700 leading-relaxed">
            {report.imageAndDamageSummary}
          </p>
        </div>

        <div className="space-y-1.5">
          <h3 className="text-sm font-semibold text-slate-900">
            Agent 2 · Georeferencing &amp; Spatial Reasoning
          </h3>
          <p className="text-sm text-slate-700 leading-relaxed">
            {report.spatialReasoningSummary}
          </p>
        </div>

        <div className="space-y-1.5">
          <h3 className="text-sm font-semibold text-slate-900">
            Agent 3 · Prioritization &amp; Triage
          </h3>
          <p className="text-sm text-slate-700 leading-relaxed">
            {report.triageSummary}
          </p>
        </div>

        <div className="space-y-1.5">
          <h3 className="text-sm font-semibold text-slate-900">
            Agent 4 · Emergency Response &amp; Resource Planning
          </h3>
          <p className="text-sm text-slate-700 leading-relaxed">
            {report.responsePlanSummary}
          </p>
        </div>
      </div>

      {/* Explainable Priority Zones & Interactive Dispatch */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 pt-5">
        <div className="lg:col-span-6 space-y-3">
          <h3 className="text-sm font-semibold text-slate-900">
            Explainable Priority Zones
          </h3>
          <div className="divide-y divide-slate-200 border border-slate-200 rounded-lg">
            {report.priorityZones.map((zone) => (
              <div key={zone.zoneId} className="p-4 space-y-2">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <button
                    type="button"
                    onClick={() => onFocusZone(zone)}
                    className="text-sm font-semibold text-blue-800 hover:underline text-left cursor-pointer"
                  >
                    Rank #{zone.rank} · {zone.title}
                  </button>
                  <span
                    className={`text-xs font-mono font-semibold uppercase ${
                      zone.severity === 'critical'
                        ? 'text-red-700'
                        : zone.severity === 'high'
                        ? 'text-orange-700'
                        : 'text-slate-700'
                    }`}
                  >
                    <ShieldAlert className="w-3.5 h-3.5 inline mr-1" aria-hidden="true" />
                    {zone.severity} · Index {zone.priorityScore.toFixed(0)}
                  </span>
                </div>
                <p className="text-xs text-slate-700 leading-relaxed">
                  {zone.rationale}
                </p>
                <div className="flex flex-wrap items-center justify-between gap-2 text-xs font-mono tabular-nums text-slate-600">
                  <span>
                    {zone.centerLat.toFixed(5)}°N, {zone.centerLon.toFixed(5)}°E
                  </span>
                  <span>{zone.affectedCivilians} civilians in zone</span>
                </div>
                <p className="text-xs font-medium text-slate-800">
                  Action: {zone.recommendedAction}
                </p>
              </div>
            ))}
          </div>
        </div>

        <div className="lg:col-span-6 space-y-3">
          <h3 className="text-sm font-semibold text-slate-900">
            Resource Dispatch Orders
          </h3>
          <div className="divide-y divide-slate-200 border border-slate-200 rounded-lg">
            {report.dispatchOrders.map((order) => (
              <div
                key={order.id}
                className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
              >
                <div className="space-y-1">
                  <div className="flex items-center gap-2">
                    <span className="text-sm font-semibold text-slate-900">
                      {order.unitName}
                    </span>
                    <span className="text-xs font-mono tabular-nums text-slate-600">
                      · ETA {order.etaMinutes} min
                    </span>
                  </div>
                  <p className="text-xs text-slate-600">
                    Origin: {order.originFacility}
                  </p>
                  <p className="text-xs text-slate-700 flex items-start gap-1.5">
                    <Navigation
                      className="w-3.5 h-3.5 text-blue-700 shrink-0 mt-0.5"
                      aria-hidden="true"
                    />
                    <span>{order.routeSummary}</span>
                  </p>
                </div>

                <button
                  type="button"
                  onClick={() => onToggleDispatch(order.id)}
                  aria-pressed={order.dispatched}
                  className={`inline-flex items-center justify-center gap-1.5 px-3.5 py-2 text-xs font-medium rounded border transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                    order.dispatched
                      ? 'bg-emerald-700 text-white border-emerald-700 hover:bg-emerald-800'
                      : 'bg-white text-slate-900 border-slate-300 hover:bg-slate-100'
                  }`}
                >
                  {order.dispatched ? (
                    <>
                      <CheckCircle2 className="w-3.5 h-3.5" aria-hidden="true" />
                      Dispatched (Recall)
                    </>
                  ) : (
                    <>
                      <Radio className="w-3.5 h-3.5" aria-hidden="true" />
                      Dispatch Unit
                    </>
                  )}
                </button>
              </div>
            ))}
          </div>
        </div>
      </div>
    </section>
  );
}
