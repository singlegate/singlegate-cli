// The CLI's entry when run from source (`tsx src/index.ts`): the one entry that lets SINGLEGATE_ENVIRONMENT name
// another of Singlegate's environments. It is not built into the published package (tsconfig.build.json),
// whose entry is singlegate.ts.
import { runsFromSource } from "./environment/runEnvironment";
import { main } from "./main";

runsFromSource();
void main();
