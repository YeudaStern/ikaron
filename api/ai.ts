/**
 * Secure Serverless AI Proxy (Vercel / Netlify / Firebase Functions compatible).
 * Keeps GEMINI_API_KEY strictly server-side — NEVER expose it in client bundles.
 */

interface ProxyRequestBody {
  action: 'evaluate' | 'judge' | 'heat';
  prompt: string;
}

export default async function handler(
  req: { method?: string; body?: ProxyRequestBody },
  res: {
    status: (code: number) => { json: (data: unknown) => void };
    setHeader: (key: string, value: string) => void;
  }
) {
  res.setHeader('Content-Type', 'application/json; charset=utf-8');

  if (req.method !== 'POST') {
    return res.status(405).json({ error: 'Method Not Allowed' });
  }

  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    return res.status(503).json({ error: 'GEMINI_API_KEY is not configured on the server.' });
  }

  const { action, prompt } = req.body ?? {};
  if (!action || !prompt || typeof prompt !== 'string') {
    return res.status(400).json({ error: 'Invalid request payload.' });
  }

  const model = process.env.GEMINI_MODEL || 'gemini-2.5-flash';
  const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${encodeURIComponent(apiKey)}`;

  try {
    const geminiRes = await fetch(endpoint, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        contents: [{ role: 'user', parts: [{ text: prompt }] }],
        generationConfig: {
          temperature: 0.1,
          responseMimeType: 'application/json',
        },
      }),
    });

    if (!geminiRes.ok) {
      const errText = await geminiRes.text();
      return res.status(502).json({ error: 'Upstream AI error', detail: errText.slice(0, 200) });
    }

    const data = (await geminiRes.json()) as {
      candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }>;
    };
    const rawText = data.candidates?.[0]?.content?.parts?.[0]?.text;
    if (!rawText) {
      return res.status(502).json({ error: 'Empty response from AI model.' });
    }

    return res.status(200).json(JSON.parse(rawText));
  } catch (err) {
    return res.status(500).json({
      error: 'Failed to process AI request.',
      detail: err instanceof Error ? err.message : 'Unknown error',
    });
  }
}
