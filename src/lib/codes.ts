/** Human-readable pairing codes: no 0/O, 1/I/L, no vowels that spell words. */
const ALPHABET = "23456789CDFGHJKMNPQRTVWXYZ";

export function newCode(length = 6): string {
  const bytes = new Uint8Array(length);
  crypto.getRandomValues(bytes);
  let out = "";
  for (let i = 0; i < length; i += 1) {
    out += ALPHABET[bytes[i] % ALPHABET.length];
  }
  return out;
}

export function normalizeCode(input: string): string {
  return input.trim().toUpperCase().replace(/[^A-Z0-9]/g, "").slice(0, 12);
}

export function isValidCode(input: string): boolean {
  return /^[2-9CDFGHJKMNPQRTVWXYZ]{4,12}$/.test(input);
}
