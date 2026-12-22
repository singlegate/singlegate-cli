/** characters a POSIX shell reads as they are, so a word made only of them needs no quotes */
const PLAIN_WORD = /^[A-Za-z0-9_@%+=:,./-]+$/;

/** one word of a command line, quoted when a shell would otherwise split or expand it */
export function shellQuote(word: string): string {
  if (PLAIN_WORD.test(word)) return word;
  return `'${word.replaceAll("'", `'\\''`)}'`;
}
