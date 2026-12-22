#!/usr/bin/env node
// The published CLI's entry, the package's bin (dist/singlegate.js): it talks to production's API only, and refuses
// SINGLEGATE_ENVIRONMENT (environment/runEnvironment.ts). Singlegate's developers run index.ts from source instead.
import { main } from "./main";

void main();
