export type Event = {
  /** One-based agent ID. */
  agent: number;
  action: 'check' | 'attempt';
};

export type Attempt<T> = {
  /** One-based event number. */
  step: number;
  agent: number;
  result: T;
};

/** Number of schedules for eight agents, the default in the booking example. */
export const orderCount: number;

/** Number of possible schedules. The supported range is 1 to 10 agents. */
export function count(agents: number): number;

/** Select a schedule directly by its one-based order number. */
export function schedule(agents: number, order: number): Event[];

/** Recover the one-based order number of a complete trace. */
export function orderOf(agents: number, trace: readonly Event[]): number;

/** Each callback settles before the next event runs. */
export function replayOrder<Snapshot, Result>(order: number, options: {
  /** Defaults to 8. */
  agents?: number;
  check(agent: number): Snapshot;
  attempt(agent: number, snapshot: Awaited<Snapshot>): Result;
}): Promise<Attempt<Awaited<Result>>[]>;
