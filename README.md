# Singlegate CLI

Work with your Singlegate projects from the terminal: sign in, deploy, manage environment variables, and reach your
private databases, KV stores and running apps without opening any network access.

The command is `singlegate`.

## Install

Needs Node.js 22 or later.

```bash
npm install -g @singlegate/cli
singlegate --version
```

## Sign in

```bash
singlegate auth login               # opens the browser with a one-time code
singlegate auth login --no-browser  # prints the link instead
singlegate auth whoami
singlegate auth logout              # signs out and revokes this machine's session
```

For scripts, CI and agents, create an API token (`singlegate tokens create`, below) and set it as `SINGLEGATE_TOKEN`
instead of signing in.

## Environments, regions and stamps

Your organization has **environments** (staging, production, or any you add) and **regions** (each one cloud
location). A **stamp** is one environment in one region, such as `production.us-east`: workloads, databases and
volumes live in a stamp. A team uses its organization's stamps granted to it, and Singlegate's.

```bash
singlegate environments                                                            # protection, who deploys, suggested branch
singlegate environments create qa --suggested-branch develop
singlegate environments update production --protected --deploy-access admins
singlegate regions                                                                 # the organization's regions
singlegate regions create us --cloud aws --location us-east                        # us-east itself is Singlegate's
singlegate stamps available --project shop                                         # where a project may place workloads
singlegate stamps outbound-addresses --project shop --stamp production.us-east     # the addresses its workloads call from
singlegate clouds                                                                  # your private clouds
singlegate stamps create --environment qa --region us --private-cloud <name>       # on one of them
singlegate stamps clouds add qa.us --private-cloud <name>                          # more room
singlegate stamps clouds remove qa.us --private-cloud <name>                       # refused while a project is on it
```

In a protected environment nothing deploys automatically: builds are made from git as anywhere else, and a person
releases each one with `singlegate workloads deploy`. `--deploy-access` says who may deploy in an environment:
`developers_and_admins` or `admins`. Without `--protected`, `environments create` makes an unprotected environment
that developers and admins deploy to.

`stamps outbound-addresses` prints the public IPv4 addresses and IPv6 ranges a project's workloads in a stamp call
other services from, to give a partner for its allowlist. Every workload on that cloud shares them: on Singlegate's
cloud, other customers' workloads call from them too. A cloud's addresses are recorded when it is set up; until then
the command says so.

## Create a project

A project uses the organization's environments; each workload is created in one stamp. A project
has no repository of its own: each workload names the repository it is built from, so one project can hold workloads
from several repositories.

```bash
singlegate projects create shop --team <team name>
singlegate projects rename "Shop storefront" --project shop
```

`--project` takes the project's name, in any case. A name is unique in its team: when two teams of the organization
have a project of that name, add `--team <team name>`. An organization is picked by its slug, a short random
identifier such as `q4m8xk2` that `singlegate orgs` lists, since two organizations you belong to may share a name.

A member outside the project's team can contribute with a role in the project, which applies in every environment:

```bash
singlegate projects contributors list --project shop
singlegate projects contributors set ada@example.com --role developer --project shop
singlegate projects contributors remove ada@example.com --project shop
```

## Pick an organization, project and stamp

Most commands act on a workload's running copy in one stamp. Link a directory once, and commands run inside it need
no `--org`, `--project` or `--stamp`:

```bash
singlegate orgs                              # your organizations
singlegate orgs switch <slug>                # the organization commands use by default
singlegate orgs create "Acme Labs"           # your own organization and its first team (--team, default Main), with the environments every organization starts with
singlegate orgs update --no-platform-stamps  # turn Singlegate's stamps off for all its teams (--platform-stamps: on)
singlegate projects                          # the organization's projects
cd ~/code/shop && singlegate projects link --stamp staging.us-east
singlegate projects unlink
```

A link records the project itself, not its name, so it still holds after `projects rename`.

