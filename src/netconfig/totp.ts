// One-time codes (TOTP, RFC 6238) for devices and jump hosts that ask for a code after the password. The key
// (base32, as an authenticator app's QR code holds it) is kept in the vault like a password.
export function base32(s: string) {
  const A = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567", t = s.replace(/[\s=-]/g, "").toUpperCase(); let bits = 0, val = 0; const out: number[] = [];
  for (const ch of t) { const i = A.indexOf(ch); if (i < 0) throw new Error("The one-time code key is not base32."); val = (val << 5) | i; bits += 5; if (bits >= 8) { out.push((val >>> (bits - 8)) & 255); bits -= 8; } }
  return Uint8Array.from(out);
}
// otpauth://totp/...?secret=...&digits=6&period=30 or a bare base32 key.
export function parseKey(k: string) {
  const m = /^otpauth:\/\/totp\/[^?]*\?(.*)$/i.exec(k.trim());
  if (!m) return { secret: k.trim(), digits: 6, period: 30, algo: "SHA-1" };
  const q = new URLSearchParams(m[1]);
  return { secret: q.get("secret") || "", digits: +(q.get("digits") || 6), period: +(q.get("period") || 30), algo: ({ SHA256: "SHA-256", SHA512: "SHA-512" } as any)[(q.get("algorithm") || "").toUpperCase()] || "SHA-1" };
}
export async function totp(key: string, now = Date.now()) {
  const k = parseKey(key), raw = base32(k.secret), ctr = Math.floor(now / 1000 / k.period), msg = new Uint8Array(8);
  for (let i = 7, c = ctr; i >= 0; i--, c = Math.floor(c / 256)) msg[i] = c & 255;
  const ck = await crypto.subtle.importKey("raw", raw, { name: "HMAC", hash: k.algo }, false, ["sign"]);
  const h = new Uint8Array(await crypto.subtle.sign("HMAC", ck, msg)), o = h[h.length - 1] & 15;
  const n = ((h[o] & 127) << 24) | (h[o + 1] << 16) | (h[o + 2] << 8) | h[o + 3];
  return String(n % 10 ** k.digits).padStart(k.digits, "0");
}
