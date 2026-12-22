import { AnimatePresence, motion } from "framer-motion";
import { FiCheck, FiCpu, FiLoader } from "react-icons/fi";
import { ProcessStage } from "../types/navigation";

interface ProcessViewerProps {
  stage: ProcessStage;
  loading: boolean;
}

const PROCESS_STEPS: Array<{ key: ProcessStage; label: string }> = [
  { key: "thinking", label: "Thinking..." },
  { key: "planning", label: "Planning..." },
  { key: "generating", label: "Generating Routes..." },
  { key: "validating", label: "Validating..." },
  { key: "ranking", label: "Ranking..." },
  { key: "completed", label: "Completed" },
];

export function ProcessViewer({ stage, loading }: ProcessViewerProps) {
  const currentIdx = PROCESS_STEPS.findIndex((s) => s.key === stage);
  const progressPct =
    stage === "completed"
      ? 100
      : currentIdx >= 0
        ? Math.round((currentIdx / (PROCESS_STEPS.length - 1)) * 100)
        : 0;

  return (
    <div className="glass-panel rounded-2xl p-4 sm:p-5">
      <div className="flex flex-wrap items-center justify-between gap-2 mb-4">
        <div className="flex items-center gap-2">
          <span className="w-7 h-7 rounded-lg bg-cyan-500/15 border border-cyan-500/30 flex items-center justify-center text-cyan-500">
            <FiCpu className={loading ? "animate-pulse" : ""} />
          </span>
          <span className="text-xs font-bold uppercase tracking-[0.14em] text-slate-700 dark:text-slate-200">
            Navigation Process Viewer
          </span>
        </div>

        <AnimatePresence mode="wait">
          <motion.span
            key={stage}
            initial={{ opacity: 0, y: -4 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: 4 }}
            className={`text-[11px] font-mono font-semibold px-3 py-1 rounded-full border ${
              stage === "completed"
                ? "bg-emerald-500/15 text-emerald-500 dark:text-emerald-300 border-emerald-500/40 shadow-[0_0_16px_-4px_rgba(52,211,153,0.5)]"
                : stage === "error"
                  ? "bg-rose-500/15 text-rose-500 dark:text-rose-300 border-rose-500/40 shadow-[0_0_16px_-4px_rgba(244,63,94,0.5)]"
                  : stage === "idle"
                    ? "bg-slate-500/10 text-slate-500 dark:text-slate-400 border-slate-500/30"
                    : "bg-cyan-500/15 text-cyan-600 dark:text-cyan-300 border-cyan-500/40 shadow-[0_0_16px_-4px_rgba(34,211,238,0.5)]"
            }`}
          >
            {stage === "idle"
              ? "Ready"
              : stage === "error"
                ? "Attention Required"
                : PROCESS_STEPS[currentIdx]?.label || stage}
          </motion.span>
        </AnimatePresence>
      </div>

      {/* Connected Stepper */}
      <div className="relative">
        {/* Horizontal Connecting Track (Desktop) */}
        <div className="hidden lg:block absolute top-4 left-[8%] right-[8%] h-0.5 bg-slate-200 dark:bg-slate-800 rounded-full overflow-hidden">
          <motion.div
            className="h-full bg-gradient-to-r from-cyan-400 via-blue-500 to-emerald-400"
            initial={{ width: "0%" }}
            animate={{ width: `${progressPct}%` }}
            transition={{ duration: 0.35, ease: "easeOut" }}
          />
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3 relative z-10">
          {PROCESS_STEPS.map((step, idx) => {
            const isActive = step.key === stage && loading;
            const isDone =
              stage === "completed" ||
              (currentIdx > idx && stage !== "idle" && stage !== "error");

            return (
              <motion.div
                key={step.key}
                animate={{ y: isActive ? -2 : 0 }}
                className="flex flex-col items-center text-center gap-2"
              >
                <div
                  className={`w-8 h-8 rounded-full border flex items-center justify-center text-xs font-mono transition-all ${
                    isActive
                      ? "bg-cyan-500/20 border-cyan-400 text-cyan-400 shadow-[0_0_18px_rgba(34,211,238,0.65)] ring-4 ring-cyan-500/15"
                      : isDone
                        ? "bg-emerald-500/20 border-emerald-400 text-emerald-400 shadow-[0_0_14px_rgba(52,211,153,0.4)]"
                        : "bg-slate-100 dark:bg-slate-900 border-slate-300 dark:border-slate-700 text-slate-400"
                  }`}
                >
                  {isActive ? (
                    <FiLoader className="animate-spin" />
                  ) : isDone ? (
                    <FiCheck className="font-bold" />
                  ) : (
                    <span>{idx + 1}</span>
                  )}
                </div>

                <span
                  className={`text-[11px] font-medium leading-tight px-2 py-1 rounded-lg border w-full truncate ${
                    isActive
                      ? "bg-cyan-500/10 border-cyan-500/35 text-cyan-600 dark:text-cyan-300 font-semibold"
                      : isDone
                        ? "bg-emerald-500/10 border-emerald-500/30 text-emerald-600 dark:text-emerald-300"
                        : "bg-slate-100/60 dark:bg-slate-950/40 border-slate-200/70 dark:border-slate-800/70 text-slate-500 dark:text-slate-400"
                  }`}
                >
                  {step.label}
                </span>
              </motion.div>
            );
          })}
        </div>
      </div>
    </div>
  );
}
