import { AnimatePresence, motion } from "framer-motion";
import { ChangeEvent, useRef, useState } from "react";
import {
  FiChevronLeft,
  FiChevronRight,
  FiClock,
  FiCopy,
  FiDownload,
  FiFile,
  FiLayers,
  FiMessageSquare,
  FiNavigation,
  FiTrash2,
  FiUpload,
  FiZap,
} from "react-icons/fi";
import ReactMarkdown from "react-markdown";
import {
  ExecutionHistoryItem,
  NavigationResult,
  SceneDefinition,
} from "../types/navigation";

interface ControlPanelProps {
  scenes: string[];
  selectedScene: string;
  onSelectScene: (name: string) => void;
  uploadedScene: { name: string; data: SceneDefinition } | null;
  onUploadScene: (name: string, data: SceneDefinition) => void;
  onClearUpload: () => void;
  prompt: string;
  onPromptChange: (val: string) => void;
  useSession: boolean;
  onToggleSession: (val: boolean) => void;
  sessionId: string;
  loading: boolean;
  onGenerate: () => void;
  sceneDefinition: SceneDefinition;
  history: ExecutionHistoryItem[];
  onRestoreHistory: (item: ExecutionHistoryItem) => void;
  onClearHistory: () => void;
  onToastError: (title: string, desc?: string) => void;
  result?: NavigationResult | null;
  onCopyJson?: () => void;
  onDownloadJson?: () => void;
}

const PROMPT_PRESETS = [
  "Find three routes and recommend the shortest.",
  "Use case B obstacles and limit altitude to 4 m.",
  "Now find the route with the greatest clearance among the feasible routes.",
];

function formatHistoryTime(iso: string): string {
  try {
    return new Date(iso).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
  } catch {
    return "";
  }
}

