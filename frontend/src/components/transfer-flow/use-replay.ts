import { useEffect, useEffectEvent, useLayoutEffect, useRef, useState } from "react";
import type { Replay } from "@/components/transfer-flow/types";
import { useReducedMotion } from "@/lib/hooks/use-media-query";

const END = Number.POSITIVE_INFINITY;

/** The time of the last event up to a moment, which is all that React has to know about it. */
function lastEventBefore({ events, balances }: Replay, elapsedMs: number) {
  const passed = [...events, ...balances].map(({ atMs }) => atMs).filter((atMs) => atMs <= elapsedMs);
  return Math.max(0, ...passed);
}

/**
 * Plays a replay once, from the moment it is passed in until it is over or taken away. Passing an equal replay as a new object
 * does not start it again, so callers may compute it while rendering.
 *
 * One clock drives everything. The exact time is written to `--elapsed` on the stage, where CSS draws the lines without a render
 * per frame. `reachedMs` changes only when an event has passed. It is infinite when nothing is left to play.
 */
export function useReplay(replay: Replay | undefined, onEnd: (() => void) | undefined) {
  const stage = useRef<HTMLDivElement>(null);
  const reducedMotion = useReducedMotion();
  const [reachedMs, setReachedMs] = useState(END);
  const [hasReplay, setHasReplay] = useState(false);
  if (hasReplay !== (replay !== undefined)) {
    setHasReplay(replay !== undefined);
    setReachedMs(replay === undefined || reducedMotion ? END : 0);
  }
  const isPlaying = reachedMs !== END;

  const show = useEffectEvent((elapsedMs: number) => {
    if (!replay) {
      return;
    }
    stage.current?.style.setProperty("--elapsed", String(elapsedMs));
    setReachedMs(elapsedMs < replay.durationMs ? lastEventBefore(replay, elapsedMs) : END);
  });
  const end = useEffectEvent(() => onEnd?.());

  // Runs before the first paint, which would otherwise show the lines where the previous replay left them.
  useLayoutEffect(() => {
    if (!isPlaying) {
      return;
    }
    stage.current?.style.setProperty("--elapsed", "0");
    let startedAt: number | undefined;
    let frame = requestAnimationFrame(function tick(now) {
      startedAt ??= now;
      show(now - startedAt);
      frame = requestAnimationFrame(tick);
    });
    return () => cancelAnimationFrame(frame);
  }, [isPlaying]);

  useEffect(() => {
    if (hasReplay && !isPlaying) {
      end();
    }
  }, [hasReplay, isPlaying]);

  return { stage, reachedMs };
}
