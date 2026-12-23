import type {
  EvaluationResult,
  HeatLabel,
  HeatModeResult,
  InputType,
  RuleJudgeResult,
} from '../types/game';
import {
  computeGematria,
  containsRootSubsequence,
  countLetter,
  extractHebrewLetters,
  FINAL_LETTERS,
  hasAllUniqueLetters,
  hasConsecutiveSameLetters,
  hasFinalLetter,
  hasHebrewLetters,
  HEBREW_ALPHABET_ORDER,
  isAlphabeticalOrder,
  isHebrewPalindrome,
  isOrthographicRule,
  normalizeFinalLetters,
  sanitizeHebrewInput,
  VOWEL_LETTERS,
} from '../utils/hebrew';

const AI_PROXY_URL = (import.meta.env?.VITE_AI_PROXY_URL as string | undefined)?.trim() || '/api/ai';

// ============================================================================
// EXACT SYSTEM PROMPTS (Sent to secure backend proxy -> Gemini JSON mode)
// ============================================================================

export function buildEvaluatorPrompt(params: {
  secretRule: string;
  validExamples: string[];
  invalidExamples: string[];
  inputType: InputType;
  userInput: string;
}): string {
  return `You are the strict Game Master for a Hebrew inductive rule-discovery game.
Secret Rule: "${params.secretRule}"
Valid Examples: ${JSON.stringify(params.validExamples)}
Invalid Examples: ${JSON.stringify(params.invalidExamples)}

Player Input Type: "${params.inputType}" ("word" or "question")
Player Input: "${params.userInput}"

RULES:
1. Never reveal, hint at, paraphrase, or leak the secret rule.
2. If inputType is "word": decide strictly whether the Hebrew word/phrase fits the secret rule. Account carefully for Hebrew final letters (אותיות סופיות), letter counts, and meanings.
   Also return "proximity" (integer 0 to 100):
   - 100 if verdict is "yes".
   - 55-82 if verdict is "no" but the word satisfies part of a multi-condition rule (e.g. right topic/category OR right length/letter pattern) or is semantically/structurally close.
   - 25-54 if slightly in the right direction.
   - 0-24 if far from the rule.
   If verdict is "no" and proximity >= 55, make shortReply a warm non-spoiler nudge like "בכיוון! חלק מהכלל מתקיים" or "חם! קרוב מאוד לכלל".
3. If inputType is "question": answer strictly in Hebrew with "כן", "לא", or "חלקית / לא ניתן לקבוע" ONLY if the question is genuinely ambiguous. Do not explain why. Set proximity to 100 for "yes", 50 for "ambiguous", 0 for "no".
4. Keep "shortReply" under 6 words in natural Hebrew.
5. Return ONLY valid JSON:
{
  "verdict": "yes" | "no" | "ambiguous" | "invalid_input",
  "shortReply": "string",
  "proximity": number
}`;
}

export function buildRuleJudgePrompt(params: {
  secretRule: string;
  userGuess: string;
}): string {
  return `You are an intelligent, fair Hebrew semantic judge for an inductive rule-discovery game.
Official Secret Rule: "${params.secretRule}"
Player's Final Guess: "${params.userGuess}"

RULES:
1. Judge purely by MEANING and logical equivalence, NEVER require exact wording.
2. Be generous and smart with natural Hebrew paraphrases, slang, singular/plural, masculine/feminine, missing definite articles (ה'), informal phrasing, and minor typos:
   - "האות הראשונה והאחרונה אותה אות" / "אות ראשונה ואחרונה זהות" / "מתחיל ונגמר באותה אות" / "אותה אות בהתחלה ובסוף" ALL match "מילים שמתחילות ומסתיימות באותה אות".
   - "מתחיל ב-א" / "האות הראשונה א" / "פותח באלף" ALL match "מילים שמתחילות באות א".
   - "4 אותיות" / "אורך ארבע" / "ארבע אותיות" ALL match "מילים בנות 4 אותיות בדיוק".
   - "חיות" / "בעל חיים" match "שמות של בעלי חיים".
3. Reject ONLY if the guess describes a genuinely different rule (e.g., "כל האותיות זהות" is NOT "מתחילות ומסתיימות באותה אות"), is way too vague (e.g., "קשור לאותיות"), or misses a required condition in a multi-condition rule.
4. Never leak the full rule if the guess is wrong; give brief, helpful, neutral Hebrew feedback.
5. Return ONLY valid JSON:
{
  "isCorrect": boolean,
  "confidence": number,
  "feedback": "string in concise Hebrew"
}`;
}

export function buildHeatModePrompt(params: {
  secretRule: string;
  userHypothesis: string;
}): string {
  return `You are a smart Hebrew Heat Mode scorer for an inductive rule-discovery game.
Official Secret Rule: "${params.secretRule}"
Player's Hypothesis: "${params.userHypothesis}"

RULES:
1. Score semantic proximity from 0 (completely unrelated) to 100 (exact logical equivalent, even in different words, singular/plural, slang, or minor typos).
2. If the player's hypothesis is logically equivalent to the secret rule (e.g., "האות ראשונה והאות האחרונה אותה אות" for "מילים שמתחילות ומסתיימות באותה אות"), score it 95-100 ("רותח").
3. NEVER reveal, hint at, or leak the secret rule.
4. Choose temperatureLabel strictly from: "קפוא" (0-19), "קר" (20-39), "פושר" (40-59), "חם" (60-84), "רותח" (85-100).
5. Write "shortNudge" as a non-spoiler 4-word-max Hebrew nudge (if score >= 92, nudge them to submit it in "פיצחתי את הכלל!").
6. Return ONLY valid JSON:
{
  "heatScore": number,
  "temperatureLabel": "קפוא" | "קר" | "פושר" | "חם" | "רותח",
  "shortNudge": "string"
}`;
}

// ============================================================================
// PUBLIC API FUNCTIONS (Proxy first -> Deterministic Hebrew Mock Fallback)
// ============================================================================

async function callProxy<T>(action: string, payload: Record<string, unknown>): Promise<T | null> {
  if (!AI_PROXY_URL) return null;
  try {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 9000);
    const res = await fetch(AI_PROXY_URL, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action, ...payload }),
      signal: controller.signal,
    });
    clearTimeout(timeout);
    if (!res.ok) return null;
    return (await res.json()) as T;
  } catch {
    return null;
  }
}

// ============================================================================
// AI RESPONSE CACHE (0ms instant response for repeated / common words)
// ============================================================================
const AI_CACHE_KEY = 'ikaron_ai_cache_v1';
const AI_CACHE_MAX = 400;
const memoryCache = new Map<string, unknown>();

function loadCacheEntry<T>(key: string): T | null {
  if (memoryCache.has(key)) {
    return memoryCache.get(key) as T;
  }
  try {
    const raw = sessionStorage.getItem(AI_CACHE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Record<string, unknown>;
    if (key in parsed) {
      memoryCache.set(key, parsed[key]);
      return parsed[key] as T;
    }
  } catch {
    // ignore storage errors
  }
  return null;
}

function saveCacheEntry(key: string, value: unknown): void {
  if (memoryCache.size >= AI_CACHE_MAX) {
    const firstKey = memoryCache.keys().next().value;
    if (firstKey !== undefined) memoryCache.delete(firstKey);
  }
  memoryCache.set(key, value);
  try {
    const raw = sessionStorage.getItem(AI_CACHE_KEY);
    const parsed = raw ? (JSON.parse(raw) as Record<string, unknown>) : {};
    const keys = Object.keys(parsed);
    if (keys.length >= AI_CACHE_MAX) {
      delete parsed[keys[0]];
    }
    parsed[key] = value;
    sessionStorage.setItem(AI_CACHE_KEY, JSON.stringify(parsed));
  } catch {
    // ignore storage quota errors
  }
}

export async function evaluatePlayerInput(params: {
  secretRule: string;
  validExamples: string[];
  invalidExamples: string[];
  inputType: InputType;
  userInput: string;
  preserveFinalLetters?: boolean;
}): Promise<EvaluationResult> {
  const preserveFinals = params.preserveFinalLetters ?? isOrthographicRule(params.secretRule);
  const cleaned = sanitizeHebrewInput(params.userInput, {
    preserveFinalLetters: preserveFinals,
    keepQuestionMark: params.inputType === 'question',
  });

  if (!cleaned || !hasHebrewLetters(cleaned)) {
    return {
      verdict: 'invalid_input',
      shortReply: 'יש להזין מילה או שאלה בעברית.',
    };
  }

  const cacheKey = `eval::${params.secretRule}::${params.inputType}::${cleaned}`;
  const cached = loadCacheEntry<EvaluationResult>(cacheKey);
  if (cached) return cached;

  const prompt = buildEvaluatorPrompt({
    secretRule: params.secretRule,
    validExamples: params.validExamples,
    invalidExamples: params.invalidExamples,
    inputType: params.inputType,
    userInput: cleaned,
  });

  const remote = await callProxy<EvaluationResult>('evaluate', {
    prompt,
    secretRule: params.secretRule,
    validExamples: params.validExamples,
    invalidExamples: params.invalidExamples,
    inputType: params.inputType,
    userInput: cleaned,
  });

  if (remote && remote.verdict && typeof remote.shortReply === 'string') {
    saveCacheEntry(cacheKey, remote);
    return remote;
  }

  await new Promise((r) => setTimeout(r, 120));

  const det = evaluateDeterministically({
    secretRule: params.secretRule,
    validExamples: params.validExamples,
    invalidExamples: params.invalidExamples,
    inputType: params.inputType,
    userInput: cleaned,
  });
  saveCacheEntry(cacheKey, det);
  return det;
}

export async function judgeFinalRuleGuess(params: {
  secretRule: string;
  userGuess: string;
}): Promise<RuleJudgeResult> {
  const cleanedGuess = sanitizeHebrewInput(params.userGuess, {
    preserveFinalLetters: false,
    keepQuestionMark: false,
  });

  if (!cleanedGuess || !hasHebrewLetters(cleanedGuess)) {
    return {
      isCorrect: false,
      confidence: 0,
      feedback: 'יש לנסח השערה ברורה בעברית.',
    };
  }

  const cacheKey = `judge::${params.secretRule}::${cleanedGuess}`;
  const cached = loadCacheEntry<RuleJudgeResult>(cacheKey);
  if (cached) return cached;

  const prompt = buildRuleJudgePrompt({
    secretRule: params.secretRule,
    userGuess: cleanedGuess,
  });

  const remote = await callProxy<RuleJudgeResult>('judge', {
    prompt,
    secretRule: params.secretRule,
    userGuess: cleanedGuess,
  });

  if (remote && typeof remote.isCorrect === 'boolean') {
    saveCacheEntry(cacheKey, remote);
    return remote;
  }

  await new Promise((r) => setTimeout(r, 150));
  const det = judgeDeterministically(params.secretRule, cleanedGuess);
  saveCacheEntry(cacheKey, det);
  return det;
}

/**
 * Server-side PvP rule judge (/api/pvp-judge) with graceful fallback to local judge.
 */
export async function judgePvpRuleServer(params: {
  secretRule: string;
  userGuess: string;
}): Promise<RuleJudgeResult> {
  try {
    const res = await fetch('/api/pvp-judge', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        action: 'judge',
        secretRule: params.secretRule,
        userGuess: params.userGuess,
      }),
    });
    if (res.ok) {
      const data = (await res.json()) as RuleJudgeResult & { fallback?: boolean };
      if (!data.fallback && typeof data.isCorrect === 'boolean') {
        return {
          isCorrect: data.isCorrect,
          confidence: data.confidence ?? (data.isCorrect ? 95 : 15),
          feedback: data.feedback || (data.isCorrect ? 'כל הכבוד! פיצחת את הכלל!' : 'עדיין לא בדיוק. נסו לנסח אחרת.'),
        };
      }
    }
  } catch {
    // Fallback to standard judge below
  }
  return judgeFinalRuleGuess(params);
}

