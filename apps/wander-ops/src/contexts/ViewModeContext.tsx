import { createContext, useContext, useState, useEffect } from "react";

export type ViewMode = "advisor" | "participant";

interface ViewModeContextValue {
  viewMode: ViewMode;
  setViewMode: (mode: ViewMode) => void;
  canSwitchMode: boolean;
}

export const ViewModeContext = createContext<ViewModeContextValue>({
  viewMode: "advisor",
  setViewMode: () => {},
  canSwitchMode: false,
});

export function ViewModeProvider({
  children,
  userRole,
}: {
  children: React.ReactNode;
  userRole?: string;
}) {
  const isParticipantOnly = userRole === "Participant";
  const [viewMode, setViewMode] = useState<ViewMode>(
    isParticipantOnly ? "participant" : "advisor",
  );

  useEffect(() => {
    if (isParticipantOnly) setViewMode("participant");
  }, [isParticipantOnly]);

  const effectiveMode: ViewMode = isParticipantOnly ? "participant" : viewMode;

  return (
    <ViewModeContext.Provider
      value={{
        viewMode: effectiveMode,
        setViewMode: isParticipantOnly ? () => {} : setViewMode,
        canSwitchMode: !isParticipantOnly,
      }}
    >
      {children}
    </ViewModeContext.Provider>
  );
}

export function useViewMode() {
  return useContext(ViewModeContext);
}
