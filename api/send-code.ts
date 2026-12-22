/**
 * Serverless Email Verification Code Endpoint (Vercel Functions compatible).
 * Uses Resend (https://resend.com) to send a beautifully designed Hebrew RTL email
 * with a 6-digit verification code and a direct button back to the password-change section.
 *
 * Required Server Environment Variables (set in Vercel Dashboard -> Settings -> Environment Variables):
 *   RESEND_API_KEY=re_xxxxxxxxxxxxx
 *   EMAIL_FROM="עיקרון <onboarding@resend.dev>"   (or your verified domain)
 *   APP_URL=https://ikaron.vercel.app
 */

interface SendCodeBody {
  email?: string;
  displayName?: string;
  code?: string;
  appUrl?: string;
}

export default async function handler(
  req: { method?: string; body?: SendCodeBody },
  res: {
    status: (code: number) => { json: (data: unknown) => void };
    setHeader: (key: string, value: string) => void;
  }
) {
  res.setHeader('Content-Type', 'application/json; charset=utf-8');

  if (req.method !== 'POST') {
    return res.status(405).json({ error: 'Method Not Allowed' });
  }

  const { email, displayName = 'שחקן עיקרון', code, appUrl } = req.body ?? {};
  if (!email || !code || !/^\d{6}$/.test(code)) {
    return res.status(400).json({ error: 'Invalid email or verification code.' });
  }

  const resendApiKey = process.env.RESEND_API_KEY?.trim();
  if (!resendApiKey) {
    return res.status(503).json({
      error: 'EMAIL_NOT_CONFIGURED',
      message: 'שירות המייל טרם הוגדר בשרת (RESEND_API_KEY).',
    });
  }

  const baseUrl = (process.env.APP_URL || appUrl || 'https://ikaron.vercel.app').trim().replace(/\/$/, '');
  const returnLink = `${baseUrl}/?action=change-password&code=${encodeURIComponent(code)}`;
  const rawFrom = process.env.EMAIL_FROM?.trim().replace(/^["']|["']$/g, '');
  const fromAddress = rawFrom || 'Ikaron <onboarding@resend.dev>';

  const html = `
<!DOCTYPE html>
<html lang="he" dir="rtl">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
</head>
<body style="margin:0;padding:0;background-color:#0b1120;font-family:'Heebo',Arial,sans-serif;color:#f8fafc;direction:rtl;">
  <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="padding:32px 16px;">
    <tr>
      <td align="center">
        <table role="presentation" width="100%" style="max-width:480px;background:#111827;border:1px solid #1e293b;border-radius:24px;overflow:hidden;box-shadow:0 20px 40px rgba(0,0,0,0.4);">
          <tr>
            <td style="background:linear-gradient(135deg,#4f46e5,#7c3aed,#06b6d4);padding:28px 24px;text-align:center;">
              <div style="font-size:30px;font-weight:900;color:#ffffff;letter-spacing:-0.5px;">✨ עיקרון</div>
              <div style="font-size:13px;color:rgba(255,255,255,0.9);margin-top:6px;">אימות אבטחה לשינוי סיסמה</div>
            </td>
          </tr>
          <tr>
            <td style="padding:28px 24px;text-align:right;">
              <p style="margin:0 0 12px;font-size:16px;font-weight:700;color:#f8fafc;">שלום ${displayName},</p>
              <p style="margin:0 0 20px;font-size:14px;line-height:1.7;color:#cbd5e1;">
                קיבלנו בקשה לשינוי הסיסמה בחשבון שלך במשחק <strong>עיקרון</strong>.
                הזינו את קוד האימות הבא באתר (הקוד תקף ל-10 דקות):
              </p>

              <div style="background:#0f172a;border:2px dashed #6366f1;border-radius:18px;padding:18px;text-align:center;margin:0 0 24px;">
                <span style="font-family:monospace;font-size:32px;font-weight:900;letter-spacing:8px;color:#818cf8;direction:ltr;display:inline-block;">${code}</span>
              </div>

              <div style="text-align:center;margin:0 0 24px;">
                <a href="${returnLink}" style="display:inline-block;background:linear-gradient(135deg,#4f46e5,#7c3aed);color:#ffffff;text-decoration:none;font-weight:800;font-size:15px;padding:14px 28px;border-radius:14px;">
                  חזרה לאתר לאיזור שינוי הסיסמה ←
                </a>
              </div>

              <p style="margin:0;font-size:12px;line-height:1.6;color:#64748b;">
                אם לא ביקשת לשנות סיסמה, אפשר להתעלם מהמייל הזה בבטחה — החשבון שלך מוגן.
              </p>
            </td>
          </tr>
          <tr>
            <td style="padding:16px 24px;background:#0f172a;text-align:center;font-size:11px;color:#64748b;border-top:1px solid #1e293b;">
              עיקרון · משחק גילוי הכלל הנסתר בעברית
            </td>
          </tr>
        </table>
      </td>
    </tr>
  </table>
</body>
</html>`;

  try {
    const emailRes = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${resendApiKey}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        from: fromAddress,
        to: [email],
        subject: `קוד אימות לשינוי סיסמה בעיקרון: ${code}`,
        html,
      }),
    });

    if (!emailRes.ok) {
      const detail = await emailRes.text();
      return res.status(502).json({ error: 'EMAIL_SEND_FAILED', detail: detail.slice(0, 200) });
    }

    return res.status(200).json({ sent: true });
  } catch (err) {
    return res.status(500).json({
      error: 'EMAIL_SEND_ERROR',
      detail: err instanceof Error ? err.message : 'Unknown error',
    });
  }
}
