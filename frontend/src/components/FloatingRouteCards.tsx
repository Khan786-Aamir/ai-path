import { motion } from "framer-motion";
import {
  FiAlertTriangle,
  FiAward,
  FiCheckCircle,
  FiCompass,
  FiLayers,
  FiShield,
  FiXCircle,
} from "react-icons/fi";
import { NavigationResult } from "../types/navigation";
import { getRouteColorSpec, getRouteMaxAltitude } from "../utils/coordinates";

interface FloatingRouteCardsProps {
  result: NavigationResult | null;
  loading: boolean;
  error: string | null;
  activeRouteId: string | null;
  hoveredRouteId: string | null;
  onSelectRoute: (routeId: string) => void;
  onHoverRoute: (routeId: string | null) => void;
  onRetry: () => void;
}

export function FloatingRouteCards({
  result,
  loading,
  error,
  activeRouteId,
  hoveredRouteId,
  onSelectRoute,
  onHoverRoute,
  onRetry,
}: FloatingRouteCardsProps) {
  if (loading) {
    return (
      <div className="glass-panel rounded-2xl p-4 border border-cyan-500/35 w-72 pointer-events-auto">
        <div className="flex items-center gap-2.5 text-xs font-mono text-cyan-300">
          <span className="w-4 h-4 border-2 border-cyan-400/30 border-t-cyan-400 rounded-full animate-spin" />
          Computing deterministic routes...
        </div>
      </div>
    );
  }

  if (error) {
    return (
      <div className="glass-panel rounded-2xl p-4 border border-rose-500/45 w-72 pointer-events-auto flex flex-col gap-2.5">
        <div className="flex items-start gap-2 text-xs text-rose-400">
          <FiAlertTriangle className="shrink-0 text-base mt-0.5" />
          <span className="leading-relaxed">{error}</span>
        </div>
        <button
          type="button"
          onClick={onRetry}
          className="px-3 py-1.5 rounded-xl bg-rose-500/20 hover:bg-rose-500/30 border border-rose-500/40 text-xs font-semibold text-rose-200 self-start"
        >
          Retry Mission
        </button>
      </div>
    );
  }

  if (!result) {
    return (
      <div className="glass-panel rounded-2xl p-4 border border-cyan-500/20 w-72 pointer-events-auto hidden md:flex flex-col gap-1.5">
        <div className="flex items-center gap-2 text-xs font-bold text-slate-800 dark:text-slate-100">
          <FiCompass className="text-cyan-400" />
          Ready for Launch
        </div>
        <p className="text-[11px] text-slate-500 dark:text-slate-400 leading-relaxed">
          Configure your scene & prompt, then click <strong className="text-cyan-500">Launch Mission</strong> to generate and fly validated 3D routes.
        </p>
      </div>
    );
  }

  // No-route state (infeasible / not_found)
  if (result.routes.length === 0) {
    return (
      <motion.div
        initial={{ opacity: 0, x: 14 }}
        animate={{ opacity: 1, x: 0 }}
        className="glass-panel rounded-2xl p-4 border border-amber-500/45 w-72 sm:w-80 pointer-events-auto flex flex-col gap-2.5"
      >
        <div className="flex items-center justify-between">
          <span className="flex items-center gap-1.5 text-xs font-bold text-amber-400 uppercase tracking-wider">
            <FiXCircle /> No Route Found
          </span>
          <span className="text-[10px] font-mono px-2 py-0.5 rounded-full bg-amber-500/15 border border-amber-500/40 text-amber-300 uppercase">
            {result.status}
          </span>
        </div>
        {result.shortfall && (
          <div className="text-[11px] font-mono text-amber-200/90 bg-amber-500/10 border border-amber-500/25 rounded-xl p-2.5 leading-relaxed">
            [{result.shortfall.code}] {result.shortfall.reason}
          </div>
        )}
        <p className="text-[11px] text-slate-600 dark:text-slate-300 leading-relaxed">
          {result.explanation}
        </p>
      </motion.div>
    );
  }

  const recRoute =
    result.routes.find((r) => r.id === result.recommended_route_id) || result.routes[0];

  return (
    <div className="flex flex-col gap-2.5 w-72 sm:w-80 max-h-[calc(100vh-14.5rem)] overflow-y-auto pr-0.5 pointer-events-auto">
      {/* Compact Mission Complete Summary Card */}
      <motion.div
        initial={{ opacity: 0, y: -8 }}
        animate={{ opacity: 1, y: 0 }}
        className="glass-panel rounded-2xl p-3 border border-emerald-500/35 shadow-lg"
      >
        <div className="flex items-center justify-between gap-2 mb-1">
          <span className="flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-emerald-400">
            <FiCheckCircle /> Mission Complete
          </span>
          <span className="text-[10px] font-mono px-2 py-0.5 rounded-full bg-emerald-500/15 border border-emerald-500/35 text-emerald-300">
            {result.attempts}/{result.max_attempts} attempts
          </span>
        </div>
        <p className="text-[11px] text-slate-600 dark:text-slate-300 leading-snug line-clamp-2">
          {recRoute.id} recommended ({recRoute.length_m.toFixed(3)} m,{" "}
          {recRoute.min_clearance_m.toFixed(3)} m clearance).{" "}
          {result.rejected_routes && result.rejected_routes.length > 0
            ? `${result.rejected_routes.length} blocked candidate rejected.`
            : ""}
        </p>
      </motion.div>

      {/* Route Cards */}
      {result.routes.map((route, idx) => {
        const spec = getRouteColorSpec(route, result.routes, result.recommended_route_id);
        const isSelected = (activeRouteId || result.recommended_route_id) === route.id;
        const isHovered = hoveredRouteId === route.id;
        const isRecommended = route.id === result.recommended_route_id;
        const maxAlt = getRouteMaxAltitude(route.waypoints);

        return (
          <motion.button
            key={route.id}
            type="button"
            initial={{ opacity: 0, x: 14 }}
            animate={{ opacity: 1, x: 0 }}
            transition={{ delay: idx * 0.06 }}
            onClick={() => onSelectRoute(route.id)}
            onMouseEnter={() => onHoverRoute(route.id)}
            onMouseLeave={() => onHoverRoute(null)}
            className={`text-left glass-panel rounded-2xl p-3 border transition-all ${
              isSelected
                ? "border-emerald-400/70 ring-1 ring-emerald-400/40 shadow-[0_0_24px_-8px_rgba(34,197,94,0.55)]"
                : isHovered
                  ? "border-cyan-400/60 -translate-x-0.5"
                  : "border-slate-200/70 dark:border-slate-800/85 hover:border-cyan-500/40"
            }`}
          >
            <div className="flex items-center justify-between gap-2 mb-2">
              <div className="flex items-center gap-2">
                <span
                  className="w-2.5 h-2.5 rounded-full shrink-0"
                  style={{
                    backgroundColor: spec.hex,
                    boxShadow: `0 0 10px ${spec.hex}`,
                  }}
                />
                <span className="text-xs font-bold text-slate-900 dark:text-white">
                  {route.id} · Rank #{route.rank}
                </span>
              </div>

              {isRecommended ? (
                <span className="inline-flex items-center gap-1 text-[10px] font-semibold px-2 py-0.5 rounded-full bg-emerald-500/15 text-emerald-400 border border-emerald-500/40">
                  <FiAward className="text-[10px]" /> Recommended
                </span>
              ) : (
                <span
                  className={`text-[10px] font-semibold px-2 py-0.5 rounded-full border ${spec.badgeClass}`}
                >
                  {spec.label}
                </span>
              )}
            </div>

            <div className="grid grid-cols-3 gap-1.5 text-[11px] telemetry-mono">
              <div className="rounded-lg bg-slate-100/80 dark:bg-slate-950/75 px-2 py-1.5 border border-slate-200/70 dark:border-slate-800/80">
                <span className="text-[9px] text-slate-500 block">LENGTH</span>
                <span className="font-bold text-slate-900 dark:text-white">
                  {route.length_m.toFixed(2)}m
                </span>
              </div>
              <div className="rounded-lg bg-slate-100/80 dark:bg-slate-950/75 px-2 py-1.5 border border-slate-200/70 dark:border-slate-800/80">
                <span className="text-[9px] text-slate-500 flex items-center gap-0.5">
                  <FiShield className="text-[8px]" /> CLR
                </span>
                <span className="font-bold text-slate-900 dark:text-white">
                  {route.min_clearance_m.toFixed(2)}m
                </span>
              </div>
              <div className="rounded-lg bg-slate-100/80 dark:bg-slate-950/75 px-2 py-1.5 border border-slate-200/70 dark:border-slate-800/80">
                <span className="text-[9px] text-slate-500 flex items-center gap-0.5">
                  <FiLayers className="text-[8px]" /> ALT
                </span>
                <span className="font-bold text-slate-900 dark:text-white">
                  {maxAlt.toFixed(2)}m
                </span>
              </div>
            </div>
          </motion.button>
        );
      })}
    </div>
  );
}
