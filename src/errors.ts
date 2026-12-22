/** exit codes the CLI documents for scripts */
export const EXIT = {
  failure: 1,
  usage: 2,
  notSignedIn: 3,
  forbidden: 4,
  notFound: 5,
} as const;

/**
 * an error the CLI reports as a single message line with a specific exit code. `retryable` marks an API answer that
 * the same request could get past (a server error, a write still in flight), unlike a refusal
 */
export class CliError extends Error {
  readonly retryable: boolean;

  constructor(
    message: string,
    readonly exitCode: number = EXIT.failure,
    options: { retryable?: boolean } = {},
  ) {
    super(message);
    this.name = "CliError";
    this.retryable = options.retryable ?? false;
  }
}
