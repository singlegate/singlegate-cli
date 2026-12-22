import type { Api } from "../api/client";
import type { Session } from "../auth/session";
import { CommandInputs, type CommandLine } from "./commandInputs";
import type { Prompter } from "./prompter";

/** one question a scripted prompter was asked, with the options it showed */
export interface AskedQuestion {
  kind: keyof Prompter;
  question: string;
  choices?: string[];
}

/** a prompter for tests: answers each question with the next scripted answer and records what was asked */
export function scriptedPrompter(
  answers: readonly (string | string[] | boolean)[] = [],
): { prompter: Prompter; asked: AskedQuestion[] } {
  const asked: AskedQuestion[] = [];
  const remaining = [...answers];
  const answer = <Answer>(question: AskedQuestion): Promise<Answer> => {
    asked.push(question);
    if (remaining.length === 0) {
      return Promise.reject(new Error(`Unscripted: ${question.question}`));
    }
    return Promise.resolve(remaining.shift() as Answer);
  };
  const prompter: Prompter = {
    select: (question, choices) =>
      answer({
        kind: "select",
        question,
        choices: choices.map((choice) => choice.value),
      }),
    selectMany: (question, choices) =>
      answer({
        kind: "selectMany",
        question,
        choices: choices.map((choice) => choice.value),
      }),
    text: (question) => answer({ kind: "text", question }),
    secret: (question) => answer({ kind: "secret", question }),
    confirm: (question) => answer({ kind: "confirm", question }),
  };
  return { prompter, asked };
}

/**
 * a command run's inputs for tests: nobody to ask and nothing typed unless the line says otherwise, and an API that
 * is an error to reach unless one is given
 */
export function scriptedInputs(
  line: Partial<CommandLine> & { api?: Api } = {},
): CommandInputs {
  const { api, ...rest } = line;
  return new CommandInputs({
    opts: {},
    positionals: {},
    typed: [],
    interactive: false,
    prompter: scriptedPrompter().prompter,
    signIn: () => {
      if (!api) throw new Error("The API was reached.");
      return { session: {} as Session, api };
    },
    ...rest,
  });
}
