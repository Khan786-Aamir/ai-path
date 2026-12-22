import { motion, useReducedMotion } from "framer-motion";
import { MouseEvent, useCallback, useState } from "react";
import {
  FiActivity,
  FiArrowDown,
  FiArrowRight,
  FiBox,
  FiCpu,
  FiLayers,
  FiShield,
  FiZap,
} from "react-icons/fi";
import { HeroBackground3D } from "../components/HeroBackground3D";

interface LandingPageProps {
  onTryNavigation: () => void;
  lowGraphics?: boolean;
}

const FEATURES = [
  {
    icon: FiCpu,
    title: "Agentic LLM Planning",
    description:
      "Interprets natural-language altitude caps, obstacle swaps, and ranking preferences without ever hallucinating route waypoints.",
    iconBg: "from-cyan-500/25 via-blue-500/15 to-transparent text-cyan-400 border-cyan-400/35",
    spotlight: "rgba(34, 211, 238, 0.16)",
  },
  {
    icon: FiBox,
    title: "Exact 3D Segment Geometry",
    description:
      "Solves line-segment to AABB clearance analytically over t ∈ [0, 1] with 1e-6 m precision and 1.5 m bidirectional distinctness.",
    iconBg: "from-emerald-500/25 via-teal-500/15 to-transparent text-emerald-400 border-emerald-400/35",
    spotlight: "rgba(52, 211, 153, 0.16)",
  },
  {
    icon: FiShield,
    title: "Proven Infeasibility & Honesty",
    description:
      "Separating cross-section proofs and conservative voxel reachability distinguish impossible scenes from search budget limits.",
    iconBg: "from-orange-500/25 via-amber-500/15 to-transparent text-orange-400 border-orange-400/35",
    spotlight: "rgba(251, 146, 60, 0.16)",
  },
  {
    icon: FiLayers,
    title: "Multi-Turn Session Replanning",
    description:
      "Retains unchanged flight constraints across requests while dynamically updating obstacles, altitude limits, or preference.",
    iconBg: "from-violet-500/25 via-blue-500/15 to-transparent text-violet-400 border-violet-400/35",
    spotlight: "rgba(167, 139, 250, 0.16)",
  },
];

function FeatureCard({
  feature,
  index,
  reduceMotion,
}: {
  feature: (typeof FEATURES)[number];
  index: number;
  reduceMotion: boolean | null;
}) {
  const Icon = feature.icon;
  const [coords, setCoords] = useState({ x: 50, y: 50 });

  const handleMouseMove = (e: MouseEvent<HTMLDivElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    setCoords({
      x: e.clientX - rect.left,
      y: e.clientY - rect.top,
    });
  };

  return (
    <motion.div
      initial={reduceMotion ? false : { opacity: 0, y: 22 }}
      whileInView={{ opacity: 1, y: 0 }}
      viewport={{ once: true, amount: 0.2 }}
      transition={{ delay: index * 0.08, duration: 0.45, ease: [0.22, 1, 0.36, 1] }}
      whileHover={reduceMotion ? undefined : { y: -5 }}
      onMouseMove={handleMouseMove}
      className="group relative h-full rounded-2xl p-[1px] bg-gradient-to-b from-slate-700/60 via-slate-800/40 to-slate-900/60 hover:from-cyan-400/60 hover:via-blue-500/40 hover:to-violet-500/50 transition-all duration-300 shadow-xl"
    >
      <div
        className="pointer-events-none absolute inset-0 rounded-2xl opacity-0 group-hover:opacity-100 transition-opacity duration-300"
        style={{
          background: `radial-gradient(280px circle at ${coords.x}px ${coords.y}px, ${feature.spotlight}, transparent 75%)`,
        }}
      />

      <div className="relative h-full rounded-[15px] p-6 bg-slate-950/85 backdrop-blur-xl flex flex-col">
        <div
          className={`w-11 h-11 rounded-xl bg-gradient-to-br border flex items-center justify-center mb-5 shadow-inner ${feature.iconBg}`}
        >
          <Icon className="text-xl" />
        </div>

        <h3 className="text-base font-bold tracking-tight text-white mb-2.5">
          {feature.title}
        </h3>
        <p className="text-[13px] text-slate-400 leading-relaxed flex-1">
          {feature.description}
        </p>
      </div>
    </motion.div>
  );
}

