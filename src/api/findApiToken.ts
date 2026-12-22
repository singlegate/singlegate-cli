import { CliError, EXIT } from "../errors";

interface NamedToken {
  id: string;
  name: string;
  displayPrefix: string;
}

/**
 * the one token a person named by id, prefix or name. A prefix copied from `tokens list` keeps its "…",
 * which is dropped; several matches are refused rather than guessed.
 */
export function findApiToken<T extends NamedToken>(
  tokens: T[],
  ref: string,
  orgSlug: string,
): T {
  const wanted = ref.trim().replace(/…$/, "");
  const matches = tokens.filter(
    (token) =>
      token.id === wanted ||
      token.displayPrefix === wanted ||
      token.name === wanted,
  );
  if (matches.length === 0) {
    throw new CliError(
      `No token in ${orgSlug} has the id, prefix or name "${wanted}". See \`singlegate tokens list\`.`,
      EXIT.notFound,
    );
  }
  if (matches.length > 1) {
    throw new CliError(
      `Several tokens match "${wanted}" by id, prefix or name: ${matches.map((token) => token.id).join(", ")}. Pass one of these ids.`,
      EXIT.usage,
    );
  }
  return matches[0];
}
