import type { Command } from "commander";
import { PLATFORM_API_URLS } from "../../constants/environments";
import {
  clearCredentials,
  hasStoredCredentialsFile,
  readStoredCredentials,
} from "../../config/store";
import { info } from "../../output/print";

/** signs out of the stored sign-in, in the environment it records, whichever this run talks to */
async function logout(): Promise<void> {
  const stored = readStoredCredentials();
  if (!stored) {
    if (hasStoredCredentialsFile()) {
      // an older CLI's sign-in names no environment, so which API issued it is unknown
      clearCredentials();
      info("Removed a sign-in from an older version of the CLI.");
      return;
    }
    info("Not signed in.");
    return;
  }
  // ends the session on the server too, so the token stops working everywhere
  try {
    await fetch(`${PLATFORM_API_URLS[stored.environment]}/v1/auth/sign-out`, {
      method: "POST",
      headers: { authorization: `Bearer ${stored.token}` },
    });
  } catch {
    info("Could not reach the platform API; removing the local sign-in only.");
  }
  clearCredentials();
  info("Signed out.");
}

/** adds `logout` to `auth`, and returns it */
export function register(parent: Command): Command {
  return parent
    .command("logout")
    .description(
      "Sign out and revoke this machine's session, on the platform it was signed in to (production or staging)",
    )
    .action(() => logout());
}
