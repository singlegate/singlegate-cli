/**
 * how to open a checked link in the default browser, per platform, with no shell: macOS `open` and Linux
 * `xdg-open` take the parsed href, which starts with its scheme and so is never read as an option. Windows uses
 * `rundll32 url.dll,FileProtocolHandler`, never `cmd /c start`, whose own parsing reads `&`, `|` and `^` in a link as
 * command syntax.
 */
export function browserCommand(
  platform: NodeJS.Platform,
  url: URL,
): { command: string; args: string[] } {
  if (platform === "darwin") {
    return { command: "open", args: [url.href] };
  }
  if (platform === "win32") {
    return {
      command: "rundll32",
      args: ["url.dll,FileProtocolHandler", url.href],
    };
  }
  return { command: "xdg-open", args: [url.href] };
}
