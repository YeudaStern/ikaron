import {
  collection,
  deleteField,
  doc,
  getDoc,
  limit,
  onSnapshot,
  orderBy,
  query,
  setDoc,
  updateDoc,
  where,
} from 'firebase/firestore';
import { db, isFirebaseConfigured } from './firebase';
import { getLevelById } from '../data/levels';
import {
  ECONOMY_COSTS,
  type MultiplayerRoom,
  type RoomPlayer,
  type UserProfile,
} from '../types/game';

const LOCAL_ROOMS_KEY = 'ikaron_pvp_rooms_v2';
const CHANNEL_NAME = 'ikaron_pvp_sync_v2';

function getChannel(): BroadcastChannel | null {
  if (typeof window === 'undefined' || !('BroadcastChannel' in window)) return null;
  try {
    return new BroadcastChannel(CHANNEL_NAME);
  } catch {
    return null;
  }
}

function generateRoomCode(): string {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let out = '';
  for (let i = 0; i < 5; i++) {
    out += chars[Math.floor(Math.random() * chars.length)];
  }
  return out;
}

function loadLocalRooms(): Record<string, MultiplayerRoom> {
  try {
    const raw = localStorage.getItem(LOCAL_ROOMS_KEY);
    return raw ? (JSON.parse(raw) as Record<string, MultiplayerRoom>) : {};
  } catch {
    return {};
  }
}

function saveLocalRoom(room: MultiplayerRoom) {
  const rooms = loadLocalRooms();
  rooms[room.code] = room;
  localStorage.setItem(LOCAL_ROOMS_KEY, JSON.stringify(rooms));
  const ch = getChannel();
  ch?.postMessage({ type: 'room_update', code: room.code });
  ch?.close();
}

export function computePotBreakdown(potCoins: number, playerCount: number) {
  const systemFee = Math.floor(potCoins * ECONOMY_COSTS.PVP_SYSTEM_FEE_RATE);
  const netPot = Math.max(0, potCoins - systemFee);
  if (playerCount <= 2) {
    return { systemFee, netPot, firstPlace: netPot, secondPlace: 0 };
  }
  const firstPlace = Math.floor(netPot * 0.7);
  const secondPlace = netPot - firstPlace;
  return { systemFee, netPot, firstPlace, secondPlace };
}

export async function createPvPRoom(
  host: UserProfile,
  buyInCoins: number,
  maxPlayers: number
): Promise<MultiplayerRoom> {
  const code = generateRoomCode();
  const levelId = Math.floor(Math.random() * 120) + 1;
  const lvl = getLevelById(levelId);
  const now = Date.now();

  const hostPlayer: RoomPlayer = {
    uid: host.uid,
    displayName: host.displayName,
    avatar: host.avatar,
    turnsUsed: 0,
    solved: false,
    lastActiveAt: now,
  };

  const room: MultiplayerRoom = {
    code,
    status: 'waiting',
    levelId: lvl.id,
    validExamples: [...lvl.validExamples],
    invalidExamples: [...lvl.invalidExamples],
    buyInCoins,
    potCoins: buyInCoins,
    maxPlayers: Math.max(2, Math.min(6, maxPlayers)),
    maxTurns: 10,
    hostUid: host.uid,
    players: [hostPlayer],
    spectators: [],
    rankings: [],
    createdAt: now,
    updatedAt: now,
  };

  if (isFirebaseConfigured && db) {
    await setDoc(doc(db, 'rooms', code), room);
  } else {
    saveLocalRoom(room);
  }
  return room;
}

export async function joinPvPRoom(
  user: UserProfile,
  rawCode: string
): Promise<{ room: MultiplayerRoom; role: 'player' | 'spectator'; buyInRequired: number }> {
  const code = rawCode.trim().toUpperCase();
  if (code.length < 4) throw new Error('קוד החדר קצר מדי.');

  let room: MultiplayerRoom | null = null;
  if (isFirebaseConfigured && db) {
    const snap = await getDoc(doc(db, 'rooms', code));
    if (snap.exists()) room = snap.data() as MultiplayerRoom;
  } else {
    room = loadLocalRooms()[code] ?? null;
  }

  if (!room) throw new Error('לא נמצא חדר עם הקוד הזה.');

  // Already a player
  if (room.players.some((p) => p.uid === user.uid)) {
    return { room, role: 'player', buyInRequired: 0 };
  }

  // Late joiner or full room -> Spectator View (read-only, no buy-in!)
  if (room.status !== 'waiting' || room.players.length >= room.maxPlayers) {
    const alreadySpec = room.spectators.some((s) => s.uid === user.uid);
    const nextSpecs = alreadySpec
      ? room.spectators
      : [...room.spectators, { uid: user.uid, displayName: user.displayName }];
    const updated: MultiplayerRoom = { ...room, spectators: nextSpecs, updatedAt: Date.now() };
    await updatePvPRoom(code, { spectators: nextSpecs });
    return { room: updated, role: 'spectator', buyInRequired: 0 };
  }

  // Waiting room with open slot -> join as player
  if (user.coins < room.buyInCoins) {
    throw new Error(`נדרשים ${room.buyInCoins} מטבעות לקופת החדר.`);
  }

  const now = Date.now();
  const autoStart = room.players.length + 1 >= room.maxPlayers;
  const existingPlayers = autoStart
    ? room.players.map((p) => ({ ...p, lastActiveAt: now }))
    : room.players;
  const nextPlayers: RoomPlayer[] = [
    ...existingPlayers,
    {
      uid: user.uid,
      displayName: user.displayName,
      avatar: user.avatar,
      turnsUsed: 0,
      solved: false,
      lastActiveAt: now,
    },
  ];
  const nextPot = room.potCoins + room.buyInCoins;

  const patch: Partial<MultiplayerRoom> = {
    players: nextPlayers,
    potCoins: nextPot,
    status: autoStart ? 'playing' : 'waiting',
    ...(autoStart ? { startedAt: now } : {}),
  };
  await updatePvPRoom(code, patch);

  return {
    room: { ...room, ...patch },
    role: 'player',
    buyInRequired: room.buyInCoins,
  };
}

