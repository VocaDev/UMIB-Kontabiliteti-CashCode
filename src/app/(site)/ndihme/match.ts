// Its own file, so the search in the browser doesn't load the guides' texts a second time.

/** Lower case, without ë and ç, so "keshi" finds "këshi". */
export const fold = (text: string) => text.toLowerCase().normalize("NFD").replace(/\p{M}/gu, "");

/** An article matches when it has every word of the query. */
export function matches(text: string, query: string) {
  return fold(query).split(/\s+/).filter(Boolean).every((word) => text.includes(word));
}
