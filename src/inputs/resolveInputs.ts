import type { Api } from "../api/client";
import { LISTED_NAMES_LIMIT } from "../constants/inputs";
import { CliError, EXIT } from "../errors";
import { flagText } from "./flagText";
import type { ExtraWord } from "./equivalentCommand";
import type { AnyInput, Choice, ResolvedValues } from "./input";
import type { Prompter } from "./prompter";

/** where an input's value came from: the command line, the linked directory or default, its only option, or a question */
export type InputSource = "given" | "stored" | "only" | "asked";

/** one resolved input, as the printed command needs it: what would be typed for it, and where it came from */
export interface ResolvedInput {
  spec: AnyInput;
  /** what the flag or argument takes: one value, or each value of a repeatable flag */
  text: string | string[];
  source: InputSource;
  /** another flag the printed command needs beside it (see InputSpec.printedWith) */
  extra?: ExtraWord;
}

/** one command run's inputs: what was given, whether a person can be asked, and what is resolved so far */
export interface InputSession {
  api: Api;
  /** the options and arguments of the command line, by commander attribute */
  given: Record<string, unknown>;
  /** the attributes that are arguments, not options */
  positionals: ReadonlySet<string>;
  /** whether questions may be asked: a terminal on both ends and no --no-input */
  interactive: boolean;
  prompter: Prompter;
  /** resolved values by input name; an input is resolved once per run */
  values: Map<string, unknown>;
  /** every resolved input, in the order resolved */
  resolved: ResolvedInput[];
}

/** the specs to resolve with everything they need, each name once, every spec after the ones it needs */
function inDependencyOrder(specs: readonly AnyInput[]): AnyInput[] {
  // a spec the command asked for stands in for a needed spec of the same name (a workload's stamp for a project's)
  const requested = new Map(specs.map((spec) => [spec.name, spec]));
  const ordered: AnyInput[] = [];
  const placed = new Set<string>();
  const visiting = new Set<string>();
  const place = (needed: AnyInput): void => {
    const spec = requested.get(needed.name) ?? needed;
    if (placed.has(spec.name)) return;
    if (visiting.has(spec.name)) {
      throw new Error(`Input ${spec.name} depends on itself.`);
    }
    visiting.add(spec.name);
    for (const dependency of spec.needs as readonly AnyInput[]) {
      place(dependency);
    }
    visiting.delete(spec.name);
    placed.add(spec.name);
    ordered.push(spec);
  };
  for (const spec of specs) place(spec);
  return ordered;
}

/** the command line attribute that gives a spec */
const attributeOf = (spec: AnyInput): string => spec.flag ?? spec.name;

/** how a spec is typed on this command's line */
function flagOf(spec: AnyInput, session: InputSession): string {
  const attribute = attributeOf(spec);
  return flagText(attribute, session.positionals.has(attribute));
}

/** the error for a missing input when nobody can be asked: the question, how to answer it, and the choices */
function missing(
  spec: AnyInput,
  session: InputSession,
  choices?: Choice<unknown>[],
): CliError {
  const attribute = attributeOf(spec);
  const flag = flagOf(spec, session);
  const how = session.positionals.has(attribute)
    ? `Give it as the ${flag} argument`
    : `Pass ${flag}`;
  const listed = choices
    ? ` (${choices.map((choice) => choice.value).join(", ")})`
    : "";
  const otherWays = spec.otherWays ? `, ${spec.otherWays}` : "";
  return new CliError(
    `${spec.question} ${how}${listed}${otherWays}.`,
    EXIT.usage,
  );
}

/** what the command line gives for a spec: a value, a repeatable flag's values, or nothing */
function givenFor(spec: AnyInput, session: InputSession) {
  const given = session.given[attributeOf(spec)];
  if (spec.many) {
    return Array.isArray(given) && given.length > 0
      ? (given as string[])
      : undefined;
  }
  return typeof given === "string" ? given : undefined;
}

/** whether a value given by name is looked up among the spec's choices */
const looksUp = (spec: AnyInput): boolean =>
  spec.lookUp === true || spec.byName === true;

/** the names a not-found error lists: the first few, and how many more there are */
function listedNames(choices: Choice<unknown>[]): string {
  const names = [...new Set(choices.map((choice) => choice.value))];
  const shown = names.slice(0, LISTED_NAMES_LIMIT).join(", ");
  const more = names.length - LISTED_NAMES_LIMIT;
  return more > 0 ? `${shown} and ${more} more` : shown;
}

/** the error when a given name is none of the choices; for a spec picked by name, it says so and lists the names */
function notFound(
  spec: AnyInput,
  choices: Choice<unknown>[],
  named: string,
  values: Record<string, unknown>,
): CliError {
  if (!spec.byName) {
    return new CliError(
      spec.notFound?.(named, values) ?? `There is no ${spec.noun} ${named}.`,
      EXIT.notFound,
    );
  }
  const base =
    spec.notFound?.(named, values) ??
    `There is no ${spec.noun} named "${named}".`;
  const existing =
    choices.length > 0 ? `: ${listedNames(choices)}` : "; there is none yet";
  return new CliError(
    `${base} A ${spec.noun} is picked by its name, in any case, not by its slug${existing}.`,
    EXIT.notFound,
  );
}

