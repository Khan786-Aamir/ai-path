import { useCallback, useEffect, useState } from "react";

const QUALITY_KEY = "pathpilot-low-graphics-v1";

export function useGraphicsQuality() {
  const [lowGraphics, setLowGraphics] = useState<boolean>(() => {
    const saved = localStorage.getItem(QUALITY_KEY);
    if (saved === "true") return true;
    if (saved === "false") return false;
    if (typeof window !== "undefined") {
      return window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    }
    return false;
  });

  useEffect(() => {
    localStorage.setItem(QUALITY_KEY, String(lowGraphics));
  }, [lowGraphics]);

  const toggleLowGraphics = useCallback(() => {
    setLowGraphics((prev) => !prev);
  }, []);

  return { lowGraphics, toggleLowGraphics };
}
