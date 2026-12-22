import { textChoice } from "./choice";
import type { Choice } from "./input";

/** the resolver of an input whose options are a fixed list the CLI knows (an enum of the API), not fetched */
export function fixedChoices(
  values: readonly string[],
  label: (value: string) => string = (value) => value,
): () => Promise<Choice<string>[]> {
  return () =>
    Promise.resolve(values.map((value) => textChoice(value, label(value))));
}