/**
 * the choice a given name means, or the spec's not-found error. A spec picked by name matches whatever the case, and
 * refuses a name two choices share rather than take the first
 */
function lookUp(
  spec: AnyInput,
  choices: Choice<unknown>[],
  named: string,
  values: Record<string, unknown>,
  stored = false,
): Choice<unknown> {
  const sameName = (choice: Choice<unknown>) =>
    choice.value.toLowerCase() === named.toLowerCase();
  const sameValue = (choice: Choice<unknown>) => choice.value === named;
  const typed = spec.matches ?? (spec.byName ? sameName : sameValue);
  const matches = stored && spec.matchesStored ? spec.matchesStored : typed;
  const found = choices.filter((choice) => matches(choice, named));
  if (found.length === 0) throw notFound(spec, choices, named, values);
  if (spec.byName && found.length > 1) {
    throw new CliError(
      spec.ambiguous?.(named, found, values) ??
        `More than one ${spec.noun} is named "${named}" (${found.map((choice) => choice.label).join("; ")}), so the name picks none. Rename one first.`,
      EXIT.usage,
    );
  }
  return found[0];
}

/** what resolving one spec gives: its value, and what the printed command needs for it */
type Resolution = Omit<ResolvedInput, "spec"> & { value: unknown };

/** one of a spec's choices as its resolution: its data, its value as typed, and the flag it is printed with */
function chosen(
  spec: AnyInput,
  choice: Choice<unknown>,
  choices: Choice<unknown>[],
  values: Record<string, unknown>,
  source: InputSource,
): Resolution {
  const extra = spec.printedWith?.(choice, choices, values);
  return { value: choice.data, text: choice.value, source, extra };
}

/** resolves one spec whose needs are resolved: given, stored, the only option, or asked; nothing for an optional one left out */
async function resolveOne(
  spec: AnyInput,
  session: InputSession,
): Promise<Resolution | undefined> {
  const values = Object.fromEntries(session.values);
  // the API is read only when a resolver uses it, so an input that needs none needs no sign-in
  const context = {
    get api() {
      return session.api;
    },
    values,
  };
  const given = givenFor(spec, session);
  if (Array.isArray(given)) {
    if (!spec.choices || !looksUp(spec)) {
      return { value: given, text: given, source: "given" };
    }
    const choices = await spec.choices(context);
    const found = given.map((named) => lookUp(spec, choices, named, values));
    return {
      value: found.map((choice) => choice.data),
      text: found.map((choice) => choice.value),
      source: "given",
    };
  }
  const named = given ?? (await spec.stored?.(context));
  if (named !== undefined) {
    const source = given === undefined ? "stored" : "given";
    if (!spec.choices || !looksUp(spec)) {
      return { value: named, text: named, source };
    }
    const choices = await spec.choices(context);
    const found = lookUp(spec, choices, named, values, given === undefined);
    return chosen(spec, found, choices, values, source);
  }
  if (spec.optional) return undefined;

  if (!spec.choices) {
    if (!session.interactive) throw missing(spec, session);
    const answer = spec.secret
      ? await session.prompter.secret(spec.question)
      : await session.prompter.text(spec.question);
    // a repeatable flag with no options to fetch is asked for once
    const value = spec.many ? [answer] : answer;
    return { value, text: value, source: "asked" };
  }

  const choices = await spec.choices(context);
  const usable = choices.filter((choice) => choice.unavailable === undefined);
  if (usable.length === 0) {
    throw new CliError(
      spec.none?.(values) ?? `There is no ${spec.noun} to choose.`,
      EXIT.notFound,
    );
  }
  if (spec.many) {
    if (!session.interactive) throw missing(spec, session, usable);
    const picked = await session.prompter.selectMany(spec.question, choices);
    const found = picked.map((named) => lookUp(spec, usable, named, values));
    return {
      value: found.map((choice) => choice.data),
      text: found.map((choice) => choice.value),
      source: "asked",
    };
  }
  if (usable.length === 1 && spec.takeOnly) {
    return chosen(spec, usable[0], choices, values, "only");
  }
  if (!session.interactive) throw missing(spec, session, usable);
  // the choice itself is answered, so of two with one name the one picked is taken
  const picked = await session.prompter.select(spec.question, choices);
  if (!usable.includes(picked)) {
    throw notFound(spec, usable, picked.value, values);
  }
  return chosen(spec, picked, choices, values, "asked");
}

/**
 * resolves the specs, and everything they need first, in dependency order: each from the command line, then its
 * stored value, then its only option (where the spec allows), then a question. With nobody to ask, a missing input is
 * an error that names it. A spec resolved earlier in the run is not resolved again
 */
export async function resolveInputs<const Specs extends readonly AnyInput[]>(
  session: InputSession,
  specs: Specs,
): Promise<ResolvedValues<Specs>> {
  for (const spec of inDependencyOrder(specs)) {
    if (session.values.has(spec.name)) continue;
    const resolved = await resolveOne(spec, session);
    session.values.set(spec.name, resolved?.value);
    // an optional input left out is typed as nothing, so the printed command has no word for it
    if (resolved) {
      const { text, source, extra } = resolved;
      session.resolved.push({ spec, text, source, extra });
    }
  }
  return Object.fromEntries(session.values) as ResolvedValues<Specs>;
}
