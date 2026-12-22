import { motion } from "framer-motion";
import { FiCompass, FiCpu, FiMoon, FiRefreshCw, FiSun } from "react-icons/fi";

interface NavbarProps {
  page: "landing" | "dashboard";
  onNavigate: (page: "landing" | "dashboard") => void;
  theme: "dark" | "light";
  onToggleTheme: () => void;
  apiOnline: boolean | null;
  onResetSession?: () => void;
  lowGraphics?: boolean;
  onToggleLowGraphics?: () => void;
}

export function Navbar({
  page,
  onNavigate,
  theme,
  onToggleTheme,
  apiOnline,
  onResetSession,
  lowGraphics = false,
  onToggleLowGraphics,
}: NavbarProps) {
  return (
    <header className="sticky top-0 z-40 border-b border-slate-200/75 dark:border-cyan-500/15 bg-white/80 dark:bg-[#020512]/80 backdrop-blur-2xl shadow-[0_8px_36px_-14px_rgba(6,182,212,0.3)]">
      <div className="pointer-events-none absolute inset-x-0 bottom-0 h-px bg-gradient-to-r from-transparent via-cyan-400/55 to-transparent" />

      <div className="max-w-7xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between gap-3">
        <button
          type="button"
          onClick={() => onNavigate("landing")}
          className="flex items-center gap-3 group text-left rounded-xl pr-2 py-1"
        >
          <motion.div
            whileHover={{ rotate: 15, scale: 1.04 }}
            transition={{ duration: 0.2 }}
            className="w-9 h-9 rounded-xl bg-gradient-to-br from-cyan-400 via-blue-500 to-violet-600 flex items-center justify-center shadow-lg shadow-cyan-500/30 ring-1 ring-white/25"
          >
            <FiCompass className="text-white text-lg" />
          </motion.div>
          <div>
            <div className="font-extrabold tracking-tight text-slate-900 dark:text-white flex items-center gap-1.5 text-sm sm:text-base">
              PathPilot{" "}
              <span className="bg-gradient-to-r from-cyan-400 via-blue-400 to-violet-400 bg-clip-text text-transparent">
                AI
              </span>
            </div>
            <p className="text-[11px] text-slate-500 dark:text-slate-400 hidden sm:block tracking-tight">
              Autonomous 3D Navigation Agent
            </p>
          </div>
        </button>

        <nav className="flex items-center gap-1.5 sm:gap-2">
          {/* Segmented Control */}
          <div className="relative flex items-center bg-slate-100/90 dark:bg-slate-900/90 p-1 rounded-xl border border-slate-200/90 dark:border-slate-800 shadow-inner">
            {(
              [
                { key: "landing", label: "Overview" },
                { key: "dashboard", label: "3D Studio" },
              ] as const
            ).map((tab) => {
              const active = page === tab.key;
              return (
                <button
                  key={tab.key}
                  type="button"
                  onClick={() => onNavigate(tab.key)}
                  className={`relative z-10 px-3 sm:px-3.5 py-1.5 rounded-lg text-xs font-semibold transition-colors duration-200 ${
                    active
                      ? tab.key === "dashboard"
                        ? "text-white"
                        : "text-slate-900 dark:text-white"
                      : "text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white"
                  }`}
                >
                  {active && (
                    <motion.span
                      layoutId="nav-active-pill"
                      transition={{ type: "spring", stiffness: 420, damping: 32 }}
                      className={`absolute inset-0 -z-10 rounded-lg ${
                        tab.key === "dashboard"
                          ? "bg-gradient-to-r from-cyan-500 via-blue-600 to-violet-600 shadow-md shadow-cyan-500/25"
                          : "bg-white dark:bg-slate-800 shadow-sm border border-slate-200/70 dark:border-slate-700/80"
                      }`}
                    />
                  )}
                  {tab.label}
                </button>
              );
            })}
          </div>

          {/* API Status Badge */}
          <div
            className="hidden md:flex items-center gap-2 px-3 py-1.5 rounded-xl bg-slate-100/90 dark:bg-slate-900/90 border border-slate-200/80 dark:border-slate-800 text-xs"
            title="FastAPI Backend Connection"
          >
            <span className="relative flex h-2 w-2">
              {apiOnline === true && (
                <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-emerald-400 opacity-75" />
              )}
              <span
                className={`relative inline-flex rounded-full h-2 w-2 ${
                  apiOnline === true
                    ? "bg-emerald-400 shadow-[0_0_8px_rgba(34,197,94,0.9)]"
                    : apiOnline === false
                      ? "bg-rose-500"
                      : "bg-amber-400 animate-pulse"
                }`}
              />
            </span>
            <span className="text-slate-700 dark:text-slate-300 font-medium telemetry-mono text-[11px]">
              {apiOnline === true
                ? "API Online"
                : apiOnline === false
                  ? "API Offline"
                  : "Checking..."}
            </span>
          </div>

          {/* Low-Graphics / 60 FPS Performance Toggle */}
          {onToggleLowGraphics && (
            <button
              type="button"
              onClick={onToggleLowGraphics}
              className={`hidden sm:flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl text-[11px] font-mono font-semibold border transition-all ${
                lowGraphics
                  ? "bg-amber-500/15 border-amber-500/40 text-amber-600 dark:text-amber-300"
                  : "bg-slate-100/90 dark:bg-slate-900/90 border-slate-200/90 dark:border-slate-800 text-slate-600 dark:text-slate-300 hover:border-cyan-500/40"
              }`}
              title="Toggle 3D post-processing & particle density for 60 FPS battery mode"
            >
              <FiCpu className={lowGraphics ? "text-amber-400" : "text-cyan-400"} />
              <span>{lowGraphics ? "Eco 3D" : "HQ 3D"}</span>
            </button>
          )}

          {page === "dashboard" && onResetSession && (
            <button
              type="button"
              onClick={onResetSession}
              className="group flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-semibold bg-slate-100/90 hover:bg-slate-200/80 dark:bg-slate-900/90 dark:hover:bg-slate-800 border border-slate-200/90 dark:border-slate-800 hover:border-cyan-500/40 text-slate-700 dark:text-slate-200 shadow-sm hover:-translate-y-0.5"
              title="Reset multi-turn navigation session"
            >
              <FiRefreshCw className="text-cyan-500 group-hover:rotate-90 transition-transform duration-300" />
              <span className="hidden sm:inline">Reset Session</span>
            </button>
          )}

          <button
            type="button"
            onClick={onToggleTheme}
            className="p-2 rounded-xl bg-slate-100/90 hover:bg-slate-200/80 dark:bg-slate-900/90 dark:hover:bg-slate-800 border border-slate-200/90 dark:border-slate-800 hover:border-cyan-500/40 text-slate-700 dark:text-slate-200 shadow-sm hover:-translate-y-0.5"
            aria-label="Toggle color theme"
            title={theme === "dark" ? "Switch to Light Mode" : "Switch to Dark Mode"}
          >
            {theme === "dark" ? (
              <FiSun className="text-amber-400 text-base" />
            ) : (
              <FiMoon className="text-indigo-500 text-base" />
            )}
          </button>
        </nav>
      </div>
    </header>
  );
}
