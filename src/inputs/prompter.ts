/** one option of a question, as the terminal shows it */
export interface PromptChoice {
  value: string;
  label: string;
  /** why it cannot be chosen; shown greyed out */
  unavailable?: string;
}

/**
 * the questions the CLI can ask a person. The terminal's implementation is output/prompt.ts; tests give their own,
 * so the engine is checked without a terminal
 */
export interface Prompter {
  /** one of the choices, from a list narrowed by typing */
  select(question: string, choices: PromptChoice[]): Promise<string>;
  /** one or more of the choices */
  selectMany(question: string, choices: PromptChoice[]): Promise<string[]>;
  /** a line of text, never empty */
  text(question: string): Promise<string>;
  /** a value typed without echo, never empty */
  secret(question: string): Promise<string>;
  /** yes or no; no when the person only presses Enter */
  confirm(question: string): Promise<boolean>;
}
