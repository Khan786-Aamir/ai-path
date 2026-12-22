import { Html, Line, OrbitControls } from "@react-three/drei";
import { Canvas, useFrame, useThree } from "@react-three/fiber";
import { useEffect, useMemo, useRef, useState } from "react";
import { FiCamera, FiEye, FiEyeOff, FiPause, FiPlay } from "react-icons/fi";
import * as THREE from "three";
import {
  NavigationResult,
  Point3D,
  RejectedRoute,
  SceneDefinition,
  ValidRoute,
} from "../types/navigation";
import {
  getRouteColorSpec,
  interpolatePolyline,
  tangentAlongPolyline,
} from "../utils/coordinates";
import { DroneMesh } from "./DroneMesh";

interface Viewport3DProps {
  scene: SceneDefinition;
  result: NavigationResult | null;
  activeRouteId: string | null;
  onSelectRoute: (routeId: string) => void;
  theme: "dark" | "light";
}

interface AnimatedRouteLineProps {
  waypoints: Point3D[];
  color: string;
  lineWidth: number;
  dashed?: boolean;
  opacity?: number;
  isSelected?: boolean;
}

function AnimatedRouteLine({
  waypoints,
  color,
  lineWidth,
  dashed = false,
  opacity = 0.95,
  isSelected = false,
}: AnimatedRouteLineProps) {
  const pts = useMemo(
    () => waypoints.map(([x, y, z]) => new THREE.Vector3(x, y, z)),
    [waypoints]
  );

  const glowRef = useRef<THREE.Mesh>(null);
  useFrame(({ clock }) => {
    if (glowRef.current) {
      const s = 1 + Math.sin(clock.getElapsedTime() * 3.2) * 0.2;
      glowRef.current.scale.setScalar(s);
    }
  });

  return (
    <group>
      {/* Soft outer glow halo for valid routes */}
      {!dashed && (
        <Line
          points={pts}
          color={color}
          lineWidth={isSelected ? lineWidth + 4 : lineWidth + 2}
          transparent
          opacity={isSelected ? 0.22 : 0.1}
        />
      )}
      <Line
        points={pts}
        color={color}
        lineWidth={lineWidth}
        transparent
        opacity={opacity}
        dashed={dashed}
        dashSize={0.28}
        gapSize={0.16}
      />
      {!dashed &&
        waypoints.slice(1, -1).map((wp, idx) => (
          <mesh key={idx} position={wp} ref={idx === 0 ? glowRef : undefined}>
            <sphereGeometry args={[0.11, 16, 16]} />
            <meshStandardMaterial color={color} emissive={color} emissiveIntensity={1.8} />
          </mesh>
        ))}
    </group>
  );
}

interface MovingDroneProps {
  waypoints: Point3D[];
  color: string;
  playing: boolean;
}

function MovingDrone({ waypoints, color, playing }: MovingDroneProps) {
  const droneRef = useRef<THREE.Group>(null);
  const progressRef = useRef(0);

  useEffect(() => {
    progressRef.current = 0;
  }, [waypoints]);

  useFrame((_, delta) => {
    if (!droneRef.current || waypoints.length < 2) return;
    if (playing) {
      progressRef.current = (progressRef.current + delta * 0.16) % 1;
    }
    const pos = interpolatePolyline(waypoints, progressRef.current);
    const dir = tangentAlongPolyline(waypoints, progressRef.current);
    droneRef.current.position.set(pos[0], pos[1], pos[2]);
    droneRef.current.rotation.z = Math.atan2(dir.y, dir.x);
  });

  if (waypoints.length < 2) return null;

  return (
    <group ref={droneRef} position={waypoints[0]}>
      <DroneMesh scale={0.95} color={color} />
    </group>
  );
}

interface CameraRigProps {
  cameraPreset: "perspective" | "top" | "side";
  center: [number, number, number];
  triggerKey: number;
}

function CameraRig({ cameraPreset, center, triggerKey }: CameraRigProps) {
  const { camera } = useThree();
  const targetPos = useRef(new THREE.Vector3(11, 10, 11));

  useEffect(() => {
    const [, height] = center;
    if (cameraPreset === "top") {
      targetPos.current.set(0.01, Math.max(15, height * 3.5), 0.01);
    } else if (cameraPreset === "side") {
      targetPos.current.set(0, Math.max(3.5, height), 14.5);
    } else {
      targetPos.current.set(10.5, 9.5, 11.5);
    }
    camera.position.copy(targetPos.current);
    camera.lookAt(0, height * 0.4, 0);
  }, [camera, cameraPreset, center, triggerKey]);

  return null;
}

