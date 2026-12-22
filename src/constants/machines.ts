import { MACHINE_TIER_LABELS } from "./labels";
import { MACHINE_TIERS } from "./apiValues";

/** what --machine-tier's help says: each tier with the console's name for it, and what economy means */
export const MACHINE_TIER_FLAG_HELP = `the machines its replicas run on: ${MACHINE_TIERS.map(
  (tier) => `${tier} (${MACHINE_TIER_LABELS[tier]})`,
).join(
  " or ",
)}. Economy is cheaper, with few interruptions; Standard costs more, with little to no interruptions`;
