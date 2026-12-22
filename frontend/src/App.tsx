import { useState } from "react";
import { Footer } from "./components/Footer";
import { Navbar } from "./components/Navbar";
import { ToastContainer } from "./components/ToastContainer";
import { useGraphicsQuality } from "./hooks/useGraphicsQuality";
import { useNavigation } from "./hooks/useNavigation";
import { useTheme } from "./hooks/useTheme";
import { useToast } from "./hooks/useToast";
import { DashboardPage } from "./pages/DashboardPage";
import { LandingPage } from "./pages/LandingPage";

export function App() {
  const [page, setPage] = useState<"landing" | "dashboard">("landing");
  const { theme, toggleTheme } = useTheme();
  const { lowGraphics, toggleLowGraphics } = useGraphicsQuality();
  const { toasts, addToast, dismissToast } = useToast();
  const nav = useNavigation(addToast);

  return (
    <div className="min-h-screen flex flex-col relative overflow-x-hidden">
      <Navbar
        page={page}
        onNavigate={setPage}
        theme={theme}
        onToggleTheme={toggleTheme}
        apiOnline={nav.apiOnline}
        onResetSession={nav.handleResetSession}
        lowGraphics={lowGraphics}
        onToggleLowGraphics={toggleLowGraphics}
      />

      <div className="flex-1">
        {page === "landing" ? (
          <LandingPage
            onTryNavigation={() => setPage("dashboard")}
            lowGraphics={lowGraphics}
          />
        ) : (
          <DashboardPage
            theme={theme}
            scenes={nav.scenes}
            selectedScene={nav.selectedScene}
            sceneDefinition={nav.sceneDefinition}
            uploadedScene={nav.uploadedScene}
            prompt={nav.prompt}
            setPrompt={nav.setPrompt}
            useSession={nav.useSession}
            setUseSession={nav.setUseSession}
            sessionId={nav.sessionId}
            loading={nav.loading}
            stage={nav.stage}
            error={nav.error}
            result={nav.result}
            activeRouteId={nav.activeRouteId}
            setActiveRouteId={nav.setActiveRouteId}
            history={nav.history}
            onSelectScene={nav.selectDatasetScene}
            onUploadScene={nav.handleUploadScene}
            onClearUpload={nav.clearUploadedScene}
            onGenerate={nav.executeNavigation}
            onRestoreHistory={nav.restoreHistoryItem}
            onClearHistory={nav.clearHistory}
            addToast={addToast}
          />
        )}
      </div>

      <Footer />
      <ToastContainer toasts={toasts} onDismiss={dismissToast} />
    </div>
  );
}

export default App;
