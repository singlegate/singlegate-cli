import { CliError, EXIT } from "../errors";
import type { Api } from "../api/client";
import { listAll } from "../api/listAll";

/** the one organization member whose email is exactly this one (ignoring case), among the search's matches */
export function memberByEmail<M extends { user: { email: string } }>(
  members: M[],
  email: string,
): M {
  const wanted = email.toLowerCase();
  const member = members.find(
    (candidate) => candidate.user.email.toLowerCase() === wanted,
  );
  if (!member) {
    throw new CliError(
      `${email} is not a member of the organization. Invite them first; a contributor must be a member.`,
      EXIT.notFound,
    );
  }
  return member;
}

/** the user id of the organization member with this email */
export async function memberUserId(
  api: Api,
  orgSlug: string,
  email: string,
): Promise<string> {
  const members = await listAll(api, "/v1/organizations/{orgSlug}/members", {
    params: { path: { orgSlug }, query: { search: email } },
  });
  return memberByEmail(members, email).userId;
}
