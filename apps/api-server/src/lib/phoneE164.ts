/** ITU-T E.164: + then country code and subscriber number (max 15 digits total). */
const E164_RE = /^\+[1-9]\d{1,14}$/;

export type PhoneE164Result =
  | { ok: true; value: string | null }
  | { ok: false; error: string };

/** `null` clears stored phone. Only call when `phoneE164` was present on the PATCH body. */
export function normalizePhoneE164ForDb(input: string | null): PhoneE164Result {
  if (input === null) {
    return { ok: true, value: null };
  }
  const trimmed = input.trim().replace(/\s+/g, "");
  if (!trimmed) {
    return { ok: true, value: null };
  }
  if (!E164_RE.test(trimmed)) {
    return {
      ok: false,
      error: "phoneE164 must be in E.164 format (e.g. +15551234567).",
    };
  }
  return { ok: true, value: trimmed };
}

export function normalizePhoneE164Lookup(input: string): string | null {
  const trimmed = input.trim().replace(/\s+/g, "");
  if (!trimmed) return null;
  if (!E164_RE.test(trimmed)) return null;
  return trimmed;
}
