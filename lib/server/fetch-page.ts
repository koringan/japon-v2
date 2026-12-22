import { lookup } from "dns/promises";
import net from "net";
import { HttpError } from "./context";

// Protection SSRF : http(s) uniquement, adresses publiques uniquement, redirections revérifiées.
function isPrivate(ip: string) {
  if (net.isIPv4(ip)) {
    const [a, b] = ip.split(".").map(Number);
    return a === 0 || a === 10 || a === 127 || a >= 224 || (a === 169 && b === 254) || (a === 172 && b >= 16 && b <= 31) ||
      (a === 192 && (b === 168 || b === 0)) || (a === 198 && (b === 18 || b === 19)) || (a === 100 && b >= 64 && b <= 127);
  }
  const v = ip.toLowerCase();
  return v === "::1" || v === "::" || /^(fc|fd|fe[89ab])/.test(v) || v.startsWith("::ffff:");
}

async function assertPublic(u: URL) {
  if (u.protocol !== "http:" && u.protocol !== "https:") throw new HttpError(400, "Seuls les liens http(s) sont acceptés.");
  const addrs = await lookup(u.hostname, { all: true }).catch(() => []);
  if (addrs.length === 0 || addrs.some((a) => isPrivate(a.address))) throw new HttpError(400, "Adresse non autorisée.");
}

async function readCapped(res: Response, max: number) {
  const reader = res.body?.getReader();
  if (!reader) return "";
  const dec = new TextDecoder();
  let out = "";
  while (out.length < max) {
    const { done, value } = await reader.read();
    if (done) break;
    out += dec.decode(value, { stream: true });
  }
  reader.cancel().catch(() => {});
  return out.slice(0, max);
}

export async function fetchPage(raw: string) {
  let u: URL;
  try {
    u = new URL(raw);
  } catch {
    throw new HttpError(400, "Lien invalide.");
  }
  for (let hop = 0; hop < 4; hop++) {
    await assertPublic(u);
    const res = await fetch(u, {
      redirect: "manual",
      signal: AbortSignal.timeout(8000),
      headers: { "User-Agent": "JapanTripPlanner/1.0", Accept: "text/html" },
    }).catch(() => null);
    if (!res) throw new HttpError(400, "La page est inaccessible.");
    const loc = res.headers.get("location");
    if (res.status >= 300 && res.status < 400 && loc) {
      try {
        u = new URL(loc, u);
      } catch {
        throw new HttpError(400, "La page redirige vers une adresse invalide.");
      }
      continue;
    }
    if (!res.ok) throw new HttpError(400, `La page a répondu ${res.status}.`);
    if (!/html|text/.test(res.headers.get("content-type") ?? "")) throw new HttpError(400, "Ce lien ne pointe pas vers une page web.");
    const html = await readCapped(res, 400_000);
    const meta = (re: RegExp) => html.match(re)?.[1]?.trim().slice(0, 500) ?? null;
    return {
      title: meta(/<title[^>]*>([\s\S]*?)<\/title>/i),
      description: meta(/<meta[^>]+(?:name|property)=["'](?:og:)?description["'][^>]+content=["']([^"']*)["']/i),
      text: html.replace(/<(script|style|noscript|svg)[\s\S]*?<\/\1>/gi, " ").replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim().slice(0, 6000),
    };
  }
  throw new HttpError(400, "Trop de redirections.");
}