export async function updatePvPRoom(
  code: string,
  patch: Partial<MultiplayerRoom>
): Promise<void> {
  const stamped = { ...patch, updatedAt: Date.now() };
  if (isFirebaseConfigured && db) {
    await updateDoc(doc(db, 'rooms', code), stamped);
    return;
  }
  const rooms = loadLocalRooms();
  if (rooms[code]) {
    saveLocalRoom({ ...rooms[code], ...stamped });
  }
}

export async function rejectPendingOutcome(
  code: string,
  players: RoomPlayer[]
): Promise<void> {
  const now = Date.now();
  if (isFirebaseConfigured && db) {
    await updateDoc(doc(db, 'rooms', code), {
      status: 'playing',
      players,
      rankings: [],
      outcomeClaimedByUid: deleteField(),
      outcomeClaimedAt: deleteField(),
      updatedAt: now,
    });
    return;
  }
  const rooms = loadLocalRooms();
  if (rooms[code]) {
    const next = { ...rooms[code], status: 'playing' as const, players, rankings: [], updatedAt: now };
    delete next.outcomeClaimedByUid;
    delete next.outcomeClaimedAt;
    saveLocalRoom(next);
  }
}

export function subscribeToPvPRoom(
  code: string,
  callback: (room: MultiplayerRoom | null) => void
): () => void {
  if (isFirebaseConfigured && db) {
    return onSnapshot(doc(db, 'rooms', code), (snap) => {
      callback(snap.exists() ? (snap.data() as MultiplayerRoom) : null);
    });
  }

  const emit = () => {
    const rooms = loadLocalRooms();
    callback(rooms[code] ?? null);
  };
  emit();

  const ch = getChannel();
  const onMsg = (ev: MessageEvent) => {
    if (ev.data?.code === code) emit();
  };
  const onStorage = (ev: StorageEvent) => {
    if (ev.key === LOCAL_ROOMS_KEY) emit();
  };

  ch?.addEventListener('message', onMsg);
  window.addEventListener('storage', onStorage);
  const poll = setInterval(emit, 1200);

  return () => {
    clearInterval(poll);
    ch?.removeEventListener('message', onMsg);
    ch?.close();
    window.removeEventListener('storage', onStorage);
  };
}

export function subscribeToOpenRooms(
  callback: (rooms: MultiplayerRoom[]) => void
): () => void {
  if (isFirebaseConfigured && db) {
    const q = query(
      collection(db, 'rooms'),
      where('status', '==', 'waiting'),
      orderBy('createdAt', 'desc'),
      limit(20)
    );
    return onSnapshot(
      q,
      (snap) => {
        const list = snap.docs.map((d) => d.data() as MultiplayerRoom);
        callback(list);
      },
      (err) => {
        console.warn('Failed subscribing to open rooms:', err);
        const local = Object.values(loadLocalRooms())
          .filter((r) => r.status === 'waiting')
          .sort((a, b) => b.createdAt - a.createdAt);
        callback(local);
      }
    );
  }

  const emit = () => {
    const local = Object.values(loadLocalRooms())
      .filter((r) => r.status === 'waiting')
      .sort((a, b) => b.createdAt - a.createdAt);
    callback(local);
  };
  emit();
  const timer = setInterval(emit, 2000);
  return () => clearInterval(timer);
}

export function buildWhatsAppInviteUrl(room: MultiplayerRoom): string {
  const baseUrl = typeof window !== 'undefined' ? `${window.location.origin}/?room=${room.code}` : '';
  const text = `בואו לשחק איתי ב"עיקרון"! 🧠✨\nקוד חדר: ${room.code}\nכניסה לקופה: ${room.buyInCoins} מטבעות 🪙\nהצטרפו כאן: ${baseUrl}`;
  return `https://wa.me/?text=${encodeURIComponent(text)}`;
}
