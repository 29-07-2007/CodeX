// Secret masking. Used before persisting evidence and before anything goes to the AI API.

const QUOTED_ASSIGN =
  /((?:api[_-]?key|apikey|secret|token|passw(?:or)?d|pwd|access[_-]?key|private[_-]?key|client[_-]?secret|auth)[\w-]*\s*[:=]\s*)(["'`])([^"'`\n]{4,})\2/gi;
const PROVIDER_PATTERNS: RegExp[] = [
  /AKIA[0-9A-Z]{16}/g,
  /\bsk_(?:live|test)_[A-Za-z0-9]{8,}/g,
  /\bsk-[A-Za-z0-9_-]{16,}/g,
  /\bgh[pousr]_[A-Za-z0-9]{20,}/g,
  /\bxox[abprs]-[A-Za-z0-9-]{10,}/g,
  /AIza[0-9A-Za-z_-]{30,}/g,
  /eyJ[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{5,}/g,
];
const PRIVATE_KEY = /-----BEGIN [A-Z ]*PRIVATE KEY-----[\s\S]*?(?:-----END [A-Z ]*PRIVATE KEY-----|$)/g;
const URL_CREDS = /([a-z][a-z0-9+.-]*:\/\/[^\s:/@]+:)([^\s@/]+)(@)/gi;

export function maskValue(v: string): string {
  const keep = v.length > 10 ? Math.min(3, Math.floor(v.length / 6)) : 0;
  return v.slice(0, keep) + "************";
}

/** Mask anything that looks like a secret in arbitrary text. */
export function redactText(text: string): string {
  let out = text.replace(PRIVATE_KEY, "-----BEGIN PRIVATE KEY----- [REDACTED]");
  out = out.replace(QUOTED_ASSIGN, (_m, pre, q, val) => `${pre}${q}${maskValue(val)}${q}`);
  for (const re of PROVIDER_PATTERNS) out = out.replace(re, (m) => maskValue(m));
  out = out.replace(URL_CREDS, "$1************$3");
  return out;
}

/** Stronger variant for AI context: replaces values entirely. */
export function redactForAI(text: string): string {
  let out = text.replace(PRIVATE_KEY, "[REDACTED PRIVATE KEY]");
  out = out.replace(QUOTED_ASSIGN, (_m, pre, q) => `${pre}${q}[REDACTED]${q}`);
  for (const re of PROVIDER_PATTERNS) out = out.replace(re, "[REDACTED]");
  out = out.replace(URL_CREDS, "$1[REDACTED]$3");
  return out;
}

export function shannonEntropy(s: string): number {
  if (!s) return 0;
  const freq = new Map<string, number>();
  for (const ch of s) freq.set(ch, (freq.get(ch) ?? 0) + 1);
  let h = 0;
  for (const n of freq.values()) {
    const p = n / s.length;
    h -= p * Math.log2(p);
  }
  return h;
}
