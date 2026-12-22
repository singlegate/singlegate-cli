/**
 * what a workload created from flags releases under: no canary policy, so each release reaches everyone at once. A
 * policy is structured, so it is given in --file
 */
export const NO_CANARY = { canaryPolicy: null } as const;
