import React, { useEffect, useState } from 'react';
import { motion } from 'framer-motion';
import {
  Bot,
  Brain,
  Check,
  Clock,
  Coins,
  Copy,
  Eye,
  HelpCircle,
  LogOut,
  MessageSquare,
  Play,
  Plus,
  Send,
  Share2,
  Swords,
  Trophy,
  Users,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import {
  buildWhatsAppInviteUrl,
  computePotBreakdown,
  createPvPRoom,
  joinPvPRoom,
  rejectPendingOutcome,
  subscribeToOpenRooms,
  subscribeToPvPRoom,
  updatePvPRoom,
} from '../services/multiplayerService';
import { evaluatePlayerInput, judgeFinalRuleGuess } from '../services/aiService';
import { getLevelById } from '../data/levels';
import type { DeductionEntry, InputType, MultiplayerRoom } from '../types/game';
import { Avatar } from './Avatar';
import { DeductionBoard } from './DeductionBoard';
import { Confetti } from './Confetti';
import { ConfirmDialog } from './ConfirmDialog';
import { LoadingSpinner } from './LoadingSpinner';
import { sfx } from '../utils/sound';

const BUY_IN_OPTIONS = [50, 100, 250, 500];
const MAX_PLAYER_OPTIONS = [2, 3, 4, 6];
const TURN_TIMEOUT_SEC = 45;

interface OnlineScreenProps {
  initialRoomCode?: string | null;
  onGoToCommunity?: () => void;
}

export const OnlineScreen: React.FC<OnlineScreenProps> = ({ initialRoomCode, onGoToCommunity }) => {
  const { user, adjustBalances } = useAuth();
  const soundOn = user?.soundEnabled ?? true;

  // Lobby state
  const [buyIn, setBuyIn] = useState(100);
  const [maxPlayers, setMaxPlayers] = useState(2);
  const [joinCode, setJoinCode] = useState(initialRoomCode || '');
  const [openRooms, setOpenRooms] = useState<MultiplayerRoom[]>([]);
  const [activeRoomCode, setActiveRoomCode] = useState<string | null>(null);
  const [room, setRoom] = useState<MultiplayerRoom | null>(null);
  const [isSpectator, setIsSpectator] = useState(false);
  const [lobbyError, setLobbyError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [copied, setCopied] = useState(false);

  // Active Race state
  const [inputType, setInputType] = useState<InputType>('word');
  const [inputText, setInputText] = useState('');
  const [localEntries, setLocalEntries] = useState<DeductionEntry[]>([]);
  const [guessText, setGuessText] = useState('');
  const [guessMsg, setGuessMsg] = useState<string | null>(null);
  const [submittingMove, setSubmittingMove] = useState(false);
  const [secondsLeft, setSecondsLeft] = useState(TURN_TIMEOUT_SEC);
  const [payoutClaimed, setPayoutClaimed] = useState(false);
  const [confirmLeaveOpen, setConfirmLeaveOpen] = useState(false);

  useEffect(() => {
    if (initialRoomCode) setJoinCode(initialRoomCode);
  }, [initialRoomCode]);

  useEffect(() => {
    if (activeRoomCode) return;
    const unsub = subscribeToOpenRooms((list) => setOpenRooms(list));
    return () => unsub();
  }, [activeRoomCode]);

  useEffect(() => {
    if (!activeRoomCode) {
      setRoom(null);
      return;
    }
    const unsub = subscribeToPvPRoom(activeRoomCode, (r) => setRoom(r));
    return () => unsub();
  }, [activeRoomCode]);

  // 45-second inactivity timer for active player
  useEffect(() => {
    if (!room || room.status !== 'playing' || isSpectator || !user) return;
    const me = room.players.find((p) => p.uid === user.uid);
    if (!me || me.solved || me.timedOut) return;

    const timer = setInterval(() => {
      const activeSince = Math.max(me.lastActiveAt, room.startedAt ?? 0);
      const elapsed = Math.floor((Date.now() - activeSince) / 1000);
      const left = Math.max(0, TURN_TIMEOUT_SEC - elapsed);
      setSecondsLeft(left);

      if (left === 0) {
        const updatedPlayers = room.players.map((p) =>
          p.uid === user.uid ? { ...p, timedOut: true } : p
        );
        updatePvPRoom(room.code, { players: updatedPlayers });
      }
    }, 1000);

    return () => clearInterval(timer);
  }, [room, isSpectator, user]);

  // Demo bot progress when playing against local bot (host-only)
  useEffect(() => {
    if (!room || room.status !== 'playing' || !user || room.hostUid !== user.uid) return;
    const bot = room.players.find((p) => p.uid.startsWith('bot_') && !p.solved && !p.timedOut);
    if (!bot) return;

    const timer = setInterval(async () => {
      const nextTurns = Math.min(room.maxTurns, bot.turnsUsed + 1);
      const now = Date.now();
      const updatedPlayers = room.players.map((p) =>
        p.uid === bot.uid ? { ...p, turnsUsed: nextTurns, lastActiveAt: now } : p
      );

      if (nextTurns >= 8) {
        const breakdown = computePotBreakdown(room.potCoins, room.players.length);
        const solvedPlayers = updatedPlayers.map((p) =>
          p.uid === bot.uid ? { ...p, solved: true, solvedAt: now } : p
        );
        const rankings = [
          {
            uid: bot.uid,
            displayName: bot.displayName,
            place: 1,
            payoutCoins: breakdown.firstPlace,
            payoutGems: 1,
          },
        ];
        if (room.players.length >= 3 && breakdown.secondPlace > 0) {
          const runnerUp = [...solvedPlayers]
            .filter((p) => p.uid !== bot.uid && !p.timedOut)
            .sort((a, b) => a.turnsUsed - b.turnsUsed)[0];
          if (runnerUp) {
            rankings.push({
              uid: runnerUp.uid,
              displayName: runnerUp.displayName,
              place: 2,
              payoutCoins: breakdown.secondPlace,
              payoutGems: 0,
            });
          } else {
            rankings[0].payoutCoins = breakdown.netPot;
          }
        }
        const hasOtherActiveHuman = solvedPlayers.some(
          (p) => p.uid !== user.uid && !p.uid.startsWith('bot_') && !p.timedOut
        );
        if (hasOtherActiveHuman) {
          await updatePvPRoom(room.code, {
            players: solvedPlayers,
            status: 'pending_outcome',
            rankings,
            outcomeClaimedByUid: user.uid,
            outcomeClaimedAt: now,
          });
        } else {
          await updatePvPRoom(room.code, {
            players: solvedPlayers,
            status: 'finished',
            rankings,
          });
        }
      } else {
        await updatePvPRoom(room.code, { players: updatedPlayers });
      }
    }, 6500);

    return () => clearInterval(timer);
  }, [room, user]);

  // Credit winner payout once when room finishes
  useEffect(() => {
    if (!room || room.status !== 'finished' || !user || payoutClaimed || isSpectator) return;
    const myRank = room.rankings.find((r) => r.uid === user.uid);
    if (myRank) {
      setPayoutClaimed(true);
      adjustBalances(myRank.payoutCoins, myRank.payoutGems);
    }
  }, [room, user, payoutClaimed, isSpectator, adjustBalances]);

  if (!user) return null;

  const handleCreateRoom = async () => {
    setLobbyError(null);
    if (user.coins < buyIn) {
      setLobbyError(`אין מספיק מטבעות לקופת הכניסה (${buyIn} 🪙).`);
      sfx.miss(soundOn);
      return;
    }
    setBusy(true);
    try {
      const paid = await adjustBalances(-buyIn, 0);
      if (!paid) return;
      sfx.click(soundOn);
      const created = await createPvPRoom(user, buyIn, maxPlayers);
      setIsSpectator(false);
      setPayoutClaimed(false);
      setLocalEntries([]);
      setSecondsLeft(TURN_TIMEOUT_SEC);
      setActiveRoomCode(created.code);
    } catch (err) {
      setLobbyError(err instanceof Error ? err.message : 'שגיאה ביצירת חדר.');
    } finally {
      setBusy(false);
    }
  };

  const joinRoomByCode = async (targetCode: string) => {
    setLobbyError(null);
    setBusy(true);
    try {
      const { room: joined, role, buyInRequired } = await joinPvPRoom(user, targetCode);
      if (buyInRequired > 0) {
        await adjustBalances(-buyInRequired, 0);
      }
      sfx.click(soundOn);
      setIsSpectator(role === 'spectator');
      setPayoutClaimed(false);
      setLocalEntries([]);
      setSecondsLeft(TURN_TIMEOUT_SEC);
      setActiveRoomCode(joined.code);
    } catch (err) {
      setLobbyError(err instanceof Error ? err.message : 'שגיאה בהצטרפות לחדר.');
      sfx.miss(soundOn);
    } finally {
      setBusy(false);
    }
  };

  const handleJoinRoom = async (e: React.FormEvent) => {
    e.preventDefault();
    await joinRoomByCode(joinCode);
  };

  const handleHostManualStart = async () => {
    if (!room || room.players.length < 2) return;
    sfx.match(soundOn);
    const now = Date.now();
    await updatePvPRoom(room.code, {
      status: 'playing',
      startedAt: now,
      players: room.players.map((p) => ({ ...p, lastActiveAt: now })),
    });
  };

  const getRoomSecretRule = (r: MultiplayerRoom): string =>
    r.secretRule || getLevelById(r.levelId).secretRule;

  const handleConfirmPendingOutcome = async () => {
    if (!room || room.status !== 'pending_outcome' || !user) return;
    if (room.outcomeClaimedByUid === user.uid) return;
    sfx.win(soundOn);
    await updatePvPRoom(room.code, {
      status: 'finished',
    });
  };

  const handleRejectPendingOutcome = async () => {
    if (!room || room.status !== 'pending_outcome' || !user) return;
    if (room.outcomeClaimedByUid === user.uid) return;
    sfx.click(soundOn);
    const now = Date.now();
    const revertedPlayers = room.players.map((p) => {
      if (p.solved) {
        const { solvedAt: _ignored, ...rest } = p;
        return { ...rest, solved: false, lastActiveAt: now };
      }
      return { ...p, lastActiveAt: now };
    });
    await rejectPendingOutcome(room.code, revertedPlayers);
  };

  const handleFinalizeTimedOutOutcome = async () => {
    if (!room || room.status !== 'pending_outcome' || !user) return;
    if (!room.outcomeClaimedAt || Date.now() - room.outcomeClaimedAt <= 60000) return;
    sfx.win(soundOn);
    await updatePvPRoom(room.code, {
      status: 'finished',
    });
  };

  const handleAddDemoBot = async () => {
    if (!room || room.players.length >= room.maxPlayers) return;
    sfx.click(soundOn);
    const now = Date.now();
    const botIndex = room.players.length;
    const autoStart = room.players.length + 1 >= room.maxPlayers;
    const existingPlayers = autoStart
      ? room.players.map((p) => ({ ...p, lastActiveAt: now }))
      : room.players;
    const nextPlayers = [
      ...existingPlayers,
      {
        uid: `bot_${botIndex}`,
        displayName: `בוט עיקרון ${botIndex}`,
        avatar: 'robot',
        turnsUsed: 0,
        solved: false,
        lastActiveAt: now,
      },
    ];
    await updatePvPRoom(room.code, {
      players: nextPlayers,
      potCoins: room.potCoins + room.buyInCoins,
      status: autoStart ? 'playing' : 'waiting',
      ...(autoStart ? { startedAt: now } : {}),
    });
  };

  const handleSendMove = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!room || room.status !== 'playing' || isSpectator || submittingMove) return;
    const me = room.players.find((p) => p.uid === user.uid);
    if (!me || me.timedOut || me.solved) return;

    const trimmed = inputText.trim();
    if (!trimmed) return;

    setSubmittingMove(true);
    try {
      const res = await evaluatePlayerInput({
        secretRule: getRoomSecretRule(room),
        validExamples: room.validExamples,
        invalidExamples: room.invalidExamples,
        inputType,
        userInput: trimmed,
      });

      if (res.verdict === 'invalid_input') {
        sfx.miss(soundOn);
        return;
      }

      const entry: DeductionEntry = {
        id: `${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
        inputType,
        input: trimmed,
        verdict: res.verdict,
        shortReply: res.shortReply,
        proximity: res.proximity,
        timestamp: Date.now(),
      };
      setLocalEntries((prev) => [entry, ...prev]);
      setInputText('');
      setSecondsLeft(TURN_TIMEOUT_SEC);

      if (res.verdict === 'yes') sfx.match(soundOn);
      else sfx.miss(soundOn);

      const now = Date.now();
      const updatedPlayers = room.players.map((p) =>
        p.uid === user.uid ? { ...p, turnsUsed: p.turnsUsed + 1, lastActiveAt: now } : p
      );
      await updatePvPRoom(room.code, { players: updatedPlayers });
    } finally {
      setSubmittingMove(false);
    }
  };

  const handleGuessRule = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!room || room.status !== 'playing' || isSpectator || !guessText.trim() || submittingMove) return;
    setSubmittingMove(true);
    setGuessMsg(null);
    try {
      const res = await judgeFinalRuleGuess({
        secretRule: getRoomSecretRule(room),
        userGuess: guessText.trim(),
      });
      const now = Date.now();
      if (res.isCorrect) {
        sfx.win(soundOn);
        const breakdown = computePotBreakdown(room.potCoins, room.players.length);
        const updatedPlayers = room.players.map((p) =>
          p.uid === user.uid
            ? {
                ...p,
                turnsUsed: Math.min(room.maxTurns, Math.max(1, p.turnsUsed + 1)),
                solved: true,
                solvedAt: now,
                lastActiveAt: now,
              }
            : p
        );
        const rankings = [
          {
            uid: user.uid,
            displayName: user.displayName,
            place: 1,
            payoutCoins: breakdown.firstPlace,
            payoutGems: 1,
          },
        ];
        // Award 2nd place in 3+ player rooms to lowest turnsUsed runner-up
        if (room.players.length >= 3 && breakdown.secondPlace > 0) {
          const runnerUp = [...updatedPlayers]
            .filter((p) => p.uid !== user.uid && !p.timedOut)
            .sort((a, b) => a.turnsUsed - b.turnsUsed)[0];
          if (runnerUp) {
            rankings.push({
              uid: runnerUp.uid,
              displayName: runnerUp.displayName,
              place: 2,
              payoutCoins: breakdown.secondPlace,
              payoutGems: 0,
            });
          } else {
            rankings[0].payoutCoins = breakdown.netPot;
          }
        }
        const hasOtherActiveHuman = updatedPlayers.some(
          (p) => p.uid !== user.uid && !p.uid.startsWith('bot_') && !p.timedOut
        );
        if (hasOtherActiveHuman) {
          await updatePvPRoom(room.code, {
            players: updatedPlayers,
            status: 'pending_outcome',
            rankings,
            outcomeClaimedByUid: user.uid,
            outcomeClaimedAt: now,
          });
        } else {
          await updatePvPRoom(room.code, {
            players: updatedPlayers,
            status: 'finished',
            rankings,
          });
        }
      } else {
        sfx.miss(soundOn);
        setGuessMsg(res.feedback);
        setSecondsLeft(TURN_TIMEOUT_SEC);
        const updatedPlayers = room.players.map((p) =>
          p.uid === user.uid ? { ...p, turnsUsed: p.turnsUsed + 1, lastActiveAt: now } : p
        );
        await updatePvPRoom(room.code, { players: updatedPlayers });
      }
    } finally {
      setSubmittingMove(false);
    }
  };

  const handleLeave = () => {
    sfx.click(soundOn);
    setActiveRoomCode(null);
    setRoom(null);
    setIsSpectator(false);
    setLocalEntries([]);
    setGuessText('');
    setGuessMsg(null);
  };

  // ============================================================================
  // VIEW 1: LOBBY
  // ============================================================================
  if (!room) {
    const previewPot = buyIn * maxPlayers;
    const previewSplit = computePotBreakdown(previewPot, maxPlayers);

    return (
      <motion.div
        initial={{ opacity: 0, y: 10 }}
        animate={{ opacity: 1, y: 0 }}
        className="space-y-5 pb-32"
      >
        <div className="flex items-center justify-between">
          <div>
            <h1 className="text-2xl font-black flex items-center gap-2">
              <Swords className="w-6 h-6 text-rose-500" />
              אונליין · קופת מטבעות
            </h1>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              מרוץ בזמן אמת על הקופה + מצב צופים למצטרפים מאוחרים
            </p>
          </div>
          <button
            type="button"
            onClick={() => {
              sfx.click(soundOn);
              onGoToCommunity?.();
            }}
            className="glass-card px-3 py-1.5 rounded-2xl text-xs font-black text-amber-500 flex items-center gap-1 hover:border-amber-500/50 active:scale-95 transition-all"
            title="הוסף / משוך מטבעות בבנק הקהילה"
          >
            <Coins className="w-4 h-4" />
            {user.coins}
          </button>
        </div>

        {lobbyError && (
          <div className="p-3.5 rounded-2xl bg-rose-500/15 border border-rose-500/30 text-rose-500 text-xs font-bold">
            {lobbyError}
          </div>
        )}

        {/* Live Open Rooms (First-Come-First-Served, No Host Approval Required) */}
        <div className="glass-card rounded-3xl p-5 space-y-3">
          <div className="flex items-center justify-between">
            <h2 className="font-black text-sm flex items-center gap-2">
              <Users className="w-4 h-4 text-emerald-500" />
              חדרים פתוחים להצטרפות מיידית
            </h2>
            <span className="text-[11px] font-bold px-2 py-0.5 rounded-full bg-emerald-500/15 text-emerald-600 dark:text-emerald-300">
              {openRooms.length} פתוחים
            </span>
          </div>
          <p className="text-[11px] text-slate-500 dark:text-slate-400">
            כל הקודם זוכה — ההצטרפות לחדר עם מקום פנוי היא מיידית ללא צורך באישור הפותח.
          </p>

          {openRooms.length === 0 ? (
            <div className="p-4 rounded-2xl bg-slate-100/70 dark:bg-slate-800/50 text-center text-xs text-slate-500 dark:text-slate-400">
              אין כרגע חדרים ממתינים. פתחו חדר חדש למטה כדי להתחיל!
            </div>
          ) : (
            <div className="space-y-2">
              {openRooms.map((openRoom) => {
                const spotsLeft = Math.max(0, openRoom.maxPlayers - openRoom.players.length);
                const alreadyIn = openRoom.players.some((p) => p.uid === user.uid);
                const hostPlayer = openRoom.players[0];
                const canAfford = alreadyIn || user.coins >= openRoom.buyInCoins;
                const canJoinAsPlayer = alreadyIn || (spotsLeft > 0 && canAfford);

                return (
                  <div
                    key={openRoom.code}
                    className="p-3.5 rounded-2xl border border-slate-200 dark:border-slate-800 bg-slate-50/80 dark:bg-slate-900/60 flex items-center justify-between gap-3"
                  >
                    <div className="min-w-0 space-y-1">
                      <div className="flex items-center gap-1.5 flex-wrap">
                        <span className="text-xs font-black font-mono text-indigo-500">#{openRoom.code}</span>
                        <span className="text-xs font-bold truncate">
                          {hostPlayer?.displayName || 'מארח'}
                        </span>
                        <span
                          className={`text-[10px] font-bold px-2 py-0.5 rounded-full ${
                            spotsLeft > 0
                              ? 'bg-emerald-500/15 text-emerald-600 dark:text-emerald-300'
                              : 'bg-slate-500/15 text-slate-500'
                          }`}
                        >
                          {openRoom.players.length}/{openRoom.maxPlayers} ·{' '}
                          {spotsLeft > 0 ? `נותרו ${spotsLeft} מקומות` : 'מלא'}
                        </span>
                      </div>
                      <div className="text-[11px] text-slate-500 dark:text-slate-400 flex items-center gap-2">
                        <span>כניסה: {openRoom.buyInCoins} 🪙</span>
                        <span>·</span>
                        <span className="text-amber-500 font-bold">קופה: {openRoom.potCoins} 🪙</span>
                      </div>
                    </div>

                    <button
                      type="button"
                      disabled={busy || (!alreadyIn && spotsLeft > 0 && !canAfford)}
                      onClick={() => joinRoomByCode(openRoom.code)}
                      className={`shrink-0 min-h-10 px-3.5 rounded-xl text-xs font-black transition-all active:scale-95 disabled:opacity-50 ${
                        alreadyIn
                          ? 'bg-indigo-500 text-white'
                          : canJoinAsPlayer
                          ? 'bg-emerald-500 hover:bg-emerald-400 text-white shadow'
                          : spotsLeft === 0
                          ? 'bg-slate-200 dark:bg-slate-800 text-slate-600 dark:text-slate-300'
                          : 'bg-rose-500/15 text-rose-500'
                      }`}
                    >
                      {alreadyIn
                        ? 'חזור לחדר'
                        : spotsLeft === 0
                        ? 'צפה'
                        : canAfford
                        ? 'הצטרף מיד'
                        : 'אין מספיק 🪙'}
                    </button>
                  </div>
                );
              })}
            </div>
          )}
        </div>

        {/* Create Room Config Card */}
        <div className="glass-card rounded-3xl p-5 space-y-4">
          <h2 className="font-black text-sm">פתיחת חדר חדש</h2>

          {/* Buy-in Picker */}
          <div className="space-y-1.5">
            <label className="text-xs font-bold text-slate-500">דמי כניסה לקופה (Buy-In)</label>
            <div className="grid grid-cols-4 gap-2">
              {BUY_IN_OPTIONS.map((amt) => (
                <button
                  key={amt}
                  type="button"
                  onClick={() => {
                    sfx.click(soundOn);
                    setBuyIn(amt);
                  }}
                  className={`min-h-12 rounded-2xl text-xs font-black border transition-all ${
                    buyIn === amt
                      ? 'border-amber-500 bg-amber-500/15 text-amber-500'
                      : 'border-slate-200 dark:border-slate-800 bg-slate-100/70 dark:bg-slate-800/60'
                  }`}
                >
                  {amt} 🪙
                </button>
              ))}
            </div>
          </div>

          {/* Max Players Picker */}
          <div className="space-y-1.5">
            <label className="text-xs font-bold text-slate-500">מקסימום שחקנים בחדר</label>
            <div className="grid grid-cols-4 gap-2">
              {MAX_PLAYER_OPTIONS.map((cnt) => (
                <button
                  key={cnt}
                  type="button"
                  onClick={() => {
                    sfx.click(soundOn);
                    setMaxPlayers(cnt);
                  }}
                  className={`min-h-12 rounded-2xl text-xs font-black border transition-all ${
                    maxPlayers === cnt
                      ? 'border-indigo-500 bg-indigo-500/15 text-indigo-500'
                      : 'border-slate-200 dark:border-slate-800 bg-slate-100/70 dark:bg-slate-800/60'
                  }`}
                >
                  {cnt} שחקנים
                </button>
              ))}
            </div>
          </div>

          {/* Transparent Pot Payout Split */}
          <div className="p-3.5 rounded-2xl bg-slate-100 dark:bg-slate-800/80 text-xs space-y-1">
            <div className="flex justify-between font-bold">
              <span>קופה צפויה ({maxPlayers} שחקנים):</span>
              <span className="text-amber-500">{previewPot} 🪙</span>
            </div>
            <div className="flex justify-between text-slate-500">
              <span>עמלת מערכת (10%):</span>
              <span>-{previewSplit.systemFee} 🪙</span>
            </div>
            <div className="flex justify-between text-emerald-500 font-bold pt-1 border-t border-slate-200 dark:border-slate-700">
              <span>מקום 1 {maxPlayers >= 3 ? '(70%)' : '(זוכה מלא)'}:</span>
              <span>+{previewSplit.firstPlace} 🪙 + 1 💎</span>
            </div>
            {maxPlayers >= 3 && (
              <div className="flex justify-between text-sky-500 font-bold">
                <span>מקום 2 (30%):</span>
                <span>+{previewSplit.secondPlace} 🪙</span>
              </div>
            )}
          </div>

          <button
            type="button"
            disabled={busy}
            onClick={handleCreateRoom}
            className="w-full min-h-13 py-3.5 rounded-2xl bg-gradient-to-l from-indigo-600 to-violet-600 hover:from-indigo-500 hover:to-violet-500 text-white font-black text-sm shadow-lg flex items-center justify-center gap-2 disabled:opacity-50"
          >
            {busy ? (
              <LoadingSpinner inline size="sm" label="פותח חדר..." />
            ) : (
              <>
                <Plus className="w-5 h-5" />
                צור חדר והפקד {buyIn} מטבעות לקופה
              </>
            )}
          </button>
        </div>

        {/* Join by Code (or Spectate) */}
        <form onSubmit={handleJoinRoom} className="glass-card rounded-3xl p-5 space-y-3">
          <h3 className="text-sm font-black">הצטרפות לחדר עם קוד (או צפייה)</h3>
          <div className="flex gap-2">
            <input
              type="text"
              dir="ltr"
              maxLength={6}
              value={joinCode}
              onChange={(e) => setJoinCode(e.target.value.toUpperCase())}
              placeholder="ABC12"
              className="flex-1 min-h-12 px-4 rounded-2xl bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-center font-mono text-base font-black tracking-widest uppercase focus:outline-none focus:ring-2 focus:ring-indigo-500"
            />
            <button
              type="submit"
              disabled={busy || joinCode.trim().length < 4}
              className="min-h-12 px-5 rounded-2xl bg-emerald-600 hover:bg-emerald-500 text-white font-black text-sm disabled:opacity-50"
            >
              כניסה
            </button>
          </div>
        </form>
      </motion.div>
    );
  }

  // ============================================================================
  // VIEW 2: ACTIVE ROOM
  // ============================================================================
  const isHost = room.hostUid === user.uid;
  const me = room.players.find((p) => p.uid === user.uid);
  const breakdown = computePotBreakdown(room.potCoins, Math.max(2, room.players.length));
  const myWinningRank = room.rankings.find((r) => r.uid === user.uid);

  return (
    <div className="space-y-4 pb-32">
      {room.status === 'finished' && myWinningRank?.place === 1 && <Confetti />}

      {/* Room Header & Pot Info */}
      <div className="glass-card rounded-3xl p-4 space-y-3">
        <div className="flex items-center justify-between gap-2">
          <div>
            <div className="flex items-center gap-1.5">
              <span className="text-xs font-black text-amber-500 flex items-center gap-1">
                <Coins className="w-3.5 h-3.5" /> קופה: {room.potCoins} 🪙
              </span>
              {isSpectator && (
                <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-sky-500/15 text-sky-500 flex items-center gap-1">
                  <Eye className="w-3 h-3" /> צפייה בלבד
                </span>
              )}
            </div>
            <div className="flex items-center gap-2 mt-1">
              <span className="font-mono font-black text-lg tracking-widest" dir="ltr">
                {room.code}
              </span>
              <button
                type="button"
                onClick={() => {
                  navigator.clipboard?.writeText(room.code).catch(() => {});
                  setCopied(true);
                  sfx.click(soundOn);
                  setTimeout(() => setCopied(false), 2000);
                }}
                className="p-1.5 rounded-lg bg-slate-200 dark:bg-slate-800 text-xs"
                aria-label="העתק קוד"
              >
                {copied ? <Check className="w-4 h-4 text-emerald-500" /> : <Copy className="w-4 h-4" />}
              </button>
            </div>
          </div>

          <button
            type="button"
            onClick={() => {
              if (room.status === 'playing' && !isSpectator) {
                setConfirmLeaveOpen(true);
              } else {
                handleLeave();
              }
            }}
            className="min-h-11 px-3.5 rounded-xl bg-rose-500/10 text-rose-500 text-xs font-bold flex items-center gap-1"
          >
            <LogOut className="w-4 h-4" />
            יציאה
          </button>
        </div>

        {/* Live Players Grid */}
        <div className="grid grid-cols-2 gap-2 pt-2 border-t border-slate-200 dark:border-slate-800">
          {room.players.map((p) => (
            <div
              key={p.uid}
              className={`flex items-center gap-2 p-2.5 rounded-2xl border ${
                p.solved
                  ? 'border-emerald-500/40 bg-emerald-500/10'
                  : p.timedOut
                  ? 'border-rose-500/30 bg-rose-500/10 opacity-70'
                  : 'border-transparent bg-slate-100/80 dark:bg-slate-800/70'
              }`}
            >
              <Avatar avatar={p.avatar} name={p.displayName} size="sm" />
              <div className="min-w-0 flex-1">
                <div className="text-xs font-black truncate">{p.displayName}</div>
                <div className="text-[10px] text-slate-500">
                  {p.solved ? 'פיצח! 🏆' : p.timedOut ? 'פג תוקף תור' : `תורות: ${p.turnsUsed}`}
                </div>
              </div>
            </div>
          ))}
        </div>

        {room.spectators.length > 0 && (
          <div className="text-[11px] text-slate-500 flex items-center gap-1">
            <Eye className="w-3.5 h-3.5" />
            {room.spectators.length} צופים בחדר
          </div>
        )}
      </div>

      {/* WAITING LOBBY */}
      {room.status === 'waiting' && (
        <div className="glass-card rounded-3xl p-5 space-y-4 text-center">
          <div className="flex items-center justify-center gap-2 text-sm font-black">
            <Users className="w-5 h-5 text-indigo-500" />
            ממתינים לשחקנים ({room.players.length} / {room.maxPlayers})
          </div>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            המשחק יתחיל רק כשיוצר החדר ילחץ על "התחל משחק" או כשהחדר יתמלא ({room.maxPlayers} שחקנים).
          </p>

          {/* One-Tap WhatsApp Invite */}
          <a
            href={buildWhatsAppInviteUrl(room)}
            target="_blank"
            rel="noopener noreferrer"
            className="w-full min-h-12 rounded-2xl bg-emerald-600 hover:bg-emerald-500 text-white font-black text-sm flex items-center justify-center gap-2 shadow-md transition-colors"
          >
            <Share2 className="w-4 h-4" />
            הזמן חברים בווטסאפ
          </a>

          {isHost && (
            <div className="space-y-2 pt-1">
              <button
                type="button"
                disabled={room.players.length < 2}
                onClick={handleHostManualStart}
                className="w-full min-h-12 rounded-2xl bg-indigo-600 hover:bg-indigo-500 text-white font-black text-sm flex items-center justify-center gap-2 disabled:opacity-40"
              >
                <Play className="w-4 h-4 fill-white" />
                התחל משחק עכשיו ({room.players.length >= 2 ? 'מוכן!' : 'נדרשים 2 שחקנים לפחות'})
              </button>

              <button
                type="button"
                onClick={handleAddDemoBot}
                className="w-full min-h-12 rounded-2xl bg-slate-200 dark:bg-slate-800 hover:bg-slate-300 dark:hover:bg-slate-700 text-xs font-bold flex items-center justify-center gap-2"
              >
                <Bot className="w-4 h-4 text-cyan-500" />
                הוסף בוט דמו לבדיקה (+{room.buyInCoins} 🪙 לקופה)
              </button>
            </div>
          )}
        </div>
      )}

      {/* PENDING OUTCOME — TWO-PARTY CONFIRMATION */}
      {room.status === 'pending_outcome' && (
        <motion.div
          initial={{ opacity: 0, scale: 0.96 }}
          animate={{ opacity: 1, scale: 1 }}
          className="rounded-3xl p-5 bg-amber-500/10 border border-amber-500/30 text-center space-y-3 shadow-lg"
        >
          <Trophy className="w-8 h-8 text-amber-500 mx-auto" />
          <h3 className="text-lg font-black">
            {room.outcomeClaimedByUid === user.uid
              ? 'פיצחת את הכלל! ממתין לאישור היריב...'
              : `${room.rankings[0]?.displayName || 'יריב'} פיצח את הכלל!`}
          </h3>
          <p className="text-xs text-slate-600 dark:text-slate-300">
            {room.outcomeClaimedByUid === user.uid
              ? 'ברגע שאחד היריבים יאשר את התוצאה, הקופה תחולק אוטומטית.'
              : 'אשר את תוצאת המשחק כדי לסיים את הסיבוב ולחלק את הקופה.'}
          </p>
          {room.outcomeClaimedByUid !== user.uid && !isSpectator && (
            <div className="flex flex-col sm:flex-row gap-2">
              <button
                type="button"
                onClick={handleConfirmPendingOutcome}
                className="flex-1 min-h-12 rounded-2xl bg-gradient-to-l from-emerald-500 to-teal-600 text-white font-black text-sm shadow-lg"
              >
                אשר תוצאה וסיים משחק
              </button>
              <button
                type="button"
                onClick={handleRejectPendingOutcome}
                className="min-h-12 px-4 rounded-2xl bg-slate-200 dark:bg-slate-800 text-slate-700 dark:text-slate-200 font-bold text-xs"
              >
                דחה וחזור למשחק
              </button>
            </div>
          )}
          {room.outcomeClaimedByUid === user.uid && !isSpectator && (
            <button
              type="button"
              onClick={handleFinalizeTimedOutOutcome}
              className="w-full min-h-11 rounded-2xl bg-amber-500/20 hover:bg-amber-500/30 border border-amber-500/40 text-amber-700 dark:text-amber-300 font-bold text-xs"
            >
              סיים משחק (לאחר 60 שניות ללא תגובה מהיריב)
            </button>
          )}
        </motion.div>
      )}

      {/* FINISHED RESULTS & POT PAYOUT */}
      {room.status === 'finished' && (
        <motion.div
          initial={{ opacity: 0, scale: 0.94 }}
          animate={{ opacity: 1, scale: 1 }}
          className="rounded-3xl p-6 bg-gradient-to-bl from-indigo-600 via-violet-600 to-fuchsia-600 text-white text-center space-y-4 shadow-xl"
        >
          <Trophy className="w-10 h-10 text-amber-300 mx-auto" />
          <h2 className="text-2xl font-black">המרוץ הסתיים!</h2>
          <div className="p-3.5 rounded-2xl bg-white/15 backdrop-blur">
            <div className="text-[11px] text-white/75">הכלל הנסתר היה:</div>
            <div className="font-black text-base mt-0.5">{getRoomSecretRule(room)}</div>
          </div>

          <div className="space-y-2 text-right">
            {room.rankings.map((r) => (
              <div
                key={r.uid}
                className="p-3 rounded-2xl bg-black/20 flex items-center justify-between text-xs font-bold"
              >
                <span>
                  מקום #{r.place} · {r.displayName}
                </span>
                <span className="text-amber-300">
                  +{r.payoutCoins} 🪙{r.payoutGems > 0 ? ` +${r.payoutGems} 💎` : ''}
                </span>
              </div>
            ))}
            <div className="text-[11px] text-white/75 text-center">
              (עמלת מערכת 10%: {breakdown.systemFee} 🪙)
            </div>
          </div>

          <button
            type="button"
            onClick={handleLeave}
            className="w-full min-h-12 rounded-2xl bg-white text-indigo-700 font-black text-sm"
          >
            חזרה ללובי האונליין
          </button>
        </motion.div>
      )}

      {/* PLAYING STATE */}
      {room.status === 'playing' && (
        <>
          {isSpectator ? (
            <div className="glass-card rounded-3xl p-5 text-center space-y-2">
              <Eye className="w-8 h-8 text-sky-500 mx-auto" />
              <h3 className="font-black text-sm">מצב צפייה חי (Spectator View)</h3>
              <p className="text-xs text-slate-500">
                אתם צופים במשחק בזמן אמת ללא דמי כניסה. עקבו אחרי התקדמות השחקנים למעלה!
              </p>
            </div>
          ) : me?.timedOut ? (
            <div className="glass-card rounded-3xl p-5 text-center space-y-2 border-rose-500/40">
              <Clock className="w-8 h-8 text-rose-500 mx-auto" />
              <h3 className="font-black text-sm text-rose-500">חרגת מזמן הפעילות (45 שניות)</h3>
              <p className="text-xs text-slate-500">
                הסיבוב שלך הושהה כדי לא לעכב את שאר השחקנים בחדר.
              </p>
            </div>
          ) : (
            <div className="glass-card rounded-3xl p-4 space-y-3">
              {/* 45s Turn Activity Countdown */}
              <div className="flex items-center justify-between text-xs font-bold">
                <span className="flex items-center gap-1 text-slate-500">
                  <Clock className="w-3.5 h-3.5" /> טיימר פעילות
                </span>
                <span className={secondsLeft <= 10 ? 'text-rose-500 animate-pulse' : 'text-indigo-500'}>
                  {secondsLeft} שניות
                </span>
              </div>
              <div className="w-full h-2 rounded-full bg-slate-200 dark:bg-slate-800 overflow-hidden">
                <div
                  style={{ width: `${Math.round((secondsLeft / TURN_TIMEOUT_SEC) * 100)}%` }}
                  className={`h-full transition-all duration-1000 ${
                    secondsLeft <= 10 ? 'bg-rose-500' : 'bg-indigo-500'
                  }`}
                />
              </div>

              {/* Dual Mode Toggle */}
              <div className="grid grid-cols-2 gap-1.5 p-1 rounded-2xl bg-slate-200/70 dark:bg-slate-800/80">
                <button
                  type="button"
                  onClick={() => setInputType('word')}
                  className={`min-h-11 rounded-xl text-xs font-bold flex items-center justify-center gap-1 ${
                    inputType === 'word'
                      ? 'bg-white dark:bg-slate-900 text-indigo-600 dark:text-indigo-400 shadow-sm'
                      : 'text-slate-500'
                  }`}
                >
                  <MessageSquare className="w-4 h-4" /> בדיקת מילה
                </button>
                <button
                  type="button"
                  onClick={() => setInputType('question')}
                  className={`min-h-11 rounded-xl text-xs font-bold flex items-center justify-center gap-1 ${
                    inputType === 'question'
                      ? 'bg-white dark:bg-slate-900 text-sky-600 dark:text-sky-400 shadow-sm'
                      : 'text-slate-500'
                  }`}
                >
                  <HelpCircle className="w-4 h-4" /> שאלת כן/לא
                </button>
              </div>

              <form onSubmit={handleSendMove} className="flex gap-2">
                <input
                  type="text"
                  value={inputText}
                  onChange={(e) => setInputText(e.target.value)}
                  placeholder={inputType === 'word' ? 'בדקו מילה בעברית...' : 'שאלו שאלת כן/לא...'}
                  className="flex-1 min-h-12 px-4 rounded-2xl bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500"
                />
                <button
                  type="submit"
                  disabled={submittingMove}
                  className="tap-target px-4 rounded-2xl bg-indigo-600 text-white font-bold flex items-center justify-center disabled:opacity-50"
                >
                  {submittingMove ? <LoadingSpinner inline size="sm" /> : <Send className="w-4 h-4 rotate-180" />}
                </button>
              </form>

              {/* Inline Final Guess */}
              <form onSubmit={handleGuessRule} className="pt-2 border-t border-slate-200 dark:border-slate-800 space-y-2">
                <div className="flex gap-2">
                  <input
                    type="text"
                    value={guessText}
                    onChange={(e) => setGuessText(e.target.value)}
                    placeholder="פיצחתם? הגישו ניחוש סופי וזכו בקופה!"
                    className="flex-1 min-h-12 px-3.5 rounded-2xl bg-emerald-500/10 border border-emerald-500/30 text-xs focus:outline-none focus:ring-2 focus:ring-emerald-500"
                  />
                  <button
                    type="submit"
                    disabled={submittingMove || !guessText.trim()}
                    className="min-h-12 px-4 rounded-2xl bg-emerald-600 hover:bg-emerald-500 text-white font-black text-xs flex items-center gap-1 disabled:opacity-50"
                  >
                    <Brain className="w-4 h-4" /> נחש
                  </button>
                </div>
                {guessMsg && <p className="text-xs text-rose-500 font-semibold">{guessMsg}</p>}
              </form>
            </div>
          )}

          {!isSpectator && (
            <DeductionBoard
              entries={localEntries}
              emptyMessage="שלחו מילה או שאלת כן/לא כדי לפצח את הכלל לפני היריבים!"
            />
          )}
        </>
      )}
      <ConfirmDialog
        open={confirmLeaveOpen}
        tone="danger"
        title="לצאת מהחדר הפעיל?"
        message="המרוץ בעיצומו ודמי הכניסה כבר בקופה. יציאה תגרום לך להפסיד את הסיבוב. האם אתה בטוח?"
        confirmLabel="כן, צא מהחדר"
        onConfirm={() => {
          setConfirmLeaveOpen(false);
          handleLeave();
        }}
        onCancel={() => setConfirmLeaveOpen(false)}
      />
    </div>
  );
};
