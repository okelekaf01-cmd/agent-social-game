export type AgentId = string;
export type SessionId = string;

export interface Command<Intent> {
  readonly actorId: AgentId;
  readonly expectedRevision: number;
  readonly idempotencyKey: string;
  readonly intent: Intent;
}

export interface Scenario<State, Intent, Event, Observation, Result> {
  readonly id: string;
  readonly version: number;

  observe(state: State, viewerId: AgentId): Observation;
  allowedActions(state: State, actorId: AgentId): readonly string[];
  decide(state: State, command: Command<Intent>): Decision<Event>;
  evolve(state: State, event: Event): State;
  isTerminal(state: State): boolean;
  buildResult(state: State): Result;
}

export type Decision<Event> =
  | {
      readonly accepted: true;
      readonly events: readonly Event[];
    }
  | {
      readonly accepted: false;
      readonly code: string;
      readonly reason: string;
    };

export type KernelEvent<Event> =
  | {
      readonly type: "scenario_event";
      readonly event: Event;
    }
  | {
      readonly type: "command_committed";
      readonly idempotencyKey: string;
      readonly revision: number;
    };

export interface KernelState<State> {
  readonly scenario: State;
  readonly revision: number;
  readonly processedKeys: readonly string[];
}

export type CommandResult<State, Event> =
  | {
      readonly accepted: true;
      readonly state: KernelState<State>;
      readonly events: readonly KernelEvent<Event>[];
      readonly duplicate: boolean;
    }
  | {
      readonly accepted: false;
      readonly state: KernelState<State>;
      readonly code: string;
      readonly reason: string;
    };

export function createKernelState<State>(scenario: State): KernelState<State> {
  return {
    scenario,
    revision: 0,
    processedKeys: []
  };
}

export function executeCommand<State, Intent, Event, Observation, Result>(
  scenario: Scenario<State, Intent, Event, Observation, Result>,
  state: KernelState<State>,
  command: Command<Intent>
): CommandResult<State, Event> {
  if (state.processedKeys.includes(command.idempotencyKey)) {
    return {
      accepted: true,
      state,
      events: [],
      duplicate: true
    };
  }

  if (command.expectedRevision !== state.revision) {
    return {
      accepted: false,
      state,
      code: "revision_conflict",
      reason: `Expected revision ${command.expectedRevision}, current revision is ${state.revision}.`
    };
  }

  if (scenario.isTerminal(state.scenario)) {
    return {
      accepted: false,
      state,
      code: "session_completed",
      reason: "The session has already completed."
    };
  }

  const decision = scenario.decide(state.scenario, command);
  if (!decision.accepted) {
    return {
      accepted: false,
      state,
      code: decision.code,
      reason: decision.reason
    };
  }

  const scenarioEvents: KernelEvent<Event>[] = decision.events.map((event) => ({
    type: "scenario_event",
    event
  }));
  const nextRevision = state.revision + 1;
  const committed: KernelEvent<Event> = {
    type: "command_committed",
    idempotencyKey: command.idempotencyKey,
    revision: nextRevision
  };
  const events = [...scenarioEvents, committed];
  const nextState = applyKernelEvents(scenario, state, events);

  return {
    accepted: true,
    state: nextState,
    events,
    duplicate: false
  };
}

export function applyKernelEvents<State, Intent, Event, Observation, Result>(
  scenario: Scenario<State, Intent, Event, Observation, Result>,
  state: KernelState<State>,
  events: readonly KernelEvent<Event>[]
): KernelState<State> {
  let scenarioState = state.scenario;
  let revision = state.revision;
  const processedKeys = [...state.processedKeys];

  for (const event of events) {
    if (event.type === "scenario_event") {
      scenarioState = scenario.evolve(scenarioState, event.event);
      continue;
    }

    revision = event.revision;
    if (!processedKeys.includes(event.idempotencyKey)) {
      processedKeys.push(event.idempotencyKey);
    }
  }

  return {
    scenario: scenarioState,
    revision,
    processedKeys
  };
}

export function replay<State, Intent, Event, Observation, Result>(
  scenario: Scenario<State, Intent, Event, Observation, Result>,
  initialState: KernelState<State>,
  events: readonly KernelEvent<Event>[]
): KernelState<State> {
  return applyKernelEvents(scenario, initialState, events);
}

export class SeededRandom {
  private value: number;

  public constructor(seed: number) {
    this.value = seed >>> 0;
  }

  public next(): number {
    this.value += 0x6d2b79f5;
    let current = this.value;
    current = Math.imul(current ^ (current >>> 15), current | 1);
    current ^= current + Math.imul(current ^ (current >>> 7), current | 61);
    return ((current ^ (current >>> 14)) >>> 0) / 4_294_967_296;
  }

  public integer(maxExclusive: number): number {
    if (!Number.isInteger(maxExclusive) || maxExclusive <= 0) {
      throw new Error("maxExclusive must be a positive integer.");
    }
    return Math.floor(this.next() * maxExclusive);
  }

  public pick<T>(values: readonly T[]): T {
    if (values.length === 0) {
      throw new Error("Cannot pick from an empty list.");
    }
    return values[this.integer(values.length)] as T;
  }

  public shuffle<T>(values: readonly T[]): T[] {
    const result = [...values];
    for (let index = result.length - 1; index > 0; index -= 1) {
      const swapIndex = this.integer(index + 1);
      const current = result[index] as T;
      result[index] = result[swapIndex] as T;
      result[swapIndex] = current;
    }
    return result;
  }
}
