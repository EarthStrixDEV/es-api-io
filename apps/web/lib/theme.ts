// Same storage key as the design (`esapi.theme`), so a saved choice carries over.
// Lives outside ThemeToggle ("use client") because the server layouts read it too.
export const THEME_KEY = "esapi.theme";

// Runs before first paint: saved choice wins, else the OS setting (same rule as
// the design's detectTheme/loadPref). Setting the class here avoids a light flash
// on dark-mode visits, which a React effect would cause.
export const themeScript = `try{var t=localStorage.getItem("${THEME_KEY}");if(t==="dark"||(!t&&matchMedia("(prefers-color-scheme: dark)").matches))document.documentElement.classList.add("dark")}catch(e){}`;
