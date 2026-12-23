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

// Procedural Hebrew generator pools for Levels 201-1200+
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

// Rich semantic pools used to generate 1,000+ varied levels (201..2200+)
const TOPIC_POOLS: Array<{
  name: string;
  valid: [string, string, string];
  invalid: [string, string, string];
  hint1: string;
  hint2: string;
}> = [
  { name: 'בעלי חיים', valid: ['אריה', 'דולפין', 'ינשוף'], invalid: ['שולחן', 'ענן', 'מחברת'], hint1: 'חשבו על יצורים חיים.', hint2: 'מדובר בבעלי חיים.' },
  { name: 'פירות וירקות', valid: ['אבטיח', 'מלפפון', 'תפוז'], invalid: ['כסא', 'רכבת', 'עפרון'], hint1: 'קשור לאוכל מהצומח.', hint2: 'פירות או ירקות.' },
  { name: 'טבע ונוף', valid: ['נהר', 'מדבר', 'יער'], invalid: ['טלפון', 'מקרר', 'מחברת'], hint1: 'משהו שרואים בחוץ בטבע.', hint2: 'קשור לטבע ולנופים.' },
  { name: 'כלי תחבורה', valid: ['רכבת', 'אופניים', 'מטוס'], invalid: ['תפוח', 'כלב', 'מנורה'], hint1: 'משהו שזז ממקום למקום.', hint2: 'כלי תחבורה.' },
  { name: 'מקצועות ועיסוקים', valid: ['רופא', 'מורה', 'אופה'], invalid: ['גשם', 'ספה', 'בננה'], hint1: 'אנשים שעובדים בזה.', hint2: 'שמות של מקצועות.' },
  { name: 'רגשות ותחושות', valid: ['שמחה', 'סקרנות', 'תקווה'], invalid: ['מפתח', 'דלת', 'ארנב'], hint1: 'משהו שמרגישים בלב.', hint2: 'רגשות ותחושות.' },
  { name: 'כלי נגינה ומוזיקה', valid: ['גיטרה', 'פסנתר', 'תוף'], invalid: ['חלון', 'לחם', 'כובע'], hint1: 'קשור לצלילים ומנגינות.', hint2: 'כלי נגינה או מוזיקה.' },
  { name: 'ענפי ספורט', valid: ['כדורגל', 'שחייה', 'טניס'], invalid: ['ספר', 'מרק', 'עץ'], hint1: 'פעילות גופנית ותחרות.', hint2: 'ענפי ספורט.' },
  { name: 'חפצים בבית ורהיטים', valid: ['שולחן', 'מנורה', 'כורסה'], invalid: ['נמר', 'גשם', 'שיר'], hint1: 'נמצא כמעט בכל בית.', hint2: 'רהיטים או חפצי בית.' },
  { name: 'פריטי לבוש', valid: ['מעיל', 'חולצה', 'כובע'], invalid: ['ים', 'סוס', 'לימון'], hint1: 'לובשים את זה על הגוף.', hint2: 'בגדים ופריטי לבוש.' },
  { name: 'מזג אוויר ועונות', valid: ['גשם', 'ברק', 'סתיו'], invalid: ['כף', 'תיק', 'שועל'], hint1: 'קשור לשמיים ולאקלים.', hint2: 'תופעות מזג אוויר או עונות.' },
  { name: 'טכנולוגיה ומחשבים', valid: ['מקלדת', 'מסך', 'אפליקציה'], invalid: ['פרח', 'לחם', 'אבן'], hint1: 'עולם הדיגיטל והמכשירים.', hint2: 'טכנולוגיה ומחשבים.' },
  { name: 'חלל ואסטרונומיה', valid: ['ירח', 'כוכב', 'גלקסיה'], invalid: ['מזלג', 'נעל', 'חתול'], hint1: 'מסתכלים למעלה בלילה.', hint2: 'חלל וכוכבים.' },
  { name: 'אוכל ומאפים', valid: ['פיצה', 'לחם', 'עוגה'], invalid: ['ענן', 'ספר', 'רכב'], hint1: 'אוכלים את זה כשמתרעבים.', hint2: 'מאכלים ומאפים.' },
  { name: 'משקאות', valid: ['קפה', 'תה', 'מיץ'], invalid: ['שולחן', 'כדור', 'פרח'], hint1: 'שותים את זה בכוס.', hint2: 'משקאות.' },
  { name: 'איברי גוף', valid: ['לב', 'עין', 'כתף'], invalid: ['מחשב', 'ירח', 'דלת'], hint1: 'חלק מאיתנו.', hint2: 'איברי גוף האדם.' },
  { name: 'צבעים וגוונים', valid: ['כחול', 'ירוק', 'ארגמן'], invalid: ['בית', 'כלב', 'זמן'], hint1: 'רואים את זה בעיניים.', hint2: 'שמות של צבעים.' },
  { name: 'ים ומים', valid: ['גל', 'אלמוג', 'מפרש'], invalid: ['מדבר', 'מקלדת', 'מגף'], hint1: 'קשור לחוף ולאוקיינוס.', hint2: 'עולם הים והמים.' },
  { name: 'לימודים ובית ספר', valid: ['מחברת', 'עפרון', 'מורה'], invalid: ['זאב', 'גשם', 'תפוז'], hint1: 'פוגשים את זה בכיתה.', hint2: 'בית ספר ולימודים.' },
  { name: 'עולם המטבח', valid: ['סיר', 'מזלג', 'צלחת'], invalid: ['ענן', 'טניס', 'שועל'], hint1: 'נמצא בארונות המטבח.', hint2: 'כלי מטבח ובישול.' },
];

