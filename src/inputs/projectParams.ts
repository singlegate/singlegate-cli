/** a project as commands address it: its slug, and the team its routes are under */
export interface ProjectRef {
  slug: string;
  teamSlug: string;
}

/** a project's path parameters */
export interface ProjectTarget {
  orgSlug: string;
  teamSlug: string;
  projectSlug: string;
}

/** the path parameters of a resolved organization and project */
export function projectParams(values: {
  org: string;
  project: ProjectRef;
}): ProjectTarget {
  return {
    orgSlug: values.org,
    teamSlug: values.project.teamSlug,
    projectSlug: values.project.slug,
  };
}