export function LandingPage({ onTryNavigation, lowGraphics = false }: LandingPageProps) {
  const reduceMotion = useReducedMotion();
  const [isTransitioning, setIsTransitioning] = useState(false);
  const [liveTelemetry, setLiveTelemetry] = useState({ x: 2.2, y: 7.5, z: 1.25, progress: 0 });

  const handleEnterStudio = useCallback(() => {
    if (reduceMotion) {
      onTryNavigation();
      return;
    }
    setIsTransitioning(true);
    window.setTimeout(() => {
      onTryNavigation();
    }, 520);
  }, [onTryNavigation, reduceMotion]);

  const fadeUp = (delay: number) =>
    reduceMotion
      ? {}
      : {
          initial: { opacity: 0, y: 20 },
          animate: { opacity: 1, y: 0 },
          transition: { delay, duration: 0.55, ease: [0.22, 1, 0.36, 1] },
        };

  return (
    <div className="bg-[#020512] text-slate-100 overflow-x-hidden">
      {/* Full-Screen Split Hero Section */}
      <section className="relative min-h-[calc(100vh-4rem)] flex items-center px-4 sm:px-6 py-12 lg:py-16 overflow-hidden">
        {/* Full-screen 3D Night Obstacle Field (Action framed cleanly on Right) */}
        <HeroBackground3D
          lowGraphics={lowGraphics}
          isTransitioning={isTransitioning}
          onTelemetryTick={setLiveTelemetry}
        />

        {/* Soft Left-Side Readability Scrim (never obscures right-side 3D drone & routes) */}
        <div className="pointer-events-none absolute inset-0 bg-gradient-to-r from-[#020512]/92 via-[#020512]/65 to-transparent lg:w-[62%]" />
        <div className="pointer-events-none absolute inset-x-0 bottom-0 h-28 bg-gradient-to-t from-[#020512] to-transparent" />

        {/* Fly-In Transition Veil */}
        <motion.div
          initial={false}
          animate={{ opacity: isTransitioning ? 1 : 0 }}
          transition={{ duration: 0.45 }}
          className="pointer-events-none fixed inset-0 z-50 bg-cyan-950/60 backdrop-blur-sm"
        />

        <div className="relative z-10 max-w-7xl mx-auto w-full grid grid-cols-1 lg:grid-cols-12 gap-8 items-center">
          {/* Left Column: Title, Subtitle, Description, CTAs */}
          <motion.div
            animate={isTransitioning ? { opacity: 0, x: -30 } : { opacity: 1, x: 0 }}
            transition={{ duration: 0.35 }}
            className="lg:col-span-6 flex flex-col items-start text-left gap-5"
          >
            <motion.div
              {...fadeUp(0.05)}
              className="inline-flex items-center gap-2 px-4 py-1.5 rounded-full bg-slate-900/85 backdrop-blur-xl border border-cyan-500/35 text-xs font-semibold text-cyan-300 shadow-[0_0_24px_-6px_rgba(34,211,238,0.45)]"
            >
              <FiZap className="text-cyan-400" />
              Powered by LLM + Deterministic Path Planning
            </motion.div>

            <motion.h1
              {...fadeUp(0.14)}
              className="text-5xl sm:text-6xl lg:text-7xl font-extrabold tracking-tight leading-[1.03]"
            >
              <span className="bg-gradient-to-r from-white via-cyan-200 to-violet-400 bg-clip-text text-transparent drop-shadow-[0_0_28px_rgba(34,211,238,0.3)]">
                PathPilot AI
              </span>
            </motion.h1>

            <motion.p
              {...fadeUp(0.22)}
              className="text-xl sm:text-2xl font-semibold text-slate-100 tracking-tight"
            >
              Autonomous 3D Navigation Agent
            </motion.p>

            <motion.p
              {...fadeUp(0.3)}
              className="max-w-lg text-sm sm:text-base text-slate-300/95 leading-relaxed border-l-2 border-cyan-400/60 pl-4 py-1"
            >
              Natural-language mission control paired with analytical 3D obstacle validation,
              adaptive lattice A* routing, and real-time React Three Fiber visualization.
            </motion.p>

            {/* Primary & Secondary CTAs */}
            <motion.div
              {...fadeUp(0.38)}
              className="flex flex-wrap items-center gap-3.5 pt-2"
            >
              <motion.button
                type="button"
                whileHover={
                  reduceMotion
                    ? undefined
                    : { scale: 1.03, y: -2, boxShadow: "0 0 38px rgba(34,211,238,0.55)" }
                }
                whileTap={reduceMotion ? undefined : { scale: 0.98 }}
                onClick={handleEnterStudio}
                className="group px-7 py-3.5 rounded-2xl font-semibold text-sm sm:text-base text-white bg-gradient-to-r from-cyan-500 via-blue-600 to-violet-600 shadow-xl shadow-cyan-500/30 ring-1 ring-white/25 flex items-center gap-3 transition-all"
              >
                <span>Try Navigation</span>
                <FiArrowRight className="text-lg transition-transform duration-200 group-hover:translate-x-1" />
              </motion.button>

              <a
                href="#architecture"
                className="px-6 py-3.5 rounded-2xl font-semibold text-sm sm:text-base text-slate-200 bg-slate-900/75 hover:bg-slate-800/90 backdrop-blur-xl border border-cyan-500/25 hover:border-cyan-400/50 flex items-center gap-2 transition-all"
              >
                <span>Explore Architecture</span>
                <FiArrowDown className="text-cyan-400" />
              </a>
            </motion.div>

            {/* Hero Flight Legend Pills */}
            <motion.div
              {...fadeUp(0.45)}
              className="flex flex-wrap items-center gap-4 pt-3 text-[11px] font-mono text-slate-400"
            >
              <span className="flex items-center gap-1.5">
                <span className="w-2.5 h-2.5 rounded-full bg-rose-500 shadow-[0_0_8px_#f43f5e]" />
                DIRECT CHORD BLOCKED
              </span>
              <span className="flex items-center gap-1.5">
                <span className="w-2.5 h-2.5 rounded-full bg-emerald-500 shadow-[0_0_8px_#22c55e]" />
                SAFE A* DETOUR
              </span>
            </motion.div>
          </motion.div>

          {/* Right Column: Clear Space for 3D Obstacle Field + Subtle Live Telemetry HUD */}
          <div className="lg:col-span-6 hidden lg:flex flex-col items-end justify-end min-h-[420px] pointer-events-none">
            <motion.div
              initial={reduceMotion ? false : { opacity: 0, y: 16 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ delay: 0.45 }}
              className="glass-panel rounded-2xl px-4 py-3 border border-cyan-500/25 backdrop-blur-xl max-w-xs w-full"
            >
              <div className="flex items-center justify-between text-[10px] font-mono uppercase tracking-widest text-cyan-300 mb-2">
                <span className="flex items-center gap-1.5">
                  <FiActivity className="text-emerald-400 animate-pulse" />
                  UAV-01 Live Avoidance
                </span>
                <span className="text-emerald-400">{liveTelemetry.progress}%</span>
              </div>
              <div className="grid grid-cols-3 gap-2 text-xs telemetry-mono">
                <div className="bg-slate-950/75 rounded-lg px-2 py-1.5 border border-slate-800/80">
                  <span className="text-[9px] text-slate-500 block">POS X</span>
                  <span className="text-slate-100 font-semibold">{liveTelemetry.x.toFixed(2)}m</span>
                </div>
                <div className="bg-slate-950/75 rounded-lg px-2 py-1.5 border border-slate-800/80">
                  <span className="text-[9px] text-slate-500 block">POS Y</span>
                  <span className="text-slate-100 font-semibold">{liveTelemetry.y.toFixed(2)}m</span>
                </div>
                <div className="bg-slate-950/75 rounded-lg px-2 py-1.5 border border-slate-800/80">
                  <span className="text-[9px] text-slate-500 block">ALT Z</span>
                  <span className="text-emerald-400 font-semibold">{liveTelemetry.z.toFixed(2)}m</span>
                </div>
              </div>
            </motion.div>
          </div>
        </div>

        {/* Scroll Indicator */}
        <motion.a
          href="#architecture"
          animate={reduceMotion ? undefined : { y: [0, 8, 0] }}
          transition={{ repeat: Infinity, duration: 1.8, ease: "easeInOut" }}
          className="hidden sm:flex absolute bottom-6 left-1/2 -translate-x-1/2 z-10 flex-col items-center gap-1 text-[10px] font-mono uppercase tracking-[0.2em] text-slate-400 hover:text-cyan-300 transition-colors"
        >
          <span>Scroll</span>
          <FiArrowDown className="text-sm text-cyan-400" />
        </motion.a>
      </section>

      {/* Architecture Anchor Section (to be upgraded into 3D Scroll Pipeline in Phase 3) */}
      <section
        id="architecture"
        className="relative z-10 max-w-6xl mx-auto px-4 sm:px-6 pb-20 pt-10"
      >
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-5 items-stretch">
          {FEATURES.map((feat, idx) => (
            <FeatureCard
              key={feat.title}
              feature={feat}
              index={idx}
              reduceMotion={reduceMotion}
            />
          ))}
        </div>
      </section>
    </div>
  );
}
