// Supabase Edge Function: rezept-auslesen
//
// Liest ein Rezept aus einem Foto, Screenshot oder PDF (liegt im Speicher "rezepte")
// mit Claude aus und liefert Name, Portionen, Zutaten, Zubereitung und Stichworte zurück.
//
// Einrichtung: siehe ANLEITUNG.md, Schritt 6.
// Benötigtes Geheimnis (Edge Functions -> Secrets): ANTHROPIC_API_KEY
// Optional: ANTHROPIC_MODEL (Standard: claude-opus-5-5, z. B. claude-haiku-5-5 für noch günstigere Kosten)

import Anthropic from "npm:@anthropic-ai/sdk@1.20.0";
import { createClient } from "npm:@supabase/supabase-js@2";

const MODEL = Deno.env.get("ANTHROPIC_MODEL") ?? "claude-opus-5-5";
const SB_URL = Deno.env.get("SUPABASE_URL") ?? "https://aaudjtvgpfzmvlvyxoga.supabase.co";
// Der Publishable Key ist öffentlich und darf hier stehen.
const SB_KEY = Deno.env.get("SUPABASE_ANON_KEY") ?? "sb_publishable_mwE8OJuD2FVKVXpbfF6dSw_cAcKp7vH";
const BUCKET = "rezepte";

const CORS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { ...CORS, "Content-Type": "application/json" },
  });

const SCHEMA = {
  type: "object",
  properties: {
    is_recipe: { type: "boolean" },
    name: { type: "string" },
    servings: { type: "integer" },
    ingredients: { type: "array", items: { type: "string" } },
    steps: { type: "string" },
    tags: { type: "array", items: { type: "string" } },
    link: { type: "string" },
  },
  required: ["is_recipe", "name", "servings", "ingredients", "steps", "tags", "link"],
  additionalProperties: false,
};

const PROMPT = `Du liest Rezepte aus Fotos, Screenshots und PDFs. Lies das beigefügte Dokument und trage das Rezept in die vorgegebenen Felder ein.

Regeln:
- is_recipe: false, wenn im Dokument kein Rezept zu erkennen ist. Dann bleiben die anderen Felder leer bzw. 0.
- Alles auf Deutsch (übersetze bei Bedarf). Erfinde nichts, was nicht im Dokument steht.
- name: der Titel des Rezepts.
- servings: Anzahl der Portionen als ganze Zahl, 0 wenn nicht angegeben.
- ingredients: eine Zutat pro Eintrag im Format "Menge Einheit Zutat", z. B. "500 g Spaghetti", "2 Zwiebeln", "1 Prise Salz". Einheiten nur g, kg, ml, l, EL, TL, Prise, Stk, Dose, Bund, Pck, Becher, Zehe, Scheibe, Glas oder ohne Einheit. Brüche als Dezimalzahl mit Punkt (0.5). Bei Mengenbereichen die größere Zahl. Zutaten ohne Menge nur mit Namen. Zwischenüberschriften wie "Für die Soße" weglassen.
- steps: die Zubereitung als nummerierte Schritte, je Schritt eine Zeile; leer, wenn keine angegeben.
- tags: höchstens 3 kurze Stichworte, z. B. "Pasta", "vegetarisch", "schnell".
- link: eine https-Adresse nur, wenn sie im Dokument ausdrücklich als Quelle des Rezepts steht, sonst leer.`;

