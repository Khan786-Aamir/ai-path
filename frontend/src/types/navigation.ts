export type Point3D = [number, number, number];

export interface Bounds {
  min: Point3D;
  max: Point3D;
}

export interface Obstacle {
  id: string;
  min: Point3D;
  max: Point3D;
}

export interface SceneDefinition {
  id: string;
  bounds: Bounds;
  start: Point3D;
  goal: Point3D;
  max_altitude: number;
  max_distance: number;
  clearance: number;
  obstacles: Obstacle[];
  preference: "shortest" | "clearance";
}

export interface ValidationChecks {
  obstacle_clearance: boolean;
  bounds: boolean;
  altitude: boolean;
  distance: boolean;
}

export interface RouteValidation {
  status: "valid";
  checks: ValidationChecks;
}

export interface ValidRoute {
  id: string;
  rank: 1 | 2 | 3;
  waypoints: Point3D[];
  length_m: number;
  min_clearance_m: number;
  validation: RouteValidation;
}

export interface RejectedRoute {
  id?: string;
  waypoints: Point3D[];
  failed_checks: Array<"obstacle_clearance" | "bounds" | "altitude" | "distance">;
}

export interface ConstraintsApplied {
  start: Point3D;
  goal: Point3D;
  max_altitude: number;
  max_distance: number;
  clearance: number;
  obstacle_ids: string[];
}

export interface Shortfall {
  kind: "proven" | "budget_exhausted";
  code:
    | "WALL_SEPARATES_START_GOAL"
    | "START_OR_GOAL_INVALID"
    | "DISTANCE_LIMIT"
    | "FEWER_DISTINCT_ROUTES_EXIST"
    | "SEARCH_BUDGET_EXHAUSTED"
    | "OTHER";
  reason: string;
}

export interface ErrorInfo {
  code: "MALFORMED_INPUT" | "TOOL_FAILURE" | "LLM_FAILURE" | "OTHER";
  message: string;
}

export type NavigationStatus = "ok" | "partial" | "infeasible" | "not_found" | "error";

export interface NavigationResult {
  schema_version: "1.0";
  scene_id: string;
  request: string;
  status: NavigationStatus;
  preference: "shortest" | "clearance" | null;
  constraints_applied: ConstraintsApplied | null;
  routes: ValidRoute[];
  recommended_route_id: string | null;
  rejected_routes?: RejectedRoute[];
  attempts: number;
  max_attempts: 12;
  shortfall?: Shortfall;
  error?: ErrorInfo;
  explanation: string;
}

export type ProcessStage =
  | "idle"
  | "thinking"
  | "planning"
  | "generating"
  | "validating"
  | "ranking"
  | "completed"
  | "error";

export interface ExecutionHistoryItem {
  id: string;
  timestamp: string;
  sceneName: string;
  request: string;
  result: NavigationResult;
  sceneSnapshot: SceneDefinition;
}

export interface ToastItem {
  id: string;
  type: "success" | "error" | "info";
  title: string;
  description?: string;
}
