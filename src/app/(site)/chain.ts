export type ChainEntry = { date: string; description: string; cents: number };

export async function computeChain(entries: readonly ChainEntry[]) {
  const encoder = new TextEncoder();
  const rows: { previousHash: string; hash: string }[] = [];
  let previousHash = "0".repeat(64);

  for (const { date, description, cents } of entries) {
    const input = [previousHash, date, description, cents].join("|");
    const bytes = new Uint8Array(await crypto.subtle.digest("SHA-256", encoder.encode(input)));
    const hash = Array.from(bytes, (byte) => byte.toString(16).padStart(2, "0")).join("");
    rows.push({ previousHash, hash });
    previousHash = hash;
  }

  return rows;
}
