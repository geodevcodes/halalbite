"use client";
import * as React from "react";
import { ThemeProvider as NextThemesProvider, useTheme } from "next-themes";

/** The same as --panel in app/globals.css. */
const BAR_COLORS: Record<string, string> = { light: "#ffffff", dark: "#121212" };

/** Colours the browser's own bar like the headers. */
function BrowserBar() {
  const { resolvedTheme } = useTheme();
  React.useEffect(() => {
    const color = BAR_COLORS[resolvedTheme ?? "dark"];
    document
      .querySelectorAll('meta[name="theme-color"]')
      .forEach((meta) => meta.setAttribute("content", color));
  }, [resolvedTheme]);
  return null;
}

export function ThemeProvider({
  children,
  ...props
}: React.ComponentProps<typeof NextThemesProvider>) {
  return (
    <NextThemesProvider {...props}>
      <BrowserBar />
      {children}
    </NextThemesProvider>
  );
}
