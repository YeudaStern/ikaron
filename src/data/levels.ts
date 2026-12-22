import type { Level, Tier } from '../types/game';
import { EASY_LEVELS } from './levelsEasy';
import { MEDIUM_LEVELS } from './levelsMedium';
import { HARD_LEVELS } from './levelsHard';
import { MASTER_LEVELS } from './levelsMaster';

/**
 * Fixed 4-Level Difficulty Cycle:
 * (id - 1) % 4 === 0 -> easy
 * (id - 1) % 4 === 1 -> medium
 * (id - 1) % 4 === 2 -> hard
 * (id - 1) % 4 === 3 -> master
 */
export function getTierForLevelId(id: number): Tier {
  const pos = ((id - 1) % 4 + 4) % 4;
  if (pos === 0) return 'easy';
  if (pos === 1) return 'medium';
  if (pos === 2) return 'hard';
  return 'master';
}

/**
 * Progressive Unlock Window:
 * Starts at 50 visible/unlocked levels.
 * Every 10 levels progressed, unlocks the next block of 50 levels.
 */
export function getUnlockedLevelWindow(completedCount: number, currentLevel: number): number {
  const progress = Math.max(completedCount, Math.max(0, currentLevel - 1));
  const blocks = Math.floor(progress / 10);
  return 50 + blocks * 50;
}

// Interleave the 200 curated levels strictly into the 4-level cycle (1..200)
const CURATED_LEVELS: Level[] = [];
for (let i = 0; i < 50; i++) {
  const baseId = i * 4;
  CURATED_LEVELS.push(
    { ...EASY_LEVELS[i], id: baseId + 1, tier: 'easy' },
    { ...MEDIUM_LEVELS[i], id: baseId + 2, tier: 'medium' },
    { ...HARD_LEVELS[i], id: baseId + 3, tier: 'hard' },
    { ...MASTER_LEVELS[i], id: baseId + 4, tier: 'master' }
  );
}

const CURATED_MAP: Record<number, Level> = Object.fromEntries(
  CURATED_LEVELS.map((l) => [l.id, l])
);

// Procedural Hebrew generator pools for Levels 201–1200+
const PROC_LETTERS = ['א', 'ב', 'ג', 'ד', 'ה', 'ו', 'ז', 'ח', 'ט', 'י', 'כ', 'ל', 'מ', 'נ', 'ס', 'ע', 'פ', 'צ', 'ק', 'ר', 'ש', 'ת'];
const PROC_TITLES = [
  'צופן נסתר', 'שביל ההיגיון', 'מפתח המחשבה', 'חידת הדפוס', 'מראה לשונית',
  'אתגר האותיות', 'קשר סמוי', 'רמז בשורה', 'חותם העיקרון', 'תעלומה עברית',
  'נקודת מפנה', 'קוד האלף-בית', 'אופק חשיבה', 'מבוך המילים', 'סוד המבנה',
];

const SAMPLE_WORDS_BY_LETTER: Record<string, [string, string, string]> = {
  א: ['אריה', 'אור', 'אבטיח'],
  ב: ['בית', 'בלון', 'ברק'],
  ג: ['גשם', 'גיטרה', 'גזר'],
  ד: ['דלת', 'דג', 'דרקון'],
  ה: ['הר', 'הליכה', 'הצלחה'],
  ו: ['ורד', 'וילון', 'וופל'],
  ז: ['זהב', 'זאב', 'זמן'],
  ח: ['חלום', 'חתול', 'חלון'],
  ט: ['טלפון', 'טבעת', 'טניס'],
  י: ['ילד', 'ירח', 'ירוק'],
  כ: ['כלב', 'כדור', 'כיסא'],
  ל: ['לילה', 'לחם', 'לימון'],
  מ: ['מחשב', 'מים', 'מפתח'],
  נ: ['נמר', 'נר', 'נחל'],
  ס: ['ספר', 'סירה', 'סגול'],
  ע: ['עץ', 'ענן', 'עין'],
  פ: ['פרח', 'פיל', 'פטיש'],
  צ: ['צבע', 'ציור', 'צלחת'],
  ק: ['קפה', 'קיץ', 'קיר'],
  ר: ['רכבת', 'רופא', 'ריבוע'],
  ש: ['שמש', 'שולחן', 'שלום'],
  ת: ['תפוח', 'תלמיד', 'תיק'],
};

