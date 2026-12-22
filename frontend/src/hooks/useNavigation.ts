import { useCallback, useEffect, useRef, useState } from "react";
import {
  fetchHealth,
  fetchSceneDefinition,
  fetchScenes,
  fetchSessionState,
  resetSessionApi,
  runNavigation,
} from "../services/api";
import {
  ExecutionHistoryItem,
  NavigationResult,
  ProcessStage,
  SceneDefinition,
  ToastItem,
} from "../types/navigation";

const HISTORY_KEY = "pathpilot-execution-history-v1";
const SESSION_KEY = "pathpilot-session-id-v1";

function createSessionId(): string {
  return `web-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;
}

const DEFAULT_FALLBACK_SCENE: SceneDefinition = {
  id: "A",
  bounds: { min: [0, 0, 0], max: [10, 10, 10] },
  start: [1, 5, 2],
  goal: [9, 5, 2],
  max_altitude: 9,
  max_distance: 30,
  clearance: 0.5,
  obstacles: [{ id: "O1", min: [4, 3, 0], max: [6, 7, 5] }],
  preference: "shortest",
};

export function useNavigation(
  addToast: (type: ToastItem["type"], title: string, description?: string) => void
) {
  const [scenes, setScenes] = useState<string[]>(["case_a.json", "case_b.json", "case_c.json"]);
  const [selectedScene, setSelectedScene] = useState<string>("case_a.json");
  const [sceneDefinition, setSceneDefinition] = useState<SceneDefinition>(DEFAULT_FALLBACK_SCENE);
  const [uploadedScene, setUploadedScene] = useState<{ name: string; data: SceneDefinition } | null>(
    null
  );
  const [prompt, setPrompt] = useState<string>("Find three routes and recommend the shortest.");
  const [useSession, setUseSession] = useState<boolean>(true);
  const [sessionId, setSessionId] = useState<string>(() => {
    const saved = localStorage.getItem(SESSION_KEY);
    if (saved) return saved;
    const fresh = createSessionId();
    localStorage.setItem(SESSION_KEY, fresh);
    return fresh;
  });

  const [apiOnline, setApiOnline] = useState<boolean | null>(null);
  const [loading, setLoading] = useState<boolean>(false);
  const [stage, setStage] = useState<ProcessStage>("idle");
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<NavigationResult | null>(null);
  const [activeRouteId, setActiveRouteId] = useState<string | null>(null);
  const [history, setHistory] = useState<ExecutionHistoryItem[]>(() => {
    try {
      const raw = localStorage.getItem(HISTORY_KEY);
      return raw ? (JSON.parse(raw) as ExecutionHistoryItem[]) : [];
    } catch {
      return [];
    }
  });

  const stageTimersRef = useRef<number[]>([]);

  const clearStageTimers = () => {
    stageTimersRef.current.forEach((t) => window.clearTimeout(t));
    stageTimersRef.current = [];
  };

  useEffect(() => {
    let mounted = true;
    (async () => {
      try {
        await fetchHealth();
        if (mounted) setApiOnline(true);
        const list = await fetchScenes();
        if (mounted && list.length > 0) {
          setScenes(list);
          const def = await fetchSceneDefinition(list[0]);
          if (mounted) setSceneDefinition(def);
        }
      } catch {
        if (mounted) setApiOnline(false);
      }
    })();
    return () => {
      mounted = false;
      clearStageTimers();
    };
  }, []);

  const selectDatasetScene = useCallback(
    async (sceneName: string) => {
      setUploadedScene(null);
      setSelectedScene(sceneName);
      setError(null);
      try {
        const def = await fetchSceneDefinition(sceneName);
        setSceneDefinition(def);
      } catch {
        addToast("error", "Failed to load scene", `Could not load ${sceneName} from API.`);
      }
    },
    [addToast]
  );

  const handleUploadScene = useCallback(
    (fileName: string, data: SceneDefinition) => {
      setUploadedScene({ name: fileName, data });
      setSceneDefinition(data);
      setError(null);
      addToast("info", "Custom Scene Loaded", `${fileName} (${data.obstacles.length} obstacle(s))`);
    },
    [addToast]
  );

  const clearUploadedScene = useCallback(async () => {
    setUploadedScene(null);
    await selectDatasetScene(selectedScene);
  }, [selectDatasetScene, selectedScene]);

  const executeNavigation = useCallback(async () => {
    if (!prompt.trim()) {
      addToast("error", "Prompt required", "Please enter a natural-language navigation request.");
      return;
    }

    clearStageTimers();
    setLoading(true);
    setError(null);
    setStage("thinking");

    const scheduleStage = (nextStage: ProcessStage, delayMs: number) => {
      const id = window.setTimeout(() => setStage(nextStage), delayMs);
      stageTimersRef.current.push(id);
    };
    scheduleStage("planning", 220);
    scheduleStage("generating", 480);
    scheduleStage("validating", 780);
    scheduleStage("ranking", 1050);

    try {
      const navResult = await runNavigation({
        scene: uploadedScene ? uploadedScene.name : selectedScene,
        request: prompt.trim(),
        session_id: useSession ? sessionId : undefined,
        scene_data: uploadedScene ? uploadedScene.data : undefined,
      });

      clearStageTimers();

      // Synchronize 3D obstacle/altitude view if a session call switched obstacles (e.g. Case B)
      let activeSceneSnapshot = sceneDefinition;
      if (useSession) {
        try {
          const sess = await fetchSessionState(sessionId);
          if (sess.exists && sess.constraints) {
            activeSceneSnapshot = {
              id: sess.constraints.scene_id || sceneDefinition.id,
              bounds: sess.constraints.bounds,
              start: sess.constraints.start,
              goal: sess.constraints.goal,
              max_altitude: sess.constraints.max_altitude,
              max_distance: sess.constraints.max_distance,
              clearance: sess.constraints.clearance,
              obstacles: sess.constraints.obstacles,
              preference: sess.constraints.preference,
            };
            setSceneDefinition(activeSceneSnapshot);
          }
        } catch {
          // Keep current sceneDefinition if session query fails
        }
      }

      setResult(navResult);
      setActiveRouteId(navResult.recommended_route_id);
      setApiOnline(true);

      if (navResult.status === "error") {
        setStage("error");
        const msg = navResult.error?.message || "Agent returned an error.";
        setError(msg);
        addToast("error", `Navigation Error (${navResult.error?.code || "ERROR"})`, msg);
      } else {
        setStage("completed");
        if (navResult.status === "infeasible" || navResult.status === "not_found") {
          addToast(
            "info",
            `Status: ${navResult.status.toUpperCase()}`,
            navResult.shortfall?.reason || navResult.explanation
          );
        } else {
          addToast(
            "success",
            `Recommended ${navResult.recommended_route_id}`,
            `${navResult.routes.length} distinct valid route(s) found in ${navResult.attempts} attempt(s).`
          );
        }
      }

      const historyEntry: ExecutionHistoryItem = {
        id: `${Date.now()}`,
        timestamp: new Date().toISOString(),
        sceneName: uploadedScene ? uploadedScene.name : selectedScene,
        request: prompt.trim(),
        result: navResult,
        sceneSnapshot: activeSceneSnapshot,
      };
      setHistory((prev) => {
        const next = [historyEntry, ...prev].slice(0, 15);
        localStorage.setItem(HISTORY_KEY, JSON.stringify(next));
        return next;
      });
    } catch (err) {
      clearStageTimers();
      setStage("error");
      const message =
        err instanceof Error ? err.message : "Unable to reach FastAPI navigation server.";
      setError(message);
      setApiOnline(false);
      addToast("error", "API Request Failed", message);
    } finally {
      setLoading(false);
    }
  }, [
    addToast,
    prompt,
    sceneDefinition,
    selectedScene,
    sessionId,
    uploadedScene,
    useSession,
  ]);

  const handleResetSession = useCallback(async () => {
    try {
      await resetSessionApi(sessionId);
    } catch {
      // Ignore if backend unavailable; rotate local session id anyway
    }
    const fresh = createSessionId();
    localStorage.setItem(SESSION_KEY, fresh);
    setSessionId(fresh);
    setResult(null);
    setActiveRouteId(null);
    setStage("idle");
    setError(null);
    await selectDatasetScene(selectedScene);
    addToast("info", "Session Reset", "Cleared multi-turn constraints and reloaded active scene.");
  }, [addToast, selectDatasetScene, selectedScene, sessionId]);

  const restoreHistoryItem = useCallback(
    (item: ExecutionHistoryItem) => {
      setResult(item.result);
      setSceneDefinition(item.sceneSnapshot);
      setPrompt(item.request);
      setActiveRouteId(item.result.recommended_route_id);
      setStage(item.result.status === "error" ? "error" : "completed");
      setError(item.result.status === "error" ? item.result.error?.message || null : null);
      addToast("info", "Restored Run", `${item.sceneName} — ${item.result.status}`);
    },
    [addToast]
  );

  const clearHistory = useCallback(() => {
    setHistory([]);
    localStorage.removeItem(HISTORY_KEY);
    addToast("info", "History Cleared", "Execution history has been cleared.");
  }, [addToast]);

  return {
    scenes,
    selectedScene,
    sceneDefinition,
    uploadedScene,
    prompt,
    setPrompt,
    useSession,
    setUseSession,
    sessionId,
    apiOnline,
    loading,
    stage,
    error,
    result,
    activeRouteId,
    setActiveRouteId,
    history,
    selectDatasetScene,
    handleUploadScene,
    clearUploadedScene,
    executeNavigation,
    handleResetSession,
    restoreHistoryItem,
    clearHistory,
  };
}
