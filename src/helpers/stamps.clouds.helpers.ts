import type { WriteOptions } from "./common.helpers";

/** what `stamps clouds add` and `remove` take */
export type AddStampCloudOptions = WriteOptions & { privateCloud?: string };
