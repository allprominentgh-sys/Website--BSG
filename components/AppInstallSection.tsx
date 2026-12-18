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
    <section id="install-app" className="bg-slate-950 px-4 py-14 text-white sm:px-6 lg:px-8">
      <div className="mx-auto max-w-7xl">
        <div className="overflow-hidden rounded-3xl border border-white/10 bg-gradient-to-br from-blue-950 via-blue-900 to-cyan-900 p-6 shadow-2xl sm:p-10">
          <div className="grid gap-8 md:grid-cols-[1.2fr_0.8fr] md:items-center">
            <div>
              <p className="text-xs font-black uppercase tracking-[0.2em] text-cyan-200">Take the marketplace with you</p>
              <h2 className="mt-3 text-3xl font-black sm:text-4xl">Install BEST SALES GHANA</h2>
              <p className="mt-4 max-w-2xl leading-7 text-blue-100">
                Add BEST SALES GHANA to your phone’s home screen for quick access to discover products,
                connect with sellers and manage your marketplace activity.
              </p>
              <div className="mt-6 flex flex-col gap-3 sm:flex-row">
                <button onClick={installApp} disabled={isInstalled}
                  className="rounded-xl bg-orange-500 px-6 py-3.5 font-black text-white shadow-lg transition hover:bg-orange-600 disabled:cursor-default disabled:bg-emerald-600">
                  {isInstalled ? "App Installed" : installEvent ? "Install App" : "Install Web App"}
                </button>
                <button onClick={() => setShowGuide(true)}
                  className="rounded-xl border border-white/30 px-6 py-3.5 font-bold text-white hover:bg-white/10">
                  View installation instructions
                </button>
              </div>
              <p className="mt-4 text-xs text-blue-200">
                Android and iPhone installation is supported through your browser. A separate Android APK download will be added when the app package is supplied and verified.
              </p>
            </div>
            <div className="rounded-2xl border border-white/15 bg-white/10 p-6">
              <div className="text-5xl">📲</div>
              <h3 className="mt-4 text-xl font-black">Buy • Sell • Advertise • Connect</h3>
              <ul className="mt-4 space-y-2 text-sm text-blue-100">
                <li>✓ Quick access from your home screen</li>
                <li>✓ Browse marketplace categories</li>
                <li>✓ Connect with buyers and sellers</li>
                <li>✓ Post and manage listings online</li>
              </ul>
            </div>
          </div>
        </div>
      </div>

      {showGuide && (
        <div className="fixed inset-0 z-[100] flex items-end justify-center bg-black/65 p-3 sm:items-center" role="dialog" aria-modal="true" aria-labelledby="install-guide-title">
          <div className="w-full max-w-lg rounded-3xl bg-white p-6 text-slate-900 shadow-2xl sm:p-8">
            <div className="flex items-start justify-between gap-4">
              <div>
                <p className="text-xs font-black uppercase tracking-widest text-blue-700">Add to your device</p>
                <h3 id="install-guide-title" className="mt-2 text-2xl font-black">Install BEST SALES GHANA</h3>
              </div>
              <button onClick={() => setShowGuide(false)} aria-label="Close installation instructions" className="rounded-full p-2 text-2xl leading-none text-slate-500 hover:bg-slate-100">×</button>
            </div>
            {isIOS ? (
              <ol className="mt-6 list-decimal space-y-4 pl-5 font-medium leading-7">
                <li>Open <strong>bestsalesgh.com</strong> in Safari.</li>
                <li>Tap the <strong>Share</strong> button (the square with the upward arrow).</li>
                <li>Scroll down and choose <strong>Add to Home Screen</strong>.</li>
                <li>Tap <strong>Add</strong> to confirm.</li>
              </ol>
            ) : (
              <ol className="mt-6 list-decimal space-y-4 pl-5 font-medium leading-7">
                <li>Open <strong>bestsalesgh.com</strong> in Chrome or a supported browser.</li>
                <li>Tap the browser menu (⋮) or choose <strong>Install app</strong> / <strong>Add to Home screen</strong>.</li>
                <li>Confirm by tapping <strong>Install</strong> or <strong>Add</strong>.</li>
              </ol>
            )}
            <button onClick={() => setShowGuide(false)} className="mt-7 w-full rounded-xl bg-blue-700 px-5 py-3.5 font-black text-white hover:bg-blue-800">Got it</button>
          </div>
        </div>
      )}
    </section>
  );
}
