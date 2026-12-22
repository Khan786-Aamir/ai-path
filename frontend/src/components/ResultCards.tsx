import { AnimatePresence, motion } from "framer-motion";
import {
  FiActivity,
  FiAward,
  FiCheckSquare,
  FiCopy,
  FiDownload,
  FiMaximize2,
  FiNavigation2,
  FiRepeat,
  FiShield,
} from "react-icons/fi";
import { NavigationResult } from "../types/navigation";

interface ResultCardsProps {
  result: NavigationResult | null;
  onCopyJson: () => void;
  onDownloadJson: () => void;
}

export function ResultCards({ result, onCopyJson, onDownloadJson }: ResultCardsProps) {
  const recRoute =
    result?.routes.find((r) => r.id === result.recommended_route_id) ||
    result?.routes[0] ||
    null;

  const statusChip = !result
    ? {
        label: "IDLE",
        cls: "bg-slate-500/15 text-slate-500 dark:text-slate-400 border-slate-500/30",
      }
    : result.status === "ok" || result.status === "partial"
      ? {
          label: "SUCCESS",
          cls: "bg-emerald-500/15 text-emerald-500 dark:text-emerald-300 border-emerald-500/40 shadow-[0_0_12px_-2px_rgba(52,211,153,0.55)]",
        }
      : {
          label: "FAILED",
          cls: "bg-rose-500/15 text-rose-500 dark:text-rose-300 border-rose-500/40 shadow-[0_0_12px_-2px_rgba(244,63,94,0.55)]",
        };

  const cards = [
    {
      label: "Recommended Route",
      value: result?.recommended_route_id || "—",
      icon: FiAward,
      accent: "from-emerald-500/20 to-teal-500/10 text-emerald-400 border-emerald-500/35",
    },
    {
      label: "Distance",
      value: recRoute ? `${recRoute.length_m.toFixed(3)} m` : "—",
      icon: FiNavigation2,
      accent: "from-cyan-500/20 to-blue-500/10 text-cyan-400 border-cyan-500/35",
    },
    {
      label: "Clearance",
      value: recRoute ? `${recRoute.min_clearance_m.toFixed(3)} m` : "—",
      icon: FiShield,
      accent: "from-orange-500/20 to-amber-500/10 text-orange-400 border-orange-500/35",
    },
    {
      label: "Status",
      value: result ? result.status.toUpperCase() : "IDLE",
      chip: statusChip,
      icon: FiActivity,
      accent:
        result?.status === "ok"
          ? "from-emerald-500/20 to-green-500/10 text-emerald-400 border-emerald-500/35"
          : result?.status === "infeasible" || result?.status === "error"
            ? "from-rose-500/20 to-red-500/10 text-rose-400 border-rose-500/35"
            : "from-blue-500/20 to-indigo-500/10 text-blue-400 border-blue-500/35",
    },
    {
      label: "Attempts",
      value: result ? String(result.attempts) : "0",
      icon: FiRepeat,
      accent: "from-violet-500/20 to-purple-500/10 text-violet-400 border-violet-500/35",
    },
    {
      label: "Maximum Attempts",
      value: String(result?.max_attempts ?? 12),
      icon: FiMaximize2,
      accent: "from-slate-500/20 to-slate-600/10 text-slate-400 dark:text-slate-300 border-slate-500/35",
    },
  ];

  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-xs font-bold uppercase tracking-[0.14em] text-slate-700 dark:text-slate-200 flex items-center gap-2">
          <FiCheckSquare className="text-cyan-500" />
          Telemetry & Output Metrics
        </h2>
        <div className="flex items-center gap-2">
          <button
            type="button"
            disabled={!result}
            onClick={onCopyJson}
            className="h-9 px-3.5 rounded-xl text-xs font-semibold bg-slate-100/90 hover:bg-slate-200/80 dark:bg-slate-900/90 dark:hover:bg-slate-800 border border-slate-200/90 dark:border-slate-700/80 hover:border-cyan-500/40 text-slate-700 dark:text-slate-200 disabled:opacity-40 disabled:cursor-not-allowed flex items-center gap-1.5 shadow-sm"
          >
            <FiCopy className="text-cyan-500" /> Copy JSON
          </button>
          <button
            type="button"
            disabled={!result}
            onClick={onDownloadJson}
            className="h-9 px-3.5 rounded-xl text-xs font-semibold bg-cyan-500/12 hover:bg-cyan-500/22 border border-cyan-500/40 hover:border-cyan-400 text-cyan-700 dark:text-cyan-300 disabled:opacity-40 disabled:cursor-not-allowed flex items-center gap-1.5 shadow-sm"
          >
            <FiDownload /> Download Result JSON
          </button>
        </div>
      </div>

      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3.5">
        {cards.map((card, idx) => {
          const Icon = card.icon;
          return (
            <motion.div
              key={card.label}
              initial={{ opacity: 0, y: 12 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ delay: idx * 0.04 }}
              whileHover={{ y: -3 }}
              className="glass-panel rounded-2xl p-4 flex flex-col justify-between gap-3 border border-slate-200/75 dark:border-slate-800/85 hover:border-cyan-500/35 transition-all"
            >
              <div className="flex items-center justify-between gap-2">
                <span className="text-[11px] font-semibold text-slate-500 dark:text-slate-400 leading-tight">
                  {card.label}
                </span>
                <span
                  className={`w-7 h-7 rounded-lg bg-gradient-to-br border flex items-center justify-center shrink-0 ${card.accent}`}
                >
                  <Icon className="text-xs" />
                </span>
              </div>

              <div className="flex items-end justify-between gap-2 min-w-0">
                <AnimatePresence mode="wait">
                  <motion.div
                    key={card.value}
                    initial={{ opacity: 0, y: 4 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={{ opacity: 0, y: -4 }}
                    transition={{ duration: 0.22 }}
                    className="text-xl font-bold font-mono tracking-tight text-slate-900 dark:text-white truncate"
                  >
                    {card.value}
                  </motion.div>
                </AnimatePresence>

                {card.chip && (
                  <span
                    className={`px-2 py-0.5 rounded-full text-[9px] font-mono font-bold border shrink-0 ${card.chip.cls}`}
                  >
                    {card.chip.label}
                  </span>
                )}
              </div>
            </motion.div>
          );
        })}
      </div>
    </div>
  );
}
