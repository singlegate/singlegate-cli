import type { Api } from "../api/client";
import type { Session } from "../auth/session";
import { CONFIRM_FLAG } from "../constants/inputs";
import { CliError, EXIT } from "../errors";
import { info } from "../output/print";
import { equivalentCommand, type ExtraWord } from "./equivalentCommand";
import type { AnyInput, InputValue, ResolvedValues } from "./input";
import type { Prompter } from "./prompter";
import { resolveInputs, type InputSession } from "./resolveInputs";

/** one command run as it was typed, and whether a person is there to answer questions */
export interface CommandLine {
  /** the command's options with the program's, by commander attribute */
  opts: Record<string, unknown>;
  /** the command's arguments by name: one value, or a list's values; undefined or empty for one left out */
  positionals: Record<string, string | string[] | undefined>;
  /** the words typed after the program's name, without `lateOperands` */
  typed: readonly string[];
  /**
   * arguments that were typed but follow an argument left out (a run's id typed without its workload): the printed
   * command writes them after the arguments the run settled
   */
  lateOperands?: readonly string[];
  /** whether questions may be asked: a terminal on both ends and no --no-input */
  interactive: boolean;
  prompter: Prompter;
  /** the signed-in session and its API client; not signed in is its error */
  signIn: () => { session: Session; api: Api };
}

/**
 * a command run's inputs: every value the command needs comes through here, so it is resolved one way (the command
 * line, the linked directory or default, the only option, then a question) and, after a run that asked anything, the
 * command that needs no question is printed
 */
export class CommandInputs {
  private connection?: { session: Session; api: Api };
  private readonly session: InputSession;
  private readonly extras: ExtraWord[] = [];
  private askedExtra = false;
  private printed = false;
  private unrepeatable?: string;

  constructor(private readonly line: CommandLine) {
    // the API is reached only when a resolver needs it, so a usage error needs no sign-in
    const connect = () => this.api;
    this.session = {
      get api() {
        return connect();
      },
      given: { ...line.opts, ...line.positionals },
      positionals: new Set(Object.keys(line.positionals)),
      interactive: line.interactive,
      prompter: line.prompter,
      values: new Map(),
      resolved: [],
    };
  }

  /** the signed-in session and its API client; not signed in is an error here, on first use */
  get signedIn(): { session: Session; api: Api } {
    this.connection ??= this.line.signIn();
    return this.connection;
  }

  /** the API client of the signed-in session */
  get api(): Api {
    return this.signedIn.api;
  }

  /** resolves the inputs and everything they need; see resolveInputs */
  resolve<const Specs extends readonly AnyInput[]>(
    ...specs: Specs
  ): Promise<ResolvedValues<Specs>> {
    return resolveInputs(this.session, specs);
  }

  /** sets an input's value from somewhere the engine does not read (a --file body), so it is not asked for */
  provide<Spec extends AnyInput>(spec: Spec, value: InputValue<Spec>): void {
    this.session.values.set(spec.name, value);
  }

  /**
   * a confirmation: --yes answers it; otherwise the person is asked, and with nobody to ask it is an error naming
   * --yes
   */
  async confirm(question: string): Promise<boolean> {
    if (this.line.opts.yes === true) return true;
    if (!this.line.interactive) {
      throw new CliError(
        `${question} Pass ${CONFIRM_FLAG} to confirm.`,
        EXIT.usage,
      );
    }
    const confirmed = await this.line.prompter.confirm(question);
    if (confirmed) {
      this.extras.push({ flag: CONFIRM_FLAG });
      this.askedExtra = true;
    }
    return confirmed;
  }

  /**
   * a secret's value, typed without echo. It is not a flag (a secret is never taken on the command line), so
   * `otherWays` says how a script gives it, and `printedAs` is how the printed command stands for it
   */
  async secret(
    question: string,
    otherWays: string,
    printedAs?: ExtraWord,
  ): Promise<string> {
    if (!this.line.interactive) {
      throw new CliError(`${question} ${otherWays}`, EXIT.usage);
    }
    const value = await this.line.prompter.secret(question);
    if (printedAs) this.extras.push(printedAs);
    this.askedExtra = true;
    return value;
  }

  /**
   * says why no one command repeats this run without questions (several secrets typed at the prompt); printed in
   * place of the command
   */
  cannotRepeat(reason: string): void {
    this.unrepeatable = reason;
  }

  /**
   * prints, once, the command that repeats this run with no question, when the run asked any. Called when the
   * command ends; a command that stays open (a session, a followed log) calls it once its inputs are resolved
   */
  printCommand(): void {
    const asked =
      this.askedExtra ||
      this.session.resolved.some((input) => input.source === "asked");
    if (!asked || this.printed) return;
    this.printed = true;
    if (this.unrepeatable) {
      info(this.unrepeatable);
      return;
    }
    info(
      `Without questions: ${equivalentCommand(this.line.typed, this.session.resolved, this.session.positionals, this.extras, this.line.lateOperands)}`,
    );
  }
}
