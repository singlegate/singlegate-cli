import {
  PLATFORM_CONSOLE_URLS,
  type PlatformEnvironment,
} from "../constants/environments";

/**
 * the sign-in link the API sent, parsed, when it is safe to open: a web page on the environment's own console
 * (`https:`, or `http:` only for `local`), with no user name or password in it. Anything else (another host, another
 * scheme such as `file:`, a bare program name, a Windows command line) is null: the CLI opens nothing and only prints
 * it, with a warning.
 */
export function checkConsoleLink(
  link: string,
  environment: PlatformEnvironment,
): URL | null {
  const console = new URL(PLATFORM_CONSOLE_URLS[environment]);
  let url: URL;
  try {
    url = new URL(link);
  } catch {
    return null;
  }
  const sameOrigin =
    url.protocol === console.protocol && url.host === console.host;
  if (!sameOrigin || url.username || url.password) {
    return null;
  }
  return url;
}
