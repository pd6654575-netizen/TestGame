"use client";

import { useEffect } from "react";

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: "accepted" | "dismissed" }>;
}

export function AppInstallBridge() {
  useEffect(() => {
    let deferredPrompt: BeforeInstallPromptEvent | null = null;

    if ("serviceWorker" in navigator) {
      navigator.serviceWorker.register("/sw.js").catch(() => {});
    }

    const isInstalled = () =>
      window.matchMedia("(display-mode: standalone)").matches ||
      (window.navigator as Navigator & { standalone?: boolean }).standalone === true;

    const sendStatus = (target: MessageEventSource | null, extra?: Record<string, unknown>) => {
      if (!target || typeof (target as Window).postMessage !== "function") return;
      (target as Window).postMessage(
        {
          type: "WK_APP_INSTALL_STATE",
          installed: isInstalled(),
          canPrompt: Boolean(deferredPrompt),
          ...extra,
        },
        window.location.origin
      );
    };

    const broadcastToIframe = (extra?: Record<string, unknown>) => {
      const iframe = document.querySelector<HTMLIFrameElement>("iframe.wk-play-frame");
      sendStatus(iframe?.contentWindow ?? null, extra);
    };

    const handleBeforeInstallPrompt = (e: Event) => {
      e.preventDefault();
      deferredPrompt = e as BeforeInstallPromptEvent;
      broadcastToIframe();
    };

    const handleAppInstalled = () => {
      deferredPrompt = null;
      broadcastToIframe({ installed: true, canPrompt: false, justInstalled: true });
    };

    const handleMessage = async (event: MessageEvent) => {
      if (event.origin !== window.location.origin) return;
      const data = event.data;
      if (!data || typeof data !== "object") return;

      if (data.type === "WK_APP_INSTALL_QUERY") {
        sendStatus(event.source);
        return;
      }

      if (data.type === "WK_APP_INSTALL_TRIGGER") {
        if (isInstalled()) {
          sendStatus(event.source, { result: "already_installed" });
          return;
        }
        if (deferredPrompt) {
          try {
            await deferredPrompt.prompt();
            const choice = await deferredPrompt.userChoice;
            if (choice?.outcome === "accepted") {
              deferredPrompt = null;
              sendStatus(event.source, { result: "accepted", canPrompt: false });
            } else {
              sendStatus(event.source, { result: "dismissed" });
            }
          } catch {
            sendStatus(event.source, { result: "manual" });
          }
        } else {
          sendStatus(event.source, { result: "manual" });
        }
      }
    };

    window.addEventListener("beforeinstallprompt", handleBeforeInstallPrompt);
    window.addEventListener("appinstalled", handleAppInstalled);
    window.addEventListener("message", handleMessage);

    return () => {
      window.removeEventListener("beforeinstallprompt", handleBeforeInstallPrompt);
      window.removeEventListener("appinstalled", handleAppInstalled);
      window.removeEventListener("message", handleMessage);
    };
  }, []);

  return null;
}