export function ControlPanel({
  scenes,
  selectedScene,
  onSelectScene,
  uploadedScene,
  onUploadScene,
  onClearUpload,
  prompt,
  onPromptChange,
  useSession,
  onToggleSession,
  sessionId,
  loading,
  onGenerate,
  sceneDefinition,
  history,
  onRestoreHistory,
  onClearHistory,
  onToastError,
  result = null,
  onCopyJson,
  onDownloadJson,
}: ControlPanelProps) {
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [collapsed, setCollapsed] = useState(false);
  const [activeTab, setActiveTab] = useState<"mission" | "logs">("mission");

  const handleFileChange = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const text = await file.text();
      const parsed = JSON.parse(text) as SceneDefinition;
      if (!parsed.bounds || !parsed.start || !parsed.goal || !Array.isArray(parsed.obstacles)) {
        throw new Error("Missing required scene fields (bounds, start, goal, obstacles).");
      }
      onUploadScene(file.name, parsed);
    } catch (err) {
      onToastError(
        "Invalid Scene JSON",
        err instanceof Error ? err.message : "Could not parse uploaded file."
      );
    } finally {
      e.target.value = "";
    }
  };

  if (collapsed) {
    return (
      <button
        type="button"
        onClick={() => setCollapsed(false)}
        className="pointer-events-auto glass-panel rounded-2xl px-3 py-2.5 border border-cyan-500/35 flex items-center gap-2 text-xs font-bold text-slate-800 dark:text-cyan-300 hover:border-cyan-400 shadow-xl"
        title="Expand Mission Setup"
      >
        <FiLayers className="text-cyan-400" />
        <span className="hidden sm:inline">Mission Setup</span>
        <FiChevronRight />
      </button>
    );
  }

  return (
    <motion.div
      initial={{ opacity: 0, x: -12 }}
      animate={{ opacity: 1, x: 0 }}
      className="pointer-events-auto w-[315px] sm:w-[335px] max-h-[calc(100vh-11.5rem)] glass-panel rounded-2xl border border-cyan-500/25 flex flex-col overflow-hidden shadow-2xl"
    >
      {/* Panel Header + Collapse Toggle */}
      <div className="px-4 py-2.5 border-b border-slate-200/75 dark:border-slate-800/80 flex items-center justify-between gap-2 shrink-0">
        <div className="flex items-center gap-1 bg-slate-100/90 dark:bg-slate-950/80 p-0.5 rounded-lg border border-slate-200/80 dark:border-slate-800">
          <button
            type="button"
            onClick={() => setActiveTab("mission")}
            className={`px-2.5 py-1 rounded-md text-[11px] font-semibold flex items-center gap-1 transition-all ${
              activeTab === "mission"
                ? "bg-cyan-500/20 text-cyan-600 dark:text-cyan-300 border border-cyan-500/35"
                : "text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white border border-transparent"
            }`}
          >
            <FiMessageSquare className="text-xs" /> Command
          </button>
          <button
            type="button"
            onClick={() => setActiveTab("logs")}
            className={`px-2.5 py-1 rounded-md text-[11px] font-semibold flex items-center gap-1 transition-all ${
              activeTab === "logs"
                ? "bg-cyan-500/20 text-cyan-600 dark:text-cyan-300 border border-cyan-500/35"
                : "text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white border border-transparent"
            }`}
          >
            <FiClock className="text-xs" /> Intel ({history.length})
          </button>
        </div>

        <button
          type="button"
          onClick={() => setCollapsed(true)}
          className="p-1.5 rounded-lg text-slate-400 hover:text-cyan-400 hover:bg-slate-800/50 transition-colors"
          title="Collapse Mission Panel"
          aria-label="Collapse Mission Panel"
        >
          <FiChevronLeft />
        </button>
      </div>

      {/* Scrollable Inner Body */}
      <div className="p-4 overflow-y-auto flex-1 flex flex-col gap-3.5">
        <AnimatePresence mode="wait">
          {activeTab === "mission" ? (
            <motion.div
              key="mission-tab"
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              className="flex flex-col gap-3.5"
            >
              {/* Scene Selector + Upload */}
              <div className="space-y-1.5">
                <div className="flex items-center justify-between">
                  <label className="text-[11px] font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                    Environment Scene
                  </label>
                  <span className="text-[10px] font-mono text-cyan-500">
                    {sceneDefinition.obstacles.length} obstacle(s)
                  </span>
                </div>
                <div className="flex gap-1.5 items-center">
                  <select
                    value={selectedScene}
                    onChange={(e) => onSelectScene(e.target.value)}
                    disabled={loading}
                    className="flex-1 h-9 rounded-xl bg-slate-100/90 dark:bg-slate-950/90 border border-slate-200/90 dark:border-slate-800 px-2.5 text-xs font-medium text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-cyan-500/50"
                  >
                    {scenes.map((sceneName) => (
                      <option key={sceneName} value={sceneName}>
                        {sceneName.replace(".json", "")} ({sceneName})
                      </option>
                    ))}
                  </select>

                  <input
                    ref={fileInputRef}
                    type="file"
                    accept=".json,application/json"
                    onChange={handleFileChange}
                    className="hidden"
                  />
                  <button
                    type="button"
                    onClick={() => fileInputRef.current?.click()}
                    disabled={loading}
                    className="h-9 px-2.5 rounded-xl bg-slate-100/90 hover:bg-slate-200/80 dark:bg-slate-900/90 dark:hover:bg-slate-800 border border-slate-200/90 dark:border-slate-700/80 text-xs font-semibold text-slate-700 dark:text-slate-200 flex items-center gap-1"
                    title="Upload custom scene JSON"
                  >
                    <FiUpload className="text-cyan-500" />
                    Upload
                  </button>
                </div>

                {uploadedScene && (
                  <div className="flex items-center justify-between px-2.5 py-1.5 rounded-lg bg-cyan-500/10 border border-cyan-500/35 text-[11px] text-cyan-600 dark:text-cyan-300">
                    <span className="flex items-center gap-1 truncate">
                      <FiFile className="shrink-0" /> {uploadedScene.name}
                    </span>
                    <button
                      type="button"
                      onClick={onClearUpload}
                      className="text-[10px] font-semibold underline ml-2 shrink-0"
                    >
                      Clear
                    </button>
                  </div>
                )}
              </div>

              {/* Compact Constraint Chips */}
              <div className="grid grid-cols-3 gap-1.5 text-center">
                {[
                  { label: "ALT CAP", value: `${sceneDefinition.max_altitude}m` },
                  { label: "CLEARANCE", value: `${sceneDefinition.clearance}m` },
                  { label: "MAX DIST", value: `${sceneDefinition.max_distance}m` },
                ].map((stat) => (
                  <div
                    key={stat.label}
                    className="rounded-xl bg-slate-100/85 dark:bg-slate-950/75 border border-slate-200/80 dark:border-slate-800/80 py-1.5 px-2"
                  >
                    <div className="text-[9px] font-semibold uppercase text-slate-500">
                      {stat.label}
                    </div>
                    <div className="text-xs telemetry-mono font-bold text-slate-900 dark:text-white">
                      {stat.value}
                    </div>
                  </div>
                ))}
              </div>

              {/* Chat-Style Mission Command Input */}
              <div className="space-y-2">
                <label className="block text-[11px] font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                  Mission Command
                </label>
                <div className="rounded-xl bg-slate-100/90 dark:bg-slate-950/90 border border-slate-200/90 dark:border-slate-800 focus-within:border-cyan-500/60 focus-within:ring-2 focus-within:ring-cyan-500/30 p-2.5">
                  <textarea
                    rows={2}
                    value={prompt}
                    onChange={(e) => onPromptChange(e.target.value)}
                    disabled={loading}
                    placeholder="Find three routes and recommend the shortest."
                    className="w-full bg-transparent text-xs sm:text-[13px] text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none resize-none leading-relaxed"
                  />
                  <div className="flex items-center justify-between pt-1.5 border-t border-slate-200/60 dark:border-slate-800/70">
                    <span className="text-[10px] font-mono text-slate-400">
                      LLM + Deterministic A*
                    </span>
                    <button
                      type="button"
                      disabled={loading}
                      onClick={onGenerate}
                      className="px-2.5 py-1 rounded-lg bg-cyan-500/15 hover:bg-cyan-500/25 border border-cyan-500/40 text-[11px] font-semibold text-cyan-600 dark:text-cyan-300 flex items-center gap-1 disabled:opacity-50"
                    >
                      <FiNavigation className="text-[10px]" /> Send
                    </button>
                  </div>
                </div>

                {/* Example Command Chips */}
                <div className="flex flex-col gap-1">
                  {PROMPT_PRESETS.map((preset, idx) => {
                    const isSelected = prompt.trim() === preset;
                    return (
                      <button
                        key={idx}
                        type="button"
                        disabled={loading}
                        onClick={() => onPromptChange(preset)}
                        className={`text-[11px] px-2.5 py-1.5 rounded-lg border flex items-center gap-1.5 text-left transition-all ${
                          isSelected
                            ? "bg-cyan-500/15 border-cyan-500/50 text-cyan-600 dark:text-cyan-300 font-semibold"
                            : "bg-slate-100/70 hover:bg-cyan-500/10 dark:bg-slate-900/70 dark:hover:bg-cyan-500/15 text-slate-600 dark:text-slate-300 border-slate-200/70 dark:border-slate-800"
                        }`}
                      >
                        <FiZap className="text-cyan-500 shrink-0 text-[10px]" />
                        <span className="truncate">{preset}</span>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Session Persistence Toggle */}
              <label className="flex items-center justify-between gap-2 px-3 py-2 rounded-xl bg-slate-100/85 dark:bg-slate-950/75 border border-slate-200/80 dark:border-slate-800/80 cursor-pointer">
                <div className="min-w-0">
                  <div className="text-[11px] font-semibold text-slate-800 dark:text-slate-200">
                    Multi-Turn Session Memory
                  </div>
                  <div className="text-[10px] font-mono text-slate-500 dark:text-cyan-300/80 truncate">
                    {sessionId}
                  </div>
                </div>

                <div className="relative inline-flex items-center shrink-0">
                  <input
                    type="checkbox"
                    checked={useSession}
                    onChange={(e) => onToggleSession(e.target.checked)}
                    className="sr-only peer"
                  />
                  <div className="w-9 h-5 rounded-full bg-slate-300 dark:bg-slate-800 peer-checked:bg-gradient-to-r peer-checked:from-cyan-500 peer-checked:to-blue-600 transition-colors" />
                  <div className="absolute left-0.5 top-0.5 w-4 h-4 rounded-full bg-white shadow transition-transform peer-checked:translate-x-4" />
                </div>
              </label>
            </motion.div>
          ) : (
            <motion.div
              key="logs-tab"
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              className="flex flex-col gap-3"
            >
              {/* AI Decision Summary + Copy/Download */}
              {result && (
                <div className="rounded-xl bg-slate-100/80 dark:bg-slate-950/75 border border-slate-200/80 dark:border-slate-800 p-3 flex flex-col gap-2">
                  <div className="flex items-center justify-between">
                    <span className="text-[11px] font-bold text-slate-800 dark:text-white">
                      🤖 AI Decision
                    </span>
                    <div className="flex items-center gap-1.5">
                      {onCopyJson && (
                        <button
                          type="button"
                          onClick={onCopyJson}
                          className="p-1.5 rounded-lg bg-slate-200/70 dark:bg-slate-800 text-slate-600 dark:text-cyan-300 hover:bg-cyan-500/20"
                          title="Copy JSON"
                        >
                          <FiCopy className="text-xs" />
                        </button>
                      )}
                      {onDownloadJson && (
                        <button
                          type="button"
                          onClick={onDownloadJson}
                          className="p-1.5 rounded-lg bg-cyan-500/15 text-cyan-600 dark:text-cyan-300 hover:bg-cyan-500/25"
                          title="Download Result JSON"
                        >
                          <FiDownload className="text-xs" />
                        </button>
                      )}
                    </div>
                  </div>
                  <div className="prose prose-xs dark:prose-invert text-[11px] text-slate-600 dark:text-slate-300 leading-relaxed">
                    <ReactMarkdown>{result.explanation}</ReactMarkdown>
                  </div>
                </div>
              )}

              {/* Execution History */}
              <div className="flex items-center justify-between">
                <span className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
                  Recent Runs ({history.length})
                </span>
                {history.length > 0 && (
                  <button
                    type="button"
                    onClick={onClearHistory}
                    className="text-[11px] text-slate-400 hover:text-rose-400 flex items-center gap-1"
                  >
                    <FiTrash2 /> Clear
                  </button>
                )}
              </div>

              {history.length === 0 ? (
                <p className="text-xs text-slate-500 dark:text-slate-400 py-2">
                  No runs yet. Launch a mission to record history.
                </p>
              ) : (
                <div className="flex flex-col gap-1.5">
                  {history.map((item) => {
                    const badgeColor =
                      item.result.status === "ok"
                        ? "bg-emerald-500/15 text-emerald-400 border-emerald-500/35"
                        : item.result.status === "infeasible"
                          ? "bg-amber-500/15 text-amber-400 border-amber-500/35"
                          : "bg-rose-500/15 text-rose-400 border-rose-500/35";
                    return (
                      <button
                        key={item.id}
                        type="button"
                        onClick={() => onRestoreHistory(item)}
                        className="text-left p-2.5 rounded-xl bg-slate-100/75 hover:bg-slate-200/80 dark:bg-slate-950/65 dark:hover:bg-slate-900 border border-slate-200/70 dark:border-slate-800/80"
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-[11px] font-semibold text-slate-800 dark:text-slate-100 truncate">
                            {item.sceneName} · {item.result.recommended_route_id || "No route"}
                          </span>
                          <div className="flex items-center gap-1 shrink-0">
                            <span className="text-[9px] font-mono text-slate-400">
                              {formatHistoryTime(item.timestamp)}
                            </span>
                            <span className={`px-1.5 py-0.5 rounded-full text-[9px] font-mono border ${badgeColor}`}>
                              {item.result.status}
                            </span>
                          </div>
                        </div>
                        <p className="text-[10px] text-slate-500 dark:text-slate-400 truncate mt-0.5">
                          {item.request}
                        </p>
                      </button>
                    );
                  })}
                </div>
              )}
            </motion.div>
          )}
        </AnimatePresence>
      </div>
    </motion.div>
  );
}
