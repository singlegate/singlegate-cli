import type { Choice } from "./input";

/** a choice whose data is its own value: what a flag takes and what the command receives are the same text */
export function textChoice(
  value: string,
  label: string = value,
  unavailable?: string,
): Choice<string> {
  return unavailable === undefined
    ? { value, label, data: value }
    : { value, label, data: value, unavailable };
}

/**
 * a choice of a resource picked by name (an input declared `byName`): the name is what the flag or argument takes,
 * `detail` is what the question shows beside it (its type, its size), and `data` what the command receives
 */
export function nameChoice<Data>(
  name: string,
  detail: string,
  data: Data,
): Choice<Data> {
  return { value: name, label: `${name} (${detail})`, data };
}
