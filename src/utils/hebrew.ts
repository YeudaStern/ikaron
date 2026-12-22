/**
 * Hebrew text processing & input safeguards.
 * - Strips punctuation & extra spaces
 * - Strips niqqud (vowel marks U+0591–U+05C7) unless required
 * - Normalizes final letters (ך->כ, ם->מ, ן->נ, ף->פ, ץ->צ) ONLY when the rule is semantic/phonetic
 * - Strictly preserves final letters when the rule explicitly tests orthography
 */

export const FINAL_TO_REGULAR: Record<string, string> = {
  ך: 'כ',
  ם: 'מ',
  ן: 'נ',
  ף: 'פ',
  ץ: 'צ',
};

export const FINAL_LETTERS = new Set(['ך', 'ם', 'ן', 'ף', 'ץ']);

export const HEBREW_ALPHABET_ORDER = 'אבגדהוזחטיכלמנסעפצקרשת';

export const GEMATRIA_MAP: Record<string, number> = {
  א: 1,
  ב: 2,
  ג: 3,
  ד: 4,
  ה: 5,
  ו: 6,
  ז: 7,
  ח: 8,
  ט: 9,
  י: 10,
  כ: 20,
  ך: 20,
  ל: 30,
  מ: 40,
  ם: 40,
  נ: 50,
  ן: 50,
  ס: 60,
  ע: 70,
  פ: 80,
  ף: 80,
  צ: 90,
  ץ: 90,
  ק: 100,
  ר: 200,
  ש: 300,
  ת: 400,
};

export const VOWEL_LETTERS = new Set(['א', 'ה', 'ו', 'י']); // אהו"י

/**
 * Remove Hebrew cantillation and niqqud marks.
 */
export function stripNiqqud(text: string): string {
  return text.replace(/[\u0591-\u05C7]/g, '');
}

/**
 * Normalize Hebrew final letters (סופיות) to their regular forms.
 */
export function normalizeFinalLetters(text: string): string {
  return text.replace(/[ךםןףץ]/g, (ch) => FINAL_TO_REGULAR[ch] ?? ch);
}

/**
 * Determine if a secret rule explicitly tests Hebrew orthography (final letters, spelling, exact letters).
 */
export function isOrthographicRule(secretRule: string): boolean {
  return /(אותיות סופיות|אות סופית|סופית|מסתיימ|מתחיל|אותיות|אות |אלפבית|גימטריה|פלינדרום|כפולה|חוזרת|אהו"י|ניקוד|מילה בת|בנות \d)/.test(
    secretRule
  );
}

/**
 * Sanitize user input according to rule requirements.
 */
export function sanitizeHebrewInput(
  raw: string,
  options: { preserveFinalLetters?: boolean; keepQuestionMark?: boolean } = {}
): string {
  let cleaned = stripNiqqud(raw).trim();

  // Strip punctuation (preserve spaces and optionally '?')
  if (options.keepQuestionMark) {
    cleaned = cleaned.replace(/[^\u05D0-\u05EA0-9a-zA-Z\s?'"״׳-]/g, '');
  } else {
    cleaned = cleaned.replace(/[^\u05D0-\u05EA0-9a-zA-Z\s]/g, '');
  }

  // Collapse whitespace
  cleaned = cleaned.replace(/\s+/g, ' ').trim();

  if (!options.preserveFinalLetters) {
    cleaned = normalizeFinalLetters(cleaned);
  }

  return cleaned;
}

/**
 * Extract only Hebrew letters from a word/phrase (no spaces or digits).
 */
export function extractHebrewLetters(text: string, normalizeFinals = false): string {
  const letters = stripNiqqud(text).replace(/[^\u05D0-\u05EA]/g, '');
  return normalizeFinals ? normalizeFinalLetters(letters) : letters;
}

/**
 * Validate whether an input contains at least one Hebrew letter.
 */
export function hasHebrewLetters(text: string): boolean {
  return /[\u05D0-\u05EA]/.test(text);
}

/**
 * Compute standard Hebrew Gematria value of a word.
 */
export function computeGematria(word: string): number {
  const letters = extractHebrewLetters(word, false);
  let sum = 0;
  for (const ch of letters) {
    sum += GEMATRIA_MAP[ch] ?? 0;
  }
  return sum;
}

/**
 * Check if a Hebrew word is a palindrome (ignoring spaces, normalizing final letters).
 */
export function isHebrewPalindrome(word: string): boolean {
  const letters = extractHebrewLetters(word, true);
  if (letters.length < 2) return false;
  return letters === letters.split('').reverse().join('');
}

/**
 * Check if Hebrew letters are in strictly or non-strictly ascending alphabetical order.
 */
export function isAlphabeticalOrder(word: string, strict = false): boolean {
  const letters = extractHebrewLetters(word, true);
  if (letters.length < 2) return false;
  for (let i = 1; i < letters.length; i++) {
    const prev = HEBREW_ALPHABET_ORDER.indexOf(letters[i - 1]);
    const curr = HEBREW_ALPHABET_ORDER.indexOf(letters[i]);
    if (prev === -1 || curr === -1) return false;
    if (strict ? curr <= prev : curr < prev) return false;
  }
  return true;
}

/**
 * Check if a word contains any final letter (ך, ם, ן, ף, ץ).
 */
export function hasFinalLetter(word: string): boolean {
  const letters = extractHebrewLetters(word, false);
  for (const ch of letters) {
    if (FINAL_LETTERS.has(ch)) return true;
  }
  return false;
}

/**
 * Check if all letters in a word are unique (no repeated letters).
 */
export function hasAllUniqueLetters(word: string): boolean {
  const letters = extractHebrewLetters(word, true);
  return letters.length > 0 && new Set(letters).size === letters.length;
}

/**
 * Check if a word has consecutive identical letters (e.g. ממתק, כדורגל? no, סבבה? no, לילה? no, חתול? no, אבבא / ממתק / שמש? no, תת, לל like כללים, טט, ננ).
 */
export function hasConsecutiveSameLetters(word: string): boolean {
  const letters = extractHebrewLetters(word, true);
  for (let i = 1; i < letters.length; i++) {
    if (letters[i] === letters[i - 1]) return true;
  }
  return false;
}

/**
 * Count how many times a given letter appears in a word (normalized).
 */
export function countLetter(word: string, letter: string): number {
  const letters = extractHebrewLetters(word, true);
  const target = normalizeFinalLetters(letter);
  let count = 0;
  for (const ch of letters) {
    if (ch === target) count++;
  }
  return count;
}

/**
 * Check if a word contains a 3-letter root in order (as a subsequence).
 */
export function containsRootSubsequence(word: string, root: string): boolean {
  const letters = extractHebrewLetters(word, true);
  const r = normalizeFinalLetters(root);
  let idx = 0;
  for (const ch of letters) {
    if (ch === r[idx]) idx++;
    if (idx === r.length) return true;
  }
  return false;
}
