"use client";

import { useEffect, useState } from "react";

type InstallPromptEvent = Event & {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: "accepted" | "dismissed"; platform: string }>;
};

export default function AppInstallSection() {
  const [installEvent, setInstallEvent] = useState<InstallPromptEvent | null>(null);
  const [showGuide, setShowGuide] = useState(false);
  const [isIOS, setIsIOS] = useState(false);
  const [isInstalled, setIsInstalled] = useState(false);

  useEffect(() => {
    const ua = window.navigator.userAgent;
    setIsIOS(/iPad|iPhone|iPod/.test(ua) && !(window as Window & { MSStream?: unknown }).MSStream);
    setIsInstalled(
      window.matchMedia("(display-mode: standalone)").matches ||
      Boolean((window.navigator as Navigator & { standalone?: boolean }).standalone)
    );

    const onBeforeInstall = (event: Event) => {
      event.preventDefault();
      setInstallEvent(event as InstallPromptEvent);
    };
    window.addEventListener("beforeinstallprompt", onBeforeInstall);
    return () => window.removeEventListener("beforeinstallprompt", onBeforeInstall);
  }, []);

  async function installApp() {
    if (!installEvent) {
      setShowGuide(true);
      return;
    }
    await installEvent.prompt();
    const choice = await installEvent.userChoice;
    if (choice.outcome === "accepted") setIsInstalled(true);
    setInstallEvent(null);
  }

  return (
    <section id="install-app" className="bg-slate-950 px-4 py-7 text-white sm:px-6">
      <div className="mx-auto max-w-5xl">
        <div className="rounded-2xl border border-white/10 bg-gradient-to-r from-blue-950 to-blue-800 p-4 shadow-lg sm:p-5">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div className="min-w-0">
              <p className="text-xs font-black uppercase tracking-widest text-cyan-200">BEST SALES GHANA app</p>
              <h2 className="mt-1 text-xl font-black sm:text-2xl">Get the app</h2>
              <p className="mt-1 text-sm text-blue-100">Quick access to buy, sell and connect.</p>
            </div>
            <div className="grid grid-cols-1 gap-2 sm:min-w-[250px]">
              <button type="button" onClick={() => setShowGuide(true)}
                className="rounded-xl border border-white/40 bg-white/10 px-4 py-3 text-sm font-bold text-white hover:bg-white/20">
                {isIOS ? "Add to Safari Browser" : "Add to Home Screen"}
              </button>
              <button type="button" disabled
                className="cursor-not-allowed rounded-xl bg-orange-500/70 px-4 py-3 text-sm font-black text-white">
                Download Android App · Coming soon
              </button>
            </div>
          </div>
          {isInstalled && <p className="mt-3 text-xs font-semibold text-emerald-200">BEST SALES GHANA is already installed on this device.</p>}
        </div>
      </div>

      {showGuide && (
        <div className="fixed inset-0 z-[100] flex items-end justify-center bg-black/65 p-3 sm:items-center" role="dialog" aria-modal="true" aria-labelledby="install-guide-title">
          <div className="w-full max-w-md rounded-2xl bg-white p-5 text-slate-900 shadow-2xl sm:p-7">
            <div className="flex items-start justify-between gap-4">
              <div>
                <p className="text-xs font-black uppercase tracking-widest text-blue-700">Installation guide</p>
                <h3 id="install-guide-title" className="mt-1 text-xl font-black">Add BEST SALES GHANA</h3>
              </div>
              <button onClick={() => setShowGuide(false)} aria-label="Close installation instructions" className="rounded-full p-2 text-2xl leading-none text-slate-500 hover:bg-slate-100">×</button>
            </div>
            {isIOS ? (
              <ol className="mt-5 list-decimal space-y-3 pl-5 text-sm font-medium leading-6">
                <li>Open <strong>bestsalesgh.com</strong> in Safari.</li>
                <li>Tap the <strong>Share</strong> button (square with the upward arrow).</li>
                <li>Choose <strong>Add to Home Screen</strong>.</li>
                <li>Tap <strong>Add</strong> to confirm.</li>
              </ol>
            ) : (
              <ol className="mt-5 list-decimal space-y-3 pl-5 text-sm font-medium leading-6">
                <li>Open <strong>bestsalesgh.com</strong> in Chrome.</li>
                <li>Tap the browser menu (⋮) and choose <strong>Install app</strong> or <strong>Add to Home screen</strong>.</li>
                <li>Tap <strong>Install</strong> or <strong>Add</strong> to confirm.</li>
              </ol>
            )}
            <button onClick={() => setShowGuide(false)} className="mt-6 w-full rounded-xl bg-blue-700 px-5 py-3 font-black text-white hover:bg-blue-800">Got it</button>
          </div>
        </div>
      )}
    </section>
  );
}
