import React, { useEffect, useState } from 'react';
import { Download, Smartphone, X } from 'lucide-react';

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>;
}

const DISMISS_KEY = 'ikaron_pwa_banner_dismissed_v1';

export const PwaInstallBanner: React.FC = () => {
  const [deferredPrompt, setDeferredPrompt] = useState<BeforeInstallPromptEvent | null>(null);
  const [isIos, setIsIos] = useState(false);
  const [isStandalone, setIsStandalone] = useState(true);
  const [dismissed, setDismissed] = useState(true);

  useEffect(() => {
    const standalone =
      window.matchMedia('(display-mode: standalone)').matches ||
      (window.navigator as unknown as { standalone?: boolean }).standalone === true;
    setIsStandalone(standalone);
    setDismissed(localStorage.getItem(DISMISS_KEY) === '1');

    const ua = window.navigator.userAgent.toLowerCase();
    setIsIos(/iphone|ipad|ipod/.test(ua) && !standalone);

    const handler = (e: Event) => {
      e.preventDefault();
      setDeferredPrompt(e as BeforeInstallPromptEvent);
    };
    window.addEventListener('beforeinstallprompt', handler);
    return () => window.removeEventListener('beforeinstallprompt', handler);
  }, []);

  if (isStandalone || dismissed) return null;
  if (!deferredPrompt && !isIos) return null;

  const handleDismiss = () => {
    localStorage.setItem(DISMISS_KEY, '1');
    setDismissed(true);
  };

  const handleInstall = async () => {
    if (!deferredPrompt) return;
    await deferredPrompt.prompt();
    const choice = await deferredPrompt.userChoice;
    if (choice.outcome === 'accepted') {
      handleDismiss();
    }
    setDeferredPrompt(null);
  };

  return (
    <div className="glass-card rounded-3xl p-3.5 border border-orange-500/25 flex items-center justify-between gap-3">
      <div className="flex items-center gap-2.5 min-w-0">
        <div className="w-10 h-10 rounded-2xl bg-orange-500/15 text-orange-500 flex items-center justify-center shrink-0">
          <Smartphone className="w-5 h-5" />
        </div>
        <div className="min-w-0">
          <div className="text-xs font-black">התקן את עיקרון במסך הבית</div>
          <div className="text-[11px] text-stone-500 dark:text-stone-400">
            {deferredPrompt
              ? 'גישה מהירה במסך מלא כמו אפליקציה נייטיבית'
              : 'באייפון: לחץ על כפתור השיתוף ואז "הוסף למסך הבית"'}
          </div>
        </div>
      </div>

      <div className="flex items-center gap-1.5 shrink-0">
        {deferredPrompt && (
          <button
            type="button"
            onClick={handleInstall}
            className="min-h-9 px-3 rounded-xl bg-orange-600 hover:bg-orange-500 text-white text-xs font-black flex items-center gap-1"
          >
            <Download className="w-3.5 h-3.5" />
            התקן
          </button>
        )}
        <button
          type="button"
          onClick={handleDismiss}
          aria-label="סגור"
          className="w-8 h-8 rounded-xl bg-stone-200/70 dark:bg-stone-800 flex items-center justify-center text-stone-500"
        >
          <X className="w-3.5 h-3.5" />
        </button>
      </div>
    </div>
  );
};