function SceneWorld({
  scene,
  result,
  activeRouteId,
  showRejected,
  playing,
  cameraPreset,
  resetCounter,
  theme,
}: {
  scene: SceneDefinition;
  result: NavigationResult | null;
  activeRouteId: string | null;
  showRejected: boolean;
  playing: boolean;
  cameraPreset: "perspective" | "top" | "side";
  resetCounter: number;
  theme: "dark" | "light";
}) {
  const cx = 0.5 * (scene.bounds.min[0] + scene.bounds.max[0]);
  const cy = 0.5 * (scene.bounds.min[1] + scene.bounds.max[1]);
  const cz = 0.5 * (scene.bounds.min[2] + scene.bounds.max[2]);

  const spanX = scene.bounds.max[0] - scene.bounds.min[0];
  const spanY = scene.bounds.max[1] - scene.bounds.min[1];
  const spanZ = scene.bounds.max[2] - scene.bounds.min[2];

  const validRoutes: ValidRoute[] = result?.routes || [];
  const rejectedRoutes: RejectedRoute[] = result?.rejected_routes || [];
  const recId = result?.recommended_route_id || null;

  const activeRoute =
    validRoutes.find((r) => r.id === activeRouteId) ||
    validRoutes.find((r) => r.id === recId) ||
    validRoutes[0] ||
    null;

  const activeColor = activeRoute
    ? getRouteColorSpec(activeRoute, validRoutes, recId).hex
    : "#22c55e";

  const activeAltitude = result?.constraints_applied?.max_altitude ?? scene.max_altitude;
  const gridExtent = Math.max(18, Math.ceil(Math.max(spanX, spanY)) + 6);

  return (
    <>
      <color attach="background" args={[theme === "dark" ? "#030712" : "#e2e8f0"]} />
      <fog attach="fog" args={[theme === "dark" ? "#030712" : "#e2e8f0", 18, 42]} />

      <ambientLight intensity={theme === "dark" ? 0.55 : 0.85} />
      <directionalLight position={[14, 20, 12]} intensity={1.45} color="#f8fafc" />
      <pointLight position={[-8, 10, -8]} intensity={1.2} color="#38bdf8" />
      <pointLight position={[8, 6, 8]} intensity={0.8} color="#8b5cf6" />

      <CameraRig cameraPreset={cameraPreset} center={[cx, cz, cy]} triggerKey={resetCounter} />
      <OrbitControls makeDefault enableDamping dampingFactor={0.07} target={[0, cz * 0.4, 0]} />

      {/* Ground Plate & Multi-Scale Floor Grid */}
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, -0.02, 0]}>
        <planeGeometry args={[gridExtent, gridExtent]} />
        <meshStandardMaterial
          color={theme === "dark" ? "#050b18" : "#f1f5f9"}
          roughness={0.95}
          metalness={0.05}
        />
      </mesh>
      <gridHelper
        args={[
          gridExtent,
          gridExtent,
          theme === "dark" ? "#0284c7" : "#0ea5e9",
          theme === "dark" ? "#172554" : "#cbd5e1",
        ]}
        position={[0, 0, 0]}
      />
      <axesHelper args={[Math.max(spanX, spanY, spanZ) * 0.55]} />

      {/* Scene Coordinate Space: Rotate -90 deg around X so raw [X, Y, Z] has Z pointing UP */}
      <group rotation={[-Math.PI / 2, 0, 0]} position={[-cx, 0, cy]}>
        {/* Bounds Wireframe */}
        <lineSegments position={[cx, cy, cz]}>
          <edgesGeometry args={[new THREE.BoxGeometry(spanX, spanY, spanZ)]} />
          <lineBasicMaterial color={theme === "dark" ? "#334155" : "#64748b"} transparent opacity={0.5} />
        </lineSegments>

        {/* Max Altitude Cap Plane */}
        {activeAltitude <= scene.bounds.max[2] && (
          <group position={[cx, cy, activeAltitude]}>
            <mesh>
              <planeGeometry args={[spanX, spanY]} />
              <meshStandardMaterial
                color="#38bdf8"
                transparent
                opacity={0.06}
                side={THREE.DoubleSide}
                depthWrite={false}
              />
            </mesh>
            <lineSegments>
              <edgesGeometry args={[new THREE.PlaneGeometry(spanX, spanY)]} />
              <lineBasicMaterial color="#38bdf8" transparent opacity={0.28} />
            </lineSegments>
          </group>
        )}

        {/* Glassy Translucent Obstacle Boxes with Glowing Edges */}
        {scene.obstacles.map((obs) => {
          const ox = 0.5 * (obs.min[0] + obs.max[0]);
          const oy = 0.5 * (obs.min[1] + obs.max[1]);
          const oz = 0.5 * (obs.min[2] + obs.max[2]);
          const wx = Math.max(0.05, obs.max[0] - obs.min[0]);
          const wy = Math.max(0.05, obs.max[1] - obs.min[1]);
          const wz = Math.max(0.05, obs.max[2] - obs.min[2]);
          return (
            <group key={obs.id} position={[ox, oy, oz]}>
              <mesh>
                <boxGeometry args={[wx, wy, wz]} />
                <meshPhysicalMaterial
                  color="#e11d48"
                  transparent
                  opacity={0.24}
                  roughness={0.18}
                  metalness={0.2}
                  clearcoat={0.6}
                  emissive="#be123c"
                  emissiveIntensity={0.22}
                />
              </mesh>
              <lineSegments>
                <edgesGeometry args={[new THREE.BoxGeometry(wx, wy, wz)]} />
                <lineBasicMaterial color="#fda4af" transparent opacity={0.9} />
              </lineSegments>
              <Html position={[0, 0, wz * 0.5 + 0.35]} center distanceFactor={14}>
                <span className="px-2 py-0.5 rounded-md bg-rose-950/90 border border-rose-400/50 text-[10px] font-mono font-semibold text-rose-100 whitespace-nowrap shadow-[0_0_12px_rgba(244,63,94,0.45)]">
                  {obs.id}
                </span>
              </Html>
            </group>
          );
        })}

        {/* Start Marker */}
        <group position={scene.start}>
          <mesh>
            <sphereGeometry args={[0.24, 24, 24]} />
            <meshStandardMaterial color="#06b6d4" emissive="#22d3ee" emissiveIntensity={1.9} />
          </mesh>
          <mesh>
            <torusGeometry args={[0.4, 0.035, 12, 32]} />
            <meshStandardMaterial color="#22d3ee" emissive="#22d3ee" emissiveIntensity={1.4} />
          </mesh>
          <mesh>
            <torusGeometry args={[0.58, 0.015, 8, 32]} />
            <meshStandardMaterial color="#67e8f9" emissive="#22d3ee" emissiveIntensity={1.0} transparent opacity={0.55} />
          </mesh>
          <Html position={[0, 0, 0.62]} center distanceFactor={14}>
            <span className="px-2.5 py-0.5 rounded-full bg-slate-950/90 border border-cyan-400/60 text-[10px] font-mono font-semibold text-cyan-200 whitespace-nowrap shadow-[0_0_14px_rgba(34,211,238,0.45)]">
              START ({scene.start.join(", ")})
            </span>
          </Html>
        </group>

        {/* Goal Marker */}
        <group position={scene.goal}>
          <mesh>
            <sphereGeometry args={[0.24, 24, 24]} />
            <meshStandardMaterial color="#10b981" emissive="#34d399" emissiveIntensity={1.9} />
          </mesh>
          <mesh>
            <torusGeometry args={[0.4, 0.035, 12, 32]} />
            <meshStandardMaterial color="#34d399" emissive="#34d399" emissiveIntensity={1.4} />
          </mesh>
          <mesh>
            <torusGeometry args={[0.58, 0.015, 8, 32]} />
            <meshStandardMaterial color="#6ee7b7" emissive="#34d399" emissiveIntensity={1.0} transparent opacity={0.55} />
          </mesh>
          <Html position={[0, 0, 0.62]} center distanceFactor={14}>
            <span className="px-2.5 py-0.5 rounded-full bg-slate-950/90 border border-emerald-400/60 text-[10px] font-mono font-semibold text-emerald-200 whitespace-nowrap shadow-[0_0_14px_rgba(52,211,153,0.45)]">
              GOAL ({scene.goal.join(", ")})
            </span>
          </Html>
        </group>

        {/* Valid Routes: Green (Recommended), Blue (Alternative), Orange (Clearance) */}
        {validRoutes.map((route) => {
          const spec = getRouteColorSpec(route, validRoutes, recId);
          const isSelected = activeRoute?.id === route.id;
          return (
            <AnimatedRouteLine
              key={route.id}
              waypoints={route.waypoints}
              color={spec.hex}
              lineWidth={isSelected ? 4.2 : 2.3}
              opacity={isSelected ? 1 : 0.72}
              isSelected={isSelected}
            />
          );
        })}

        {/* Rejected Routes (Red Dashed) */}
        {showRejected &&
          rejectedRoutes.map((rej, idx) => (
            <AnimatedRouteLine
              key={rej.id || `rej-${idx}`}
              waypoints={rej.waypoints}
              color="#ef4444"
              lineWidth={2}
              dashed
              opacity={0.78}
            />
          ))}

        {/* Animated Drone */}
        {activeRoute && (
          <MovingDrone waypoints={activeRoute.waypoints} color={activeColor} playing={playing} />
        )}
      </group>
    </>
  );
}

