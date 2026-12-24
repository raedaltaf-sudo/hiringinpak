import { getTranslations } from "next-intl/server";

export const dynamic = "force-static";

/** One self-contained file, because styles and scripts cannot load without a connection. */
export async function GET() {
  const t = await getTranslations("errors");
  const html = `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width">
<title>${t("offlineTitle")}</title><style>body{margin:0;min-height:100vh;display:grid;place-content:center;padding:1.25rem;font:1.0625rem/1.55 system-ui,sans-serif;background:#f4f6fa;color:#1a2240}
h1{font-size:1.75rem;line-height:1.15;margin:0 0 .5rem}p{margin:0 0 1.5rem}a{justify-self:start;padding:.75rem 1.25rem;border-radius:.5rem;background:#27397a;color:#fff;font-weight:600;text-decoration:none}</style></head>
<body><h1>${t("offlineTitle")}</h1><p>${t("offline")}</p><a href="">${t("retry")}</a></body></html>`;
  return new Response(html, { headers: { "Content-Type": "text/html; charset=utf-8" } });
}
