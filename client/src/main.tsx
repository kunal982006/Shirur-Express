import { createRoot } from "react-dom/client";
import App from "./App";
import "@fontsource-variable/dm-sans/wght.css";
import "@fontsource-variable/inter/wght.css";
import "@fontsource-variable/outfit/wght.css";
import "@fontsource/playfair-display/500.css";
import "@fontsource/playfair-display/500-italic.css";
import "@fontsource/playfair-display/600.css";
import "@fontsource/playfair-display/700-italic.css";
import "./index.css";
import { installImageFallback } from "./lib/image-fallback";
import { installNativeBackHandler, notifyAppReady, reloadForNewVersion } from "./lib/native-app";
import { installPageTransitions } from "./lib/page-transitions";
import { installUiSounds } from "./lib/ui-sound";

installImageFallback();
installNativeBackHandler();
installPageTransitions();
installUiSounds();

// A page's code file can vanish when a new version is deployed while this one is
// open. Reload once to move onto the new version instead of showing a dead page.
window.addEventListener("vite:preloadError", (event) => {
  if (navigator.onLine && reloadForNewVersion()) event.preventDefault();
});

// An admin or the manager opening the app goes straight to their panel, before the
// customer home screen is ever drawn. The server still checks the session.
try {
  const lastUser = JSON.parse(localStorage.getItem("shirur_last_user") || "null");
  const panel = lastUser?.role === "admin" ? "/admin" : lastUser?.role === "manager" ? "/manager" : null;
  if (panel && window.location.pathname === "/") {
    window.history.replaceState(window.history.state, "", panel);
  }
} catch {
  // Storage unavailable: open normally.
}

createRoot(document.getElementById("root")!).render(<App />);

// Two frames after the first render the home screen is actually painted; the
// Android app waits for this before lifting its splash screen.
requestAnimationFrame(() => requestAnimationFrame(notifyAppReady));