Any command also takes `--org <slug>` and `--project <name>`, and those that act in a stamp take `--stamp <slug>`. A
project in one stamp needs none named.

## Questions instead of flags

In a terminal, a command asks for whatever it needs and was not given: `singlegate workloads logs` alone asks which project,
which stamp and which workload, each from a list you narrow by typing. Names are typed; secrets are typed without
echo. Afterwards it prints the command that does the same with no question, ready for a script:

```
Without questions: singlegate workloads logs web --org q4m8xk2 --project shop --stamp production.us-east
```

Nothing is asked without a terminal (CI, a pipe) or with `--no-input`: a missing value is then an error that names
the flag and the choices.

## Workloads

A workload is a service, worker, scheduled job or frontend in one stamp. It keeps its own settings: its repository,
branch, auto deploy and build triggers, build and runtime settings, size and machine tier. The `web` in staging and the
`web` in production are two workloads that share a name; a change to one never reaches the other.

Commands take a workload by its **name**, which is unique in its stamp and matched in any case: `web`, `Web` and `WEB`
are the same workload. The same goes for projects, databases, KV stores, volumes, teams and private clouds. Each
also has a random slug that never changes (it is in the workload's addresses, and in `info` and `--json` output);
commands do not take it in place of the name. After `workloads update --name`, use the new name.

```bash
singlegate workloads  # list them in the stamp
singlegate workloads info web
singlegate workloads create --stamp staging.us-east --name web --type service \
  --repo <repo id> --git-installation <id> --branch release --trigger 'tag:v*'
singlegate workloads update web --health-check-path /healthz --build-size large
singlegate workloads update web --connect database:orders --connect kv:sessions
singlegate workloads update web --connections none
singlegate workloads update web --branch main --auto-deploy
singlegate workloads update web --stamp production.us-east --replicas 3 --cpu 500 --memory 1024
singlegate workloads delete web --stamp staging.eu
```

- `--type` is `service`, `worker`, `cron` (a scheduled job) or `frontend`.
- What `create` is not given, the CLI fills in with the platform's defaults: 0.1 CPU and 256 MB for one replica on
  economy machines (none for a static frontend), `medium` builds, and the stamp's environment's suggested branch with
  the default auto deploy and triggers.
- `--build-size small|medium|large` says how much memory its builds get, on `create` (default `medium`) and `update`
  (from the next build).
- `--connections all|none|specific` says which of its stamp's databases and KV stores a workload connects to: it
  receives their variables (`DATABASE_*`, `REDIS_*`) and may reach them, and no others. A frontend starts with `none`
  (a static one always has `none`); every other type with `all`, those created later included.
- `--connect database:<name>` and `--connect kv:<name>` (repeatable) name the resources it connects to, by name, and
  mean `specific`; on `update` they replace the whole list. `--connect` is refused with `--connections all` or `none`.
  A change restarts the workload's replicas. `workloads info` shows the mode and what it connects to.
- `workloads update` changes any setting: `--name` (changes nothing that runs), `--health-check-path`,
  `--build-size`, `--replicas` (copies to run), `--cpu` (CPU per replica in thousandths: 500 is 0.5 CPU), `--memory`
  (memory per replica in MB: 1024 is 1 GB), `--machine-tier`, `--connections`, `--connect`, `--branch`,
  `--auto-deploy` and `--trigger`.
- A protected environment refuses auto deploy; a frontend needs a branch.

## Build and deploy

```bash
singlegate workloads build web --follow          # build the head of the workload's branch
singlegate workloads deploy web --follow         # release the newest succeeded build of the workload's branch
singlegate workloads deploy web --build 42       # a specific build of the workload's branch or a tag
singlegate workloads deploy web --skip-canary    # all traffic at once, no canary
singlegate workloads restart web                 # replace its replicas one at a time; they read the current variables
singlegate workloads builds web                  # its builds, and why one was not deployed by itself
singlegate workloads deployments web             # its recent deployments
singlegate workloads expose web internal         # reachable only by the project's other workloads; redeploys what runs
singlegate workloads canary promote web          # send all traffic to the canary
singlegate workloads canary rollback web         # stop the canary; traffic returns to the active release
```

Only a build of the workload's branch, or of a tag, is ever released. A build of another branch, or of a pull
request, is a check. In a protected environment, or with auto deploy off, `singlegate workloads build` only makes the build,
and `singlegate workloads deploy` releases it.

## One-off runs

A one-off run is a command run once in a workload's deployed image, outside the replicas that serve it: a backfill,
a migration by hand, a script. Everything after `--` is the command.

```bash
singlegate workloads run web -- node scripts/backfill-orders.js --since 2026-01-01
singlegate workloads run web --timeout 2h -- 'npm run migrate && npm run seed'  # one quoted word keeps the shell's syntax
singlegate workloads run billing-worker --detach -- python manage.py rebuild_invoices
singlegate workloads run web --stamp production.us-east --reason "backfill order totals" -- node scripts/backfill-orders.js
singlegate workloads runs web                                                   # its runs: command, status, exit code, who, when
singlegate workloads runs info web 0193b7a2-4c1e-7d3a-9f55-2b6c8e0a1d47
singlegate workloads runs logs web 0193b7a2-4c1e-7d3a-9f55-2b6c8e0a1d47 --follow
singlegate workloads runs cancel web 0193b7a2-4c1e-7d3a-9f55-2b6c8e0a1d47
```

`workloads run` prints the command's output as it is written and exits with the command's exit code; a run that
failed without one (it passed its time limit, or could not start) or was canceled exits with `1`. `--detach` returns
as soon as the run is started, with exit code `0`, so `run --detach -- … && next` goes on. Ctrl-C stops following and
leaves the run going, with exit code `130`. Both print the `runs logs` and `runs cancel` commands for it.

`runs info`, `runs logs` and `runs cancel` take the workload's name, then the run's id. A run's id alone is the run,
and its workload is asked for; a workload's name alone asks which of its runs.

- It runs with `/bin/sh -c` in the image of the workload's active release, with the workload's variables,
  connections and size, in a replica of its own that serves no traffic. It mounts none of the workload's volumes. A
  workload with no release yet, and a static frontend, have no image to run in.
- Several words after `--` are quoted so that shell reads the same words; to use pipes, `&&` or redirects, give the
  command as one quoted word.
- `--timeout` takes `90m`, `2h`, `1h30m` or a number of seconds: 1 hour when not given, 6 hours at most. At the limit
  the command is stopped and the run fails.
- A workload runs 2 at a time; one more is refused, not queued.
- A run is never retried: when its machine is replaced the run fails, so write commands that are safe to run twice.
- The command is kept and shown, as typed, to everyone who may view the workload. Keep secrets in the workload's
  variables (`singlegate env set NAME --secret`) and read them from the environment, never in the command; their
  values are masked in the output.
- On production a run needs a reason, kept with the run: `--reason`, or it is asked for.
- Starting and stopping a run need deploy access to the workload; reading its output needs the logs permission.

## Environment variables

Variables are set at a level: the organization, a team, the project, a stamp or a workload; the narrowest wins. Every
change saves a new version. Redeploy or restart for running replicas to pick it up.

```bash
singlegate env list --workload web                                            # what web gets in the stamp, and where each comes from
singlegate env set DATABASE_URL --level workload --workload web --secret      # asks for the value, hidden
singlegate env set LOG_LEVEL=debug --level stamp --stamp staging.us-east      # every workload in the stamp
singlegate env set NEXT_PUBLIC_API=… --level workload --workload web          # not a secret, so builds see it too
singlegate env set NPM_TOKEN --level project --build --secret --from-file ./npm-token  # a secret builds see as well
singlegate env unset OLD_KEY --level workload --workload web
singlegate env reveal DATABASE_URL --level workload --workload web            # needs Update; recorded in the audit log
singlegate env history --level project
singlegate env destroy-version 3 --level workload --workload web
```

A secret's value never goes on the command line, where shell history and the process list keep it: `--secret` takes
names only, and reads the value from `--from-file <path>`, from stdin (`… | singlegate env set NAME --secret`, one
name), or a hidden prompt.

Every workload builds its own image, and its builds see the `--build` variables of every level.

## Logs and shell

```bash
singlegate workloads logs web --follow
singlegate workloads logs web --since 2h --tail 500 --timestamps
singlegate workloads logs web --replicas      # list the workload's replicas
singlegate workloads logs web --replica <id>  # read one replica
singlegate workloads logs web --previous      # before the last restart
singlegate workloads shell web                # a shell in a running replica
singlegate workloads shell web --replica <id>
```

Logs need the logs permission, and a shell the developer or admin role.

## Databases

```bash
singlegate db                           # list them
singlegate db info orders
singlegate db create --name orders --engine postgres --engine-version 18 --size db-xs --db-name orders --username orders_app
singlegate db psql orders --role write  # psql (or mysql), signed in; access closes on exit
singlegate db connect orders            # a local port for any client, with a short-lived password
```

`db create` sends what `--file` and the flags do not give as: no variable prefix (`DATABASE_URL`), 20 GB of storage,
standard machines, 7 days of backups and deletion protection on. A workload receives a database's variables only if
it connects to it (`--connections`, under Workloads).

A database comes in Singlegate's sizes, fixed once it is created: `db-xs` (2 shared CPU, 1 GB), `db-s` (2 shared CPU,
2 GB), `db-m` (2 shared CPU, 4 GB), `db-l` (2 CPU, 8 GB), `db-xl` (4 CPU, 16 GB), `db-2xl` (8 CPU, 32 GB), and with more
memory `db-mem-l` (2 CPU, 16 GB) and `db-mem-xl` (4 CPU, 32 GB).

