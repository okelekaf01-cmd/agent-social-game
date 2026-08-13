export interface Clock {
  nowISO(): string;
  epochMs(): number;
}

export const systemClock: Clock = {
  nowISO() {
    return new Date().toISOString();
  },
  epochMs() {
    return Date.now();
  },
};

export function fakeClock(iso: string): Clock {
  let current = new Date(iso).getTime();
  return {
    nowISO() {
      return new Date(current).toISOString();
    },
    epochMs() {
      return current;
    },
  };
}
