import { CircleMinus, CircleX, RotateCw, type LucideIcon } from "lucide-react";
import type { CSSProperties } from "react";
import styles from "@/components/transfer-flow/transfer-flow.module.css";
import type { FlowLane, LaneKind } from "@/components/transfer-flow/types";
import { cn } from "@/lib/utils";

interface Look {
  /** An arrow reaches the other wallet, a barrier ends the line half way, a return brings it back. */
  shape: "arrow" | "barrier" | "return";
  color: string;
  icon?: LucideIcon;
}

const looks: Record<LaneKind, Look> = {
  planned: { shape: "arrow", color: "text-link" },
  completed: { shape: "arrow", color: "text-success" },
  replayed: { shape: "barrier", color: "text-link", icon: RotateCw },
  declined: { shape: "barrier", color: "text-warning", icon: CircleMinus },
  rejected: { shape: "barrier", color: "text-warning", icon: CircleMinus },
  blocked: { shape: "barrier", color: "text-warning", icon: CircleMinus },
  "rolled-back": { shape: "return", color: "text-danger" },
  error: { shape: "barrier", color: "text-danger", icon: CircleX },
};

/** When a lane is drawn during a replay. */
interface LaneTiming {
  startMs: number;
  arrivalMs: number;
}

interface TransferLaneProps {
  lane: FlowLane;
  /** The number of requests that have been decided. */
  decided: number;
  /** Set while the run is replayed. */
  timing?: LaneTiming;
  /** Everything that the lane shows, in words. */
  text: string;
}

export function TransferLane({ lane, decided, timing, text }: TransferLaneProps) {
  const { shape, color, icon: Icon } = looks[lane.kind];
  const isPending = timing !== undefined && decided === 0;
  const isAbove = shape === "arrow" || isPending;
  const label = lane.label(decided);
  const finalLabel = lane.label(lane.count);
  const style = {
    "--characters": Math.max(label.length, finalLabel.length),
    "--start": timing?.startMs,
    "--arrival": timing?.arrivalMs,
  } as CSSProperties;

  return (
    <li
      className={styles.lane}
      data-direction={lane.direction}
      data-shape={shape}
      data-replaying={timing !== undefined || undefined}
      style={style}
    >
      {(lane.kind === "planned" || timing) && (
        <Line className={cn(looks.planned.color, styles.whole, timing && styles.plan)} isDashed hasHead />
      )}
      {lane.kind === "completed" && <Line className={cn(color, styles.whole)} hasOrigin hasHead />}
      {shape === "barrier" && <Line className={color} hasOrigin isDashed />}
      {shape === "return" && <Loop className={color} />}
      {Icon && !isPending && <Icon aria-hidden className={cn(styles.barrier, color)} />}
      <span
        className={cn(styles.label, isAbove ? styles.above : cn(styles.beside, color))}
        data-final={finalLabel}
      >
        <span aria-hidden>{label}</span>
        <span className="sr-only">{text}</span>
      </span>
    </li>
  );
}

interface LineProps {
  className: string;
  isDashed?: boolean;
  hasHead?: boolean;
  hasOrigin?: boolean;
}

/** Always drawn from left to right. The style sheet turns it into the direction of the transfer. */
function Line({ className, isDashed, hasHead, hasOrigin }: LineProps) {
  return (
    <span aria-hidden className={cn(styles.path, className)}>
      {hasOrigin && <span className={styles.origin} />}
      <span className={styles.rail}>
        <svg className={cn(styles.stroke, isDashed && styles.dashed)}>
          <line x1="0" y1="50%" x2="100%" y2="50%" />
        </svg>
        {hasHead && <Arrowhead />}
      </span>
    </span>
  );
}

/** Leaves the wallet and comes back to it. A rounded rectangle whose left end is cut off. */
function Loop({ className }: { className: string }) {
  return (
    <span aria-hidden className={cn(styles.path, styles.loop, className)}>
      <span className={styles.origin} />
      <svg className={styles.stroke}>
        <rect pathLength={1} />
      </svg>
      <Arrowhead />
    </span>
  );
}

function Arrowhead() {
  return (
    <svg viewBox="0 0 13 25" className={styles.head}>
      <path d="M1.5 2 11.5 12.5 1.5 23" />
    </svg>
  );
}