export async function evaluateHeatMode(params: {
  secretRule: string;
  userHypothesis: string;
}): Promise<HeatModeResult> {
  const cleaned = sanitizeHebrewInput(params.userHypothesis, {
    preserveFinalLetters: false,
    keepQuestionMark: false,
  });

  if (!cleaned || !hasHebrewLetters(cleaned)) {
    return {
      heatScore: 0,
      temperatureLabel: 'קפוא',
      shortNudge: 'הזינו השערה ברורה בעברית',
    };
  }

  const cacheKey = `heat::${params.secretRule}::${cleaned}`;
  const cached = loadCacheEntry<HeatModeResult>(cacheKey);
  if (cached) return cached;

  const prompt = buildHeatModePrompt({
    secretRule: params.secretRule,
    userHypothesis: cleaned,
  });

  const remote = await callProxy<HeatModeResult>('heat', {
    prompt,
    secretRule: params.secretRule,
    userHypothesis: cleaned,
  });

  if (remote && typeof remote.heatScore === 'number' && remote.temperatureLabel) {
    saveCacheEntry(cacheKey, remote);
    return remote;
  }

  await new Promise((r) => setTimeout(r, 150));
  const det = scoreHeatDeterministically(params.secretRule, cleaned);
  saveCacheEntry(cacheKey, det);
  return det;
}

/**
 * Eliminate One Theory (Paid with Gems):
 * Returns one truthful angle the secret rule is NOT about without leaking it.
 */