// Bytes -> Base64 (in Stücken, damit auch größere Dateien funktionieren)
function toBase64(bytes: Uint8Array): string {
  let s = "";
  const chunk = 0x8000;
  for (let i = 0; i < bytes.length; i += chunk) {
    s += String.fromCharCode(...bytes.subarray(i, i + chunk));
  }
  return btoa(s);
}

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: CORS });
  if (req.method !== "POST") return json({ code: "method", error: "Nur POST erlaubt" }, 405);

  const apiKey = Deno.env.get("ANTHROPIC_API_KEY");
  if (!apiKey) return json({ code: "no_key", error: "ANTHROPIC_API_KEY fehlt in den Supabase-Secrets" }, 500);

  // 1. Anmeldung prüfen (nur eingeloggte Familienmitglieder)
  const auth = req.headers.get("Authorization") ?? "";
  const token = auth.replace(/^Bearer\s+/i, "");
  if (!token) return json({ code: "auth", error: "Nicht angemeldet" }, 401);

  const sb = createClient(SB_URL, SB_KEY, {
    global: { headers: { Authorization: auth } },
    auth: { persistSession: false, autoRefreshToken: false },
  });
  const { data: who, error: whoErr } = await sb.auth.getUser(token);
  if (whoErr || !who?.user) return json({ code: "auth", error: "Nicht angemeldet" }, 401);

  // 2. Datei aus dem Speicher holen (mit den Rechten der angemeldeten Person)
  let path = "";
  try {
    path = String((await req.json())?.path ?? "");
  } catch (_) { /* leer */ }
  const m = path.match(/^[A-Za-z0-9_-]+\.(jpg|png|webp|pdf)$/);
  if (!m) return json({ code: "bad_path", error: "Ungültiger Dateiname" }, 400);

  const { data: blob, error: dlErr } = await sb.storage.from(BUCKET).download(path);
  if (dlErr || !blob) return json({ code: "no_file", error: "Datei nicht gefunden" }, 404);
  if (blob.size > 10 * 1024 * 1024) return json({ code: "too_big", error: "Datei zu groß" }, 413);

  const bytes = new Uint8Array(await blob.arrayBuffer());
  const ext = m[1];
  const fileBlock = ext === "pdf"
    ? { type: "document", source: { type: "base64", media_type: "application/pdf", data: toBase64(bytes) } }
    : {
      type: "image",
      source: {
        type: "base64",
        media_type: ext === "png" ? "image/png" : ext === "webp" ? "image/webp" : "image/jpeg",
        data: toBase64(bytes),
      },
    };

  // 3. Claude lesen lassen
  const client = new Anthropic({ apiKey });
  try {
    const res: any = await client.beta.messages.create({
      model: MODEL,
      max_tokens: 8000,
      betas: ["server-side-fallback-2026-07-01"],
      fallbacks: "default",
      output_config: { effort: "low", format: { type: "json_schema", schema: SCHEMA } },
      messages: [{ role: "user", content: [fileBlock, { type: "text", text: PROMPT }] }],
    } as any);

    if (res.stop_reason === "refusal") return json({ code: "refusal", error: "Claude hat die Anfrage abgelehnt" }, 422);
    if (res.stop_reason === "max_tokens") return json({ code: "truncated", error: "Antwort zu lang" }, 422);

    const text = (res.content ?? []).filter((b: any) => b.type === "text").map((b: any) => b.text).join("");
    let r: any;
    try {
      r = JSON.parse(text);
    } catch (_) {
      return json({ code: "bad_answer", error: "Antwort nicht lesbar" }, 502);
    }
    if (!r.is_recipe) return json({ code: "not_recipe", error: "Kein Rezept erkannt" }, 422);

    const list = (v: unknown) => (Array.isArray(v) ? v : []).map((x) => String(x).trim()).filter(Boolean);
    const servings = Math.round(Number(r.servings));
    return json({
      recipe: {
        name: String(r.name ?? "").trim().slice(0, 120),
        servings: servings > 0 && servings <= 50 ? servings : null,
        ingredients: list(r.ingredients).slice(0, 80),
        steps: String(r.steps ?? "").trim().slice(0, 12000),
        tags: list(r.tags).slice(0, 3),
        link: /^https:\/\//i.test(String(r.link ?? "")) ? String(r.link) : null,
      },
    });
  } catch (e: any) {
    const status = Number(e?.status) || 0;
    const msg = String(e?.message ?? e);
    console.error("Anthropic-Fehler", status, msg);
    if (status === 401 || status === 403) return json({ code: "anthropic_auth", error: "API-Schlüssel ungültig" }, 502);
    if (status === 400 && /credit balance/i.test(msg)) return json({ code: "anthropic_credit", error: "Guthaben aufgebraucht" }, 502);
    if (status === 429) return json({ code: "rate", error: "Zu viele Anfragen" }, 429);
    if (status === 529 || status >= 500) return json({ code: "busy", error: "Claude ist gerade überlastet" }, 502);
    return json({ code: "upstream", error: "Auslesen fehlgeschlagen" }, 502);
  }
});