`--role` is `read`, `write` or `admin`, and is asked for when not given. Sessions are short-lived; `--ttl` asks for
another length, up to the platform's limit. `--reason` is kept in the session record.

## KV stores

Redis-compatible.

```bash
singlegate kv                             # list them
singlegate kv info cache
singlegate kv cli cache                   # valkey-cli or redis-cli, signed in
singlegate kv connect cache --role write  # a local port for any client
```

`--role` is `read` or `write`.

## Storage and domains

```bash
singlegate volumes create --name uploads --size-gib 20
singlegate volumes create --name media --size-gib 50 --type efs  # shared storage
singlegate volumes attach uploads --workload web --mount-path /data
singlegate workloads domains add web --hostname www.example.com --primary
```

`--type` is `ebs`, a disk that attaches to one replica (the default), or `efs`, shared storage. Storage is protected
from deletion unless you pass `--no-deletion-protection`, and keeps daily backups for 7 days unless
`--backup-retention-days` says otherwise. `workloads domains add` prints the hostname's DNS records with the status
of each.

## Workload identity

Tokens your own cloud accounts trust in place of stored keys.

```bash
singlegate workloads identity show --workload web       # the issuer and subject your cloud trusts
singlegate workloads identity add aws --workload web --role-arn arn:aws:iam::123456789012:role/app
singlegate workloads identity setup aws --workload web  # the steps that make your cloud trust it
singlegate workloads identity list --workload web
singlegate workloads identity remove aws --workload web
```

