import { motion } from "framer-motion";
import {
  FiAward,
  FiCheck,
  FiCheckCircle,
  FiCompass,
  FiCpu,
  FiGitBranch,
  FiShield,
} from "react-icons/fi";
import { NavigationResult, ProcessStage } from "../types/navigation";

interface TimelineProps {
  stage: ProcessStage;
  result: NavigationResult | null;
}

const STEPS = [
  {
    key: "planning",
    title: "Planning",
    desc: "Interpret NL request & active constraints",
    icon: FiCpu,
  },
  {
    key: "thinking",
    title: "Tool Calling",
    desc: "Select deterministic planning & feasibility tools",
    icon: FiGitBranch,
  },
  {
    key: "generating",
    title: "Route Generation",
    desc: "3D lattice A*, detours & string-pulling",
    icon: FiCompass,
  },
  {
    key: "validating",
    title: "Validation",
    desc: "Exact segment-to-AABB clearance & bounds checks",
    icon: FiShield,
  },
  {
    key: "ranking",
    title: "Ranking",
    desc: "1.5 m distinctness filter & tie-breaking",
    icon: FiCheckCircle,
  },
  {
    key: "completed",
    title: "Recommendation",
    desc: "Return Rank 1 route with computed metrics",
    icon: FiAward,
  },
] as const;

export function Timeline({ stage, result }: TimelineProps) {
  const stageOrder: Record<ProcessStage, number> = {
    idle: -1,
    thinking: 1,
    planning: 0,
    generating: 2,
    validating: 3,
    ranking: 4,
    completed: 5,
    error: 3,
  };

  const activeOrder = stageOrder[stage];

  return (
    <div className="glass-panel rounded-2xl p-5 sm:p-6 flex flex-col gap-4 h-full">
      <div className="flex items-center justify-between pb-3 border-b border-slate-200/75 dark:border-slate-800/80">
        <h3 className="text-xs font-bold uppercase tracking-[0.14em] text-slate-700 dark:text-slate-200">
          Agent Execution Pipeline
        </h3>
        <span className="text-[11px] font-mono text-slate-500 dark:text-slate-400">
          {stage === "completed" ? "6/6 stages" : stage === "idle" ? "0/6 stages" : "In progress"}
        </span>
      </div>

      <div className="flex flex-col">
        {STEPS.map((step, idx) => {
          const Icon = step.icon;
          const isCompleted = stage === "completed" || activeOrder > idx;
          const isCurrent = activeOrder === idx && stage !== "completed" && stage !== "idle";

          return (
            <div key={step.key} className="flex gap-3.5 items-stretch">
              {/* Vertical Rail & Connected Node */}
              <div className="flex flex-col items-center">
                <div
                  className={`w-8 h-8 rounded-full border flex items-center justify-center shrink-0 transition-all ${
                    isCompleted
                      ? "bg-emerald-500/20 border-emerald-400/70 text-emerald-400 shadow-[0_0_14px_rgba(52,211,153,0.45)]"
                      : isCurrent
                        ? "bg-cyan-500/20 border-cyan-400 text-cyan-400 animate-pulse shadow-[0_0_18px_rgba(34,211,238,0.6)]"
                        : "bg-slate-100 dark:bg-slate-900 border-slate-300 dark:border-slate-700 text-slate-400"
                  }`}
                >
                  {isCompleted ? <FiCheck className="text-sm" /> : <Icon className="text-sm" />}
                </div>

                {idx < STEPS.length - 1 && (
                  <div
                    className={`w-0.5 flex-1 min-h-[18px] my-1 rounded-full ${
                      isCompleted
                        ? "bg-emerald-400/70"
                        : isCurrent
                          ? "flow-line-animated"
                          : "bg-slate-200 dark:bg-slate-800"
                    }`}
                  />
                )}
              </div>

              {/* Node Content Card */}
              <motion.div
                initial={{ opacity: 0, x: -6 }}
                animate={{ opacity: 1, x: 0 }}
                transition={{ delay: idx * 0.05 }}
                className={`flex-1 mb-2.5 rounded-xl px-3.5 py-2.5 border flex items-center justify-between gap-2 transition-all ${
                  isCompleted
                    ? "bg-emerald-500/10 border-emerald-500/35"
                    : isCurrent
                      ? "bg-cyan-500/15 border-cyan-500/50 shadow-sm shadow-cyan-500/20"
                      : "bg-slate-100/60 dark:bg-slate-950/55 border-slate-200/70 dark:border-slate-800/80"
                }`}
              >
                <div className="min-w-0">
                  <div className="text-xs font-bold text-slate-900 dark:text-white">
                    {step.title}
                  </div>
                  <div className="text-[11px] text-slate-500 dark:text-slate-400 truncate mt-0.5">
                    {step.desc}
                  </div>
                </div>

                {step.key === "completed" && result?.recommended_route_id && (
                  <span className="px-2.5 py-0.5 rounded-full text-[10px] font-mono font-semibold bg-emerald-500/20 text-emerald-500 dark:text-emerald-300 border border-emerald-500/40 shrink-0">
                    {result.recommended_route_id}
                  </span>
                )}
              </motion.div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
