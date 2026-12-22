import * as THREE from "three";
import { Obstacle, Point3D, ValidRoute } from "../types/navigation";

/**
 * Sample an interpolated 3D position along a polyline at progress t in [0, 1].
 */
export function interpolatePolyline(waypoints: Point3D[], t: number): Point3D {
  if (waypoints.length === 0) return [0, 0, 0];
  if (waypoints.length === 1 || t <= 0) return waypoints[0];
  if (t >= 1) return waypoints[waypoints.length - 1];

  const segLengths: number[] = [];
  let total = 0;
  for (let i = 0; i < waypoints.length - 1; i++) {
    const [x1, y1, z1] = waypoints[i];
    const [x2, y2, z2] = waypoints[i + 1];
    const len = Math.hypot(x2 - x1, y2 - y1, z2 - z1);
    segLengths.push(len);
    total += len;
  }

  if (total <= 1e-6) return waypoints[0];

  let target = t * total;
  for (let i = 0; i < segLengths.length; i++) {
    const segLen = segLengths[i];
    if (target <= segLen || i === segLengths.length - 1) {
      const localT = segLen > 1e-6 ? target / segLen : 0;
      const a = waypoints[i];
      const b = waypoints[i + 1];
      return [
        a[0] + (b[0] - a[0]) * localT,
        a[1] + (b[1] - a[1]) * localT,
        a[2] + (b[2] - a[2]) * localT,
      ];
    }
    target -= segLen;
  }
  return waypoints[waypoints.length - 1];
}

/**
 * Compute normalized forward direction tangent along polyline at t in [0, 1].
 */
export function tangentAlongPolyline(waypoints: Point3D[], t: number): THREE.Vector3 {
  const dt = 0.01;
  const p0 = interpolatePolyline(waypoints, Math.max(0, t - dt));
  const p1 = interpolatePolyline(waypoints, Math.min(1, t + dt));
  const dir = new THREE.Vector3(p1[0] - p0[0], p1[1] - p0[1], p1[2] - p0[2]);
  if (dir.lengthSq() < 1e-8) return new THREE.Vector3(1, 0, 0);
  return dir.normalize();
}

/**
 * Compute total polyline length in metres.
 */
export function computePolylineLength(waypoints: Point3D[]): number {
  let total = 0;
  for (let i = 0; i < waypoints.length - 1; i++) {
    const [x1, y1, z1] = waypoints[i];
    const [x2, y2, z2] = waypoints[i + 1];
    total += Math.hypot(x2 - x1, y2 - y1, z2 - z1);
  }
  return total;
}

/**
 * Compute actual maximum altitude (Z) reached along a route's waypoints.
 */
export function getRouteMaxAltitude(waypoints: Point3D[]): number {
  if (waypoints.length === 0) return 0;
  return Math.max(...waypoints.map((pt) => pt[2]));
}

/**
 * Locate the closest / collision point along a rejected route against scene obstacles.
 */
export function findClosestObstacleImpactPoint(
  waypoints: Point3D[],
  obstacles: Obstacle[]
): Point3D | null {
  if (waypoints.length < 2 || obstacles.length === 0) return null;

  let bestPoint: Point3D | null = null;
  let bestDist = Infinity;
  const samples = 60;

  for (let s = 0; s <= samples; s++) {
    const pt = interpolatePolyline(waypoints, s / samples);
    for (const obs of obstacles) {
      const dx = Math.max(0, obs.min[0] - pt[0], pt[0] - obs.max[0]);
      const dy = Math.max(0, obs.min[1] - pt[1], pt[1] - obs.max[1]);
      const dz = Math.max(0, obs.min[2] - pt[2], pt[2] - obs.max[2]);
      const d = Math.hypot(dx, dy, dz);
      if (d < bestDist) {
        bestDist = d;
        bestPoint = pt;
      }
    }
  }
  return bestPoint;
}

export interface RouteColorSpec {
  hex: string;
  label: string;
  badgeClass: string;
}

/**
 * Assign mission-control route colors:
 * - Green: Recommended route
 * - Cyan: Alternative route #1
 * - Violet: Alternative route #2 / Clearance route
 */
export function getRouteColorSpec(
  route: ValidRoute,
  allRoutes: ValidRoute[],
  recommendedId: string | null
): RouteColorSpec {
  if (route.id === recommendedId || route.rank === 1) {
    return {
      hex: "#22c55e",
      label: "Recommended",
      badgeClass: "bg-emerald-500/15 text-emerald-400 border-emerald-500/40",
    };
  }

  const nonRecommended = allRoutes.filter((r) => r.id !== recommendedId && r.rank !== 1);
  const idx = nonRecommended.findIndex((r) => r.id === route.id);

  if (idx === 1 || route.rank === 3) {
    return {
      hex: "#a855f7",
      label: "Alternate B",
      badgeClass: "bg-violet-500/15 text-violet-300 border-violet-500/40",
    };
  }

  return {
    hex: "#22d3ee",
    label: "Alternate A",
    badgeClass: "bg-cyan-500/15 text-cyan-300 border-cyan-500/40",
  };
}