Providers are `aws`, `gcp`, `azure` and `custom`; `singlegate workloads identity add --help` lists each one's flags.

## Frontends

```bash
singlegate workloads frontend revalidate shop --path /pricing --tag products
singlegate workloads frontend revalidate sites --host acme.example.com --path-prefix /blog  # pages kept per hostname
singlegate workloads frontend revalidate sites --host acme.example.com --all-pages
singlegate workloads frontend remove-sites shop acme.example.com
```

A frontend that keeps its pages per hostname (sites served on their own domains) needs each `--host` named; one whose
hosts share a page cache refuses them.

## API tokens

Tokens let agents, scripts and CI act for you, limited to their grants.

```bash
singlegate tokens create --name "deploy bot" --grant "<team>/<project>/<environment>=workload:Deploy"
singlegate tokens create --name "reader" --grant "<team>/<project>/*=all:Read"  # every environment
singlegate tokens list
singlegate tokens revoke "deploy bot"
```

A grant names its team, project and workload by slug: `singlegate projects` lists the first two, and
`singlegate workloads` each workload's.

## Scripting

- `--json` prints machine-readable JSON on stdout; messages go to stderr.
- `--no-input` never asks a question; without a terminal that is already so. A missing value is a usage error
  (exit code 2) naming the flag. Confirmations need `--yes`.
