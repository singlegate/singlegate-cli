import type { DatabaseEngine } from "../constants/apiValues";

const LOOPBACK_HOST = "127.0.0.1";

export interface SignInCredentials {
  username: string;
  token: string;
  expiresAt: Date;
}

export interface SignInTarget {
  engine: DatabaseEngine;
  port: number;
  dbName: string;
  credentials: SignInCredentials;
}

/** whether the engine speaks the PostgreSQL protocol (psql), rather than MySQL's */
export const isPostgres = (engine: DatabaseEngine) =>
  engine === "postgres" || engine === "aurora-postgresql";

/** a shell-safe single-quoted argument */
const shellQuote = (value: string) => `'${value.replaceAll("'", `'\\''`)}'`;

/** the client program and arguments that sign in through the listener with the token as password */
export function clientInvocation(target: SignInTarget): {
  command: string;
  args: string[];
  env: Record<string, string>;
} {
  const { engine, port, dbName, credentials } = target;
  if (isPostgres(engine)) {
    return {
      command: "psql",
      args: [
        `host=${LOOPBACK_HOST} port=${port} user=${credentials.username} dbname=${dbName} sslmode=require`,
      ],
      env: { PGPASSWORD: credentials.token },
    };
  }
  // RDS IAM sign-in sends the token as a cleartext password, which the client only allows over TLS
  return {
    command: "mysql",
    args: [
      "-h",
      LOOPBACK_HOST,
      "-P",
      String(port),
      "-u",
      credentials.username,
      "--enable-cleartext-plugin",
      "--ssl-mode=REQUIRED",
      dbName,
    ],
    env: { MYSQL_PWD: credentials.token },
  };
}

/** what the person needs to sign in through the listener from any client */
export function formatSignInInstructions(target: SignInTarget): string[] {
  const { port, dbName, credentials } = target;
  const invocation = clientInvocation(target);
  const envAssignments = Object.entries(invocation.env)
    .map(([name, value]) => `${name}=${shellQuote(value)}`)
    .join(" ");
  const command = [invocation.command, ...invocation.args.map(shellQuote)].join(
    " ",
  );
  return [
    "Sign in with:",
    `  host:     ${LOOPBACK_HOST}`,
    `  port:     ${port}`,
    `  database: ${dbName}`,
    `  user:     ${credentials.username}`,
    `  password: ${credentials.token}`,
    "  TLS:      required",
    `The password works for the whole session, until ${credentials.expiresAt.toLocaleTimeString()}; connections open at that time are closed.`,
    "Or run:",
    `  ${envAssignments} ${command}`,
  ];
}
