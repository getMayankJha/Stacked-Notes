"use client";

import { NoteProvider } from "@/contexts/NoteContext";
import { AuthProvider } from "@/hooks/use-auth";
import useLocalStorage from "@/hooks/use-local-storage";
import { Analytics } from "@vercel/analytics/react";
import { ThemeProvider, useTheme } from "next-themes";
import { type Dispatch, type ReactNode, type SetStateAction, createContext } from "react";
import { Toaster } from "sonner";

export const AppContext = createContext<{
  font: string;
  setFont: Dispatch<SetStateAction<string>>;
}>({
  font: "Default",
  setFont: () => { },
});

function ToasterProvider() {
  const { theme } = useTheme();
  return <Toaster theme={theme as "light" | "dark"} position="bottom-right" />;
}

export default function Providers({ children }: { children: ReactNode }) {
  const [font, setFont] = useLocalStorage<string>("novel__font", "Default");

  return (
    <ThemeProvider attribute="class" enableSystem disableTransitionOnChange defaultTheme="system">
      <AppContext.Provider
        value={{
          font,
          setFont,
        }}
      >
        <AuthProvider>
          <NoteProvider>
            <ToasterProvider />
            <Analytics />
            <div
              style={{
                fontFamily: 'ui-sans-serif, -apple-system, BlinkMacSystemFont, "Segoe UI Variable Display", "Segoe UI", Helvetica, "Apple Color Emoji", Arial, sans-serif, "Segoe UI Emoji", "Segoe UI Symbol"'
              }}
            >
              {children}
            </div>
            <Analytics />
          </NoteProvider>
        </AuthProvider>
      </AppContext.Provider>
    </ThemeProvider>
  );
}