- `workloads create`, `workloads update`, `db create` and `volumes create` take the API's request body with
  `--file body.json` (or `--file -` for stdin), with their flags laid over it. `--print-schema` prints its JSON Schema, read from
  the API.
- Writes are safe to retry: when one fails in a way a rerun could get past (a timeout, a dropped connection, a server
  error), pass the printed key back with `--idempotency-key` to repeat it without doing it twice. A refusal prints no
  key.
- Exit codes: `0` success, `1` failure, `2` usage error, `3` not signed in, `4` permission denied, `5` not found.

`singlegate --help` and `singlegate <command> --help` list every command and flag.

## Development

The CLI is plain TypeScript, compiled file by file into `dist/` with the same folders as `src/`. It needs only the
npm packages in `package.json`.

```bash
yarn install
yarn typecheck
yarn test      # compiles into build-test/ and runs node --test
yarn build     # dist/, whose entry is dist/singlegate.js
```

Run the CLI from source, with no build, against one of Singlegate's environments:

```bash
SINGLEGATE_ENVIRONMENT=staging yarn singlegate <command>
```

The built `dist/singlegate.js`, which is the published `singlegate`, talks to production only.

- **Commands are folders.** `src/commands/<group>/<group>.ts` defines a group, every other file in the folder one of
  its commands, and a subfolder a group inside it. Each file exports `register(parent)`; `src/main.ts` reads the
  folders, so adding a file adds a command. Help lists a group's commands by file name, then its groups by folder
  name. A command folder holds only command files and their tests. A command file holds its command: `register` and
  the action that runs it.
- **Helpers are one file per command group** in `src/helpers/`, named by the group's path:
  `workloads.helpers.ts` for `workloads`, `workloads.canary.helpers.ts` for `workloads canary`, each with its tests
  beside it in `<name>.helpers.test.ts`. What more than one group uses is in `common.helpers.ts`. Tables of data
  (labels, help texts, the identity setup snippets) are in `src/constants/`.
- **What a command needs is an input** declared in `src/inputs/`, resolved the same way everywhere: the command
  line, the linked directory, then a question. A resource whose slug is random and whose name is unique where it is
  picked (a workload in its stamp) is declared `byName`: the name is looked up, in any case, and the API is called
  with its slug.
- **The API's types are generated** from its OpenAPI document into `src/api/schema.gen.ts`, which is checked in:

  ```bash
  yarn generate:api https://api.singlegate.com/v1/openapi.json
  ```

  The argument is required: a URL or a file (`../backend/openapi.json` in the Singlegate monorepo). Routes, request
  and response bodies and enum values all come from that file; the API validates every request, so the CLI does not
  repeat its rules.

- **Environments.** The published CLI talks to production only, and refuses `SINGLEGATE_ENVIRONMENT`. Run from
  source (`yarn singlegate`, which runs `src/index.ts`), it takes `SINGLEGATE_ENVIRONMENT=local|staging|production`,
  for Singlegate's developers, and production without it; each environment has its own API and its own stored
  sign-in.

## Security

See [SECURITY.md](SECURITY.md): report a vulnerability privately to security@singlegate.com.

## License

[Apache-2.0](LICENSE).
