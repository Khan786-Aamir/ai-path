import { NavigationResult, Point3D, SceneDefinition } from "../types/navigation";
import { getRouteColorSpec } from "../utils/coordinates";

interface MinimapHUDProps {
  scene: SceneDefinition;
  result: NavigationResult | null;
  dronePosition: Point3D | null;
  activeRouteId: string | null;
}

export function MinimapHUD({
  scene,
  result,
  dronePosition,
  activeRouteId,
}: MinimapHUDProps) {
  const minX = scene.bounds.min[0];
  const maxX = scene.bounds.max[0];
  const minY = scene.bounds.min[1];
  const maxY = scene.bounds.max[1];
  const spanX = Math.max(1, maxX - minX);
  const spanY = Math.max(1, maxY - minY);

  const pad = 8;
  const size = 128;
  const inner = size - pad * 2;

  const mapX = (x: number) => pad + ((x - minX) / spanX) * inner;
  const mapY = (y: number) => pad + (1 - (y - minY) / spanY) * inner;

  const validRoutes = result?.routes || [];
  const recId = result?.recommended_route_id || null;

  return (
    <div className="glass-panel rounded-2xl p-2.5 border border-cyan-500/25 shadow-xl w-[148px] pointer-events-auto">
      <div className="flex items-center justify-between px-0.5 mb-1.5">
        <span className="text-[9px] font-mono font-bold uppercase tracking-widest text-cyan-400">
          Top-Down Radar
        </span>
        <span className="text-[9px] font-mono text-slate-400">
          {spanX}×{spanY}m
        </span>
      </div>

      <svg
        width={size}
        height={size}
        viewBox={`0 0 ${size} ${size}`}
        className="rounded-xl bg-slate-950/90 border border-slate-800/90 block"
      >
        {/* Subtle Radar Crosshair */}
        <line x1={size / 2} y1={pad} x2={size / 2} y2={size - pad} stroke="#1e293b" strokeWidth={0.8} />
        <line x1={pad} y1={size / 2} x2={size - pad} y2={size / 2} stroke="#1e293b" strokeWidth={0.8} />
        <rect
          x={pad}
          y={pad}
          width={inner}
          height={inner}
          fill="none"
          stroke="#0ea5e9"
          strokeOpacity={0.22}
          strokeWidth={1}
        />

        {/* Obstacles */}
        {scene.obstacles.map((obs) => {
          const x = mapX(obs.min[0]);
          const y = mapY(obs.max[1]);
          const w = Math.max(3, ((obs.max[0] - obs.min[0]) / spanX) * inner);
          const h = Math.max(3, ((obs.max[1] - obs.min[1]) / spanY) * inner);
          return (
            <rect
              key={obs.id}
              x={x}
              y={y}
              width={w}
              height={h}
              rx={1.5}
              fill="#f43f5e"
              fillOpacity={0.35}
              stroke="#fb7185"
              strokeWidth={1}
            />
          );
        })}

        {/* Rejected Routes */}
        {result?.rejected_routes?.map((rej, idx) => {
          const pts = rej.waypoints.map(([wx, wy]) => `${mapX(wx)},${mapY(wy)}`).join(" ");
          return (
            <polyline
              key={rej.id || idx}
              points={pts}
              fill="none"
              stroke="#ef4444"
              strokeWidth={1.2}
              strokeDasharray="3 2"
              opacity={0.75}
            />
          );
        })}

        {/* Valid Routes */}
        {validRoutes.map((route) => {
          const spec = getRouteColorSpec(route, validRoutes, recId);
          const pts = route.waypoints.map(([wx, wy]) => `${mapX(wx)},${mapY(wy)}`).join(" ");
          const selected = (activeRouteId || recId) === route.id;
          return (
            <polyline
              key={route.id}
              points={pts}
              fill="none"
              stroke={spec.hex}
              strokeWidth={selected ? 2.4 : 1.3}
              opacity={selected ? 1 : 0.6}
            />
          );
        })}

        {/* Start & Goal */}
        <circle cx={mapX(scene.start[0])} cy={mapY(scene.start[1])} r={3.2} fill="#22d3ee" />
        <circle cx={mapX(scene.goal[0])} cy={mapY(scene.goal[1])} r={3.2} fill="#22c55e" />

        {/* Live Drone Dot */}
        {dronePosition && (
          <g>
            <circle
              cx={mapX(dronePosition[0])}
              cy={mapY(dronePosition[1])}
              r={5}
              fill="#22c55e"
              fillOpacity={0.25}
            />
            <circle
              cx={mapX(dronePosition[0])}
              cy={mapY(dronePosition[1])}
              r={2.5}
              fill="#ffffff"
              stroke="#22c55e"
              strokeWidth={1.2}
            />
          </g>
        )}
      </svg>
    </div>
  );
}
