import { formatScenarioEvent, runSimulation } from "@fieldtrip/testkit";

const seed = Number.parseInt(process.argv[2] ?? "42", 10);
if (!Number.isInteger(seed)) {
  throw new Error("Usage: pnpm simulate [integer-seed]");
}

const simulation = runSimulation(seed);

console.log(`Last Night Train — seed ${seed}`);
console.log(`Commands: ${simulation.finalState.revision}`);
console.log("\nEvent replay:");
for (const wrapped of simulation.eventLog) {
  if (wrapped.type === "scenario_event") {
    console.log(`  ${formatScenarioEvent(wrapped.event)}`);
  }
}
console.log("\nStructured result:");
console.log(JSON.stringify(simulation.result, null, 2));
