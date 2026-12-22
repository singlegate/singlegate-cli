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
