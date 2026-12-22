import type { CommandInputs } from "./commandInputs";
import {
  NEW_RESOURCE_STAMP,
  ORG,
  PROJECT,
  PROJECT_STAMP,
  WORKLOAD,
} from "./context";
import { projectParams, type ProjectTarget } from "./projectParams";

/** a project × stamp's path parameters: where its databases, stores, volumes and sandboxes live */
export type StampTarget = ProjectTarget & { stampSlug: string };

/** a workload's path parameters: its stamp's, and the slug its name was looked up for */
export type WorkloadTarget = StampTarget & { workloadSlug: string };

/** the organization a command acts on */
export async function orgTarget(inputs: CommandInputs): Promise<string> {
  return (await inputs.resolve(ORG)).org;
}

/** the project a command acts on, and its team */
export async function projectTarget(
  inputs: CommandInputs,
): Promise<ProjectTarget> {
  return projectParams(await inputs.resolve(PROJECT));
}

/** the name of the project a command acts on, for its messages */
export async function projectName(inputs: CommandInputs): Promise<string> {
  return (await inputs.resolve(PROJECT)).project.name;
}

/** the project × stamp a resource command acts on */
export async function stampTarget(inputs: CommandInputs): Promise<StampTarget> {
  const values = await inputs.resolve(PROJECT_STAMP);
  return { ...projectParams(values), stampSlug: values.stamp };
}

/** the project × stamp something new is created in (a database, a store, a disk) */
export async function newResourceStampTarget(
  inputs: CommandInputs,
): Promise<StampTarget> {
  const values = await inputs.resolve(NEW_RESOURCE_STAMP);
  return { ...projectParams(values), stampSlug: values.stamp };
}

/** the workload a command acts on: its stamp, then the workload in it */
export async function workloadTarget(
  inputs: CommandInputs,
): Promise<WorkloadTarget> {
  const values = await inputs.resolve(WORKLOAD);
  return {
    ...projectParams(values),
    stampSlug: values.stamp,
    workloadSlug: values.workload.slug,
  };
}

/** the name of the workload a command acts on, for its messages and the commands it suggests */
export async function workloadName(inputs: CommandInputs): Promise<string> {
  return (await inputs.resolve(WORKLOAD)).workload.name;
}
