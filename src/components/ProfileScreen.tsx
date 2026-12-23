import React, { useEffect, useMemo, useRef, useState } from 'react';
import { motion } from 'framer-motion';
import {
  AlertCircle,
  BookOpen,
  Camera,
  Check,
  ChevronLeft,
  Coins,
  Copy,
  Flame,
  Gem,
  Heart,
  KeyRound,
  LogOut,
  Mail,
  Moon,
  Palette,
  Play,
  Search,
  Send,
  Settings,
  Share2,
  Shield,
  Sparkles,
  Sun,
  Sunrise,
  Trash2,
  Trees,
  Trophy,
  Upload,
  User,
  Volume2,
  VolumeX,
  Waves,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { ECONOMY_COSTS, PRESET_AVATARS, type CoinTransferRecord, type CustomPuzzle } from '../types/game';
import { computeTransferFee, getTodayDateKey, getTransferHistory } from '../services/economyService';
import {
  buildPuzzleWhatsAppShareUrl,
  subscribeToCommunityPuzzles,
} from '../services/communityFeaturesService';
import { APP_SKINS, applyAppSkin, getSavedSkinId, type AppSkinId } from '../utils/themes';
import { Avatar } from './Avatar';
import { ConfirmDialog } from './ConfirmDialog';
import { LoadingSpinner } from './LoadingSpinner';
import { sfx } from '../utils/sound';

interface ProfileScreenProps {
  initialPasswordCode?: string | null;
  onGoToCommunity?: () => void;
  onPlayCustomPuzzle?: (puzzle: CustomPuzzle) => void;
}

type ProfileSubTab = 'overview' | 'transfers' | 'settings';

function SkinIcon({ id, className }: { id: AppSkinId; className?: string }) {
  if (id === 'lavender-dark') return <Moon className={className} />;
  if (id === 'lavender-light') return <Sun className={className} />;
  if (id === 'ocean-dark') return <Waves className={className} />;
  if (id === 'forest-dark') return <Trees className={className} />;
  return <Sunrise className={className} />;
}

export const ProfileScreen: React.FC<ProfileScreenProps> = ({
  initialPasswordCode,
  onGoToCommunity,
  onPlayCustomPuzzle,
}) => {
  const {
    user,
    logout,
    deleteAccount,
    updateUserProfile,
    updateUserEmail,
    requestPasswordChangeCode,
    verifyAndChangePassword,
    sendCoins,
    recordShareReward,
    isLocalMode,
  } = useAuth();

  const [subTab, setSubTab] = useState<ProfileSubTab>(initialPasswordCode ? 'settings' : 'overview');
  const [activeSkin, setActiveSkin] = useState<AppSkinId>(() => getSavedSkinId());

  const [displayName, setDisplayName] = useState(user?.displayName || '');
  const [email, setEmail] = useState(user?.email || '');
  const [statusMsg, setStatusMsg] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);
  const [saving, setSaving] = useState(false);
  const [uploadingPhoto, setUploadingPhoto] = useState(false);

  // Email-code Password Change state
  const [codeSent, setCodeSent] = useState(Boolean(initialPasswordCode));
  const [demoCodeNotice, setDemoCodeNotice] = useState<string | null>(null);
  const [emailErrorDetail, setEmailErrorDetail] = useState<string | null>(null);
  const [emailCode, setEmailCode] = useState(initialPasswordCode || '');
  const [newPassword, setNewPassword] = useState('');
  const [confirmNewPassword, setConfirmNewPassword] = useState('');
  const [sendingCode, setSendingCode] = useState(false);

  // Coin transfer state
  const [toCode, setToCode] = useState('');
  const [transferAmount, setTransferAmount] = useState('50');
  const [copiedCode, setCopiedCode] = useState(false);
  const [transfers, setTransfers] = useState<CoinTransferRecord[]>([]);
  const [sendingCoins, setSendingCoins] = useState(false);

  // My published puzzles state
  const [allPuzzles, setAllPuzzles] = useState<CustomPuzzle[]>([]);
  const [puzzleSearch, setPuzzleSearch] = useState('');

  // Confirm Dialog state for critical actions
  const [confirmAction, setConfirmAction] = useState<
    null | 'logout' | 'deleteAccount' | 'transfer' | 'email' | 'password'
  >(null);

  const fileRef = useRef<HTMLInputElement | null>(null);
  const passwordSectionRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (initialPasswordCode) {
      setSubTab('settings');
      setEmailCode(initialPasswordCode);
      setCodeSent(true);
      setTimeout(() => passwordSectionRef.current?.scrollIntoView({ behavior: 'smooth' }), 250);
    }
  }, [initialPasswordCode]);

  useEffect(() => {
    if (user?.uid) {
      getTransferHistory(user.uid).then(setTransfers).catch(() => {});
    }
  }, [user?.uid, user?.coins]);

  useEffect(() => {
    const unsub = subscribeToCommunityPuzzles((list) => setAllPuzzles(list));
    return () => unsub();
  }, []);

  const myPuzzles = useMemo(() => {
    if (!user) return [];
    const mine = allPuzzles.filter((p) => p.creatorUid === user.uid);
    const q = puzzleSearch.trim().toLowerCase();
    if (!q) return mine;
    return mine.filter(
      (p) =>
        p.secretRule.toLowerCase().includes(q) ||
        p.validExamples.some((w) => w.toLowerCase().includes(q)) ||
        p.invalidExamples.some((w) => w.toLowerCase().includes(q)) ||
        p.hints.some((h) => h.toLowerCase().includes(q))
    );
  }, [allPuzzles, user, puzzleSearch]);

  if (!user) return null;

  const completedCount = Object.keys(user.completedLevels).length;
  const totalGames = user.totalWins + user.totalLosses;
  const winRate = totalGames > 0 ? Math.round((user.totalWins / totalGames) * 100) : 0;
  const parsedAmount = Math.max(0, parseInt(transferAmount || '0', 10) || 0);
  const estimatedFee = parsedAmount > 0 ? computeTransferFee(parsedAmount) : ECONOMY_COSTS.TRANSFER_MIN_FEE;
  const usedToday = user.dailyTransferDate === getTodayDateKey() ? user.dailyTransferredAmount : 0;
  const remainingCap = Math.max(0, ECONOMY_COSTS.TRANSFER_DAILY_CAP - usedToday);
  const transferUnlocked = user.currentLevel >= ECONOMY_COSTS.TRANSFER_MIN_LEVEL;

  const notify = (type: 'ok' | 'err', text: string) => {
    setStatusMsg({ type, text });
    setTimeout(() => setStatusMsg(null), 5000);
  };

  const handleSelectSkin = async (skinId: AppSkinId) => {
    sfx.click(user.soundEnabled);
    const skin = applyAppSkin(skinId);
    setActiveSkin(skin.id);
    if (user.theme !== skin.mode) {
      await updateUserProfile({ theme: skin.mode });
    }
  };

  const handleCopyTransferCode = () => {
    navigator.clipboard?.writeText(user.transferCode).catch(() => {});
    setCopiedCode(true);
    sfx.click(user.soundEnabled);
    setTimeout(() => setCopiedCode(false), 2000);
  };

  const handleAvatarUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (!file.type.startsWith('image/')) {
      notify('err', 'יש לבחור קובץ תמונה תקין.');
      return;
    }
    setUploadingPhoto(true);
    const reader = new FileReader();
    reader.onload = () => {
      const img = new Image();
      img.onload = async () => {
        try {
          const canvas = document.createElement('canvas');
          canvas.width = 200;
          canvas.height = 200;
          const ctx = canvas.getContext('2d');
          if (!ctx) return;
          const minSide = Math.min(img.width, img.height);
          ctx.drawImage(
            img,
            (img.width - minSide) / 2,
            (img.height - minSide) / 2,
            minSide,
            minSide,
            0,
            0,
            200,
            200
          );
          await updateUserProfile({ avatar: canvas.toDataURL('image/jpeg', 0.85) });
          sfx.match(user.soundEnabled);
          notify('ok', 'תמונת הפרופיל עודכנה בהצלחה!');
        } catch {
          notify('err', 'אירעה שגיאה בעיבוד התמונה.');
        } finally {
          setUploadingPhoto(false);
        }
      };
      img.src = reader.result as string;
    };
    reader.readAsDataURL(file);
  };

  const handleSaveName = async (e: React.FormEvent) => {
    e.preventDefault();
    if (displayName.trim().length < 2) {
      notify('err', 'שם התצוגה חייב להכיל לפחות 2 תווים.');
      return;
    }
    setSaving(true);
    try {
      await updateUserProfile({ displayName: displayName.trim() });
      sfx.match(user.soundEnabled);
      notify('ok', 'שם התצוגה עודכן בהצלחה!');
    } catch (err) {
      notify('err', err instanceof Error ? err.message : 'שגיאה בעדכון שם התצוגה.');
    } finally {
      setSaving(false);
    }
  };

  const handleSendPasswordCode = async () => {
    setSendingCode(true);
    setDemoCodeNotice(null);
    setEmailErrorDetail(null);
    try {
      const res = await requestPasswordChangeCode();
      setCodeSent(true);
      sfx.match(user.soundEnabled);
      if (res.sentViaEmail) {
        notify('ok', `קוד אימות נשלח לכתובת ${user.email}. בדקו גם בתיקיית הספאם.`);
      } else {
        setDemoCodeNotice(res.demoCode ?? null);
        setEmailErrorDetail(res.emailError ?? null);
        notify(
          'err',
          res.emailError
            ? `שליחת המייל נכשלה: ${res.emailError}`
            : 'לא ניתן היה לשלוח מייל כרגע. ניתן להשתמש בקוד שמוצג למטה.'
        );
      }
    } catch (err) {
      notify('err', err instanceof Error ? err.message : 'שגיאה בשליחת קוד האימות.');
    } finally {
      setSendingCode(false);
    }
  };

  const executeConfirmedAction = async () => {
    const action = confirmAction;
    setConfirmAction(null);
    if (!action) return;

    setSaving(true);
    try {
      if (action === 'logout') {
        await logout();
        return;
      }
      if (action === 'deleteAccount') {
        await deleteAccount();
        return;
      }
      if (action === 'email') {
        await updateUserEmail(email);
        sfx.match(user.soundEnabled);
        notify('ok', 'כתובת האימייל עודכנה בהצלחה!');
        return;
      }
      if (action === 'password') {
        await verifyAndChangePassword(emailCode, newPassword, confirmNewPassword);
        setNewPassword('');
        setConfirmNewPassword('');
        setEmailCode('');
        setCodeSent(false);
        setDemoCodeNotice(null);
        setEmailErrorDetail(null);
        sfx.match(user.soundEnabled);
        notify('ok', 'הסיסמה עודכנה בהצלחה!');
        return;
      }
      if (action === 'transfer') {
        setSendingCoins(true);
        try {
          const rec = await sendCoins(toCode, parsedAmount);
          setToCode('');
          setTransferAmount('50');
          setTransfers((prev) => [rec, ...prev]);
          sfx.win(user.soundEnabled);
          notify('ok', `הועברו ${rec.amount} 🪙 ל-${rec.toName} (עמלה: ${rec.fee} 🪙).`);
        } finally {
          setSendingCoins(false);
        }
      }
    } catch (err) {
      sfx.miss(user.soundEnabled);
      notify('err', err instanceof Error ? err.message : 'הפעולה נכשלה. נסו שוב.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <motion.div
      initial={{ opacity: 0, y: 10 }}
      animate={{ opacity: 1, y: 0 }}
      className="space-y-4 pb-32"
    >
      {/* Profile Hero Header */}
      <div className="glass-card rounded-3xl p-5 flex items-center gap-4">
        <div className="relative">
          <Avatar avatar={user.avatar} name={user.displayName} size="xl" />
          <button
            type="button"
            onClick={() => fileRef.current?.click()}
            disabled={uploadingPhoto}
            className="absolute -bottom-1 -left-1 w-9 h-9 rounded-full bg-accent text-white shadow-lg flex items-center justify-center border-2 border-white dark:border-stone-900 transition-transform active:scale-95"
            aria-label="שנה תמונת פרופיל"
            title="שנה תמונת פרופיל"
          >
            {uploadingPhoto ? <LoadingSpinner inline size="sm" /> : <Camera className="w-4 h-4" />}
          </button>
          <input ref={fileRef} type="file" accept="image/*" onChange={handleAvatarUpload} className="hidden" />
        </div>

        <div className="flex-1 min-w-0">
          <h2 className="text-xl font-black truncate">{user.displayName}</h2>
          <p className="text-xs text-stone-500 dark:text-stone-400 truncate" dir="ltr">
            {user.email || 'לא הוגדר אימייל'}
          </p>
          <div className="flex flex-wrap items-center gap-1.5 mt-2">
            <span className="text-[11px] font-bold px-2.5 py-0.5 rounded-full bg-accent-soft text-accent border border-accent-soft">
              שלב נוכחי: {user.currentLevel}
            </span>
            {isLocalMode && (
              <span className="text-[11px] font-semibold px-2 py-0.5 rounded-full bg-amber-500/15 text-amber-500 border border-amber-500/30">
                שמירה מקומית
              </span>
            )}
          </div>
        </div>
      </div>

      {/* Organized 3-Tab Navigation Strip */}
      <div className="grid grid-cols-3 gap-1.5 p-1.5 rounded-2xl glass-card">
        {(
          [
            { id: 'overview', label: 'סקירה וחידות', icon: User },
            { id: 'transfers', label: 'העברות', icon: Send },
            { id: 'settings', label: 'הגדרות', icon: Settings },
          ] as const
        ).map(({ id, label, icon: Icon }) => {
          const active = subTab === id;
          return (
            <button
              key={id}
              type="button"
              onClick={() => {
                sfx.click(user.soundEnabled);
                setSubTab(id);
              }}
              className={`min-h-10 rounded-xl text-xs font-black flex items-center justify-center gap-1.5 transition-all ${
                active
                  ? 'bg-accent text-white shadow'
                  : 'text-stone-600 dark:text-stone-300 hover:bg-stone-200/50 dark:hover:bg-white/5'
              }`}
            >
              <Icon className="w-3.5 h-3.5" />
              {label}
            </button>
          );
        })}
      </div>

      {/* Status Toast */}
      {statusMsg && (
        <motion.div
          initial={{ opacity: 0, y: -8 }}
          animate={{ opacity: 1, y: 0 }}
          className={`p-3.5 rounded-2xl text-xs font-semibold flex items-center gap-2 border ${
            statusMsg.type === 'ok'
              ? 'bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 border-emerald-500/30'
              : 'bg-rose-500/15 text-rose-600 dark:text-rose-400 border-rose-500/30'
          }`}
        >
          {statusMsg.type === 'ok' ? <Check className="w-4 h-4 shrink-0" /> : <AlertCircle className="w-4 h-4 shrink-0" />}
          <span>{statusMsg.text}</span>
        </motion.div>
      )}

      {/* TAB 1: OVERVIEW & MY PUBLISHED PUZZLES */}
      {subTab === 'overview' && (
        <div className="space-y-4">
          {/* Dual Currency Wallet (Clickable -> Coins / Community Page) */}
          <div className="grid grid-cols-2 gap-3">
            <motion.button
              type="button"
              whileHover={{ y: -2 }}
              whileTap={{ scale: 0.97 }}
              onClick={() => {
                sfx.click(user.soundEnabled);
                onGoToCommunity?.();
              }}
              className="glass-card rounded-2xl p-4 flex items-center justify-between gap-2 text-right hover:border-amber-500/50 transition-all cursor-pointer"
            >
              <div className="flex items-center gap-3 min-w-0">
                <div className="w-11 h-11 rounded-2xl bg-amber-500/15 text-amber-500 flex items-center justify-center shrink-0">
                  <Coins className="w-6 h-6" />
                </div>
                <div className="min-w-0">
                  <div className="text-xl font-black text-amber-500">{user.coins}</div>
                  <div className="text-[11px] text-stone-500 font-semibold">מטבעות זהב</div>
                </div>
              </div>
              <ChevronLeft className="w-4 h-4 text-stone-400 shrink-0" />
            </motion.button>
            <motion.button
              type="button"
              whileHover={{ y: -2 }}
              whileTap={{ scale: 0.97 }}
              onClick={() => {
                sfx.click(user.soundEnabled);
                onGoToCommunity?.();
              }}
              className="glass-card rounded-2xl p-4 flex items-center justify-between gap-2 text-right hover:border-accent-soft transition-all cursor-pointer"
            >
              <div className="flex items-center gap-3 min-w-0">
                <div className="w-11 h-11 rounded-2xl bg-accent-soft text-accent flex items-center justify-center shrink-0">
                  <Gem className="w-6 h-6" />
                </div>
                <div className="min-w-0">
                  <div className="text-xl font-black text-accent">{user.gems}</div>
                  <div className="text-[11px] text-stone-500 font-semibold">גבישים / ניצוצות</div>
                </div>
              </div>
              <ChevronLeft className="w-4 h-4 text-stone-400 shrink-0" />
            </motion.button>
          </div>

          {/* Stats Grid */}
          <div className="grid grid-cols-3 gap-2.5">
            <div className="glass-card rounded-2xl p-3.5 text-center">
              <Trophy className="w-5 h-5 text-amber-500 mx-auto mb-1" />
              <div className="text-lg font-black">{completedCount}</div>
              <div className="text-[11px] text-stone-500">שלבים שבוצעו</div>
            </div>
            <div className="glass-card rounded-2xl p-3.5 text-center">
              <Flame className="w-5 h-5 text-violet-400 mx-auto mb-1" />
              <div className="text-lg font-black">{user.currentStreak}</div>
              <div className="text-[11px] text-stone-500">רצף (שיא: {user.bestStreak})</div>
            </div>
            <div className="glass-card rounded-2xl p-3.5 text-center">
              <Sparkles className="w-5 h-5 text-teal-500 mx-auto mb-1" />
              <div className="text-lg font-black">{winRate}%</div>
              <div className="text-[11px] text-stone-500">אחוז ניצחון</div>
            </div>
          </div>

          {/* My Published Puzzles (Organized + Search) */}
          <div className="glass-card rounded-3xl p-5 space-y-3.5">
            <div className="flex items-center justify-between gap-2">
              <h3 className="font-black text-sm flex items-center gap-1.5">
                <BookOpen className="w-4 h-4 text-accent" />
                החידות שכתבתי ופרסמתי ({allPuzzles.filter((p) => p.creatorUid === user.uid).length})
              </h3>
              {onGoToCommunity && (
                <button
                  type="button"
                  onClick={() => {
                    sfx.click(user.soundEnabled);
                    onGoToCommunity();
                  }}
                  className="text-[11px] font-black text-accent hover:underline"
                >
                  + צור חידה
                </button>
              )}
            </div>

            <div className="relative">
              <Search className="w-4 h-4 text-stone-400 absolute right-3.5 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={puzzleSearch}
                onChange={(e) => setPuzzleSearch(e.target.value)}
                placeholder="חיפוש בחידות שכתבת (לפי כלל, דוגמאות או רמז)..."
                className="w-full min-h-11 pr-10 pl-3 rounded-2xl bg-stone-100 dark:bg-white/5 border border-stone-200 dark:border-white/10 text-xs focus:outline-none focus:ring-2 focus:ring-[var(--accent)]"
              />
            </div>

            {myPuzzles.length === 0 ? (
              <div className="p-4 rounded-2xl bg-stone-100/70 dark:bg-white/5 text-center text-xs text-stone-500">
                {puzzleSearch.trim()
                  ? 'לא נמצאו חידות תואמות לחיפוש.'
                  : 'עדיין לא פרסמת חידות משלך. עבור ללשונית תרומות וקהילה כדי ליצור חידה ולהרוויח מטבעות!'}
              </div>
            ) : (
              <div className="space-y-2.5 max-h-80 overflow-y-auto pl-1">
                {myPuzzles.map((puz) => (
                  <div
                    key={puz.id}
                    className="p-3.5 rounded-2xl bg-stone-100/80 dark:bg-white/5 border border-stone-200/80 dark:border-white/10 space-y-2"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <div className="font-black text-xs">הכלל: {puz.secretRule}</div>
                        <div className="text-[11px] text-emerald-600 dark:text-emerald-400 font-semibold mt-0.5 truncate">
                          מתאים: {puz.validExamples.join(' · ')}
                        </div>
                        <div className="text-[10px] text-stone-500 mt-1 flex items-center gap-2">
                          <span>נפתרה {puz.solvesCount} פעמים</span>
                          <span>·</span>
                          <span className="inline-flex items-center gap-0.5 text-rose-500 font-bold">
                            <Heart className="w-3 h-3 fill-rose-500" />
                            {puz.likesCount ?? 0}
                          </span>
                        </div>
                      </div>
                      <div className="flex items-center gap-1.5 shrink-0">
                        <button
                          type="button"
                          onClick={async () => {
                            const url = buildPuzzleWhatsAppShareUrl(puz, user.transferCode);
                            window.open(url, '_blank', 'noopener,noreferrer');
                            const { rewardedCoins } = await recordShareReward();
                            sfx.match(user.soundEnabled);
                            notify(
                              'ok',
                              rewardedCoins > 0
                                ? `החידה שותפה! קיבלת +${rewardedCoins} 🪙 בונוס!`
                                : 'החידה שותפה בהצלחה!'
                            );
                          }}
                          className="min-h-9 px-2.5 rounded-xl bg-emerald-500/15 text-emerald-600 dark:text-emerald-300 text-[11px] font-black flex items-center gap-1"
                        >
                          <Share2 className="w-3.5 h-3.5" />
                          שתף
                        </button>
                        {onPlayCustomPuzzle && (
                          <button
                            type="button"
                            onClick={() => {
                              sfx.click(user.soundEnabled);
                              onPlayCustomPuzzle(puz);
                            }}
                            className="min-h-9 px-2.5 rounded-xl bg-accent text-white text-[11px] font-black flex items-center gap-1"
                          >
                            <Play className="w-3.5 h-3.5 fill-white" />
                            שחק
                          </button>
                        )}
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {/* TAB 2: COIN TRANSFERS */}
      {subTab === 'transfers' && (
        <div className="glass-card rounded-3xl p-5 space-y-4">
          <div>
            <h3 className="font-black text-sm flex items-center gap-1.5">
              <Send className="w-4 h-4 text-amber-500 rotate-180" />
              העברת מטבעות לפי קוד
            </h3>
            <p className="text-[11px] text-stone-500 mt-0.5">
              קוד ההעברה האישי שלך (לקבלת מטבעות מחברים):
            </p>
          </div>

          <div className="flex items-center justify-between gap-2 p-3 rounded-2xl bg-stone-100 dark:bg-white/5 border border-stone-200 dark:border-white/10">
            <span className="font-mono font-black text-base tracking-wider text-accent" dir="ltr">
              {user.transferCode}
            </span>
            <button
              type="button"
              onClick={handleCopyTransferCode}
              className="min-h-10 px-3 rounded-xl bg-accent-soft text-accent font-bold text-xs flex items-center gap-1"
            >
              {copiedCode ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
              {copiedCode ? 'הועתק!' : 'העתק קוד'}
            </button>
          </div>

          {!transferUnlocked ? (
            <div className="p-3.5 rounded-2xl bg-amber-500/10 border border-amber-500/25 text-xs text-amber-600 dark:text-amber-300 font-semibold">
              🔒 שליחת מטבעות נפתחת אוטומטית בהגעה לשלב {ECONOMY_COSTS.TRANSFER_MIN_LEVEL} (כרגע שלב {user.currentLevel}). ניתן כבר לקבל מטבעות באמצעות הקוד שלך!
            </div>
          ) : (
            <form
              onSubmit={(e) => {
                e.preventDefault();
                if (!toCode.trim() || parsedAmount <= 0) return;
                setConfirmAction('transfer');
              }}
              className="space-y-3"
            >
              <div className="grid grid-cols-2 gap-2">
                <input
                  type="text"
                  dir="ltr"
                  value={toCode}
                  onChange={(e) => setToCode(e.target.value.toUpperCase())}
                  placeholder="IKR-XXXX"
                  className="min-h-12 px-3.5 rounded-xl bg-stone-100 dark:bg-white/5 border border-stone-200 dark:border-white/10 text-sm font-mono font-bold text-center focus:outline-none focus:ring-2 focus:ring-[var(--accent)]"
                />
                <input
                  type="number"
                  min={1}
                  max={remainingCap}
                  value={transferAmount}
                  onChange={(e) => setTransferAmount(e.target.value)}
                  placeholder="כמות מטבעות"
                  className="min-h-12 px-3.5 rounded-xl bg-stone-100 dark:bg-white/5 border border-stone-200 dark:border-white/10 text-sm font-bold text-center focus:outline-none focus:ring-2 focus:ring-[var(--accent)]"
                />
              </div>

              <div className="flex items-center justify-between text-[11px] text-stone-500 px-1">
                <span>עמלה (10%, מינ׳ {ECONOMY_COSTS.TRANSFER_MIN_FEE}): {estimatedFee} 🪙</span>
                <span>יתרה יומית להעברה: {remainingCap} / {ECONOMY_COSTS.TRANSFER_DAILY_CAP}</span>
              </div>

              <button
                type="submit"
                disabled={sendingCoins || !toCode.trim() || parsedAmount <= 0 || parsedAmount > remainingCap}
                className="w-full min-h-12 rounded-2xl bg-amber-500 hover:bg-amber-400 text-stone-950 font-black text-xs disabled:opacity-50"
              >
                {sendingCoins ? 'מבצע העברה...' : `שלח ${parsedAmount} 🪙 (סה"כ חיוב: ${parsedAmount + estimatedFee} 🪙)`}
              </button>
            </form>
          )}

          {transfers.length > 0 && (
            <div className="space-y-1.5 pt-2 border-t border-stone-200 dark:border-white/10">
              <div className="text-[11px] font-bold text-stone-500">העברות אחרונות</div>
              {transfers.slice(0, 6).map((t) => {
                const outgoing = t.fromUid === user.uid;
                return (
                  <div key={t.id} className="flex items-center justify-between text-xs p-2.5 rounded-xl bg-stone-100/70 dark:bg-white/5">
                    <span>{outgoing ? `נשלח אל ${t.toName}` : `התקבל מ-${t.fromName}`}</span>
                    <span className={`font-black ${outgoing ? 'text-rose-500' : 'text-emerald-500'}`}>
                      {outgoing ? `-${t.amount + t.fee}` : `+${t.amount}`} 🪙
                    </span>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* TAB 3: ORGANIZED SETTINGS & ACCOUNT */}
      {subTab === 'settings' && (
        <div className="space-y-4">
          {/* 5 Selectable Icon-Based Themes */}
          <div className="glass-card rounded-3xl p-5 space-y-3.5">
            <h3 className="font-black text-sm flex items-center gap-1.5">
              <Palette className="w-4 h-4 text-accent" />
              ערכת נושא וצבעים
            </h3>
            <div className="grid grid-cols-5 gap-2">
              {APP_SKINS.map((skin) => {
                const selected = activeSkin === skin.id;
                return (
                  <button
                    key={skin.id}
                    type="button"
                    onClick={() => handleSelectSkin(skin.id)}
                    className={`p-2.5 rounded-2xl border flex flex-col items-center justify-center gap-1.5 transition-all active:scale-95 ${
                      selected
                        ? 'border-accent bg-accent-soft ring-2 ring-[var(--accent)]/40'
                        : 'border-stone-200 dark:border-white/10 bg-stone-100/70 dark:bg-white/5 hover:border-accent-soft'
                    }`}
                    title={skin.label}
                  >
                    <div
                      className="w-9 h-9 rounded-xl flex items-center justify-center text-white shadow-sm"
                      style={{ backgroundColor: skin.swatch }}
                    >
                      <SkinIcon id={skin.id} className="w-4 h-4" />
                    </div>
                    <span className="text-[10px] font-bold leading-tight text-center">{skin.label}</span>
                  </button>
                );
              })}
            </div>

            {/* Sound & Motion compact row */}
            <div className="grid grid-cols-2 gap-2 pt-2 border-t border-stone-200 dark:border-white/10">
              <button
                type="button"
                onClick={() => {
                  const next = !user.soundEnabled;
                  updateUserProfile({ soundEnabled: next });
                  if (next) sfx.click(true);
                }}
                className={`min-h-11 px-3 rounded-2xl border text-xs font-bold flex items-center justify-center gap-2 ${
                  user.soundEnabled
                    ? 'border-accent-soft bg-accent-soft text-accent'
                    : 'border-stone-200 dark:border-white/10 bg-stone-100/60 dark:bg-white/5 text-stone-500'
                }`}
              >
                {user.soundEnabled ? <Volume2 className="w-4 h-4" /> : <VolumeX className="w-4 h-4" />}
                צלילים: {user.soundEnabled ? 'פעיל' : 'כבוי'}
              </button>

              <button
                type="button"
                onClick={() => updateUserProfile({ reduceMotion: !user.reduceMotion })}
                className={`min-h-11 px-3 rounded-2xl border text-xs font-bold flex items-center justify-center gap-2 ${
                  user.reduceMotion
                    ? 'border-accent-soft bg-accent-soft text-accent'
                    : 'border-stone-200 dark:border-white/10 bg-stone-100/60 dark:bg-white/5 text-stone-500'
                }`}
              >
                <Sparkles className="w-4 h-4" />
                הפחתת תנועה: {user.reduceMotion ? 'כן' : 'לא'}
              </button>
            </div>
          </div>

          {/* Avatar Picker */}
          <div className="glass-card rounded-3xl p-5 space-y-3">
            <div className="flex items-center justify-between">
              <h3 className="font-black text-sm">דמות ותמונת פרופיל</h3>
              <button
                type="button"
                onClick={() => fileRef.current?.click()}
                className="text-xs font-bold text-accent flex items-center gap-1 hover:underline"
              >
                <Upload className="w-3.5 h-3.5" />
                העלה תמונה
              </button>
            </div>
            <div className="grid grid-cols-4 gap-2">
              {PRESET_AVATARS.map((a) => {
                const selected = user.avatar === a.id;
                return (
                  <button
                    key={a.id}
                    type="button"
                    onClick={() => {
                      sfx.click(user.soundEnabled);
                      updateUserProfile({ avatar: a.id });
                    }}
                    className={`p-2 rounded-2xl border flex flex-col items-center gap-1 transition-all ${
                      selected
                        ? 'border-accent bg-accent-soft ring-2 ring-[var(--accent)]/30'
                        : 'border-stone-200 dark:border-white/10 hover:border-accent-soft'
                    }`}
                  >
                    <div className={`w-10 h-10 rounded-full bg-gradient-to-br ${a.bg} flex items-center justify-center text-xl shadow`}>
                      {a.emoji}
                    </div>
                    <span className="text-[10px] font-semibold truncate w-full text-center">{a.label}</span>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Account & Security (Name, Email, Password Code) */}
          <div ref={passwordSectionRef} className="glass-card rounded-3xl p-5 space-y-4">
            <h3 className="font-black text-sm flex items-center gap-1.5">
              <Shield className="w-4 h-4 text-accent" />
              פרטי חשבון ואבטחה
            </h3>

            {/* Display Name */}
            <form onSubmit={handleSaveName} className="space-y-1.5">
              <label className="text-xs font-semibold text-stone-500 flex items-center gap-1">
                <User className="w-3.5 h-3.5" />
                שם תצוגה
              </label>
              <div className="flex gap-2">
                <input
                  type="text"
                  value={displayName}
                  onChange={(e) => setDisplayName(e.target.value)}
                  className="flex-1 min-h-11 px-3.5 rounded-xl bg-stone-100 dark:bg-white/5 border border-stone-200 dark:border-white/10 text-sm focus:outline-none focus:ring-2 focus:ring-[var(--accent)]"
                />
                <button
                  type="submit"
                  disabled={saving}
                  className="min-h-11 px-4 rounded-xl bg-accent text-white font-bold text-xs disabled:opacity-50"
                >
                  שמור
                </button>
              </div>
            </form>

            {/* Email */}
            <form
              onSubmit={(e) => {
                e.preventDefault();
                if (!email.trim().includes('@')) {
                  notify('err', 'יש להזין כתובת אימייל תקינה.');
                  return;
                }
                setConfirmAction('email');
              }}
              className="space-y-1.5"
            >
              <label className="text-xs font-semibold text-stone-500 flex items-center gap-1">
                <Mail className="w-3.5 h-3.5" />
                כתובת אימייל
              </label>
              <div className="flex gap-2">
                <input
                  type="email"
                  dir="ltr"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="name@example.com"
                  className="flex-1 min-h-11 px-3.5 rounded-xl bg-stone-100 dark:bg-white/5 border border-stone-200 dark:border-white/10 text-sm text-left focus:outline-none focus:ring-2 focus:ring-[var(--accent)]"
                />
                <button
                  type="submit"
                  disabled={saving}
                  className="min-h-11 px-4 rounded-xl bg-accent text-white font-bold text-xs disabled:opacity-50"
                >
                  עדכן
                </button>
              </div>
            </form>

            {/* Password Change via Email Code */}
            <div className="pt-3 border-t border-stone-200 dark:border-white/10 space-y-2.5">
              <div className="text-xs font-bold flex items-center gap-1.5">
                <KeyRound className="w-3.5 h-3.5 text-amber-500" />
                שינוי סיסמה (מאובטח בקוד למייל)
              </div>

              <button
                type="button"
                onClick={handleSendPasswordCode}
                disabled={sendingCode}
                className="w-full min-h-11 rounded-2xl bg-amber-500/15 hover:bg-amber-500/25 text-amber-600 dark:text-amber-300 border border-amber-500/30 font-bold text-xs flex items-center justify-center gap-1.5"
              >
                {sendingCode ? <LoadingSpinner inline size="sm" label="שולח קוד..." /> : (
                  <>
                    <KeyRound className="w-4 h-4" />
                    {codeSent ? 'שלח קוד אימות חדש למייל' : 'שלח קוד אימות למייל'}
                  </>
                )}
              </button>

              {(demoCodeNotice || emailErrorDetail) && (
                <div className="p-3 rounded-xl bg-amber-500/12 border border-amber-500/30 text-xs text-amber-700 dark:text-amber-300 space-y-1 text-center">
                  {emailErrorDetail && <div className="font-bold">סיבת שגיאה: {emailErrorDetail}</div>}
                  {demoCodeNotice && (
                    <div>
                      קוד אימות זמני:{' '}
                      <span className="font-mono font-black tracking-widest">{demoCodeNotice}</span>
                    </div>
                  )}
                </div>
              )}

              {codeSent && (
                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    if (newPassword !== confirmNewPassword) {
                      notify('err', 'הסיסמאות החדשות אינן תואמות.');
                      return;
                    }
                    setConfirmAction('password');
                  }}
                  className="space-y-2 pt-1"
                >
                  <input
                    type="text"
                    inputMode="numeric"
                    maxLength={6}
                    dir="ltr"
                    required
                    value={emailCode}
                    onChange={(e) => setEmailCode(e.target.value.replace(/\D/g, ''))}
                    placeholder="קוד 6 ספרות מהמייל"
                    className="w-full min-h-11 px-4 rounded-xl bg-stone-100 dark:bg-white/5 border border-stone-200 dark:border-white/10 text-center font-mono text-base font-black tracking-widest focus:outline-none focus:ring-2 focus:ring-[var(--accent)]"
                  />
                  <input
                    type="password"
                    dir="ltr"
                    required
                    minLength={6}
                    value={newPassword}
                    onChange={(e) => setNewPassword(e.target.value)}
                    placeholder="סיסמה חדשה (לפחות 6 תווים)"
                    className="w-full min-h-11 px-3.5 rounded-xl bg-stone-100 dark:bg-white/5 border border-stone-200 dark:border-white/10 text-sm text-left focus:outline-none focus:ring-2 focus:ring-[var(--accent)]"
                  />
                  <input
                    type="password"
                    dir="ltr"
                    required
                    minLength={6}
                    value={confirmNewPassword}
                    onChange={(e) => setConfirmNewPassword(e.target.value)}
                    placeholder="אימות סיסמה חדשה (הזינו שוב)"
                    className="w-full min-h-11 px-3.5 rounded-xl bg-stone-100 dark:bg-white/5 border border-stone-200 dark:border-white/10 text-sm text-left focus:outline-none focus:ring-2 focus:ring-[var(--accent)]"
                  />
                  <button
                    type="submit"
                    disabled={saving || emailCode.length !== 6 || newPassword.length < 6 || newPassword !== confirmNewPassword}
                    className="w-full min-h-11 rounded-2xl bg-accent text-white font-black text-xs disabled:opacity-50"
                  >
                    אמת קוד ושנה סיסמה
                  </button>
                </form>
              )}
            </div>
          </div>

          {/* Sign Out & Delete Account */}
          <div className="space-y-2.5">
            <button
              type="button"
              onClick={() => setConfirmAction('logout')}
              className="w-full min-h-12 rounded-2xl bg-stone-200/80 dark:bg-white/10 hover:bg-stone-300/80 dark:hover:bg-white/15 font-bold text-sm flex items-center justify-center gap-2 transition-colors"
            >
              <LogOut className="w-4 h-4" />
              התנתקות מהחשבון
            </button>

            <button
              type="button"
              onClick={() => setConfirmAction('deleteAccount')}
              className="w-full min-h-12 rounded-2xl bg-rose-500/12 hover:bg-rose-500/20 text-rose-500 border border-rose-500/30 font-bold text-sm flex items-center justify-center gap-2 transition-colors"
            >
              <Trash2 className="w-4 h-4" />
              מחיקת חשבון וכל הנתונים לצמיתות
            </button>
          </div>
        </div>
      )}

      {/* App Version & Copyright Footer (English) */}
      <footer
        dir="ltr"
        className="pt-2 pb-4 text-center space-y-1 text-[11px] text-stone-500 dark:text-stone-400"
      >
        <div className="font-mono font-bold tracking-wider uppercase text-stone-600 dark:text-stone-300">
          Ikaron v2.4.0
        </div>
        <div>© 2026 Yehuda Stern. All rights reserved.</div>
      </footer>

      {/* Reusable Critical Action Confirm Dialog */}
      <ConfirmDialog
        open={confirmAction !== null}
        loading={saving}
        tone={confirmAction === 'logout' || confirmAction === 'deleteAccount' ? 'danger' : 'warning'}
        title={
          confirmAction === 'logout'
            ? 'התנתקות מהחשבון'
            : confirmAction === 'deleteAccount'
            ? 'מחיקת חשבון לצמיתות?'
            : confirmAction === 'transfer'
            ? 'אישור העברת מטבעות'
            : confirmAction === 'email'
            ? 'אישור שינוי אימייל'
            : 'אישור שינוי סיסמה'
        }
        message={
          confirmAction === 'logout'
            ? 'האם אתה בטוח שברצונך להתנתק מהחשבון שלך?'
            : confirmAction === 'deleteAccount'
            ? 'פעולה זו תמחק לצמיתות את החשבון שלך, ההתקדמות, המטבעות, טבלת המובילים והחידות שפרסמת. לא ניתן לשחזר את הנתונים. האם להמשיך?'
            : confirmAction === 'transfer'
            ? `האם אתה בטוח שברצונך לשלוח ${parsedAmount} מטבעות לקוד ${toCode} (סה"כ חיוב ${parsedAmount + estimatedFee} מטבעות כולל עמלה)?`
            : confirmAction === 'email'
            ? `האם אתה בטוח שברצונך לשנות את כתובת האימייל ל-${email}?`
            : 'האם אתה בטוח שברצונך לעדכן את הסיסמה של החשבון?'
        }
        confirmLabel={
          confirmAction === 'logout'
            ? 'כן, התנתק'
            : confirmAction === 'deleteAccount'
            ? 'כן, מחק הכל לצמיתות'
            : 'כן, אשר פעולה'
        }
        onConfirm={executeConfirmedAction}
        onCancel={() => setConfirmAction(null)}
      />
    </motion.div>
  );
};
