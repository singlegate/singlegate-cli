/** the length of a device sign-in code; a code this long reads in two halves */
const USER_CODE_LENGTH = 8;

/**
 * a device sign-in code as people read it, in the terminal and the console alike: "WDJBMJHT" or "wdjb-mjht" shows as
 * "WDJB-MJHT". Display only: the API accepts the code with or without the hyphen, so it is sent as it came
 */
export function formatUserCode(userCode: string): string {
  const code = userCode.replace(/[^0-9a-z]/gi, "").toUpperCase();
  if (code.length !== USER_CODE_LENGTH) return userCode;
  return `${code.slice(0, USER_CODE_LENGTH / 2)}-${code.slice(USER_CODE_LENGTH / 2)}`;
}
