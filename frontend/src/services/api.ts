import axios, { AxiosError } from "axios";
import { NavigationResult, SceneDefinition } from "../types/navigation";

const API_BASE = import.meta.env.VITE_API_BASE_URL || "/api";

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
      // Do not retry client 4xx errors
      if (status && status >= 400 && status < 500) {
        throw err;
      }
      if (attempt < maxRetries) {
        await new Promise((res) => setTimeout(res, 450 * (attempt + 1)));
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

export async function fetchHealth(): Promise<{ status: string; service: string }> {
  const { data } = await apiClient.get("/health");
  return data;
}

export async function fetchScenes(): Promise<string[]> {
  return withRetry(async () => {
    const { data } = await apiClient.get<string[]>("/scenes");
    return data;
  });
}

export async function fetchSceneDefinition(sceneName: string): Promise<SceneDefinition> {
  return withRetry(async () => {
    const { data } = await apiClient.get<SceneDefinition>(`/scenes/${encodeURIComponent(sceneName)}`);
    return data;
  });
}

export async function runNavigation(payload: NavigatePayload): Promise<NavigationResult> {
  return withRetry(async () => {
    const { data } = await apiClient.post<NavigationResult>("/navigate", payload);
    return data;
  }, 1);
}

export async function fetchSessionState(sessionId: string): Promise<{
  exists: boolean;
  session_id: string;
  constraints?: SceneDefinition & { scene_id: string };
}> {
  const { data } = await apiClient.get(`/session/${encodeURIComponent(sessionId)}`);
  return data;
}

export async function resetSessionApi(sessionId: string): Promise<void> {
  await apiClient.post("/session/reset", { session_id: sessionId });
}
