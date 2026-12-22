import type { Command } from "commander";
import { formatUserCode } from "../../auth/formatUserCode";
import { PLATFORM_CONSOLE_URLS } from "../../constants/environments";
import { checkConsoleLink } from "../../auth/consoleLink";
import { createApi, expectStatus } from "../../api/client";
import {
  openInBrowser,
  requestDeviceCode,
  waitForApproval,
} from "../../auth/deviceLogin";
import { currentApiUrl } from "../../auth/session";
import { runEnvironment } from "../../environment/runEnvironment";
import { storeCredentials } from "../../config/store";
import { info, warn } from "../../output/print";

/** signs in to this run's environment, replacing any stored sign-in (of this environment or another) */
async function login(opts: { browser: boolean }): Promise<void> {
  const environment = runEnvironment();
  const apiUrl = currentApiUrl();

  const code = await requestDeviceCode(apiUrl);
  info(
    `Open ${code.verificationUri} and enter the code ${formatUserCode(code.userCode)}`,
  );
  if (opts.browser) {
    const link = checkConsoleLink(code.verificationUriComplete, environment);
    if (link) {
      openInBrowser(link);
    } else {
      warn(
        `Not opening ${code.verificationUriComplete}: it is not the ${environment} platform console (${PLATFORM_CONSOLE_URLS[environment]}). Do not sign in there.`,
      );
    }
  }
  info("Waiting for you to approve in the browser…");

  const token = await waitForApproval(apiUrl, code);
  const me = expectStatus(
    await createApi({ apiUrl, token }).GET("/v1/me"),
    200,
  );
  storeCredentials({ environment, token });
  info(`Signed in to the ${environment} platform as ${me.email}.`);
}

/** adds `login` to `auth`, and returns it */
export function register(parent: Command): Command {
  return parent
    .command("login")
    .description(
      "Sign in to Singlegate through the browser with a one-time code",
    )
    .option("--no-browser", "print the link instead of opening a browser")
    .action((opts: { browser: boolean }) => login({ browser: opts.browser }));
}
