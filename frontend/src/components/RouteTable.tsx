import { FiCheck, FiXCircle } from "react-icons/fi";
import { NavigationResult } from "../types/navigation";
import { getRouteColorSpec } from "../utils/coordinates";

interface RouteTableProps {
  result: NavigationResult | null;
  activeRouteId: string | null;
  onSelectRoute: (id: string) => void;
}

export function RouteTable({ result, activeRouteId, onSelectRoute }: RouteTableProps) {
  if (!result) return null;

  return (
    <div className="glass-panel rounded-2xl p-5 flex flex-col gap-4">
      <div className="flex flex-wrap items-center justify-between gap-2 pb-2.5 border-b border-slate-200/70 dark:border-slate-800/80">
        <h3 className="text-xs font-bold uppercase tracking-[0.14em] text-slate-700 dark:text-slate-200">
          Validated & Rejected Routes
        </h3>
        <span className="text-xs text-slate-500 dark:text-slate-400">
          Click a valid route to focus and animate the 3D drone
        </span>
      </div>

      {result.routes.length > 0 && (
        <div className="grid grid-cols-1 md:grid-cols-3 gap-3.5">
          {result.routes.map((route) => {
            const spec = getRouteColorSpec(route, result.routes, result.recommended_route_id);
            const selected = (activeRouteId || result.recommended_route_id) === route.id;
            return (
              <button
                key={route.id}
                type="button"
                onClick={() => onSelectRoute(route.id)}
                className={`text-left rounded-2xl p-4 border transition-all hover:-translate-y-0.5 ${
                  selected
                    ? "bg-slate-100/95 dark:bg-slate-900/90 border-cyan-500/60 ring-1 ring-cyan-500/40 shadow-[0_0_24px_-10px_rgba(34,211,238,0.45)]"
                    : "bg-slate-50/75 dark:bg-slate-950/60 border-slate-200/75 dark:border-slate-800/80 hover:border-slate-400 dark:hover:border-slate-600"
                }`}
              >
                <div className="flex items-center justify-between gap-2 mb-3">
                  <div className="flex items-center gap-2">
                    <span
                      className="w-3 h-3 rounded-full"
                      style={{
                        backgroundColor: spec.hex,
                        boxShadow: `0 0 10px ${spec.hex}`,
                      }}
                    />
                    <span className="font-bold text-sm text-slate-900 dark:text-white">
                      {route.id} · Rank #{route.rank}
                    </span>
                  </div>
                  <span
                    className={`text-[10px] font-semibold px-2.5 py-0.5 rounded-full border ${spec.badgeClass}`}
                  >
                    {spec.label}
                  </span>
                </div>

                <div className="grid grid-cols-2 gap-2.5 text-xs font-mono mb-3 p-2.5 rounded-xl bg-slate-200/50 dark:bg-slate-900/70">
                  <div>
                    <span className="text-slate-500 dark:text-slate-400 block text-[10px] uppercase">
                      Length
                    </span>
                    <span className="font-bold text-slate-900 dark:text-white">
                      {route.length_m.toFixed(3)} m
                    </span>
                  </div>
                  <div>
                    <span className="text-slate-500 dark:text-slate-400 block text-[10px] uppercase">
                      Clearance
                    </span>
                    <span className="font-bold text-slate-900 dark:text-white">
                      {route.min_clearance_m.toFixed(3)} m
                    </span>
                  </div>
                </div>

                <div className="flex flex-wrap gap-1.5">
                  {Object.entries(route.validation.checks).map(([chk, ok]) => (
                    <span
                      key={chk}
                      className={`inline-flex items-center gap-1 text-[10px] px-2 py-0.5 rounded-md border font-medium ${
                        ok
                          ? "bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border-emerald-500/25"
                          : "bg-rose-500/10 text-rose-500 border-rose-500/25"
                      }`}
                    >
                      <FiCheck className="text-[9px]" /> {chk.replace("_", " ")}
                    </span>
                  ))}
                </div>
              </button>
            );
          })}
        </div>
      )}

      {result.rejected_routes && result.rejected_routes.length > 0 && (
        <div className="border-t border-slate-200/70 dark:border-slate-800/80 pt-3.5">
          <div className="text-xs font-semibold text-rose-500 dark:text-rose-400 mb-2 flex items-center gap-1.5">
            <FiXCircle /> Rejected Candidates ({result.rejected_routes.length})
          </div>
          <div className="flex flex-wrap gap-2">
            {result.rejected_routes.map((rej, idx) => (
              <div
                key={rej.id || idx}
                className="px-3 py-1.5 rounded-xl bg-rose-500/10 border border-rose-500/30 text-xs text-rose-600 dark:text-rose-300 font-mono"
              >
                {rej.id || `X${idx + 1}`}: failed [{rej.failed_checks.join(", ")}] ({rej.waypoints.length} pts)
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
