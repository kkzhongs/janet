import React from "react";
import ReactDOM from "react-dom/client";
import PetApp from "./components/DesktopPet/PetApp";
import PetPreviewApp, { shouldRenderPetPreview } from "./components/DesktopPet/PetPreviewApp";

function renderError(message: string) {
  const root = document.getElementById("root");
  if (!root) return;

  root.innerHTML = `
    <div style="height:100%;display:flex;align-items:center;justify-content:center;padding:16px;background:#0f172a;color:#fff;font-family:Segoe UI,Arial,sans-serif;">
      <div style="max-width:220px;border:1px solid rgba(148,163,184,.35);border-radius:14px;background:rgba(15,23,42,.92);padding:12px 14px;line-height:1.5;">
        <div style="font-weight:600;margin-bottom:8px;">Janet Pet Error</div>
        <div style="font-size:12px;white-space:pre-wrap;word-break:break-word;">${message}</div>
      </div>
    </div>
  `;
}

window.addEventListener("error", (event) => {
  const message = event.error instanceof Error
    ? `${event.error.name}: ${event.error.message}`
    : String(event.message);
  console.error("[Pet] window error", event.error ?? event.message);
  renderError(message);
});

window.addEventListener("unhandledrejection", (event) => {
  const reason = event.reason instanceof Error
    ? `${event.reason.name}: ${event.reason.message}`
    : String(event.reason);
  console.error("[Pet] unhandled rejection", event.reason);
  renderError(reason);
});

try {
  const App = shouldRenderPetPreview() ? PetPreviewApp : PetApp;

  ReactDOM.createRoot(document.getElementById("root")!).render(
    <React.StrictMode>
      <App />
    </React.StrictMode>
  );
} catch (error) {
  const message = error instanceof Error ? `${error.name}: ${error.message}` : String(error);
  console.error("[Pet] bootstrap failed", error);
  renderError(message);
}