export function Viewport3D({
  scene,
  result,
  activeRouteId,
  onSelectRoute,
  theme,
}: Viewport3DProps) {
  const [playing, setPlaying] = useState(true);
  const [showRejected, setShowRejected] = useState(true);
  const [cameraPreset, setCameraPreset] = useState<"perspective" | "top" | "side">("perspective");
  const [resetCounter, setResetCounter] = useState(0);

  const validRoutes = result?.routes || [];
  const recId = result?.recommended_route_id || null;

  return (
    <div className="glass-panel glow-border rounded-2xl overflow-hidden flex flex-col h-[460px] lg:h-[580px] relative">
      {/* Top Viewport Toolbar */}
      <div className="px-4 py-2.5 border-b border-slate-200/75 dark:border-slate-800/80 flex flex-wrap items-center justify-between gap-2 bg-white/75 dark:bg-slate-950/70 backdrop-blur-xl z-10">
        <div className="flex items-center gap-2.5">
          <span className="w-2 h-2 rounded-full bg-cyan-400 shadow-[0_0_8px_rgba(34,211,238,0.9)]" />
          <span className="text-xs font-bold uppercase tracking-[0.14em] text-slate-700 dark:text-slate-200">
            3D Navigation Viewport
          </span>
          <span className="px-2.5 py-0.5 rounded-full text-[11px] font-mono font-semibold bg-cyan-500/10 text-cyan-600 dark:text-cyan-300 border border-cyan-500/35">
            Scene {result?.scene_id || scene.id}
          </span>
        </div>

        {/* Consistent Pill Toolbar */}
        <div className="flex items-center flex-wrap gap-1.5">
          <div className="inline-flex items-center p-0.5 rounded-full bg-slate-100/90 dark:bg-slate-900/90 border border-slate-200/80 dark:border-slate-800">
            {(["perspective", "top", "side"] as const).map((preset) => (
              <button
                key={preset}
                type="button"
                onClick={() => {
                  setCameraPreset(preset);
                  setResetCounter((c) => c + 1);
                }}
                className={`px-3 py-1 rounded-full text-[11px] font-semibold capitalize flex items-center gap-1 transition-all ${
                  cameraPreset === preset
                    ? "bg-cyan-500/20 text-cyan-600 dark:text-cyan-300 border border-cyan-500/40 shadow-sm"
                    : "text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white border border-transparent"
                }`}
              >
                <FiCamera className="text-xs" />
                {preset}
              </button>
            ))}
          </div>

          <button
            type="button"
            onClick={() => setShowRejected((v) => !v)}
            className={`px-3 py-1.5 rounded-full text-[11px] font-semibold border flex items-center gap-1 transition-all ${
              showRejected
                ? "bg-rose-500/15 text-rose-500 dark:text-rose-300 border-rose-500/35"
                : "bg-slate-100 dark:bg-slate-900 text-slate-600 dark:text-slate-400 border-slate-200 dark:border-slate-800 hover:text-slate-900 dark:hover:text-white"
            }`}
          >
            {showRejected ? <FiEye /> : <FiEyeOff />}
            Rejected
          </button>

          <button
            type="button"
            onClick={() => setPlaying((p) => !p)}
            className={`px-3 py-1.5 rounded-full text-[11px] font-semibold border flex items-center gap-1 transition-all ${
              playing
                ? "bg-emerald-500/15 text-emerald-600 dark:text-emerald-300 border-emerald-500/35 hover:bg-emerald-500/25"
                : "bg-amber-500/15 text-amber-600 dark:text-amber-300 border-amber-500/35 hover:bg-amber-500/25"
            }`}
          >
            {playing ? <FiPause /> : <FiPlay />}
            {playing ? "Pause Drone" : "Play Drone"}
          </button>
        </div>
      </div>

      {/* Three.js Canvas with Aerospace HUD Frame */}
      <div className="flex-1 relative min-h-0">
        <Canvas dpr={[1, 2]} camera={{ position: [10.5, 9.5, 11.5], fov: 45 }}>
          <SceneWorld
            scene={scene}
            result={result}
            activeRouteId={activeRouteId}
            showRejected={showRejected}
            playing={playing}
            cameraPreset={cameraPreset}
            resetCounter={resetCounter}
            theme={theme}
          />
        </Canvas>

        {/* HUD Vignette & Subtle Scanline Overlay */}
        <div className="pointer-events-none absolute inset-0 hud-vignette" />
        <div className="pointer-events-none absolute inset-0 hud-scanlines opacity-55" />

        {/* HUD Corner Brackets */}
        <div className="pointer-events-none absolute top-3 left-3 w-5 h-5 border-t-2 border-l-2 border-cyan-400/60 rounded-tl-sm" />
        <div className="pointer-events-none absolute top-3 right-3 w-5 h-5 border-t-2 border-r-2 border-cyan-400/60 rounded-tr-sm" />
        <div className="pointer-events-none absolute bottom-14 left-3 w-5 h-5 border-b-2 border-l-2 border-cyan-400/45 rounded-bl-sm hidden sm:block" />
        <div className="pointer-events-none absolute bottom-14 right-3 w-5 h-5 border-b-2 border-r-2 border-cyan-400/45 rounded-br-sm hidden sm:block" />

        {/* Top-left HUD Telemetry Tag */}
        <div className="pointer-events-none absolute top-3.5 left-10 hidden sm:flex items-center gap-2 text-[10px] font-mono uppercase tracking-widest text-cyan-400/80">
          <span>CAM:{cameraPreset}</span>
          <span>·</span>
          <span>DRONE:{playing ? "ACTIVE" : "HOLD"}</span>
        </div>

        {/* Bottom Floating Route Legend & Quick Selector */}
        <div className="absolute bottom-3 left-3 right-3 flex flex-wrap items-center justify-between gap-2 pointer-events-none">
          <div className="pointer-events-auto flex flex-wrap items-center gap-3 px-3.5 py-1.5 rounded-full bg-slate-950/85 backdrop-blur-xl border border-slate-800/90 text-[11px] font-medium text-slate-200 shadow-lg">
            <span className="flex items-center gap-1.5">
              <span className="w-2.5 h-2.5 rounded-full bg-emerald-500 shadow-[0_0_8px_#22c55e]" />
              Recommended
            </span>
            <span className="flex items-center gap-1.5">
              <span className="w-2.5 h-2.5 rounded-full bg-blue-500 shadow-[0_0_8px_#3b82f6]" />
              Alternative
            </span>
            <span className="flex items-center gap-1.5">
              <span className="w-2.5 h-2.5 rounded-full bg-orange-500 shadow-[0_0_8px_#f97316]" />
              Clearance
            </span>
            <span className="flex items-center gap-1.5">
              <span className="w-2.5 h-2.5 rounded-full bg-rose-500 shadow-[0_0_8px_#ef4444]" />
              Rejected
            </span>
          </div>

          {validRoutes.length > 0 && (
            <div className="pointer-events-auto flex items-center gap-1 bg-slate-950/85 backdrop-blur-xl border border-slate-800/90 p-1 rounded-full shadow-lg">
              {validRoutes.map((route) => {
                const spec = getRouteColorSpec(route, validRoutes, recId);
                const selected = (activeRouteId || recId) === route.id;
                return (
                  <button
                    key={route.id}
                    type="button"
                    onClick={() => onSelectRoute(route.id)}
                    className={`px-3 py-1 rounded-full text-[11px] font-mono font-semibold transition-all flex items-center gap-1.5 ${
                      selected
                        ? "bg-slate-800 text-white ring-1 ring-cyan-400/70 shadow-sm"
                        : "text-slate-400 hover:text-white"
                    }`}
                  >
                    <span
                      className="w-2 h-2 rounded-full"
                      style={{
                        backgroundColor: spec.hex,
                        boxShadow: `0 0 8px ${spec.hex}`,
                      }}
                    />
                    {route.id} ({route.length_m}m)
                  </button>
                );
              })}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
