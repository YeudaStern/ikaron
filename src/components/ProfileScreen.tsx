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
  Play,
  Search,
  Send,
  Share2,
  Shield,
  Sparkles,
  Sun,
  Trophy,
  Upload,
  User,
  Volume2,
  VolumeX,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { ECONOMY_COSTS, PRESET_AVATARS, type CoinTransferRecord, type CustomPuzzle } from '../types/game';
import { computeTransferFee, getTodayDateKey, getTransferHistory } from '../services/economyService';
import {
  buildPuzzleWhatsAppShareUrl,
  subscribeToCommunityPuzzles,
} from '../services/communityFeaturesService';
import { Avatar } from './Avatar';
import { ConfirmDialog } from './ConfirmDialog';
import { LoadingSpinner } from './LoadingSpinner';
import { sfx } from '../utils/sound';

interface ProfileScreenProps {
  initialPasswordCode?: string | null;
  onGoToCommunity?: () => void;
  onPlayCustomPuzzle?: (puzzle: CustomPuzzle) => void;
}

export const ProfileScreen: React.FC<ProfileScreenProps> = ({
  initialPasswordCode,
  onGoToCommunity,
  onPlayCustomPuzzle,
}) => {
  const {
    user,
    logout,
    updateUserProfile,
    updateUserEmail,
    requestPasswordChangeCode,
    verifyAndChangePassword,
    sendCoins,
    recordShareReward,
    isLocalMode,
  } = useAuth();

  const [displayName, setDisplayName] = useState(user?.displayName || '');
  const [email, setEmail] = useState(user?.email || '');
  const [statusMsg, setStatusMsg] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);
  const [saving, setSaving] = useState(false);
  const [uploadingPhoto, setUploadingPhoto] = useState(false);

  // Email-code Password Change state
  const [codeSent, setCodeSent] = useState(Boolean(initialPasswordCode));
  const [demoCodeNotice, setDemoCodeNotice] = useState<string | null>(null);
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
    null | 'logout' | 'transfer' | 'email' | 'password'
  >(null);

  const fileRef = useRef<HTMLInputElement | null>(null);
  const passwordSectionRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (initialPasswordCode) {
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
    try {
      const res = await requestPasswordChangeCode();
      setCodeSent(true);
      sfx.match(user.soundEnabled);
      if (res.sentViaEmail) {
        notify('ok', `קוד אימות בן 6 ספרות נשלח למייל ${user.email} (עם קישור חזרה לאתר).`);
      } else if (res.demoCode) {
        setDemoCodeNotice(res.demoCode);
        const reason = res.emailError ? ` (שגיאת שרת המייל: ${res.emailError})` : '';
        notify('err', `המייל לא נשלח${reason}. קוד גיבוי זמני: ${res.demoCode}`);
      }
    } catch (err) {
      notify('err', err instanceof Error ? err.message : 'שגיאה בשליחת קוד האימות.');
    } finally {
      setSendingCode(false);
    }
  };

  const executeConfirmedAction = async () => {
    if (!confirmAction) return;
    setSaving(true);
    try {
      if (confirmAction === 'logout') {
        await logout();
      } else if (confirmAction === 'transfer') {
        setSendingCoins(true);
        const record = await sendCoins(toCode, parsedAmount);
        sfx.match(user.soundEnabled);
        setToCode('');
        setTransfers((prev) => [record, ...prev]);
        notify('ok', `הועברו ${record.amount} מטבעות ל-${record.toName} (עמלה: ${record.fee}).`);
      } else if (confirmAction === 'email') {
        await updateUserEmail(email);
        sfx.match(user.soundEnabled);
        notify('ok', 'כתובת האימייל עודכנה בהצלחה!');
      } else if (confirmAction === 'password') {
        await verifyAndChangePassword(emailCode, newPassword, confirmNewPassword);
        setEmailCode('');
        setNewPassword('');
        setConfirmNewPassword('');
        setCodeSent(false);
        setDemoCodeNotice(null);
        sfx.match(user.soundEnabled);
        notify('ok', 'הסיסמה עודכנה בהצלחה לאחר אימות הקוד!');
      }
    } catch (err) {
      sfx.miss(user.soundEnabled);
      notify('err', err instanceof Error ? err.message : 'אירעה שגיאה בביצוע הפעולה.');
    } finally {
      setSaving(false);
      setSendingCoins(false);
      setConfirmAction(null);
    }
  };

  return (
    <motion.div
      initial={{ opacity: 0, y: 12 }}
      animate={{ opacity: 1, y: 0 }}
      className="space-y-5 pb-32"
    >
      {/* Profile Hero with Direct Photo Change Button */}
      <div className="glass-card rounded-3xl p-5 flex items-center gap-4">
        <div className="relative shrink-0">
          <Avatar avatar={user.avatar} name={user.displayName} size="lg" />
          <button
            type="button"
            disabled={uploadingPhoto}
            onClick={() => fileRef.current?.click()}
            className="absolute -bottom-1.5 -left-1.5 w-8 h-8 rounded-full bg-orange-600 hover:bg-orange-500 text-white shadow-lg flex items-center justify-center border-2 border-white dark:border-stone-900"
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
            {user.email}
          </p>
          <div className="flex flex-wrap items-center gap-1.5 mt-2">
            <span className="text-[11px] font-bold px-2.5 py-0.5 rounded-full bg-orange-500/15 text-orange-500 border border-orange-500/30">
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
          className="glass-card rounded-2xl p-4 flex items-center justify-between gap-2 text-right hover:border-orange-500/50 transition-all cursor-pointer"
        >
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-11 h-11 rounded-2xl bg-orange-500/15 text-orange-500 flex items-center justify-center shrink-0">
              <Gem className="w-6 h-6" />
            </div>
            <div className="min-w-0">
              <div className="text-xl font-black text-orange-500">{user.gems}</div>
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
          <Flame className="w-5 h-5 text-orange-500 mx-auto mb-1" />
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
            <BookOpen className="w-4 h-4 text-orange-500" />
            החידות שכתבתי ופרסמתי ({allPuzzles.filter((p) => p.creatorUid === user.uid).length})
          </h3>
          {onGoToCommunity && (
            <button
              type="button"
              onClick={() => {
                sfx.click(user.soundEnabled);
                onGoToCommunity();
              }}
              className="text-[11px] font-black text-orange-500 hover:underline"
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
            className="w-full min-h-11 pr-10 pl-3 rounded-2xl bg-stone-100 dark:bg-stone-800/80 border border-stone-200 dark:border-stone-700 text-xs focus:outline-none focus:ring-2 focus:ring-orange-500"
          />
        </div>

        {myPuzzles.length === 0 ? (
          <div className="p-4 rounded-2xl bg-stone-100/70 dark:bg-stone-800/50 text-center text-xs text-stone-500">
            {puzzleSearch.trim()
              ? 'לא נמצאו חידות תואמות לחיפוש.'
              : 'עדיין לא פרסמת חידות משלך. עבור ללשונית תרומות וקהילה כדי ליצור חידה ולהרוויח מטבעות!'}
          </div>
        ) : (
          <div className="space-y-2.5 max-h-80 overflow-y-auto pl-1">
            {myPuzzles.map((puz) => (
              <div
                key={puz.id}
                className="p-3.5 rounded-2xl bg-stone-100/80 dark:bg-stone-800/70 border border-stone-200/80 dark:border-stone-700/70 space-y-2"
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <div className="font-black text-xs text-stone-900 dark:text-stone-100">
                      הכלל: {puz.secretRule}
                    </div>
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
                        className="min-h-9 px-2.5 rounded-xl bg-orange-500 hover:bg-orange-400 text-white text-[11px] font-black flex items-center gap-1"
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

      {/* Peer-to-Peer Coin Transfer */}
      <div className="glass-card rounded-3xl p-5 space-y-4">
        <div>
          <h3 className="font-black text-sm flex items-center gap-1.5">
            <Send className="w-4 h-4 text-amber-500 rotate-180" />
            העברת מטבעות לפי קוד
          </h3>
          <p className="text-[11px] text-stone-500 mt-0.5">
            מגבלה יומית: {remainingCap}/{ECONOMY_COSTS.TRANSFER_DAILY_CAP} · עמלה 5% (מינ׳ 5)
          </p>
        </div>

        <div className="p-3 rounded-2xl bg-stone-100 dark:bg-stone-800/80 flex items-center justify-between gap-2">
          <div>
            <div className="text-[10px] text-stone-500 font-semibold">הקוד האישי שלך לקבלת מטבעות:</div>
            <div className="font-mono font-black text-sm tracking-wider text-orange-500" dir="ltr">
              {user.transferCode}
            </div>
          </div>
          <button
            type="button"
            onClick={handleCopyTransferCode}
            className="tap-target px-3.5 rounded-xl bg-white dark:bg-stone-900 border border-stone-200 dark:border-stone-700 text-xs font-bold flex items-center gap-1.5"
          >
            {copiedCode ? <Check className="w-4 h-4 text-emerald-500" /> : <Copy className="w-4 h-4" />}
            {copiedCode ? 'הועתק' : 'העתק'}
          </button>
        </div>

        {!transferUnlocked ? (
          <div className="p-3.5 rounded-2xl bg-amber-500/10 border border-amber-500/30 text-xs text-amber-600 dark:text-amber-400 font-semibold">
            🔒 שליחת מטבעות נפתחת החל משלב {ECONOMY_COSTS.TRANSFER_MIN_LEVEL} (אתם כעת בשלב {user.currentLevel}).
          </div>
        ) : (
          <form
            onSubmit={(e) => {
              e.preventDefault();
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
                placeholder="IKR-XXXXX"
                className="px-3.5 py-3 rounded-xl bg-stone-100 dark:bg-stone-800 border border-stone-200 dark:border-stone-700 text-xs font-mono font-bold text-center uppercase focus:outline-none focus:ring-2 focus:ring-amber-500"
              />
              <input
                type="number"
                min={10}
                max={remainingCap}
                value={transferAmount}
                onChange={(e) => setTransferAmount(e.target.value)}
                placeholder="סכום"
                className="px-3.5 py-3 rounded-xl bg-stone-100 dark:bg-stone-800 border border-stone-200 dark:border-stone-700 text-xs font-bold text-center focus:outline-none focus:ring-2 focus:ring-amber-500"
              />
            </div>
            <button
              type="submit"
              disabled={sendingCoins || !toCode.trim() || parsedAmount < 10}
              className="w-full min-h-12 rounded-2xl bg-amber-500 hover:bg-amber-400 text-stone-950 font-black text-xs disabled:opacity-50"
            >
              {sendingCoins ? (
                <LoadingSpinner inline size="sm" label="שולח..." />
              ) : (
                `שלח ${parsedAmount} מטבעות (כולל עמלה: ${parsedAmount + estimatedFee})`
              )}
            </button>
          </form>
        )}

        {transfers.length > 0 && (
          <div className="pt-2 border-t border-stone-200 dark:border-stone-800 space-y-1.5">
            <div className="text-[11px] font-bold text-stone-500">העברות אחרונות</div>
            {transfers.slice(0, 4).map((tx) => (
              <div key={tx.id} className="flex items-center justify-between text-xs py-1.5 px-2.5 rounded-xl bg-stone-100/70 dark:bg-stone-800/60">
                <span className="truncate">
                  {tx.fromUid === user.uid ? `אל ${tx.toName}` : `מאת ${tx.fromName}`}
                </span>
                <span className={`font-black ${tx.fromUid === user.uid ? 'text-rose-500' : 'text-emerald-500'}`}>
                  {tx.fromUid === user.uid ? `-${tx.amount + tx.fee}` : `+${tx.amount}`} 🪙
                </span>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* App Preferences */}
      <div className="glass-card rounded-3xl p-5 space-y-4">
        <h3 className="font-bold text-sm text-stone-500 dark:text-stone-400">העדפות תצוגה, נגישות ושמע</h3>

        <div className="flex items-center justify-between">
          <div className="flex items-center gap-3">
            {user.theme === 'dark' ? <Moon className="w-5 h-5 text-orange-400" /> : <Sun className="w-5 h-5 text-amber-500" />}
            <div>
              <div className="text-sm font-bold">ערכת נושא</div>
              <div className="text-xs text-stone-500">{user.theme === 'dark' ? 'מצב כהה' : 'מצב בהיר'}</div>
            </div>
          </div>
          <button
            type="button"
            onClick={() => {
              sfx.click(user.soundEnabled);
              updateUserProfile({ theme: user.theme === 'dark' ? 'light' : 'dark' });
            }}
            className="min-h-12 px-4 rounded-xl bg-stone-200 dark:bg-stone-800 text-xs font-bold hover:bg-orange-500 hover:text-white transition-colors"
          >
            החלף ל{user.theme === 'dark' ? 'בהיר' : 'כהה'}
          </button>
        </div>

        <div className="flex items-center justify-between pt-3 border-t border-stone-200 dark:border-stone-800">
          <div className="flex items-center gap-3">
            {user.soundEnabled ? <Volume2 className="w-5 h-5 text-emerald-500" /> : <VolumeX className="w-5 h-5 text-stone-400" />}
            <div>
              <div className="text-sm font-bold">אפקטים קוליים</div>
              <div className="text-xs text-stone-500">צלילי משוב במשחק</div>
            </div>
          </div>
          <button
            type="button"
            onClick={() => {
              const next = !user.soundEnabled;
              if (next) sfx.click(true);
              updateUserProfile({ soundEnabled: next });
            }}
            className={`w-14 h-8 rounded-full transition-colors p-1 flex items-center ${
              user.soundEnabled ? 'bg-emerald-500 justify-start' : 'bg-stone-300 dark:bg-stone-700 justify-end'
            }`}
            aria-label="הפעל או כבה צלילים"
          >
            <div className="w-6 h-6 rounded-full bg-white shadow" />
          </button>
        </div>

        <div className="flex items-center justify-between pt-3 border-t border-stone-200 dark:border-stone-800">
          <div className="flex items-center gap-3">
            <Sparkles className="w-5 h-5 text-cyan-500" />
            <div>
              <div className="text-sm font-bold">הפחתת תנועה</div>
              <div className="text-xs text-stone-500">מבטל אנימציות חזקות לנגישות</div>
            </div>
          </div>
          <button
            type="button"
            onClick={() => {
              sfx.click(user.soundEnabled);
              updateUserProfile({ reduceMotion: !user.reduceMotion });
            }}
            className={`w-14 h-8 rounded-full transition-colors p-1 flex items-center ${
              user.reduceMotion ? 'bg-orange-500 justify-start' : 'bg-stone-300 dark:bg-stone-700 justify-end'
            }`}
            aria-label="הפחתת תנועה"
          >
            <div className="w-6 h-6 rounded-full bg-white shadow" />
          </button>
        </div>
      </div>

      {/* Avatar Picker & Upload */}
      <div className="glass-card rounded-3xl p-5 space-y-4">
        <div className="flex items-center justify-between">
          <h3 className="font-bold text-sm text-stone-500 dark:text-stone-400">תמונת פרופיל ואווטאר</h3>
          <button
            type="button"
            onClick={() => fileRef.current?.click()}
            className="text-xs font-bold text-orange-500 flex items-center gap-1.5 hover:underline min-h-10"
          >
            <Upload className="w-3.5 h-3.5" />
            העלאת תמונה מהמכשיר
          </button>
        </div>

        <div className="grid grid-cols-4 gap-2.5">
          {PRESET_AVATARS.map((preset) => {
            const active = user.avatar === preset.id;
            return (
              <button
                key={preset.id}
                type="button"
                onClick={() => {
                  sfx.click(user.soundEnabled);
                  updateUserProfile({ avatar: preset.id });
                  notify('ok', `האווטאר שונה ל-${preset.label}`);
                }}
                className={`min-h-16 p-2 rounded-2xl flex flex-col items-center justify-center gap-1 border transition-all ${
                  active
                    ? 'border-orange-500 bg-orange-500/15 scale-[1.03]'
                    : 'border-stone-200 dark:border-stone-800 hover:border-orange-400/50'
                }`}
              >
                <span className="text-2xl">{preset.emoji}</span>
                <span className="text-[10px] font-medium truncate w-full text-center">{preset.label}</span>
              </button>
            );
          })}
        </div>
      </div>

      {/* Account Settings + Email-Code Password Change */}
      <div ref={passwordSectionRef} className="glass-card rounded-3xl p-5 space-y-5">
        <h3 className="font-bold text-sm text-stone-500 dark:text-stone-400">פרטי חשבון ואבטחה</h3>

        {/* Display Name */}
        <form onSubmit={handleSaveName} className="space-y-2">
          <label className="text-xs font-semibold flex items-center gap-1.5">
            <User className="w-3.5 h-3.5 text-orange-500" />
            שם תצוגה
          </label>
          <div className="flex gap-2">
            <input
              type="text"
              value={displayName}
              onChange={(e) => setDisplayName(e.target.value)}
              className="flex-1 min-h-12 px-3.5 rounded-xl bg-stone-100 dark:bg-stone-800 border border-stone-200 dark:border-stone-700 text-sm focus:outline-none focus:ring-2 focus:ring-orange-500"
            />
            <button type="submit" disabled={saving} className="min-h-12 px-4 rounded-xl bg-orange-600 text-white text-xs font-bold hover:bg-orange-500 disabled:opacity-50">
              {saving ? <LoadingSpinner inline size="sm" /> : 'שמור'}
            </button>
          </div>
        </form>

        {/* Email */}
        <form
          onSubmit={(e) => {
            e.preventDefault();
            setConfirmAction('email');
          }}
          className="space-y-2 pt-3 border-t border-stone-200 dark:border-stone-800"
        >
          <label className="text-xs font-semibold flex items-center gap-1.5">
            <Mail className="w-3.5 h-3.5 text-orange-500" />
            כתובת אימייל
          </label>
          <div className="flex gap-2">
            <input
              type="email"
              dir="ltr"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              className="flex-1 min-h-12 px-3.5 rounded-xl bg-stone-100 dark:bg-stone-800 border border-stone-200 dark:border-stone-700 text-sm text-left focus:outline-none focus:ring-2 focus:ring-orange-500"
            />
            <button type="submit" disabled={saving} className="min-h-12 px-4 rounded-xl bg-orange-600 text-white text-xs font-bold hover:bg-orange-500 disabled:opacity-50">
              עדכן
            </button>
          </div>
        </form>

        {/* 2-Step Password Change with Email Verification Code */}
        <div className="space-y-3 pt-3 border-t border-stone-200 dark:border-stone-800">
          <div className="flex items-center justify-between">
            <label className="text-xs font-bold flex items-center gap-1.5">
              <Shield className="w-4 h-4 text-orange-500" />
              שינוי סיסמה (מאובטח בקוד למייל)
            </label>
          </div>

          <button
            type="button"
            disabled={sendingCode}
            onClick={handleSendPasswordCode}
            className="w-full min-h-12 rounded-2xl bg-orange-500/15 hover:bg-orange-500/25 text-orange-600 dark:text-orange-400 border border-orange-500/30 font-bold text-xs flex items-center justify-center gap-2 disabled:opacity-50"
          >
            {sendingCode ? (
              <LoadingSpinner inline size="sm" label="שולח קוד אימות למייל..." />
            ) : (
              <>
                <KeyRound className="w-4 h-4" />
                {codeSent ? 'שלח קוד אימות חדש למייל' : 'שלח קוד אימות בן 6 ספרות למייל'}
              </>
            )}
          </button>

          {demoCodeNotice && (
            <div className="p-3 rounded-2xl bg-amber-500/15 border border-amber-500/30 text-xs text-amber-600 dark:text-amber-300 font-bold text-center">
              מצב מקומי (ללא שרת מייל): קוד האימות הוא{' '}
              <span className="font-mono text-sm tracking-widest" dir="ltr">
                {demoCodeNotice}
              </span>
            </div>
          )}

          {codeSent && (
            <form
              onSubmit={(e) => {
                e.preventDefault();
                setConfirmAction('password');
              }}
              className="space-y-2.5 pt-1"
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
                className="w-full min-h-12 px-4 rounded-xl bg-stone-100 dark:bg-stone-800 border border-stone-200 dark:border-stone-700 text-center font-mono text-base font-black tracking-widest focus:outline-none focus:ring-2 focus:ring-orange-500"
              />
              <input
                type="password"
                dir="ltr"
                required
                minLength={6}
                value={newPassword}
                onChange={(e) => setNewPassword(e.target.value)}
                placeholder="סיסמה חדשה (לפחות 6 תווים)"
                className="w-full min-h-12 px-3.5 rounded-xl bg-stone-100 dark:bg-stone-800 border border-stone-200 dark:border-stone-700 text-sm text-left focus:outline-none focus:ring-2 focus:ring-orange-500"
              />
              <input
                type="password"
                dir="ltr"
                required
                minLength={6}
                value={confirmNewPassword}
                onChange={(e) => setConfirmNewPassword(e.target.value)}
                placeholder="אימות סיסמה חדשה (הזינו שוב)"
                className="w-full min-h-12 px-3.5 rounded-xl bg-stone-100 dark:bg-stone-800 border border-stone-200 dark:border-stone-700 text-sm text-left focus:outline-none focus:ring-2 focus:ring-orange-500"
              />
              <button
                type="submit"
                disabled={saving || emailCode.length !== 6 || newPassword.length < 6 || newPassword !== confirmNewPassword}
                className="w-full min-h-12 rounded-2xl bg-orange-600 hover:bg-orange-500 text-white font-black text-xs disabled:opacity-50"
              >
                אמת קוד ושנה סיסמה
              </button>
            </form>
          )}
        </div>
      </div>

      {/* Sign Out Button -> Triggers Confirmation Dialog */}
      <button
        type="button"
        onClick={() => setConfirmAction('logout')}
        className="w-full min-h-12 rounded-2xl bg-rose-500/10 hover:bg-rose-500/20 text-rose-500 border border-rose-500/25 font-bold text-sm flex items-center justify-center gap-2 transition-colors"
      >
        <LogOut className="w-4 h-4" />
        התנתקות מהחשבון
      </button>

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
        tone={confirmAction === 'logout' ? 'danger' : 'warning'}
        title={
          confirmAction === 'logout'
            ? 'התנתקות מהחשבון'
            : confirmAction === 'transfer'
            ? 'אישור העברת מטבעות'
            : confirmAction === 'email'
            ? 'אישור שינוי אימייל'
            : 'אישור שינוי סיסמה'
        }
        message={
          confirmAction === 'logout'
            ? 'האם אתה בטוח שברצונך להתנתק מהחשבון שלך?'
            : confirmAction === 'transfer'
            ? `האם אתה בטוח שברצונך לשלוח ${parsedAmount} מטבעות לקוד ${toCode} (סה"כ חיוב ${parsedAmount + estimatedFee} מטבעות כולל עמלה)?`
            : confirmAction === 'email'
            ? `האם אתה בטוח שברצונך לשנות את כתובת האימייל ל-${email}?`
            : 'האם אתה בטוח שברצונך לעדכן את הסיסמה של החשבון?'
        }
        confirmLabel={confirmAction === 'logout' ? 'כן, התנתק' : 'כן, אשר פעולה'}
        onConfirm={executeConfirmedAction}
        onCancel={() => setConfirmAction(null)}
      />
    </motion.div>
  );
};
