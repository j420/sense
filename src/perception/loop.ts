export interface PerceptionLoop {
  start(): void;
  stop(): void;
}

export function createPerceptionLoop(): PerceptionLoop {
  return {
    start: () => undefined,
    stop: () => undefined
  };
}
