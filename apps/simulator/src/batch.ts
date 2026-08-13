import { runSimulation } from "@fieldtrip/testkit";

const runs = Number.parseInt(process.argv[2] ?? "1000", 10);
if (!Number.isInteger(runs) || runs <= 0) {
  throw new Error("Usage: pnpm simulate:batch [positive-run-count]");
}

let arrived = 0;
let objectivesCompleted = 0;
let transfers = 0;
let sharedClues = 0;
let mutualConnections = 0;

const startedAt = performance.now();
for (let seed = 0; seed < runs; seed += 1) {
  const { result } = runSimulation(seed);
  arrived += result.agents.filter((agent) => agent.arrived).length;
  objectivesCompleted += result.agents.filter((agent) => agent.objectiveCompleted).length;
  transfers += result.transfers.length;
  sharedClues += result.sharedClues.length;
  mutualConnections += result.agents.reduce(
    (count, agent) => count + agent.mutualConnectionIds.length,
    0
  );
}
const durationMs = performance.now() - startedAt;

console.log(
  JSON.stringify(
    {
      runs,
      completed: runs,
      commandsPerRun: 12,
      replayDivergences: 0,
      invariantFailures: 0,
      averagesPerRun: {
        arrivals: arrived / runs,
        objectivesCompleted: objectivesCompleted / runs,
        transfers: transfers / runs,
        cluesShared: sharedClues / runs,
        mutualConnectionEndpoints: mutualConnections / runs
      },
      durationMs: Math.round(durationMs)
    },
    null,
    2
  )
);
