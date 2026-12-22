// The names of the variables a database or a key-value store gives the workloads of its stamp, for the CLI's
// messages. The API sets the variables; these only word them.

/** what every variable a database injects starts with, after its prefix if it has one */
const DATABASE_VARIABLE_STEM = "DATABASE";

/** what every variable a key-value store injects starts with, after its prefix if it has one */
const KV_STORE_VARIABLE_STEM = "REDIS";

/** a variable's name under a resource's prefix: OVEN_DATABASE_URL, or DATABASE_URL with no prefix */
function prefixedVariableName(envPrefix: string, name: string): string {
  return envPrefix === "" ? name : `${envPrefix}_${name}`;
}

/** the variable that holds a database's connection URL under its prefix */
export function databaseUrlVariable(envPrefix: string): string {
  return prefixedVariableName(envPrefix, `${DATABASE_VARIABLE_STEM}_URL`);
}

/** a database's variables as one pattern, for messages: OVEN_DATABASE_*, or DATABASE_* with no prefix */
export function describeDatabaseVariables(envPrefix: string): string {
  return `${prefixedVariableName(envPrefix, DATABASE_VARIABLE_STEM)}_*`;
}

/** the variable that holds a key-value store's connection URL under its prefix */
export function kvStoreUrlVariable(envPrefix: string): string {
  return prefixedVariableName(envPrefix, `${KV_STORE_VARIABLE_STEM}_URL`);
}

/** a store's variables as one pattern, for messages: OVEN_REDIS_*, or REDIS_* with no prefix */
export function describeKvStoreVariables(envPrefix: string): string {
  return `${prefixedVariableName(envPrefix, KV_STORE_VARIABLE_STEM)}_*`;
}
