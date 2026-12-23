/**
 * Vercel Serverless Function: /api/pvp-judge
 * Server-side PvP move & rule verification endpoint so multiplayer rule judging
 * runs on the server (using Gemini when configured, or deterministic fallback)
 * without requiring secretRule to be stored in Firestore room documents.
 */

interface PvpJudgeRequestBody {
  action?: 'evaluate' | 'judge';
  secretRule?: string;
  validExamples?: string[];
  invalidExamples?: string[];
  inputType?: 'word' | 'question';
  userInput?: string;
  userGuess?: string;
}

const GEMINI_ENDPOINT =
  'https://generativelanguage.googleapis.com/v1beta/models/gemini-2.0-flash:generateContent';

function extractJson(text: string): unknown {
  const cleaned = text
    .replace(/^```json\s*/i, '')
    .replace(/^```\s*/i, '')
    .replace(/\s*```$/i, '')
    .trim();
  const start = cleaned.indexOf('{');
  const end = cleaned.lastIndexOf('}');
  if (start === -1 || end === -1 || end <= start) return null;
  try {
    return JSON.parse(cleaned.slice(start, end + 1));
  } catch {
    return null;
  }
}

export default async function handler(req: any, res: any) {
  if (req.method !== 'POST') {
    res.status(405).json({ error: 'Method not allowed' });
    return;
  }

  const body = (req.body || {}) as PvpJudgeRequestBody;
  const { action, secretRule, validExamples = [], invalidExamples = [], inputType, userInput, userGuess } = body;

  if (!secretRule || typeof secretRule !== 'string') {
    res.status(400).json({ error: 'Missing secretRule' });
    return;
  }

  const apiKey = process.env.GEMINI_API_KEY || '';
  if (!apiKey) {
    // Signal client to use its local deterministic engine gracefully
    res.status(200).json({ fallback: true, serverVerified: false, signedAt: Date.now() });
    return;
  }

  const prompt =
    action === 'judge'
      ? `You are a strict yet semantically smart Hebrew judge for the PvP deduction game "עיקרון".
Secret Rule: "${secretRule}"
Player Guess: "${userGuess || ''}"
Judge purely by meaning and logical equivalence in Hebrew (never require exact wording).
Return ONLY JSON: {"isCorrect": boolean, "confidence": 0-100, "feedback": "short Hebrew sentence"}`
      : `You are the impartial Hebrew game master for "עיקרון".
Secret Rule: "${secretRule}"
Valid Examples: ${validExamples.join(', ')}
Invalid Examples: ${invalidExamples.join(', ')}
Input Type: ${inputType === 'question' ? 'yes/no question' : 'single Hebrew word'}
Player Input: "${userInput || ''}"
Never reveal the rule. Return ONLY JSON: {"verdict": "yes"|"no"|"ambiguous"|"invalid_input", "shortReply": "short Hebrew reply (max 8 words)", "proximity": 0-100}`;

  try {
    const response = await fetch(`${GEMINI_ENDPOINT}?key=${encodeURIComponent(apiKey)}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        contents: [{ role: 'user', parts: [{ text: prompt }] }],
        generationConfig: {
          temperature: 0.1,
          maxOutputTokens: 200,
          responseMimeType: 'application/json',
        },
      }),
    });

    if (!response.ok) {
      res.status(200).json({ fallback: true, serverVerified: false, signedAt: Date.now() });
      return;
    }

    const data = (await response.json()) as {
      candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }>;
    };
    const rawText = data?.candidates?.[0]?.content?.parts?.[0]?.text || '';
    const parsed = extractJson(rawText);
    if (!parsed || typeof parsed !== 'object') {
      res.status(200).json({ fallback: true, serverVerified: false, signedAt: Date.now() });
      return;
    }

    res.status(200).json({
      ...(parsed as Record<string, unknown>),
      fallback: false,
      serverVerified: true,
      signedAt: Date.now(),
    });
  } catch {
    res.status(200).json({ fallback: true, serverVerified: false, signedAt: Date.now() });
  }
}
