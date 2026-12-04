// Register lifecycle observers before normal inventory reconciliation.
// These modules are intentionally side-effectful: the entrypoint defines their
// listener order without turning the main worker into a monolith.
import "./background-onboarding.js";
import "./background-recovery.js";
import "./background-install-review.js";
import "./background-version-history.js";
import "./background-trial-context.js";
import "./service-worker.js";
import "./background-mcp-bridge.js";

import { registerUsage } from "./usage.js";
registerUsage(chrome);
