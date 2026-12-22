import { motion } from "framer-motion";
import { FiAlertTriangle, FiCompass, FiCpu } from "react-icons/fi";
import ReactMarkdown from "react-markdown";
import { NavigationResult } from "../types/navigation";

interface ExplanationPanelProps {
  result: NavigationResult | null;
  error: string | null;
  onRetry?: () => void;
}

export function ExplanationPanel({ result, error, onRetry }: ExplanationPanelProps) {
  const recRoute =
    result?.routes.find((r) => r.id === result.recommended_route_id) ||
    result?.routes[0] ||
    null;

  const markdownContent = result
    ? [
        result.explanation,
        recRoute
          ? `\n\n- **Selected Route:** \`${recRoute.id}\` (Rank #${recRoute.rank})\n- **Computed Length:** \`${recRoute.length_m.toFixed(3)} m\`\n- **Minimum Clearance:** \`${recRoute.min_clearance_m.toFixed(3)} m\`\n- **Preference:** \`${result.preference}\``
          : "",
        result.shortfall
          ? `\n\n> **Shortfall (${result.shortfall.kind} / \`${result.shortfall.code}\`):** ${result.shortfall.reason}`
          : "",
        result.rejected_routes && result.rejected_routes.length > 0
          ? `\n\n- **Self-Correction:** Rejected \`${result.rejected_routes.length}\` invalid candidate(s) (${result.rejected_routes.map((r) => `${r.id || "candidate"}: ${r.failed_checks.join(", ")}`).join("; ")}).`
          : "",
      ]
        .filter(Boolean)
        .join("")
    : "";

  return (
    <motion.div
      initial={{ opacity: 0, y: 12 }}
      animate={{ opacity: 1, y: 0 }}
      className="glass-panel rounded-2xl p-5 sm:p-6 flex flex-col gap-4 h-full"
    >
      <div className="flex items-center justify-between gap-2 border-b border-slate-200/75 dark:border-slate-800/80 pb-3.5">
        <div className="flex items-center gap-3">
          <div className="w-9 h-9 rounded-xl bg-gradient-to-br from-emerald-400 via-cyan-500 to-blue-600 flex items-center justify-center text-white shadow-lg shadow-emerald-500/20 ring-1 ring-white/20">
            <FiCpu className="text-base" />
          </div>
          <div>
            <h3 className="text-sm font-bold text-slate-900 dark:text-white tracking-tight">
              🤖 AI Decision
            </h3>
            <p className="text-[11px] text-slate-500 dark:text-slate-400">
              Grounded in deterministic validation & computed 3D metrics
            </p>
          </div>
        </div>

        {result && (
          <span className="text-[11px] font-mono font-semibold px-2.5 py-1 rounded-full bg-slate-100 dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 text-slate-600 dark:text-cyan-300">
            schema v{result.schema_version}
          </span>
        )}
      </div>

      {error && (
        <div className="rounded-xl bg-rose-500/10 border border-rose-500/35 p-3.5 flex items-center justify-between gap-3 text-xs text-rose-500 dark:text-rose-300">
          <div className="flex items-center gap-2.5">
            <FiAlertTriangle className="shrink-0 text-base" />
            <span className="leading-relaxed">{error}</span>
          </div>
          {onRetry && (
            <button
              type="button"
              onClick={onRetry}
              className="px-3 py-1.5 rounded-lg bg-rose-500/20 hover:bg-rose-500/30 font-semibold shrink-0 transition-colors"
            >
              Retry
            </button>
          )}
        </div>
      )}

      {result ? (
        <div className="prose prose-sm dark:prose-invert max-w-none text-slate-700 dark:text-slate-200 leading-7 [&_p]:mb-3 [&_ul]:space-y-1.5 [&_code]:px-1.5 [&_code]:py-0.5 [&_code]:rounded-md [&_code]:font-mono [&_code]:text-xs [&_code]:bg-slate-200/75 dark:[&_code]:bg-slate-800/90 [&_code]:text-cyan-700 dark:[&_code]:text-cyan-300 [&_blockquote]:border-l-2 [&_blockquote]:border-amber-400 [&_blockquote]:pl-3.5 [&_blockquote]:py-1 [&_blockquote]:bg-amber-500/5 [&_blockquote]:rounded-r-lg [&_blockquote]:text-amber-700 dark:[&_blockquote]:text-amber-300">
          <ReactMarkdown>{markdownContent}</ReactMarkdown>
        </div>
      ) : (
        <div className="flex-1 rounded-xl border border-dashed border-slate-300/80 dark:border-slate-800 bg-slate-100/50 dark:bg-slate-950/45 p-6 flex flex-col items-center justify-center text-center gap-2.5 min-h-[180px]">
          <div className="w-10 h-10 rounded-full bg-cyan-500/10 border border-cyan-500/25 flex items-center justify-center text-cyan-500">
            <FiCompass className="text-lg" />
          </div>
          <p className="text-sm font-semibold text-slate-700 dark:text-slate-200">
            Awaiting Mission Execution
          </p>
          <p className="text-xs text-slate-500 dark:text-slate-400 max-w-sm leading-relaxed">
            Run <span className="font-semibold text-cyan-600 dark:text-cyan-400">Generate Routes</span>{" "}
            to inspect the agent&apos;s deterministic reasoning, metric trade-offs, and route recommendation.
          </p>
        </div>
      )}
    </motion.div>
  );
}
