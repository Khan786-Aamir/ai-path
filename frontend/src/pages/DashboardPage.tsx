import { useCallback } from "react";
import { ControlPanel } from "../components/ControlPanel";
import { ExplanationPanel } from "../components/ExplanationPanel";
import { ProcessViewer } from "../components/ProcessViewer";
import { ResultCards } from "../components/ResultCards";
import { RouteTable } from "../components/RouteTable";
import { Timeline } from "../components/Timeline";
import { Viewport3D } from "../components/Viewport3D";
import {
  ExecutionHistoryItem,
  NavigationResult,
  ProcessStage,
  SceneDefinition,
  ToastItem,
} from "../types/navigation";

interface DashboardPageProps {
  theme: "dark" | "light";
  scenes: string[];
  selectedScene: string;
  sceneDefinition: SceneDefinition;
  uploadedScene: { name: string; data: SceneDefinition } | null;
  prompt: string;
  setPrompt: (val: string) => void;
  useSession: boolean;
  setUseSession: (val: boolean) => void;
  sessionId: string;
  loading: boolean;
  stage: ProcessStage;
  error: string | null;
  result: NavigationResult | null;
  activeRouteId: string | null;
  setActiveRouteId: (id: string | null) => void;
  history: ExecutionHistoryItem[];
  onSelectScene: (name: string) => void;
  onUploadScene: (name: string, data: SceneDefinition) => void;
  onClearUpload: () => void;
  onGenerate: () => void;
  onRestoreHistory: (item: ExecutionHistoryItem) => void;
  onClearHistory: () => void;
  addToast: (type: ToastItem["type"], title: string, description?: string) => void;
}

export function DashboardPage({
  theme,
  scenes,
  selectedScene,
  sceneDefinition,
  uploadedScene,
  prompt,
  setPrompt,
  useSession,
  setUseSession,
  sessionId,
  loading,
  stage,
  error,
  result,
  activeRouteId,
  setActiveRouteId,
  history,
  onSelectScene,
  onUploadScene,
  onClearUpload,
  onGenerate,
  onRestoreHistory,
  onClearHistory,
  addToast,
}: DashboardPageProps) {
  const handleCopyJson = useCallback(async () => {
    if (!result) return;
    try {
      await navigator.clipboard.writeText(JSON.stringify(result, null, 2));
      addToast("success", "Copied JSON", "Result JSON copied to clipboard.");
    } catch {
      addToast("error", "Clipboard Blocked", "Unable to write to clipboard.");
    }
  }, [addToast, result]);

  const handleDownloadJson = useCallback(() => {
    if (!result) return;
    const blob = new Blob([JSON.stringify(result, null, 2)], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = `result_${result.scene_id || "scene"}.json`;
    link.click();
    URL.revokeObjectURL(url);
    addToast("success", "Downloaded Result", `Saved result_${result.scene_id || "scene"}.json`);
  }, [addToast, result]);

  return (
    <main className="max-w-7xl mx-auto px-4 sm:px-6 py-6 sm:py-8 flex flex-col gap-6">
      {/* Top Two-Column Workspace */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Left Panel */}
        <div className="lg:col-span-4 min-w-0">
          <ControlPanel
            scenes={scenes}
            selectedScene={selectedScene}
            onSelectScene={onSelectScene}
            uploadedScene={uploadedScene}
            onUploadScene={onUploadScene}
            onClearUpload={onClearUpload}
            prompt={prompt}
            onPromptChange={setPrompt}
            useSession={useSession}
            onToggleSession={setUseSession}
            sessionId={sessionId}
            loading={loading}
            onGenerate={onGenerate}
            sceneDefinition={sceneDefinition}
            history={history}
            onRestoreHistory={onRestoreHistory}
            onClearHistory={onClearHistory}
            onToastError={(title, desc) => addToast("error", title, desc)}
          />
        </div>

        {/* Right Panel: 3D Viewport + Live Process Viewer */}
        <div className="lg:col-span-8 min-w-0 flex flex-col gap-5">
          <Viewport3D
            scene={sceneDefinition}
            result={result}
            activeRouteId={activeRouteId}
            onSelectRoute={setActiveRouteId}
            theme={theme}
          />
          <ProcessViewer stage={stage} loading={loading} />
        </div>
      </div>

      {/* Bottom Result Cards */}
      <ResultCards
        result={result}
        onCopyJson={handleCopyJson}
        onDownloadJson={handleDownloadJson}
      />

      {/* Interactive Route Breakdown */}
      <RouteTable
        result={result}
        activeRouteId={activeRouteId}
        onSelectRoute={setActiveRouteId}
      />

      {/* AI Explanation Panel + Execution Pipeline Timeline */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-stretch">
        <div className="lg:col-span-7 min-w-0">
          <ExplanationPanel result={result} error={error} onRetry={onGenerate} />
        </div>
        <div className="lg:col-span-5 min-w-0">
          <Timeline stage={stage} result={result} />
        </div>
      </div>
    </main>
  );
}
