const plain = (text: string) => text.normalize("NFKC").toLowerCase().replace(/[‘’`]/g, "'").replace(/[“”]/g, '"').replace(/\s+/g, " ").trim();

/** Where the exact words came from, or null if the person never said them. */
export function findQuote(quote: string, said: string[], cv: string | null): "conversation" | "cv" | null {
  const wanted = plain(quote);
  if (wanted.length < 2) return null;
  if (said.some((text) => plain(text).includes(wanted))) return "conversation";
  return cv && plain(cv).includes(wanted) ? "cv" : null;
}
