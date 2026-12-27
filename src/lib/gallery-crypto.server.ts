// Server-only cryptography helpers for the private client gallery.
// Never import this from client code.

const enc = new TextEncoder();

function toHex(buffer: ArrayBuffer): string {
  return Array.from(new Uint8Array(buffer))
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");
}

function toBase64Url(bytes: Uint8Array): string {
  let binary = "";
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

/** 32 bytes of CSPRNG entropy, base64url encoded (~43 chars). */
export function generateClientToken(): string {
  const bytes = new Uint8Array(32);
  crypto.getRandomValues(bytes);
  return toBase64Url(bytes);
}

/** Generates a human-shareable access code with 10 characters of CSPRNG entropy. */
export function generateAlbumAccessCode(): string {
  const alphabet = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
  const bytes = new Uint8Array(10);
  crypto.getRandomValues(bytes);
  return Array.from(bytes, (byte) => alphabet[byte % alphabet.length]).join("");
}

/** Deterministic lookup hash for a client access token. */
export async function hashClientToken(token: string): Promise<string> {
  return toHex(await crypto.subtle.digest("SHA-256", enc.encode(token)));
}

/** Constant-time-ish string comparison. */
export function safeEqual(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

const PBKDF2_ITERATIONS = 100_000;

async function pbkdf2(password: string, salt: Uint8Array): Promise<string> {
  const key = await crypto.subtle.importKey("raw", enc.encode(password), "PBKDF2", false, [
    "deriveBits",
  ]);
  const bits = await crypto.subtle.deriveBits(
    { name: "PBKDF2", salt: salt as BufferSource, iterations: PBKDF2_ITERATIONS, hash: "SHA-256" },
    key,
    256,
  );
  return toHex(bits);
}

/** Album password hash: pbkdf2$iterations$saltHex$hashHex */
export async function hashPassword(password: string): Promise<string> {
  const salt = new Uint8Array(16);
  crypto.getRandomValues(salt);
  const hash = await pbkdf2(password, salt);
  return `pbkdf2$${PBKDF2_ITERATIONS}$${toHex(salt.buffer)}$${hash}`;
}

export async function verifyPassword(password: string, stored: string): Promise<boolean> {
  const [scheme, , saltHex, hashHex] = stored.split("$");
  if (scheme !== "pbkdf2" || !saltHex || !hashHex) return false;
  const salt = new Uint8Array((saltHex.match(/.{2}/g) ?? []).map((h) => parseInt(h, 16)));
  const candidate = await pbkdf2(password, salt);
  return safeEqual(candidate, hashHex);
}

function grantSecret(): string {
  const secret = process.env["GALLERY_GRANT_SECRET"];
  if (!secret) throw new Error("Missing GALLERY_GRANT_SECRET");
  return secret;
}

async function sign(payload: string): Promise<string> {
  const key = await crypto.subtle.importKey(
    "raw",
    enc.encode(grantSecret()),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"],
  );
  return toHex(await crypto.subtle.sign("HMAC", key, enc.encode(payload)));
}

const GRANT_TTL_MS = 1000 * 60 * 60 * 2;

/** Short-lived, album-scoped proof that the album password was verified server-side. */
export async function issueAlbumGrant(albumId: string, tokenHash: string): Promise<string> {
  const expires = Date.now() + GRANT_TTL_MS;
  const payload = `${albumId}.${tokenHash}.${expires}`;
  return `${expires}.${await sign(payload)}`;
}

export async function verifyAlbumGrant(
  grant: string | undefined | null,
  albumId: string,
  tokenHash: string,
): Promise<boolean> {
  if (!grant) return false;
  const [expiresRaw, signature] = grant.split(".");
  const expires = Number(expiresRaw);
  if (!expiresRaw || !signature || !Number.isFinite(expires) || expires < Date.now()) return false;
  const expected = await sign(`${albumId}.${tokenHash}.${expires}`);
  return safeEqual(signature, expected);
}