export async function eliminateOneTheory(
  secretRule: string,
  alreadyEliminated: string[]
): Promise<string> {
  await new Promise((r) => setTimeout(r, 220));

  const candidates: { label: string; applies: boolean }[] = [
    { label: 'הכלל אינו קשור לאורך המילה או למספר האותיות.', applies: /(אותיות|זוגי|אי-זוגי|אורך)/.test(secretRule) },
    { label: 'הכלל אינו קשור לגימטריה או לחישוב מספרי.', applies: /גימטריה/.test(secretRule) },
    { label: 'הכלל אינו קשור לאותיות סופיות (ך, ם, ן, ף, ץ).', applies: /(סופית|סופיות|ם|ן|ך|ף|ץ)/.test(secretRule) },
    { label: 'הכלל אינו קשור לשורש דקדוקי או לבניין פועל.', applies: /(שורש|בניין|פועל|פעלים|משקל|רבים|נקבה)/.test(secretRule) },
    { label: 'הכלל אינו קשור לאות הראשונה של המילה.', applies: /מתחיל/.test(secretRule) },
    { label: 'הכלל אינו קשור לאות האחרונה של המילה.', applies: /מסתיימ/.test(secretRule) },
    { label: 'הכלל אינו קשור לסדר אלפביתי או פלינדרום.', applies: /(אלפבית|פלינדרום|אתב"ש)/.test(secretRule) },
    { label: 'הכלל אינו קשור לקטגוריה של אוכל, פירות או ירקות.', applies: /(פרי|פירות|ירק|מאכל|אוכל|ממתק|מאפים|משקאות|תבלין)/.test(secretRule) },
    { label: 'הכלל אינו קשור לבעלי חיים או לטבע.', applies: /(חיים|יונק|טבע|צמח|פרח|מזג|מים|חלל)/.test(secretRule) },
  ];

  const valid = candidates.filter((c) => !c.applies && !alreadyEliminated.includes(c.label));
  if (valid.length > 0) {
    return valid[0].label;
  }
  return 'הכלל אינו דורש ניקוד מיוחד או מילים בשפה זרה.';
}

// ============================================================================
// DETERMINISTIC HEBREW FALLBACK EVALUATOR
// ============================================================================

const SEMANTIC_SETS: Record<string, string[]> = {
  צבע: ['אדום', 'כחול', 'ירוק', 'צהוב', 'לבן', 'שחור', 'כתום', 'סגול', 'ורוד', 'חום', 'אפור', 'תכלת', 'טורקיז', 'זהב', 'כסף', 'בז', 'בורדו'],
  חיות: ['כלב', 'חתול', 'פיל', 'נמר', 'אריה', 'דוב', 'זאב', 'שועל', 'סוס', 'פרה', 'כבש', 'עז', 'קוף', 'גירפה', 'זברה', 'ארנב', 'עכבר', 'דג', 'כריש', 'לווייתן', 'תמנון', 'סרטן', 'נשר', 'יונה', 'עורב', 'ינשוף', 'פרפר', 'דבורה', 'נמלה', 'נחש', 'צב', 'צפרדע', 'עטלף', 'פינגווין', 'גמל', 'חמור', 'תרנגול', 'ברווז', 'דולפין'],
  פירות: ['תפוח', 'בננה', 'אבטיח', 'תפוז', 'לימון', 'ענבים', 'תות', 'אגס', 'אפרסק', 'שזיף', 'מנגו', 'אננס', 'קיווי', 'רימון', 'תאנה', 'תמר', 'מלון', 'דובדבן', 'משמש', 'קלמנטינה', 'אשכולית', 'גויאבה', 'פסיפלורה', 'אבוקדו'],
  ירקות: ['עגבניה', 'מלפפון', 'גזר', 'חסה', 'בצל', 'שום', 'פלפל', 'חציל', 'קישוא', 'כרוב', 'ברוקולי', 'כרובית', 'תפוח אדמה', 'בטטה', 'סלק', 'צנון', 'תירס', 'אפונה', 'שעועית', 'תרד', 'סלרי', 'פטרוזיליה'],
  מים: ['ים', 'גשם', 'בריכה', 'נהר', 'נחל', 'אגם', 'אוקיינוס', 'מפל', 'גל', 'טיפה', 'שלולית', 'ברז', 'מקלחת', 'שחייה', 'סירה', 'מעיין', 'קרח', 'ברד', 'אדים', 'ענן', 'מבול', 'שיטפון', 'דג', 'כנרת'],
  תחבורה: ['רכבת', 'מטוס', 'אופניים', 'מכונית', 'אוטובוס', 'משאית', 'אופנוע', 'קורקינט', 'סירה', 'אניה', 'ספינה', 'מסוק', 'טיל', 'רכב', 'מונית', 'טרקטור', 'כרכרה', 'צוללת', 'מעבורת'],
  נגינה: ['גיטרה', 'פסנתר', 'תוף', 'כינור', 'חליל', 'חצוצרה', 'סקסופון', 'נבל', 'צלו', 'קלרינט', 'אקורדיון', 'מפוחית', 'טרומבון', 'עוגב', 'בס', 'תופים', 'דרבוקה'],
  לבוש: ['חולצה', 'מכנסיים', 'כובע', 'מעיל', 'שמלה', 'חצאית', 'נעליים', 'גרביים', 'סוודר', 'צעיף', 'כפפות', 'חגורה', 'גקט', 'פיגמה', 'בגד ים', 'מגפיים', 'סנדלים', 'גופייה'],
  איברים: ['יד', 'רגל', 'עין', 'אוזן', 'אף', 'פה', 'לב', 'ראש', 'מוח', 'אצבע', 'בטן', 'גב', 'כתף', 'ברך', 'מרפק', 'צוואר', 'שיניים', 'לשון', 'ריאה', 'כבד', 'כף', 'שיער', 'ציפורן'],
  זמן: ['ראשון', 'שני', 'שלישי', 'רביעי', 'חמישי', 'שישי', 'שבת', 'ינואר', 'פברואר', 'מרץ', 'אפריל', 'מאי', 'יוני', 'יולי', 'אוגוסט', 'ספטמבר', 'אוקטובר', 'נובמבר', 'דצמבר', 'תשרי', 'חשוון', 'כסלו', 'טבת', 'שבט', 'אדר', 'ניסן', 'אייר', 'סיוון', 'תמוז', 'אב', 'אלול'],
  יחידות_זמן: ['שנייה', 'דקה', 'שעה', 'יום', 'שבוע', 'חודש', 'שנה', 'עשור', 'מאה', 'אלף', 'יממה'],
  רהיטים: ['כיסא', 'שולחן', 'מיטה', 'ספה', 'ארון', 'שידה', 'מדף', 'כורסה', 'ספסל', 'מזנון', 'שרפרף', 'מכתבה'],
  מספרים: ['אפס', 'אחת', 'אחד', 'שתיים', 'שניים', 'שלוש', 'שלושה', 'ארבע', 'ארבעה', 'חמש', 'חמישה', 'שש', 'שישה', 'שבע', 'שבעה', 'שמונה', 'תשע', 'תשעה', 'עשר', 'עשרה', 'עשרים', 'שלושים', 'מאה', 'אלף', 'מיליון'],
  מדינות: ['ישראל', 'צרפת', 'יפן', 'סין', 'איטליה', 'ספרד', 'גרמניה', 'אנגליה', 'ארהב', 'ארצות הברית', 'קנדה', 'ברזיל', 'ארגנטינה', 'הודו', 'מצרים', 'ירדן', 'יוון', 'טורקיה', 'רוסיה', 'אוסטרליה', 'מקסיקו', 'שוויץ', 'הולנד', 'שוודיה', 'נורווגיה', 'פולין', 'פורטוגל'],
  מטבח: ['מזלג', 'סכין', 'כף', 'כפית', 'סיר', 'מחבת', 'צלחת', 'כוס', 'קערה', 'קומקום', 'ספל', 'מגש', 'מסננת', 'קרש חיתוך', 'פומפייה'],
  מזג_אוויר: ['גשם', 'שלג', 'ברק', 'רעם', 'ברד', 'רוח', 'סופה', 'סערה', 'ערפל', 'שרב', 'חמסין', 'טל', 'כפור', 'ענן', 'קשת'],
  מקצועות: ['רופא', 'רופאה', 'מורה', 'נגר', 'מהנדס', 'עורך דין', 'טייס', 'שוטר', 'כבאי', 'טבח', 'שף', 'זמר', 'שחקן', 'צייר', 'סופר', 'מתכנת', 'רואה חשבון', 'אחות', 'גננת', 'נהג', 'חקלאי', 'ספר', 'אופה', 'חשמלאי', 'אינסטלטור'],
  ספורט: ['כדורגל', 'כדורסל', 'טניס', 'שחייה', 'ריצה', 'כדורעף', 'כדוריד', 'גודו', 'קראטה', 'אגרוף', 'התעמלות', 'אתלטיקה', 'רכיבה', 'גלישה', 'סקי', 'בייסבול', 'פוטבול', 'גולף', 'בדמינטון', 'פינג פונג'],
  משפחה: ['אמא', 'אבא', 'אח', 'אחות', 'סבא', 'סבתא', 'דוד', 'דודה', 'בן', 'בת', 'נכד', 'נכדה', 'בעל', 'אישה', 'חם', 'חמות', 'גיס', 'גיסה', 'אחיין', 'אחיינית', 'בן דוד'],
  ממתקים: ['שוקולד', 'גלידה', 'עוגה', 'סוכרייה', 'ממתק', 'ביסקוויט', 'עוגייה', 'קרמבו', 'וופל', 'במבה', 'מסטיק', 'מרשמלו', 'סופגנייה', 'דונאטס', 'פנקייק', 'בראוניז', 'מוס', 'ארטיק'],
  ערים_ישראל: ['ירושלים', 'תל אביב', 'חיפה', 'אילת', 'באר שבע', 'אשדוד', 'אשקלון', 'נתניה', 'ראשון לציון', 'פתח תקווה', 'חולון', 'בת ים', 'רמת גן', 'הרצליה', 'כפר סבא', 'רעננה', 'מודיעין', 'רחובות', 'טבריה', 'צפת', 'עכו', 'נהריה', 'נצרת', 'חדרה'],
  רגשות: ['שמחה', 'עצב', 'כעס', 'פחד', 'אהבה', 'שנאה', 'קנאה', 'גאווה', 'בושה', 'תקווה', 'אכזבה', 'התרגשות', 'שלווה', 'דאגה', 'חרדה', 'אושר', 'תסכול', 'געגוע', 'הפתעה'],
  לימודים: ['עיפרון', 'עט', 'מחברת', 'מחק', 'מחדד', 'סרגל', 'קלמר', 'ילקוט', 'טוש', 'מרקר', 'מספריים', 'דבק', 'לוח', 'גיר', 'תיקייה'],
  חלל: ['ירח', 'כוכב', 'שמש', 'גלקסיה', 'מאדים', 'צדק', 'שבתאי', 'נוגה', 'חמה', 'אורנוס', 'נפטון', 'אסטרואיד', 'שביט', 'מטאור', 'חור שחור', 'אסטרונאוט', 'חללית', 'לוויין', 'יקום', 'כדור הארץ'],
  צמחים: ['ורד', 'כלנית', 'רקפת', 'חמנייה', 'נרקיס', 'צבעוני', 'סחלב', 'קקטוס', 'עץ', 'שיח', 'דשא', 'אלון', 'אורן', 'זית', 'דקל', 'ברוש', 'נענע', 'יסמין', 'אירוס', 'חצב'],
  משקאות: ['קפה', 'תה', 'מיץ', 'מים', 'חלב', 'קולה', 'סודה', 'לימונדה', 'שוקו', 'יין', 'בירה', 'תה קר', 'אספרסו', 'קפוצינו', 'מילקשייק', 'שייק'],
  טכנולוגיה: ['מחשב', 'טלפון', 'טלוויזיה', 'טאבלט', 'מקרר', 'מזגן', 'מיקרוגל', 'מכונת כביסה', 'תנור', 'שואב אבק', 'מדפסת', 'רמקול', 'אוזניות', 'מצלמה', 'מקלדת', 'עכבר', 'מסך', 'אינטרנט', 'ראוטר', 'סמארטפון'],
  אור: ['שמש', 'נר', 'מנורה', 'פנס', 'אש', 'להבה', 'מדורה', 'ברק', 'כוכב', 'זיקוק', 'גחלילית', 'לפיד', 'זריחה', 'אור', 'ניצוץ', 'נורה'],
  לילה: ['חלום', 'כרית', 'ירח', 'מיטה', 'שמיכה', 'פיגמה', 'חושך', 'כוכב', 'שינה', 'ינשוף', 'לילה', 'נחירה', 'סיוט', 'שעון מעורר'],
  כלי_עבודה: ['פטיש', 'מברג', 'מסור', 'מקדחה', 'מפתח ברגים', 'פלייר', 'אזמל', 'גרזן', 'שופין', 'פלס', 'מטר', 'מלחם', 'את חפירה'],
  רפואה: ['רופא', 'אחות', 'תרופה', 'בית חולים', 'מרפאה', 'אמבולנס', 'תחבושת', 'חיסון', 'סטטוסקופ', 'מזרק', 'כדור', 'ניתוח', 'חום', 'מרשם', 'פלסטר'],
  כסף: ['מטבע', 'שטר', 'בנק', 'משכורת', 'כרטיס אשראי', 'ארנק', 'כספומט', 'חיסכון', 'הלוואה', 'מניה', 'בורסה', 'תקציב', 'מס', 'קנייה', 'מחיר', 'עודף', 'שקל', 'דולר'],
  חומרים: ['ברזל', 'זהב', 'כסף', 'נחושת', 'אלומיניום', 'פלדה', 'זכוכית', 'עץ', 'פלסטיק', 'גומי', 'נייר', 'בד', 'כותנה', 'צמר', 'עור', 'אבן', 'שיש', 'בטון', 'חמר'],
  כיוונים: ['צפון', 'דרום', 'מזרח', 'מערב', 'ימין', 'שמאל', 'למעלה', 'למטה', 'קדימה', 'אחורה', 'פנימה', 'החוצה'],
  אגדות: ['דרקון', 'נסיכה', 'נסיך', 'קוסם', 'מכשפה', 'פיה', 'גמד', 'ענק', 'חד קרן', 'שדון', 'טירה', 'מלך', 'מלכה', 'אביר', 'מפלצת', 'גובלין'],
  חורף: ['שלג', 'קרח', 'מעיל', 'צעיף', 'כפפות', 'מטרייה', 'גשם', 'ברד', 'סופה', 'קור', 'מגפיים', 'מרק', 'תנור', 'סוודר', 'קפוא'],
  צורות: ['משולש', 'ריבוע', 'עיגול', 'מלבן', 'מעוין', 'טרפז', 'מתומן', 'משושה', 'מחומש', 'אליפסה', 'כדור', 'קובייה', 'פירמידה', 'גליל', 'חרוט'],
  חגים: ['פסח', 'חנוכה', 'פורים', 'סוכות', 'שבועות', 'ראש השנה', 'יום כיפור', 'טו בשבט', 'לג בעומר', 'שמחת תורה', 'יום העצמאות'],
  תבלינים: ['מלח', 'פלפל', 'קינמון', 'זעתר', 'כמון', 'פפריקה', 'כורכום', 'אורגנו', 'בזיליקום', 'רוזמרין', 'טימין', 'הל', 'ציפורן', 'אגוז מוסקט', 'סומאק', 'שום'],
  יסודות: ['חמצן', 'מימן', 'פחמן', 'חנקן', 'זהב', 'כסף', 'ברזל', 'נחושת', 'הליום', 'ניאון', 'נתרן', 'כלור', 'סידן', 'אבץ', 'כספית', 'עופרת', 'אורניום'],
  כוכבי_לכת: ['חמה', 'נוגה', 'כדור הארץ', 'מאדים', 'צדק', 'שבתאי', 'אורנוס', 'נפטון'],
  שחמט: ['מלך', 'מלכה', 'צריח', 'רץ', 'פרש', 'רגלי', 'שח', 'מט', 'הצרחה'],
  שבעת_המינים: ['חיטה', 'שעורה', 'גפן', 'ענבים', 'תאנה', 'רימון', 'זית', 'זיתים', 'תמר', 'תמרים'],
  מילות_שאלה: ['מי', 'מה', 'למה', 'מדוע', 'איפה', 'היכן', 'מתי', 'איך', 'כיצד', 'כמה', 'איזה', 'איזו', 'האם', 'לאן', 'מניין'],
  מילות_קישור: ['אבל', 'אך', 'בגלל', 'למרות', 'כיוון', 'מפני', 'לכן', 'ולכן', 'אז', 'אם', 'או', 'גם', 'עבור', 'אצל', 'על', 'אל', 'תחת', 'ליד', 'בין', 'אחרי', 'לפני', 'כמו', 'כדי', 'ש'],
  מאפים: ['לחם', 'פיתה', 'קרואסון', 'חלה', 'לחמנייה', 'בגט', 'בורקס', 'פיצה', 'עוגה', 'עוגייה', 'גחנון', 'מלוואח', 'בייגל', 'פוקצה', 'סופגנייה'],
  שקופים: ['חלון', 'משקפיים', 'זכוכית', 'מים', 'כוס', 'אוויר', 'ניילון', 'עדשה', 'אקווריום', 'שמשה', 'יהלום', 'קרח'],
  שביר: ['זכוכית', 'כוס', 'ביצה', 'צלחת', 'מראה', 'אגרטל', 'נורה', 'חלון', 'משקפיים', 'חרסינה', 'מסך'],
  טבע: [
    'טבע', 'אדמה', 'גבעה', 'מדבר', 'שמש', 'ירח', 'כוכב', 'ענן', 'גשם', 'רוח', 'נהר', 'נחל', 'אגם', 'יער', 'פרח',
    'עלים', 'שדה', 'סלע', 'אבן', 'חוף', 'גלים', 'שמים', 'שמיים', 'שלג', 'ברד', 'קשת', 'ברק', 'רעם', 'עץ', 'עצים',
    'שיח', 'דשא', 'צמח', 'זריחה', 'שקיעה', 'מעיין', 'מפל', 'ים', 'הר', 'הרים', 'עמק', 'חול', 'אביב', 'סתיו', 'חורף',
    'קיץ', 'אוויר', 'אש', 'מים', 'אדמות', 'גבעות', 'פרחים', 'סלעים', 'עננים', 'נחלים', 'יערות', 'שדות', 'חופים',
    'מדבריות', 'מערה', 'אוקיינוס', 'מפלים', 'גלים', 'צוק', 'נבט', 'שורש', 'ענף', 'גזע', 'פריחה', 'שלכת', 'טל',
    'ערפל', 'סופה', 'סערה', 'גאות', 'שפל', 'אי', 'יבשת', 'נחלה', 'גיא', 'וואדי', 'מכתש', 'לבה', 'געש', 'כפור',
  ],
};

function isPrime(n: number): boolean {
  if (n < 2) return false;
  for (let i = 2; i * i <= n; i++) {
    if (n % i === 0) return false;
  }
  return true;
}

function matchWordAgainstRule(
  secretRule: string,
  word: string,
  validExamples: string[],
  invalidExamples: string[]
): boolean {
  const normWord = normalizeFinalLetters(word);
  const rawLetters = extractHebrewLetters(word, false);
  const normLetters = extractHebrewLetters(word, true);
  const wordCount = word.trim().split(/\s+/).filter(Boolean).length;

  if (validExamples.some((ex) => normalizeFinalLetters(ex) === normWord)) return true;
  if (invalidExamples.some((ex) => normalizeFinalLetters(ex) === normWord)) return false;

  // Procedural & curated combined length + contains letter
  const lenAndContains = secretRule.match(/בנות (\d+) אותיות שמכילות את האות ([א-ת])/);
  if (lenAndContains) {
    return rawLetters.length === Number(lenAndContains[1]) && normLetters.includes(normalizeFinalLetters(lenAndContains[2]));
  }

  // Contains both X and Y
  const bothLetters = secretRule.match(/מכילות גם את האות ([א-ת]) וגם את האות ([א-ת])/);
  if (bothLetters) {
    return normLetters.includes(normalizeFinalLetters(bothLetters[1])) && normLetters.includes(normalizeFinalLetters(bothLetters[2]));
  }

  // Does not contain letter X
  const notContains = secretRule.match(/שאינן מכילות את האות ([א-ת])$/);
  if (notContains) {
    return rawLetters.length > 0 && !normLetters.includes(normalizeFinalLetters(notContains[1]));
  }

  // Starts with X AND ends with Y
  const startEndMatch = secretRule.match(/מתחילות באות ([א-ת]) ומסתיימות באות ([א-ת])/);
  if (startEndMatch) {
    const [, startCh, endCh] = startEndMatch;
    const lenMatch = secretRule.match(/בנות (\d+) אותיות/);
    const okLen = lenMatch ? rawLetters.length === Number(lenMatch[1]) : true;
    return okLen && rawLetters.startsWith(startCh) && rawLetters.endsWith(endCh);
  }

  if (secretRule.includes('מתחילות ומסתיימות באותה אות')) {
    return normLetters.length >= 2 && normLetters[0] === normLetters[normLetters.length - 1];
  }
  if (secretRule.includes('מתחילות ומסתיימות באחת מאותיות אהו"י')) {
    return rawLetters.length >= 2 && VOWEL_LETTERS.has(rawLetters[0]) && VOWEL_LETTERS.has(rawLetters[rawLetters.length - 1]);
  }
  if (secretRule.includes('פלינדרום')) return isHebrewPalindrome(word);
  if (secretRule.includes('סדר אלפביתי עולה')) return isAlphabeticalOrder(word, true);
  if (secretRule.includes('סדר אלפביתי יורד')) {
    return isAlphabeticalOrder(normLetters.split('').reverse().join(''), true);
  }

  if (secretRule.includes('גימטריה')) {
    const g = computeGematria(word);
    const gtMatch = secretRule.match(/גדול מ-(\d+)/);
    if (gtMatch) {
      if (secretRule.includes('בנות 5 אותיות ללא אותיות חוזרות')) {
        return rawLetters.length === 5 && hasAllUniqueLetters(word) && g > Number(gtMatch[1]);
      }
      return g > Number(gtMatch[1]);
    }
    const ltMatch = secretRule.match(/קטן מ-(\d+)/);
    if (ltMatch) return g > 0 && g < Number(ltMatch[1]);
    if (secretRule.includes('זוגי')) return g > 0 && g % 2 === 0;
    if (secretRule.includes('מתחלק ב-10') || secretRule.includes('מתחלקת ב-10')) return g > 0 && g % 10 === 0;
    if (secretRule.includes('בין 100 ל-200')) return g >= 100 && g <= 200;
    if (secretRule.includes('ראשוני')) return isPrime(g);
    if (secretRule.includes('בין 10 ל-90')) {
      return normLetters.length > 0 && normLetters.split('').every((ch) => {
        const v = computeGematria(ch);
        return v >= 10 && v <= 90;
      });
    }
    if (secretRule.includes('שווה לערך הגימטריה של האות הראשונה')) {
      return rawLetters.length > 0 && rawLetters.length === computeGematria(rawLetters[0]);
    }
  }

  if (secretRule.includes('אתב"ש')) {
    if (normLetters.length < 2) return false;
    const i1 = HEBREW_ALPHABET_ORDER.indexOf(normLetters[0]);
    const i2 = HEBREW_ALPHABET_ORDER.indexOf(normLetters[normLetters.length - 1]);
    return i1 + i2 === HEBREW_ALPHABET_ORDER.length - 1;
  }
  if (secretRule.includes('באה מיד אחרי הראשונה באלף-בית')) {
    if (normLetters.length < 2) return false;
    const i1 = HEBREW_ALPHABET_ORDER.indexOf(normLetters[0]);
    const i2 = HEBREW_ALPHABET_ORDER.indexOf(normLetters[normLetters.length - 1]);
    return i2 === i1 + 1;
  }
  if (secretRule.includes('אינן מכילות אותיות סופיות')) return rawLetters.length > 0 && !hasFinalLetter(word);
  if (secretRule.includes('מסתיימות באחת האותיות הסופיות')) return rawLetters.length > 0 && FINAL_LETTERS.has(rawLetters[rawLetters.length - 1]);
  if (secretRule.includes('מתחת לשורה')) return rawLetters.length > 0 && !/[ךןףץק]/.test(rawLetters);
  if (secretRule.includes('בג"ד כפ"ת')) return normLetters.length > 0 && /^[בגדכפת]+$/.test(normLetters);
  if (secretRule.includes('באות גרונית')) return rawLetters.length > 0 && /^[אהחע]/.test(rawLetters);
  if (secretRule.includes('ללא אותיות חוזרות')) return hasAllUniqueLetters(word);
  if (secretRule.includes('שתי אותיות זהות זו אחר זו')) return hasConsecutiveSameLetters(word);
  if (secretRule.includes('בני שתי מילים בדיוק')) return wordCount === 2;

  const rootMatch = secretRule.match(/מהשורש ([א-ת])-([א-ת])-([א-ת])/);
  if (rootMatch) return containsRootSubsequence(word, rootMatch[1] + rootMatch[2] + rootMatch[3]);

  if (secretRule.includes('רבים המסתיימות ב-ים')) return rawLetters.length >= 4 && rawLetters.endsWith('ים');
  if (secretRule.includes('רבים המסתיימות ב-ות')) return rawLetters.length >= 4 && rawLetters.endsWith('ות');
  if (secretRule.includes('מכילות את האות מ פעמיים בדיוק')) return countLetter(word, 'מ') === 2;
  if (secretRule.includes('מכילות את האות ש פעמיים לפחות')) return countLetter(word, 'ש') >= 2;

  const startsWithMatch = secretRule.match(/^מילים שמתחילות באות ([א-ת])$/);
  if (startsWithMatch) return rawLetters.startsWith(startsWithMatch[1]);
  const endsWithMatch = secretRule.match(/^מילים שמסתיימות באות ([א-ת])/);
  if (endsWithMatch) return rawLetters.endsWith(endsWithMatch[1]);
  const containsMatch = secretRule.match(/^מילים שמכילות את האות ([א-ת])$/);
  if (containsMatch) return normLetters.includes(normalizeFinalLetters(containsMatch[1]));

  const exactLenMatch = secretRule.match(/^מילים בנות (\d+) אותיות בדיוק$/);
  if (exactLenMatch) return rawLetters.length === Number(exactLenMatch[1]);
  const minLenMatch = secretRule.match(/^מילים בנות (\d+) אותיות ומעלה$/);
  if (minLenMatch) return rawLetters.length >= Number(minLenMatch[1]);
  const maxLenMatch = secretRule.match(/^מילים בנות (\d+) אותיות או פחות$/);
  if (maxLenMatch) return rawLetters.length > 0 && rawLetters.length <= Number(maxLenMatch[1]);
  if (secretRule.includes('אורך האותיות שלהן זוגי')) return rawLetters.length > 0 && rawLetters.length % 2 === 0;
  if (secretRule.includes('אורך האותיות שלהן אי-זוגי')) return rawLetters.length % 2 === 1;

  // Semantic checks
  const checkCat = (key: keyof typeof SEMANTIC_SETS) =>
    SEMANTIC_SETS[key].some((item) => normalizeFinalLetters(item) === normWord);

  if (secretRule.includes('צבעים')) return checkCat('צבע') && (!secretRule.includes('4 אותיות') || rawLetters.length === 4);
  if (secretRule.includes('בעלי חיים')) return checkCat('חיות') && (!secretRule.includes('3 אותיות') || rawLetters.length === 3);
  if (secretRule.includes('פירות')) return checkCat('פירות');
  if (secretRule.includes('ירקות')) return checkCat('ירקות');
  if (secretRule.includes('למים')) return checkCat('מים');
  if (secretRule.includes('כלי תחבורה')) return checkCat('תחבורה');
  if (secretRule.includes('כלי נגינה')) return checkCat('נגינה');
  if (secretRule.includes('פריטי לבוש')) return checkCat('לבוש');
  if (secretRule.includes('איברי גוף')) return checkCat('איברים');
  if (secretRule.includes('ימי השבוע')) return checkCat('זמן');
  if (secretRule.includes('יחידות זמן')) return checkCat('יחידות_זמן');
  if (secretRule.includes('רהיטים')) return checkCat('רהיטים');
  if (secretRule.includes('מספרים')) return checkCat('מספרים');
  if (secretRule.includes('מדינות')) return checkCat('מדינות');
  if (secretRule.includes('כלי מטבח')) return checkCat('מטבח');
  if (secretRule.includes('מזג אוויר')) return checkCat('מזג_אוויר');
  if (secretRule.includes('מקצועות')) return checkCat('מקצועות');
  if (secretRule.includes('ספורט')) return checkCat('ספורט');
  if (secretRule.includes('בני משפחה')) return checkCat('משפחה');
  if (secretRule.includes('ממתקים')) return checkCat('ממתקים');
  if (secretRule.includes('ערים בישראל')) return checkCat('ערים_ישראל');
  if (secretRule.includes('רגש')) return checkCat('רגשות');
  if (secretRule.includes('בית ספר')) return checkCat('לימודים');
  if (secretRule.includes('לחלל')) return checkCat('חלל');
  if (secretRule.includes('פרחים וצמחים')) return checkCat('צמחים');
  if (secretRule.includes('משקאות')) return checkCat('משקאות');
  if (secretRule.includes('טכנולוגיה')) return checkCat('טכנולוגיה');
  if (secretRule.includes('לאור ולאש')) return checkCat('אור');
  if (secretRule.includes('לשינה וללילה')) return checkCat('לילה');
  if (secretRule.includes('כלי עבודה')) return checkCat('כלי_עבודה');
  if (secretRule.includes('לרפואה')) return checkCat('רפואה');
  if (secretRule.includes('לכסף')) return checkCat('כסף');
  if (secretRule.includes('חומרים')) return checkCat('חומרים');
  if (secretRule.includes('כיוונים')) return checkCat('כיוונים');
  if (secretRule.includes('האגדות')) return checkCat('אגדות');
  if (secretRule.includes('קר או חורפי')) return checkCat('חורף');
  if (secretRule.includes('צורות גיאומטריות')) return checkCat('צורות');
  if (secretRule.includes('חגים ומועדים')) return checkCat('חגים');
  if (secretRule.includes('תבלינים')) return checkCat('תבלינים');
  if (secretRule.includes('יסודות כימיים')) return checkCat('יסודות');
  if (secretRule.includes('כוכבי לכת')) return checkCat('כוכבי_לכת');
  if (secretRule.includes('שחמט')) return checkCat('שחמט');
  if (secretRule.includes('לטבע') || secretRule.includes('טבע')) {
    const isNature =
      checkCat('טבע') || checkCat('צמחים') || checkCat('מזג_אוויר') || checkCat('מים') || checkCat('חיות') || checkCat('חלל');
    const lenMatch = secretRule.match(/בנות (\d+) אותיות/);
    const okLen = lenMatch ? rawLetters.length === Number(lenMatch[1]) : true;
    return isNature && okLen;
  }

  return false;
}

function computeWordProximity(secretRule: string, word: string, validExamples: string[]): number {
  const normWord = normalizeFinalLetters(word);
  const rawLetters = extractHebrewLetters(word, false);
  const normLetters = extractHebrewLetters(word, true);
  if (!rawLetters) return 5;

  const checkCat = (key: keyof typeof SEMANTIC_SETS) =>
    SEMANTIC_SETS[key].some((item) => normalizeFinalLetters(item) === normWord);

  let best = 12;

  // Check semantic category match (especially helpful on combined rules like "4 אותיות שקשורות לטבע")
  const isNatureRule = secretRule.includes('לטבע') || secretRule.includes('טבע');
  if (
    isNatureRule &&
    (checkCat('טבע') || checkCat('צמחים') || checkCat('מזג_אוויר') || checkCat('מים') || checkCat('חיות') || checkCat('חלל'))
  ) {
    best = Math.max(best, 74);
  }
  if (secretRule.includes('צבעים') && checkCat('צבע')) best = Math.max(best, 74);
  if (secretRule.includes('בעלי חיים') && checkCat('חיות')) best = Math.max(best, 74);

  // Check length closeness
  const lenMatch = secretRule.match(/בנות (\d+) אותיות/);
  if (lenMatch) {
    const targetLen = Number(lenMatch[1]);
    if (rawLetters.length === targetLen) best = Math.max(best, 60);
    else if (Math.abs(rawLetters.length - targetLen) === 1) best = Math.max(best, 38);
  }

  // Check combined start + end letters
  const startEndMatch = secretRule.match(/מתחילות באות ([א-ת]) ומסתיימות באות ([א-ת])/);
  if (startEndMatch) {
    const okStart = rawLetters.startsWith(startEndMatch[1]);
    const okEnd = rawLetters.endsWith(startEndMatch[2]);
    if (okStart || okEnd) best = Math.max(best, 64);
  }

  // Check combined contains both X and Y
  const bothLetters = secretRule.match(/מכילות גם את האות ([א-ת]) וגם את האות ([א-ת])/);
  if (bothLetters) {
    const hasA = normLetters.includes(normalizeFinalLetters(bothLetters[1]));
    const hasB = normLetters.includes(normalizeFinalLetters(bothLetters[2]));
    if (hasA || hasB) best = Math.max(best, 62);
  }

  // Check combined length + contains letter
  const lenAndContains = secretRule.match(/בנות (\d+) אותיות שמכילות את האות ([א-ת])/);
  if (lenAndContains) {
    if (normLetters.includes(normalizeFinalLetters(lenAndContains[2]))) best = Math.max(best, 64);
  }

  // Same first & last letter partial warmth if word has any repeated letter
  if (secretRule.includes('מתחילות ומסתיימות באותה אות') && !hasAllUniqueLetters(word)) {
    best = Math.max(best, 44);
  }

  // Gematria closeness
  if (secretRule.includes('גימטריה')) {
    const g = computeGematria(word);
    const numMatch = secretRule.match(/(?:גדול מ-|קטן מ-)(\d+)/);
    if (numMatch) {
      const bound = Number(numMatch[1]);
      if (bound > 0 && Math.abs(g - bound) / bound <= 0.25) best = Math.max(best, 60);
    }
  }

  // Mild structural similarity to valid examples (same length on orthographic rules)
  if (best < 30 && isOrthographicRule(secretRule)) {
    const exLengths = validExamples.map((e) => extractHebrewLetters(e, false).length);
    if (exLengths.includes(rawLetters.length)) best = Math.max(best, 32);
  }

  return best;
}

function evaluateDeterministically(params: {
  secretRule: string;
  validExamples: string[];
  invalidExamples: string[];
  inputType: InputType;
  userInput: string;
}): EvaluationResult {
  const { secretRule, validExamples, invalidExamples, inputType, userInput } = params;

  if (inputType === 'word') {
    const matched = matchWordAgainstRule(secretRule, userInput, validExamples, invalidExamples);
    if (matched) {
      return { verdict: 'yes', shortReply: 'מתאים לכלל!', proximity: 100 };
    }
    const proximity = computeWordProximity(secretRule, userInput, validExamples);
    let shortReply = 'לא מתאים לכלל.';
    if (proximity >= 70) shortReply = 'חם מאוד! כמעט מתאים לכלל.';
    else if (proximity >= 52) shortReply = 'בכיוון! חלק מהכלל מתקיים.';
    else if (proximity >= 34) shortReply = 'קצת בכיוון, המשיכו לחקור.';
    return { verdict: 'no', shortReply, proximity };
  }

  const q = normalizeFinalLetters(userInput);
  const rule = normalizeFinalLetters(secretRule);
  const isOrtho = isOrthographicRule(secretRule);
  const isLengthRule = /(אותיות|זוגי|אי-זוגי|אורך)/.test(secretRule);
  const isStartRule = /מתחילות/.test(secretRule);
  const isEndRule = /מסתיימות/.test(secretRule);
  const isGematriaRule = /גימטריה/.test(secretRule);
  const isSemanticRule = !isOrtho || /(צבע|חיים|פרי|ירק|מים|תחבורה|נגינה|לבוש|איבר|רהיט|מדינה|מטבח|מזג|מקצוע|ספורט|משפחה|ממתק|עיר|רגש|חלל|צמח|משקה|טכנולוגיה|טבע|מאכל|חג|תבלין|כוכב|שחמט)/.test(secretRule);

  if (/(משמעות|סמנטי|נושא|קטגוריה|תוכן)/.test(q)) {
    return isSemanticRule ? { verdict: 'yes', shortReply: 'כן.' } : { verdict: 'no', shortReply: 'לא.' };
  }
  if (/(אותיות|כתיב|איות|מבנה|צורני)/.test(q) && !/(כמה|אורך|מתחיל|מסתיים)/.test(q)) {
    return isOrtho ? { verdict: 'yes', shortReply: 'כן.' } : { verdict: 'no', shortReply: 'לא.' };
  }
  if (/(אורך|מספר אותיות|כמה אותיות)/.test(q)) {
    return isLengthRule ? { verdict: 'yes', shortReply: 'כן.' } : { verdict: 'no', shortReply: 'לא.' };
  }
  if (/(אות ראשונה|מתחיל|התחלה|פתיחה)/.test(q)) {
    return isStartRule ? { verdict: 'yes', shortReply: 'כן.' } : { verdict: 'no', shortReply: 'לא.' };
  }
  if (/(אות אחרונה|מסתיים|סוף|סיומת)/.test(q)) {
    return isEndRule ? { verdict: 'yes', shortReply: 'כן.' } : { verdict: 'no', shortReply: 'לא.' };
  }
  if (/(גימטריה|ערך מספרי|מספרים)/.test(q)) {
    return isGematriaRule || rule.includes('מספרים') ? { verdict: 'yes', shortReply: 'כן.' } : { verdict: 'no', shortReply: 'לא.' };
  }
  if (/(סופית|סופיות)/.test(q)) {
    return /(סופית|סופיות|ם|ן|ך|ף|ץ)/.test(secretRule) ? { verdict: 'yes', shortReply: 'כן.' } : { verdict: 'no', shortReply: 'לא.' };
  }

  const ruleTokens = rule.split(/\s+/).filter((t) => t.length >= 3 && !['מילים', 'בדיוק', 'אותיות', 'האות', 'שלהן', 'בהן'].includes(t));
  if (ruleTokens.some((token) => q.includes(token))) {
    return { verdict: 'yes', shortReply: 'כן.' };
  }

  return { verdict: 'ambiguous', shortReply: 'חלקית / לא ניתן לקבוע.' };
}

const HEBREW_LETTER_NAMES: Record<string, string> = {
  אלפ: 'א',
  אלף: 'א',
  בית: 'ב',
  גימל: 'ג',
  דלת: 'ד',
  הא: 'ה',
  וו: 'ו',
  זינ: 'ז',
  זין: 'ז',
  חית: 'ח',
  טית: 'ט',
  יוד: 'י',
  כפ: 'כ',
  כף: 'כ',
  למד: 'ל',
  ממ: 'מ',
  מם: 'מ',
  נונ: 'נ',
  נון: 'נ',
  סמכ: 'ס',
  סמך: 'ס',
  עינ: 'ע',
  עין: 'ע',
  פא: 'פ',
  צדי: 'צ',
  צדיק: 'צ',
  קופ: 'ק',
  קוף: 'ק',
  ריש: 'ר',
  שינ: 'ש',
  שין: 'ש',
  תו: 'ת',
};

function levenshtein(a: string, b: string): number {
  if (a === b) return 0;
  if (!a.length) return b.length;
  if (!b.length) return a.length;
  const dp: number[] = Array.from({ length: b.length + 1 }, (_, j) => j);
  for (let i = 1; i <= a.length; i++) {
    let prev = dp[0];
    dp[0] = i;
    for (let j = 1; j <= b.length; j++) {
      const temp = dp[j];
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      dp[j] = Math.min(dp[j] + 1, dp[j - 1] + 1, prev + cost);
      prev = temp;
    }
  }
  return dp[b.length];
}

function stripHebrewAffixes(token: string): string {
  let t = token;
  // Strip common Hebrew proclitic prefixes when token is long enough
  const prefixes = ['וה', 'שה', 'שב', 'וב', 'ול', 'של', 'מה', 'בה', 'לה', 'כש', 'ו', 'ש', 'ה', 'ב', 'ל', 'מ', 'כ'];
  for (const p of prefixes) {
    if (t.startsWith(p) && t.length - p.length >= 3) {
      t = t.slice(p.length);
      break;
    }
  }
  // Strip common plural / feminine suffixes (including final-letter normalized forms)
  const suffixes = ['יות', 'ות', 'ים', 'ימ', 'ית', 'ה', 'ת'];
  for (const s of suffixes) {
    if (t.endsWith(s) && t.length - s.length >= 3) {
      t = t.slice(0, -s.length);
      break;
    }
  }
  return t;
}

function normalizeHebrewNumbers(text: string): string {
  const padded = ` ${text} `;
  return padded
    .replace(/(?<=\s)(אחת|אחד)(?=\s)/g, '1')
    .replace(/(?<=\s)(שתיים|שניים|שתיימ|שניימ|שתי|שני|זוג)(?=\s)/g, '2')
    .replace(/(?<=\s)(שלוש|שלושה)(?=\s)/g, '3')
    .replace(/(?<=\s)(ארבע|ארבעה)(?=\s)/g, '4')
    .replace(/(?<=\s)(חמש|חמישה)(?=\s)/g, '5')
    .replace(/(?<=\s)(שש|שישה)(?=\s)/g, '6')
    .replace(/(?<=\s)(שבע|שבעה)(?=\s)/g, '7')
    .replace(/(?<=\s)(שמונה)(?=\s)/g, '8')
    .replace(/(?<=\s)(תשע|תשעה)(?=\s)/g, '9')
    .replace(/(?<=\s)(עשר|עשרה)(?=\s)/g, '10')
    .trim();
}

function normalizeForConcept(text: string): string {
  const cleaned = normalizeFinalLetters(text)
    .replace(/[()"'׳״,.\-?!:]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  return normalizeHebrewNumbers(cleaned);
}

function guessMentionsLetter(normGuess: string, letter: string): boolean {
  const target = normalizeFinalLetters(letter);
  // Standalone letter, or prefixed with ב/ה/ל/כ/ש (e.g., "באות ש", "ב-ש", "בש", "ש", "שין")
  const tokens = normGuess.split(' ').filter(Boolean);
  for (const tok of tokens) {
    if (tok === target) return true;
    if (tok.length === 2 && /^[בהלכשמ]/.test(tok) && tok[1] === target) return true;
    const mapped = HEBREW_LETTER_NAMES[tok] ?? HEBREW_LETTER_NAMES[stripHebrewAffixes(tok)];
    if (mapped && normalizeFinalLetters(mapped) === target) return true;
  }
  return false;
}

/**
 * High-precision Hebrew semantic concept matcher.
 * Understands natural paraphrases, singular/plural, missing articles, and colloquial phrasing
 * for all curated & procedural rule patterns. Returns null if no specialized concept applies.
 */
function matchRuleConcept(secretRule: string, userGuess: string): number | null {
  const r = normalizeForConcept(secretRule);
  const g = normalizeForConcept(userGuess);
  if (!g) return 0;

  const hasStart = /(מתחיל|ראשונ|התחל|פותח|פתיח|פתיחה|בתחילת|קצוות|שני קצוות)/.test(g);
  const hasEnd = /(מסתיימ|נגמר|אחרונ|סופ|סיומ|בסוף|בסופ|קצוות|שני קצוות)/.test(g);
  const hasSame = /(אותה|אותו|זהות|זהה|זהימ|זהים|שווה|שוות|דומ|תואמ|חוזר|אותו דבר|כמו|זוגיות)/.test(g);
  const hasNegation = /(לא |ללא|בלי|אינ|אינ|אין|אסור|חוץ מ)/.test(` ${g} `);
  const hasAllSameLetter = /(כל האותיות|מורכבת מאותה אות|רק מאותה אות|אותה אות בלבד)/.test(g);

  // 1. Same first and last letter ("מילים שמתחילות ומסתיימות באותה אות")
  if (r.includes('מתחילות ומסתיימות באותה אות')) {
    if (hasAllSameLetter) return 0.35; // Different rule: all letters identical
    if (hasStart && hasEnd && hasSame) return 0.96;
    if (/(קצוות|הקצוות)/.test(g) && hasSame) return 0.94;
    if (hasStart && hasEnd) return 0.62;
    if (hasStart || hasEnd) return 0.38;
    return 0.15;
  }

  // 2. Starts and ends with vowel letters (אהו"י)
  if (r.includes('מתחילות ומסתיימות באחת מאותיות אהוי')) {
    const hasVowel = /(אהוי|אמות קריאה|תנועות)/.test(g);
    if (hasStart && hasEnd && hasVowel) return 0.95;
    if (hasVowel && (hasStart || hasEnd)) return 0.65;
    if (hasVowel) return 0.45;
    return 0.15;
  }

  // 3. Starts with X AND ends with Y (with optional length)
  const startEndMatch = secretRule.match(/מתחילות באות ([א-ת]) ומסתיימות באות ([א-ת])/);
  if (startEndMatch) {
    const [, startCh, endCh] = startEndMatch;
    const lenMatch = secretRule.match(/בנות (\d+) אותיות/);
    const okStart = hasStart && guessMentionsLetter(g, startCh);
    const okEnd = hasEnd && guessMentionsLetter(g, endCh);
    const okLen = lenMatch ? g.includes(lenMatch[1]) : true;
    if (okStart && okEnd && okLen) return 0.95;
    if (okStart && okEnd) return 0.62;
    if (okStart || okEnd) return 0.48;
    return 0.18;
  }

  // 4. Exact length + contains letter
  const lenAndContains = secretRule.match(/בנות (\d+) אותיות שמכילות את האות ([א-ת])/);
  if (lenAndContains) {
    const okLen = g.includes(lenAndContains[1]) && /(אות|אורך|אורכ|תו|בנות|מילה)/.test(g);
    const okLetter = guessMentionsLetter(g, lenAndContains[2]);
    if (okLen && okLetter) return 0.95;
    if (okLen || okLetter) return 0.55;
    return 0.15;
  }

  // 5. Contains both X and Y
  const bothLetters = secretRule.match(/מכילות גם את האות ([א-ת]) וגם את האות ([א-ת])/);
  if (bothLetters) {
    const hasA = guessMentionsLetter(g, bothLetters[1]);
    const hasB = guessMentionsLetter(g, bothLetters[2]);
    if (hasA && hasB && !hasNegation) return 0.95;
    if (hasA || hasB) return 0.52;
    return 0.15;
  }

  // 6. Does NOT contain letter X
  const notContains = secretRule.match(/שאינן מכילות את האות ([א-ת])$/);
  if (notContains) {
    const hasLetter = guessMentionsLetter(g, notContains[1]);
    if (hasNegation && hasLetter) return 0.95;
    if (hasLetter) return 0.4;
    if (hasNegation && /אות/.test(g)) return 0.45;
    return 0.15;
  }

  // 7. Starts with single letter X
  const startsWithMatch = secretRule.match(/^מילים שמתחילות באות ([א-ת])$/);
  if (startsWithMatch) {
    const hasLetter = guessMentionsLetter(g, startsWithMatch[1]);
    if (hasStart && hasLetter && !hasNegation) return 0.96;
    if (hasLetter && !hasEnd && !hasNegation && g.split(' ').length <= 3) return 0.82;
    if (hasStart) return 0.5;
    return 0.15;
  }

  // 8. Ends with single letter X
  const endsWithMatch = secretRule.match(/^מילים שמסתיימות באות ([א-ת])/);
  if (endsWithMatch) {
    const hasLetter = guessMentionsLetter(g, endsWithMatch[1]);
    if (hasEnd && hasLetter && !hasNegation) return 0.96;
    if (hasEnd) return 0.5;
    return 0.15;
  }

  // 9. Contains single letter X
  const containsMatch = secretRule.match(/^מילים שמכילות את האות ([א-ת])$/);
  if (containsMatch) {
    const hasLetter = guessMentionsLetter(g, containsMatch[1]);
    const hasContains = /(מכיל|יש|כולל|מופיע|קיימ|עם|עמ|באות|האות)/.test(g);
    if (hasLetter && hasContains && !hasNegation && !hasStart && !hasEnd) return 0.95;
    if (hasLetter && !hasNegation && g.split(' ').length <= 3) return 0.85;
    if (hasContains && /אות/.test(g)) return 0.45;
    return 0.15;
  }

  // 10. Exact / min / max letter length
  const exactLenMatch = secretRule.match(/^מילים בנות (\d+) אותיות בדיוק$/);
  if (exactLenMatch) {
    const n = exactLenMatch[1];
    if (g.includes(n) && /(אות|אורכ|אורך|תו|בנות|מיל)/.test(g)) return 0.96;
    if (g.trim() === n) return 0.85;
    if (/(אותיות|אורכ|אורך|כמה אותיות|מספר אותיות)/.test(g)) return 0.5;
    return 0.15;
  }
  const minLenMatch = secretRule.match(/^מילים בנות (\d+) אותיות ומעלה$/);
  if (minLenMatch) {
    const n = minLenMatch[1];
    const hasMin = /(ומעלה|לפחות|יותר|גדול|מינימום|מינימומ|מעל)/.test(g);
    if (g.includes(n) && hasMin) return 0.95;
    if (g.includes(n) && /(אות|אורכ|אורך)/.test(g)) return 0.6;
    return 0.15;
  }
  const maxLenMatch = secretRule.match(/^מילים בנות (\d+) אותיות או פחות$/);
  if (maxLenMatch) {
    const n = maxLenMatch[1];
    const hasMax = /(פחות|עד |מקסימום|מקסימומ|קטן|קטנ|לכל היותר|מתחת)/.test(` ${g} `);
    if (g.includes(n) && hasMax) return 0.95;
    if (g.includes(n) && /(אות|אורכ|אורך)/.test(g)) return 0.6;
    return 0.15;
  }

  // 11. Even / Odd length
  if (r.includes('אורכ האותיות') && r.includes('אי זוגי')) {
    const isOdd = /(אי זוגי|לא זוגי|איזוגי|פרד)/.test(g);
    if (isOdd) return 0.95;
    if (/זוגי/.test(g)) return 0.45;
    return 0.15;
  }
  if (r.includes('אורכ האותיות') && r.includes('זוגי')) {
    const isOdd = /(אי זוגי|לא זוגי|איזוגי)/.test(g);
    if (/זוגי/.test(g) && !isOdd) return 0.95;
    return 0.15;
  }

  // 12. Palindrome
  if (r.includes('פלינדרומ')) {
    if (/(פלינדרומ|הפוכ אותו דבר|משני הכיוונימ|משני הצדדימ|נקרא אותו דבר|סימטר)/.test(g)) return 0.96;
    return 0.15;
  }

  // 13. Alphabetical order
  if (r.includes('סדר אלפביתי עולה')) {
    const hasAlpha = /(אלפבית|א ב|סדר האותיות|סדר עולה)/.test(g);
    const hasDesc = /(יורד|הפוכ|מהסופ)/.test(g);
    if (hasAlpha && !hasDesc) return 0.95;
    if (hasAlpha) return 0.55;
    return 0.15;
  }
  if (r.includes('סדר אלפביתי יורד')) {
    const hasAlpha = /(אלפבית|א ב|סדר האותיות|סדר יורד)/.test(g);
    const hasDesc = /(יורד|הפוכ|מהסופ)/.test(g);
    if (hasAlpha && hasDesc) return 0.95;
    if (hasAlpha) return 0.55;
    return 0.15;
  }

  // 14. No repeated letters
  if (r.includes('ללא אותיות חוזרות')) {
    if (
      (hasNegation && /(חוזר|כפול|אותה אות פעמיימ|פעמיימ)/.test(g)) ||
      /(כל האותיות שונות|אותיות שונות|אותיות ייחודיות|כל אות פעמ 1)/.test(g)
    ) {
      return 0.95;
    }
    return 0.15;
  }

  // 15. Consecutive identical letters
  if (r.includes('2 אותיות זהות זו אחר זו')) {
    if (/(כפול|זהות|אותה אות|פעמיימ)/.test(g) && /(רצופ|ברצפ|אחר|צמוד|ביחד|ליד)/.test(g)) {
      return 0.95;
    }
    if (/(אות כפולה|אותיות כפולות|אותיות צמודות)/.test(g)) return 0.9;
    return 0.15;
  }

  // 16. Final letters
  if (r.includes('איננ מכילות אותיות סופיות')) {
    if (hasNegation && /(סופית|סופיות)/.test(g)) return 0.96;
    if (/(סופית|סופיות)/.test(g)) return 0.45;
    return 0.15;
  }
  if (r.includes('מסתיימות באחת האותיות הסופיות')) {
    if (!hasNegation && /(סופית|סופיות)/.test(g)) return 0.95;
    return 0.15;
  }

  // 17. Two words
  if (r.includes('בני 2 מילימ')) {
    if (/(2 מילימ|צמד מילימ|צירופ מילימ|זוג מילימ)/.test(g)) return 0.95;
    return 0.15;
  }

  // 18. Gematria
  if (r.includes('גימטריה')) {
    const hasGem = /(גימטריה|סכומ האותיות|ערכ מספרי|חישוב מספרי)/.test(g);
    if (!hasGem) return null;
    const ruleNums: string[] = r.match(/\d+/g) ?? [];
    const guessNums: string[] = g.match(/\d+/g) ?? [];
    if (ruleNums.length > 0) {
      const allNumsMatch = ruleNums.every((n) => guessNums.includes(n));
      return allNumsMatch ? 0.94 : 0.55;
    }
    if (r.includes('זוגי') && /זוגי/.test(g) && !/(אי זוגי|לא זוגי)/.test(g)) return 0.94;
    if (r.includes('ראשוני') && /ראשוני/.test(g)) return 0.94;
    return 0.55;
  }

  return null;
}

const HEBREW_SYNONYM_MAP: Record<string, string> = {
  מתחיל: 'START',
  פותח: 'START',
  ראשונ: 'START',
  התחל: 'START',
  מסתיימ: 'END',
  נגמר: 'END',
  אחרונ: 'END',
  סיומ: 'END',
  אותה: 'SAME',
  אותו: 'SAME',
  זהה: 'SAME',
  זהו: 'SAME',
  שווה: 'SAME',
  שוו: 'SAME',
  דומ: 'SAME',
  מכיל: 'CONTAINS',
  כולל: 'CONTAINS',
  מופיע: 'CONTAINS',
  חיה: 'ANIMAL',
  חיו: 'ANIMAL',
  חיות: 'ANIMAL',
  בעל: 'ANIMAL',
  בעלי: 'ANIMAL',
  חיים: 'ANIMAL',
  חיימ: 'ANIMAL',
  צבע: 'COLOR',
  צבעימ: 'COLOR',
  פרי: 'FRUIT',
  פירו: 'FRUIT',
  ירק: 'VEG',
  מאכל: 'FOOD',
  אוכל: 'FOOD',
  מזונ: 'FOOD',
  מדינ: 'COUNTRY',
  ארצ: 'COUNTRY',
  עיר: 'CITY',
  ערי: 'CITY',
  בגד: 'CLOTHING',
  לבוש: 'CLOTHING',
  פריט: 'ITEM',
  איבר: 'BODYPART',
  גופ: 'BODY',
  רהיט: 'FURNITURE',
  כלי: 'TOOL',
  נגינ: 'MUSIC',
  מוזיק: 'MUSIC',
  תחבור: 'TRANSPORT',
  רכב: 'TRANSPORT',
  מקצוע: 'PROFESSION',
  עבוד: 'PROFESSION',
  ספורט: 'SPORT',
  משפח: 'FAMILY',
  ממתק: 'SWEET',
  מתוק: 'SWEET',
  רגש: 'EMOTION',
  תחוש: 'EMOTION',
  חלל: 'SPACE',
  כוכב: 'PLANET',
  צמח: 'PLANT',
  פרח: 'PLANT',
  טבע: 'NATURE',
  משק: 'DRINK',
  שתיי: 'DRINK',
  טכנולוגי: 'TECH',
  מחשוב: 'TECH',
  חורפ: 'WINTER',
  צורה: 'SHAPE',
  צור: 'SHAPE',
  חג: 'HOLIDAY',
  חגי: 'HOLIDAY',
  מועד: 'HOLIDAY',
  תבלינ: 'SPICE',
  יסוד: 'ELEMENT',
  כימ: 'ELEMENT',
  שחמט: 'CHESS',
};

function canonicalizeToken(rawToken: string): string {
  const stem = stripHebrewAffixes(rawToken);
  return HEBREW_SYNONYM_MAP[rawToken] ?? HEBREW_SYNONYM_MAP[stem] ?? stem;
}

function canonicalizeRuleText(text: string): string {
  return normalizeForConcept(text)
    .replace(/האות הראשונה היא/g, 'מתחיל ב')
    .replace(/מתחילות באות/g, 'מתחיל ב')
    .replace(/מתחילה באות/g, 'מתחיל ב')
    .replace(/מתחיל באות/g, 'מתחיל ב')
    .replace(/האות האחרונה היא/g, 'מסתיים ב')
    .replace(/מסתיימות באות/g, 'מסתיים ב')
    .replace(/מסתיימת באות/g, 'מסתיים ב')
    .replace(/מסתיים באות/g, 'מסתיים ב')
    .replace(/מכילות את האות/g, 'מכיל')
    .replace(/יש בהנ את האות/g, 'מכיל')
    .replace(/בנות (\d+) אותיות/g, '$1 אותיות')
    .replace(/שמות של/g, '')
    .replace(/מילימ שקשורות ל/g, '')
    .replace(/שקשורות ל/g, '')
    .replace(/מילימ שמתארות/g, '')
    .replace(/מילימ/g, '')
    .replace(/מילה/g, '')
    .replace(/בדיוק/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

function tokensMatch(a: string, b: string): boolean {
  if (a === b) return true;
  if (a.length >= 3 && b.includes(a)) return true;
  if (b.length >= 3 && a.includes(b)) return true;
  if (a.length >= 4 && b.length >= 4 && levenshtein(a, b) <= 1) return true;
  return false;
}

function computeSemanticOverlap(secretRule: string, userGuess: string): number {
  const conceptScore = matchRuleConcept(secretRule, userGuess);
  if (conceptScore !== null) {
    return conceptScore;
  }

  const cRule = canonicalizeRuleText(secretRule);
  const cGuess = canonicalizeRuleText(userGuess);
  if (!cRule || !cGuess) return 0;
  if (cRule === cGuess) return 1;

  const ruleNums: string[] = cRule.match(/\d+/g) ?? [];
  const guessNums: string[] = cGuess.match(/\d+/g) ?? [];
  const missingNum = ruleNums.some((n) => !guessNums.includes(n));

  if (!missingNum && cGuess.length >= 4 && (cRule.includes(cGuess) || cGuess.includes(cRule))) {
    return 0.92;
  }

  const stopWords = new Set([
    'של', 'את', 'על', 'עמ', 'או', 'הנ', 'הוא', 'היא', 'רק', 'כל', 'יש', 'בה', 'בהנ', 'שלהנ', 'קשור', 'קשורו', 'קשורות', 'דבר', 'דברימ',
  ]);
  const toTokens = (str: string) =>
    Array.from(
      new Set(
        str
          .split(' ')
          .filter((w) => w.length >= 1 && !stopWords.has(w))
          .map(canonicalizeToken)
          .filter((w) => !stopWords.has(w) && (w.length >= 2 || /^\d+$/.test(w)))
      )
    );
  const rTokens = toTokens(cRule);
  const gTokens = toTokens(cGuess);

  if (rTokens.length === 0 || gTokens.length === 0) return 0;

  const matched = rTokens.filter((rt) => gTokens.some((gt) => tokensMatch(rt, gt)));
  let score = matched.length / rTokens.length;
  if (missingNum) score *= 0.55;
  return Math.min(1, Math.max(0, score));
}

function judgeDeterministically(secretRule: string, userGuess: string): RuleJudgeResult {
  const score = computeSemanticOverlap(secretRule, userGuess);
  if (score >= 0.65) {
    return {
      isCorrect: true,
      confidence: Number(score.toFixed(2)),
      feedback: 'מדויק! פיצחת את הכלל הנסתר בהצלחה.',
    };
  }
  if (score >= 0.35) {
    return {
      isCorrect: false,
      confidence: Number(score.toFixed(2)),
      feedback: 'כיוון קרוב, אך ההשערה חסרה תנאי או אינה מדויקת מספיק.',
    };
  }
  return {
    isCorrect: false,
    confidence: Number(score.toFixed(2)),
    feedback: 'ההשערה אינה תואמת לכלל הנסתר. נסו לבדוק דוגמאות נוספות.',
  };
}

function scoreHeatDeterministically(secretRule: string, userHypothesis: string): HeatModeResult {
  let raw = Math.round(computeSemanticOverlap(secretRule, userHypothesis) * 100);

  // Give partial warmth if both are orthographic or both are semantic
  const ruleOrtho = isOrthographicRule(secretRule);
  const guessOrtho = isOrthographicRule(userHypothesis);
  if (raw < 25 && ruleOrtho === guessOrtho) {
    raw = Math.max(raw, 28);
  }
  const heatScore = Math.min(100, Math.max(5, raw));

  let temperatureLabel: HeatLabel = 'קפוא';
  let shortNudge = 'כיוון רחוק מהכלל';
  if (heatScore >= 92) {
    temperatureLabel = 'רותח';
    shortNudge = 'בול! הגישו ב"פיצחתי את הכלל!"';
  } else if (heatScore >= 85) {
    temperatureLabel = 'רותח';
    shortNudge = 'כמעט מדויק! חדדו מעט';
  } else if (heatScore >= 60) {
    temperatureLabel = 'חם';
    shortNudge = 'קרוב מאוד, חסר דיוק';
  } else if (heatScore >= 40) {
    temperatureLabel = 'פושר';
    shortNudge = 'יש כיוון, המשיכו לחקור';
  } else if (heatScore >= 20) {
    temperatureLabel = 'קר';
    shortNudge = 'חלק קטן בכיוון הנכון';
  }

  return { heatScore, temperatureLabel, shortNudge };
}
