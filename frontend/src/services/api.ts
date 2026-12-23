import axios, { AxiosError } from "axios";
import { NavigationResult, SceneDefinition } from "../types/navigation";

// ===============================
// API Base URL
// ===============================
const API_BASE = import.meta.env.VITE_API_BASE_URL || "/api";

// Debug Logs
console.log("================================");
console.log("🚀 API_BASE =", API_BASE);
console.log("❤️ Health URL =", `${API_BASE}/health`);
console.log("📂 Scenes URL =", `${API_BASE}/scenes`);
console.log("================================");

const apiClient = axios.create({
  baseURL: API_BASE,
  timeout: 45000,
  headers: {
    "Content-Type": "application/json",
  },
});

async function withRetry<T>(fn: () => Promise<T>, maxRetries = 2): Promise<T> {
  let lastErr: unknown;

  for (let attempt = 0; attempt <= maxRetries; attempt++) {
    try {
      return await fn();
    } catch (err) {
      lastErr = err;
      const axErr = err as AxiosError;
      const status = axErr.response?.status;

      // Don't retry 4xx errors
      if (status && status >= 400 && status < 500) {
        throw err;
      }

      if (attempt < maxRetries) {
        await new Promise((resolve) =>
          setTimeout(resolve, 450 * (attempt + 1))
        );
      }
    }
  }

  throw lastErr;
}

export interface NavigatePayload {
  scene: string;
  request: string;
  session_id?: string;
  scene_data?: SceneDefinition;
}

export async function fetchHealth(): Promise<{
  status: string;
  service: string;
}> {
  console.log("➡ Calling Health API:", `${API_BASE}/health`);

  const { data } = await apiClient.get("/health");

  console.log("✅ Health Response:", data);

  return data;
}

export async function fetchScenes(): Promise<string[]> {
  return withRetry(async () => {
    console.log("➡ Calling Scenes API:", `${API_BASE}/scenes`);

    const { data } = await apiClient.get<string[]>("/scenes");

    console.log("✅ Scenes Response:", data);

    return data;
  });
}

export async function fetchSceneDefinition(
  sceneName: string
): Promise<SceneDefinition> {
  return withRetry(async () => {
    console.log(
      "➡ Scene Definition:",
      `${API_BASE}/scenes/${encodeURIComponent(sceneName)}`
    );

    const { data } = await apiClient.get<SceneDefinition>(
      `/scenes/${encodeURIComponent(sceneName)}`
    );

    console.log("✅ Scene Definition Response:", data);

    return data;
  });
}

export async function runNavigation(
  payload: NavigatePayload
): Promise<NavigationResult> {
  return withRetry(async () => {
    console.log("➡ Navigation Payload:", payload);

    const { data } = await apiClient.post<NavigationResult>(
      "/navigate",
      payload
    );

    console.log("✅ Navigation Response:", data);

    return data;
  }, 1);
}

export async function fetchSessionState(
  sessionId: string
): Promise<{
  exists: boolean;
  session_id: string;
  constraints?: SceneDefinition & { scene_id: string };
}> {
  console.log("➡ Fetch Session:", sessionId);

  const { data } = await apiClient.get(
    `/session/${encodeURIComponent(sessionId)}`
  );

  console.log("✅ Session Response:", data);

  return data;
}

export async function resetSessionApi(sessionId: string): Promise<void> {
  console.log("➡ Reset Session:", sessionId);

  await apiClient.post("/session/reset", {
    session_id: sessionId,
  });

  console.log("✅ Session Reset Successful");
}