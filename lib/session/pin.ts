/**
 * What a typed PIN is compared with. The server computes the same value in
 * src/staff/pin.ts, which also explains what a PIN may be used for.
 */
export async function derivePinHash(pin: string, restaurantId: string) {
  const encoder = new TextEncoder();
  const key = await crypto.subtle.importKey(
    "raw",
    encoder.encode(pin),
    "PBKDF2",
    false,
    ["deriveBits"],
  );
  const bits = await crypto.subtle.deriveBits(
    {
      name: "PBKDF2",
      hash: "SHA-256",
      salt: encoder.encode(`halalbite-pin:${restaurantId}`),
      iterations: 600_000,
    },
    key,
    256,
  );
  return Array.from(new Uint8Array(bits), (byte) =>
    byte.toString(16).padStart(2, "0"),
  ).join("");
}
