function escapeHtml(value: string): string {
  return value
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;');
}

export function layout(subject: string, intro: string, highlight: string, detail: string) {
  return {
    subject,
    text: ['SmartHire', subject, intro, highlight, detail].join('\n\n'),
    html: `<!doctype html>
<html lang="en"><body style="background:#f3f6fa;color:#17243b;font:16px/1.6 Arial,sans-serif;padding:24px">
<div style="max-width:520px;margin:auto;background:white;padding:32px;border-radius:12px">
<strong style="color:#155b54">SmartHire</strong>
<h1 style="font-size:22px">${escapeHtml(subject)}</h1>
<p>${escapeHtml(intro)}</p>
<p style="background:#eef7f5;padding:16px;font-size:24px;font-weight:bold;text-align:center">${escapeHtml(highlight)}</p>
<p>${escapeHtml(detail)}</p>
</div></body></html>`,
  };
}
