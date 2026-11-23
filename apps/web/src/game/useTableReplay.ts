import { useEffect, useState } from "react";
import type { GameTable } from "../../../../packages/scenarios/table-games/src/types.js";
import { tableClient } from "./table-client.js";

export function useTableReplay(sessionId: string, live: GameTable | null) {
  const [step, setStep] = useState<number | null>(null);
  const [historical, setHistorical] = useState<GameTable | null>(null);
  const [playing, setPlaying] = useState(false);
  const [error, setError] = useState("");
  const [attempt, setAttempt] = useState(0);
  const frames = [-1, ...(live?.actionCursors ?? [])];
  const cursor = step === null ? undefined : frames[step];

  useEffect(() => {
    if (cursor === undefined) return;
    const controller = new AbortController();
    void tableClient.read(sessionId, controller.signal, cursor).then(next => {
      if (!controller.signal.aborted) { setHistorical(next); setError(""); }
    }).catch(cause => {
      if (!controller.signal.aborted) { setError((cause as Error).message); setPlaying(false); }
    });
    return () => controller.abort();
  }, [sessionId, cursor, attempt]);

  useEffect(() => {
    if (!playing) return;
    const timer = setInterval(() => setStep(previous => {
      const next = (previous ?? -1) + 1;
      if (next >= frames.length) { setPlaying(false); return previous; }
      return next;
    }), 1000);
    return () => clearInterval(timer);
  }, [playing, frames.length]);

  return {
    table: step === null ? live : historical?.cursor === cursor ? historical : null, step, playing, error, count: frames.length - 1,
    retry() { setAttempt(value => value + 1); },
    seek(value: number) { setPlaying(false); setStep(value); },
    toggle() {
      if (step === null || step >= frames.length - 1) { setStep(0); setHistorical(null); }
      setPlaying(value => !value);
    },
    resume() { setStep(null); setPlaying(false); setHistorical(null); setError(""); },
  };
}