function generateProceduralLevel(id: number): Level {
  const tier = getTierForLevelId(id);
  const seed = id - 200;
  const titleBase = PROC_TITLES[seed % PROC_TITLES.length];
  const title = `${titleBase} ${Math.ceil(seed / PROC_TITLES.length)}`;

  const chA = PROC_LETTERS[(seed * 3) % PROC_LETTERS.length];
  const chB = PROC_LETTERS[(seed * 7 + 5) % PROC_LETTERS.length];
  const len = 3 + (seed % 4); // 3..6

  if (tier === 'easy') {
    const variant = seed % 3;
    if (variant === 0) {
      return {
        id,
        tier,
        title,
        secretRule: `מילים שמתחילות באות ${chA}`,
        validExamples: SAMPLE_WORDS_BY_LETTER[chA] ?? ['אור', 'אריה', 'אבטיח'],
        invalidExamples: SAMPLE_WORDS_BY_LETTER[chB] ?? ['כלב', 'שמש', 'ספר'],
        hints: ['התמקדו בכתיב המילה.', 'הסתכלו על האות הראשונה.', `המילה מתחילה באות ${chA}.`],
        preserveFinalLetters: true,
      };
    }
    if (variant === 1) {
      return {
        id,
        tier,
        title,
        secretRule: `מילים שמכילות את האות ${chA}`,
        validExamples: SAMPLE_WORDS_BY_LETTER[chA] ?? ['שמש', 'מחשב', 'דשא'],
        invalidExamples: ['ים', 'אב', 'עץ'],
        hints: ['יש אות חובה בכל מילה מתאימה.', 'המיקום שלה בתוך המילה לא משנה.', `המילה חייבת להכיל את האות ${chA}.`],
        preserveFinalLetters: true,
      };
    }
    return {
      id,
      tier,
      title,
      secretRule: `מילים בנות ${len} אותיות בדיוק`,
      validExamples: len === 3 ? ['שמש', 'כלב', 'ספר'] : len === 4 ? ['חתול', 'בלון', 'מחשב'] : len === 5 ? ['שולחן', 'תלמיד', 'אבטיח'] : ['מכונית', 'אופניים', 'מקלדת'],
      invalidExamples: ['ים', 'אב', 'טלוויזיה'],
      hints: ['המשמעות של המילה לא משנה.', 'ספרו את האותיות בכל מילה.', `נדרש אורך מדויק של ${len} אותיות.`],
      preserveFinalLetters: true,
    };
  }

  if (tier === 'medium') {
    const variant = seed % 2;
    if (variant === 0) {
      return {
        id,
        tier,
        title,
        secretRule: `מילים שאינן מכילות את האות ${chA}`,
        validExamples: SAMPLE_WORDS_BY_LETTER[chB] ?? ['ספר', 'בית', 'כלב'],
        invalidExamples: SAMPLE_WORDS_BY_LETTER[chA] ?? ['אריה', 'אור', 'אבטיח'],
        hints: ['הכלל מבוסס על אות אסורה.', 'בדקו אילו אותיות אף פעם לא מופיעות.', `האות ${chA} אסורה במילה.`],
        preserveFinalLetters: true,
      };
    }
    return {
      id,
      tier,
      title,
      secretRule: `מילים שמכילות גם את האות ${chA} וגם את האות ${chB}`,
      validExamples: [`${chA}${chB}ר`, `מ${chA}${chB}`, `${chB}${chA}ת`],
      invalidExamples: ['ים', 'אב', 'דג'],
      hints: ['שתי אותיות חייבות להופיע יחד.', 'הסדר שלהן לא חייב להיות קבוע.', `המילה מכילה גם ${chA} וגם ${chB}.`],
      preserveFinalLetters: true,
    };
  }

  if (tier === 'hard') {
    return {
      id,
      tier,
      title,
      secretRule: `מילים בנות ${len} אותיות שמכילות את האות ${chA}`,
      validExamples: SAMPLE_WORDS_BY_LETTER[chA] ?? ['שולחן', 'תלמיד', 'מחשב'],
      invalidExamples: ['ים', 'דג', 'אב'],
      hints: ['שני תנאים צורניים חייבים להתקיים יחד.', `תנאי אחד הוא אורך מדויק של ${len} אותיות.`, `אורך ${len} אותיות וגם מכילה את האות ${chA}.`],
      preserveFinalLetters: true,
    };
  }

  // Master procedural rule (gematria / structural combinations)
  const gemBound = 80 + ((seed * 37) % 320);
  return {
    id,
    tier,
    title,
    secretRule: `מילים שערך הגימטריה שלהן גדול מ-${gemBound}`,
    validExamples: ['שמש', 'תפוח', 'שולחן'],
    invalidExamples: ['אבא', 'דג', 'יד'],
    hints: ['הכלל מבוסס על חישוב מספרי של האותיות.', 'חשבו על ערך הגימטריה של המילה.', `סכום הגימטריה חייב להיות גדול מ-${gemBound}.`],
  };
}

/**
 * Retrieve any level by ID (1..1200+ seamlessly).
 * Levels 1–200 are curated; levels 201+ are deterministically generated on demand.
 */
export function getLevelById(id: number): Level {
  const safeId = Math.max(1, Math.floor(id));
  if (CURATED_MAP[safeId]) return CURATED_MAP[safeId];
  return generateProceduralLevel(safeId);
}

/**
 * Return all levels in the range [startId..endId] inclusive.
 */
export function getLevelsRange(startId: number, endId: number): Level[] {
  const result: Level[] = [];
  for (let i = Math.max(1, startId); i <= endId; i++) {
    result.push(getLevelById(i));
  }
  return result;
}
