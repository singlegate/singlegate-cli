import {
  CLI_COMMAND_NAME,
  END_OF_OPTIONS,
  SECRET_PLACEHOLDER,
} from "../constants/inputs";
import { flagText } from "./flagText";
import type { ResolvedInput } from "./resolveInputs";
import { shellQuote } from "./shellQuote";

/** something the run settled that is not a declared input: a confirmation (--yes), or a secret's source */
export interface ExtraWord {
  /** the flag, e.g. --yes */
  flag: string;
  /** its value as printed, when it takes one; a placeholder for a secret, never its value */
  value?: string;
}

/** extra words as typed: each flag, with its value when it takes one */
const extraWords = (extras: readonly ExtraWord[]): string[] =>
  extras.flatMap((extra) =>
    extra.value === undefined ? [extra.flag] : [extra.flag, extra.value],
  );

/**
 * what is typed for one resolved input: its value for an argument, its flag and value for an option, and the flag
 * it is printed with, which is an option whichever the input is
 */
function wordsFor(
  input: ResolvedInput,
  positionals: ReadonlySet<string>,
): { positional: boolean; words: string[]; extra: string[] } {
  const attribute = input.spec.flag ?? input.spec.name;
  const positional = positionals.has(attribute);
  const values = Array.isArray(input.text) ? input.text : [input.text];
  const printed = values.map((value) =>
    input.spec.secret ? SECRET_PLACEHOLDER : shellQuote(value),
  );
  const extra = extraWords(input.extra ? [input.extra] : []);
  if (positional) return { positional, words: printed, extra };
  const flag = flagText(attribute, false);
  return {
    positional,
    words: printed.flatMap((value) => [flag, value]),
    extra,
  };
}

/**
 * the command that does what an interactive run did, with no question: what the person typed, then every input the
 * run resolved for them (answers, the linked directory's and default values, only options), arguments before
 * options. A secret's value is never printed: a placeholder stands for it. What was typed after `--` (the command of
 * `workloads run`) stays last, since every word after it is taken as it is. `lateOperands` are arguments that were
 * typed but belong after the ones the run settled (a run's id typed without its workload, which comes first): they
 * are left out of `typed` and printed after the settled arguments
 */
export function equivalentCommand(
  typed: readonly string[],
  resolved: readonly ResolvedInput[],
  positionals: ReadonlySet<string>,
  extras: readonly ExtraWord[] = [],
  lateOperands: readonly string[] = [],
): string {
  const settled = resolved
    .filter((input) => input.source !== "given")
    .map((input) => wordsFor(input, positionals));
  const end = typed.indexOf(END_OF_OPTIONS);
  const beforeEnd = end === -1 ? typed : typed.slice(0, end);
  const fromEnd = end === -1 ? [] : typed.slice(end);
  return [
    CLI_COMMAND_NAME,
    ...beforeEnd.map(shellQuote),
    ...settled.filter((input) => input.positional).flatMap((i) => i.words),
    ...lateOperands.map(shellQuote),
    ...settled.flatMap((input) =>
      input.positional ? input.extra : [...input.words, ...input.extra],
    ),
    ...extraWords(extras),
    ...fromEnd.map(shellQuote),
  ].join(" ");
}
