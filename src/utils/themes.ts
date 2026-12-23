export type AppSkinId =
  | 'lavender-dark'
  | 'lavender-light'
  | 'ocean-dark'
  | 'forest-dark'
  | 'rose-light';

export interface AppSkin {
  id: AppSkinId;
  label: string;
  mode: 'dark' | 'light';
  swatch: string;
  accent: string;
  accentSoft: string;
  canvas: string;
  card: string;
  blob1: string;
  blob2: string;
}

export const APP_SKINS: AppSkin[] = [
  {
    id: 'lavender-dark',
    label: 'סגול עדין',
    mode: 'dark',
    swatch: '#9b87f5',
    accent: '#9b87f5',
    accentSoft: 'rgba(155, 135, 245, 0.16)',
    canvas: '#12101a',
    card: '#1b1826',
    blob1: 'rgba(155, 135, 245, 0.14)',
    blob2: 'rgba(94, 234, 212, 0.10)',
  },
  {
    id: 'lavender-light',
    label: 'לילך בהיר',
    mode: 'light',
    swatch: '#7c6ae6',
    accent: '#7c6ae6',
    accentSoft: 'rgba(124, 106, 230, 0.14)',
    canvas: '#f7f5fc',
    card: '#ffffff',
    blob1: 'rgba(155, 135, 245, 0.18)',
    blob2: 'rgba(56, 189, 248, 0.12)',
  },
  {
    id: 'ocean-dark',
    label: 'אוקיינוס',
    mode: 'dark',
    swatch: '#38bdf8',
    accent: '#38bdf8',
    accentSoft: 'rgba(56, 189, 248, 0.16)',
    canvas: '#0c131d',
    card: '#131e2d',
    blob1: 'rgba(56, 189, 248, 0.14)',
    blob2: 'rgba(45, 212, 191, 0.10)',
  },
  {
    id: 'forest-dark',
    label: 'יער רגוע',
    mode: 'dark',
    swatch: '#34d399',
    accent: '#34d399',
    accentSoft: 'rgba(52, 211, 153, 0.16)',
    canvas: '#0c1612',
    card: '#13221c',
    blob1: 'rgba(52, 211, 153, 0.14)',
    blob2: 'rgba(163, 230, 53, 0.09)',
  },
  {
    id: 'rose-light',
    label: 'שקיעה רכה',
    mode: 'light',
    swatch: '#e05a8e',
    accent: '#e05a8e',
    accentSoft: 'rgba(224, 90, 142, 0.14)',
    canvas: '#fdf6f8',
    card: '#ffffff',
    blob1: 'rgba(244, 114, 182, 0.16)',
    blob2: 'rgba(251, 191, 36, 0.12)',
  },
];

const SKIN_STORAGE_KEY = 'ikaron_theme_skin_v1';

export function getSavedSkinId(): AppSkinId {
  try {
    const saved = localStorage.getItem(SKIN_STORAGE_KEY) as AppSkinId | null;
    if (saved && APP_SKINS.some((s) => s.id === saved)) return saved;
  } catch {
    // ignore
  }
  return 'lavender-dark';
}

export function applyAppSkin(skinId: AppSkinId): AppSkin {
  const skin = APP_SKINS.find((s) => s.id === skinId) ?? APP_SKINS[0];
  try {
    localStorage.setItem(SKIN_STORAGE_KEY, skin.id);
  } catch {
    // ignore
  }
  const root = document.documentElement;
  root.setAttribute('data-skin', skin.id);
  root.classList.toggle('dark', skin.mode === 'dark');
  root.style.setProperty('--accent', skin.accent);
  root.style.setProperty('--accent-soft', skin.accentSoft);
  root.style.setProperty('--canvas', skin.canvas);
  root.style.setProperty('--card', skin.card);
  root.style.setProperty('--blob-1', skin.blob1);
  root.style.setProperty('--blob-2', skin.blob2);
  return skin;
}
