import { inspect } from "./topology.js";
import { syntheticFederation } from "./fixture.js";

if (process.argv.length !== 3 || process.argv[2] !== "--synthetic") {
  console.error("Usage: node dist/cli.js --synthetic");
  process.exitCode = 1;
} else {
  console.log(inspect(syntheticFederation()));
}
