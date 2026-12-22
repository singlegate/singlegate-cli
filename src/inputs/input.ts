import type { Api } from "../api/client";
import type { ExtraWord } from "./equivalentCommand";

/** one option an input can take, as its resolver fetched it */
export interface Choice<Data = string> {
  /** what the flag or argument takes to name it, e.g. a slug */
  value: string;
  /** how the question shows it */
  label: string;
  /** what the command receives when it is chosen */
  data: Data;
  /** why it cannot be chosen now; shown, never selectable */
  unavailable?: string;
}

/**
 * an input spec of any name, value and needs. `any` is confined to this alias: the engine walks specs of different
 * value types in one list, and each spec's own declaration (defineInput) is fully typed
 */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export type AnyInput = InputSpec<string, any, any, boolean>;

/** the value a spec resolves to: what its choice carries, or a list of them for a repeatable flag */
export type InputValue<Spec> =
  Spec extends InputSpec<string, infer Data, infer _Needs, infer Many>
    ? Many extends true
      ? Data[]
      : Data
    : never;

/** the resolved values of several specs, by their names */
export type InputValues<Specs extends readonly AnyInput[]> = {
  [Spec in Specs[number] as Spec["name"]]: InputValue<Spec>;
};

/** a spec and, through its needs, every spec resolved before it */
type WithNeeds<Spec> = 0 extends 1 & Spec
  ? never
  : Spec extends InputSpec<string, infer _Data, infer Needs, infer _Many>
    ? Needs extends readonly AnyInput[]
      ? Spec | WithNeeds<Needs[number]>
      : Spec
    : never;

/** what resolving several specs returns: their values and those of everything they need, by name */
export type ResolvedValues<Specs extends readonly AnyInput[]> = {
  [Spec in WithNeeds<Specs[number]> as Spec["name"]]: InputValue<Spec>;
};

/** what a resolver receives: the API and the inputs it depends on, already resolved */
export interface ResolverContext<Needs extends readonly AnyInput[]> {
  api: Api;
  values: InputValues<Needs>;
}

/**
 * one input of a command, declared once: how it is given on the command line, what it depends on, where else its
 * value comes from, how its options are fetched, and how it is asked for. The engine (resolveInputs) resolves it the
 * same way in every command: the flag or argument, then `stored` (the linked directory, then the default), then the
 * only option when `takeOnly`, then a question, or an error naming it when there is nobody to ask
 */
export interface InputSpec<
  Name extends string,
  Data,
  Needs extends readonly AnyInput[],
  Many extends boolean,
> {
  /** the key of its resolved value */
  name: Name;
  /** the option or argument that gives it, as commander names it (camelCase); the name when left out */
  flag?: string;
  /** what it is, for messages: "organization", "stamp" */
  noun: string;
  /** the question asked when it is missing */
  question: string;
  /** the inputs resolved before it; its resolver receives their values */
  needs: Needs;
  /** takes several values (a repeatable flag); asked with a multiple choice */
  many?: Many;
  /** a secret: asked without echo, and never printed */
  secret?: boolean;
  /**
   * take the only option without asking. For context a command works in (organization, stamp, environment); never
   * for the thing a command acts on, which is always named or chosen
   */
  takeOnly?: boolean;
  /**
   * a value given by name is looked up among the choices and its data returned. Left out, the name is the value and
   * nothing is fetched (the API answers for a wrong one), so the spec's data must be the name: a string
   */
  lookUp?: boolean;
  /**
   * it is one of a set of resources picked by name, not by slug: its choices' values are their names. A given name
   * is always looked up, matched whatever its case, and the run goes on with the name as it is stored. For resources
   * whose slug is random and whose name is unique among the choices; an unknown name is an error listing the names
   */
  byName?: boolean;
  /**
   * left out when the command line does not give it: it resolves to undefined, with no question and no error, and
   * its data type says so. For a flag that only narrows another input (--team, for a project name two teams share)
   */
  optional?: boolean;
  /** how to give it without a question, after the flag, e.g. "or run `singlegate projects link`" */
  otherWays?: string;
  /**
   * its value when the command line does not give it and no question is needed: the linked directory's, then the
   * stored default, then the one it can only be (a project's only stamp)
   */
  stored?: (
    context: ResolverContext<Needs>,
  ) => string | undefined | Promise<string | undefined>;
  /** fetches its options; left out, it is free text */
  choices?: (context: ResolverContext<Needs>) => Promise<Choice<Data>[]>;
  /** whether a choice is the one a given name means; left out, its value (whatever its case when `byName`) */
  matches?: (choice: Choice<Data>, named: string) => boolean;
  /**
   * whether a choice is the one a stored value means, when what is stored is not what a person types (a linked
   * directory stores a project's slug, a person gives its name); `matches` when left out
   */
  matchesStored?: (choice: Choice<Data>, stored: string) => boolean;
  /** the error when a given name is that of several choices of a `byName` spec, and how to tell them apart */
  ambiguous?: (
    named: string,
    found: Choice<Data>[],
    values: InputValues<Needs>,
  ) => string;
  /**
   * another flag the printed command needs for the chosen one to be found again by what is printed for it, however
   * it was chosen (a question, the linked directory): --team, for a project whose name another team's project has
   */
  printedWith?: (
    chosen: Choice<Data>,
    choices: Choice<Data>[],
    values: InputValues<Needs>,
  ) => ExtraWord | undefined;
  /** the error when there is nothing to choose from */
  none?: (values: InputValues<Needs>) => string;
  /** the error when a given name is not among the choices */
  notFound?: (named: string, values: InputValues<Needs>) => string;
}

/** declares an input, inferring its name, the data it resolves to, and its needs */
export function defineInput<
  const Name extends string,
  Data = string,
  const Needs extends readonly AnyInput[] = readonly [],
  const Many extends boolean = false,
>(
  spec: InputSpec<Name, Data, Needs, Many>,
): InputSpec<Name, Data, Needs, Many> {
  return spec;
}