const ENDS_WITH_SAMPLES: Record<string, [string, string, string]> = {
  ה: ['שמחה', 'מנורה', 'חולצה'],
  ת: ['רכבת', 'מחברת', 'צלחת'],
  ר: ['ספר', 'נמר', 'מקרר'],
  ל: ['חתול', 'גמל', 'כחול'],
  ם: ['שלום', 'חלום', 'אדום'],
  ן: ['חלון', 'בלון', 'לימון'],
  י: ['שמיני', 'ממתקי', 'חופשי'],
};
const END_LETTERS = Object.keys(ENDS_WITH_SAMPLES);

function generateProceduralLevel(id: number): Level {
  const tier = getTierForLevelId(id);
  const seed = id - 200;
  const titleBase = PROC_TITLES[seed % PROC_TITLES.length];
  const title = `${titleBase} ${Math.ceil(seed / PROC_TITLES.length)}`;

  const chA = PROC_LETTERS[(seed * 3 + 1) % PROC_LETTERS.length];
  const chB = PROC_LETTERS[(seed * 7 + 5) % PROC_LETTERS.length];
  const chEnd = END_LETTERS[seed % END_LETTERS.length];
  const topic = TOPIC_POOLS[(seed * 5 + 3) % TOPIC_POOLS.length];
  const len = 3 + (seed % 4); // 3..6

  if (tier === 'easy') {
    const variant = seed % 5;
    if (variant === 0) {
      return {
        id,
        tier,
        title,
        secretRule: `מילים שקשורות ל${topic.name}`,
        validExamples: topic.valid,
        invalidExamples: topic.invalid,
        hints: ['התמקדו במשמעות המילה ולא באותיות.', topic.hint1, topic.hint2],
      };
    }
    if (variant === 1) {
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
    if (variant === 2) {
      return {
        id,
        tier,
        title,
        secretRule: `מילים שמסתיימות באות ${chEnd}`,
        validExamples: ENDS_WITH_SAMPLES[chEnd],
        invalidExamples: ['אור', 'כלב', 'דג'],
        hints: ['בדקו את סוף המילה.', 'יש אות קבועה בסוף כל מילה מתאימה.', `המילה מסתיימת באות ${chEnd}.`],
        preserveFinalLetters: true,
      };
    }
    if (variant === 3) {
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
    const variant = seed % 4;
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
    if (variant === 1) {
      return {
        id,
        tier,
        title,
        secretRule: `מילים בנות ${len} אותיות ומעלה שקשורות ל${topic.name}`,
        validExamples: topic.valid,
        invalidExamples: ['ים', 'אב', 'דג'],
        hints: ['שימו לב גם לנושא וגם לאורך.', topic.hint1, `${topic.hint2} באורך ${len} אותיות ומעלה.`],
      };
    }
    if (variant === 2) {
      return {
        id,
        tier,
        title,
        secretRule: 'מילים שיש בהן אות שחוזרת לפחות פעמיים',
        validExamples: ['שמש', 'לילה', 'גליל'],
        invalidExamples: ['ספר', 'כלב', 'חלום'],
        hints: ['הסתכלו על האותיות בתוך כל מילה.', 'יש אות שמופיעה יותר מפעם אחת.', 'לפחות אות אחת חוזרת פעמיים במילה.'],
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
    const variant = seed % 3;
    if (variant === 0) {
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
    if (variant === 1) {
      return {
        id,
        tier,
        title,
        secretRule: `מילים שמתחילות באות ${chA} ובנות ${len} אותיות ומעלה`,
        validExamples: SAMPLE_WORDS_BY_LETTER[chA] ?? ['אבטיח', 'אריה', 'אדמה'],
        invalidExamples: ['ים', 'אב', 'דג'],
        hints: ['בדקו את האות הראשונה ואת האורך.', `המילה מתחילה באות ${chA}.`, `מתחילה ב-${chA} ובאורך ${len} אותיות ומעלה.`],
        preserveFinalLetters: true,
      };
    }
    return {
      id,
      tier,
      title,
      secretRule: `מילים ללא אותיות חוזרות בנות ${len} אותיות ומעלה`,
      validExamples: ['שולחן', 'מחשב', 'תפוח'],
      invalidExamples: ['שמש', 'לילה', 'גג'],
      hints: ['בדקו האם יש אותיות שחוזרות על עצמן.', 'כל אות במילה צריכה להיות שונה.', `אין אותיות חוזרות ובאורך ${len} אותיות ומעלה.`],
    };
  }

  // Master procedural rules (gematria & advanced structural combinations)
  const variant = seed % 2;
  const gemBound = 80 + ((seed * 37) % 360);
  if (variant === 0) {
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
  return {
    id,
    tier,
    title,
    secretRule: `מילים שמסתיימות באות ${chEnd} ואינן מכילות את האות ${chA}`,
    validExamples: ENDS_WITH_SAMPLES[chEnd],
    invalidExamples: SAMPLE_WORDS_BY_LETTER[chA] ?? ['אריה', 'אור', 'אבטיח'],
    hints: ['שני תנאים על האותיות: אחת חובה בסוף ואחת אסורה.', `הסוף קבוע: האות ${chEnd}.`, `מסתיימת ב-${chEnd} ולא מכילה את האות ${chA}.`],
    preserveFinalLetters: true,
  };
}

/**
 * Retrieve any level by ID (1..2200+ seamlessly).
 * Levels 1-200 are curated; levels 201-2200+ are deterministically generated with 1000+ rich Hebrew rule variations.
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
