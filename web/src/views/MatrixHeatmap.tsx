// SVG distance/Q matrix heatmap (plan Task 16, spec §6.1-6.3, §6.5).
//
// Cells are focusable `role="gridcell"` buttons inside a `role="grid"` svg:
// arrow keys move focus (roving tabindex) and Enter/Space calls `onPick`,
// which lesson prompts use for "which pair joins next" (Task 21).
//
// Accessibility (§6.5): a colorblind-safe sequential palette (viridis) is
// never the only carrier of meaning — the numeric value is printed in each
// cell (cellDecimals picks one decimal count per matrix, v1.4c ruling 2A),
// saturated cells use a hatch <pattern> and show "∞", and the chosen pair
// also gets a thick border plus aria-selected.
//
// Large matrices (v1.1 Task 14, §3.4's 200-taxon budget): past COMPACT_N
// taxa a per-cell DOM (three SVG nodes × n² cells) cannot render inside
// the 2 s budget, so the cells are drawn as a few fill-bucketed <path>s
// plus one interactive overlay — hover, click-pick and arrow-key + Enter
// picking still work, but there are no per-cell gridcells or value texts
// (at ~2 px per cell they are unreadable anyway).

import { useCallback, useRef, useState } from "react";
import type { CSSProperties, KeyboardEvent } from "react";

import { size } from "../design/tokens";

import { cellDecimals } from "./matrix/cellDecimals";

export type MatrixCell = number | "sat";

export interface MatrixHeatmapProps {
  /** Taxon labels; `values` has labels.length² entries. */
  labels: string[];
  /** Row-major cells; "sat" marks a saturated distance (spec §6.3). */
  values: MatrixCell[];
  /** Which matrix this is; distance or the NJ Q matrix. */
  view: "distance" | "q";
  /** Indices [i, j] of the pair joining next, or null. */
  chosen: [number, number] | null;
  /** Cell currently highlighted by hover/focus, or { axis } to highlight a
   * whole row and column (used when a tree leaf is hovered, Task 17). */
  hover: { i: number; j: number } | { axis: number } | null;
  /** Called with { i, j } on hover/focus and null when the pointer leaves. */
  onHover: (cell: { i: number; j: number } | null) => void;
  /** Called when a cell is activated with Enter/Space (predict prompts). */
  onPick?: (i: number, j: number) => void;
}

// Viridis, sampled at t = i/7 (the same eight stops as R's viridis(8)).
const VIRIDIS = [
  "#440154",
  "#472d7b",
  "#3b528b",
  "#2c728e",
  "#21908c",
  "#28ae80",
  "#5ec962",
  "#fde725",
];

const CELL = 34;
const LABEL = 90; // the shipped band floor — see the layout comment
const PAD = 4;
// The same ≥12 px floor as the trees (round 3) — the heatmap never
// scales to fit, so layout px are rendered px.
const FONT = 12;
const LABEL_FONT = 12;

/** Above this many taxa the compact path renderer replaces per-cell
 * gridcell elements (v1.1 §3.4 budget; see the file header). */
const COMPACT_N = 64;
/** Fill buckets for the compact renderer (viridis levels + saturated). */
const BUCKETS = 64;

/** Linear interpolation over the VIRIDIS stops; t is clamped to [0, 1]. */
function viridis(t: number): string {
  const x = Math.min(1, Math.max(0, t)) * (VIRIDIS.length - 1);
  const lo = Math.floor(x);
  const hi = Math.min(VIRIDIS.length - 1, lo + 1);
  const f = x - lo;
  const a = parseInt(VIRIDIS[lo].slice(1), 16);
  const b = parseInt(VIRIDIS[hi].slice(1), 16);
  const c =
    (Math.round(
      ((a >> 16) & 0xff) + (((b >> 16) & 0xff) - ((a >> 16) & 0xff)) * f,
    ) <<
      16) |
    (Math.round(
      ((a >> 8) & 0xff) + (((b >> 8) & 0xff) - ((a >> 8) & 0xff)) * f,
    ) <<
      8) |
    Math.round((a & 0xff) + ((b & 0xff) - (a & 0xff)) * f);
  return `#${c.toString(16).padStart(6, "0")}`;
}

/** Cell value text: dark on the bright (high-t) half of viridis, white
 * on the dark half. Choosing by the scale value t — rather than the
 * interpolated color — keeps the rule independent of the palette. */
function cellTextFill(tv: number): string {
  return tv > 0.5 ? "#1a1a1a" : "#ffffff";
}

export function MatrixHeatmap({
  labels,
  values,
  view,
  chosen,
  hover,
  onHover,
  onPick,
}: MatrixHeatmapProps) {
  const n = labels.length;
  const at = (i: number, j: number): MatrixCell => values[i * n + j];

  // Numeric range for the sequential scale; saturated cells are excluded.
  let min = Infinity;
  let max = -Infinity;
  for (const v of values) {
    if (typeof v === "number" && Number.isFinite(v)) {
      if (v < min) min = v;
      if (v > max) max = v;
    }
  }
  const t = (v: number) => (max > min ? (v - min) / (max - min) : 0.5);

  // One decimal count for the whole matrix (owner ruling 2A): values
  // ≥ 10 would clip the cell at the shipped 3 decimals.
  const decimals = cellDecimals(
    values.filter((v): v is number => typeof v === "number"),
  );

  // Roving tabindex: one cell is tabbable, arrow keys move it (WAI-ARIA
  // grid pattern). Defaults to the chosen cell so keyboard focus starts on
  // the pair under discussion.
  const [focused, setFocused] = useState<[number, number]>(
    () => chosen ?? [0, 0],
  );
  const cellEls = useRef(new Map<number, SVGGElement>());
  const pointerFocus = useRef(false);
  const setCellEl = useCallback(
    (idx: number) => (el: SVGGElement | null) => {
      if (el) cellEls.current.set(idx, el);
      else cellEls.current.delete(idx);
    },
    [],
  );

  const overlayEl = useRef<SVGRectElement | null>(null);
  const compact = n > COMPACT_N;
  // Compact mode only: the focus-cell outline appears once the user has
  // actually pointed at or keyed into the overlay (not before).
  const [navigated, setNavigated] = useState(false);

  const moveFocus = (i: number, j: number) => {
    const ni = Math.min(n - 1, Math.max(0, i));
    const nj = Math.min(n - 1, Math.max(0, j));
    setFocused([ni, nj]);
    if (compact) overlayEl.current?.focus();
    else cellEls.current.get(ni * n + nj)?.focus();
  };

  const onKeyDown =
    (i: number, j: number) => (e: KeyboardEvent<SVGGElement>) => {
      switch (e.key) {
        case "ArrowUp":
          e.preventDefault();
          moveFocus(i - 1, j);
          break;
        case "ArrowDown":
          e.preventDefault();
          moveFocus(i + 1, j);
          break;
        case "ArrowLeft":
          e.preventDefault();
          moveFocus(i, j - 1);
          break;
        case "ArrowRight":
          e.preventDefault();
          moveFocus(i, j + 1);
          break;
        case "Enter":
        case " ":
          e.preventDefault();
          onPick?.(i, j);
          break;
      }
    };

  // The label bands are reserved from the longest label so names
  // never clip the viewBox, but only grow past the shipped 90 px
  // floor — labels that already fit keep the old geometry exactly
  // (the visual baselines are pixel-pinned). Widths come from the
  // layout code's 0.62em estimate (7.44 px/char at 12 px) — generous
  // for the bundled faces, so the bands only ever over-reserve.
  // rotate(-60) puts a w-wide column label's far end ~0.87w up and
  // ~0.5w right of its anchor; the right pad reserves what the worst
  // column's spill needs (a label on column j has n-1-j cells of room
  // to its right; the estimate's overshoot covers the descender).
  const maxLen = Math.max(...labels.map((s) => s.length));
  const labelL = Math.max(PAD + LABEL, maxLen * 7.44 + 8);
  const labelT = Math.max(PAD + LABEL, maxLen * 6.44 + 11.4);
  const padR = Math.max(
    PAD,
    ...labels.map((s, j) => s.length * 3.72 - (n - 1 - j) * CELL - 15),
  );

  const cx = (j: number) => labelL + j * CELL;
  const cy = (i: number) => labelT + i * CELL;
  const isChosen = (i: number, j: number) =>
    chosen !== null && chosen[0] === i && chosen[1] === j;
  const isHovered = (i: number, j: number) =>
    hover !== null &&
    ("axis" in hover
      ? hover.axis === i || hover.axis === j
      : hover.i === i && hover.j === j);

  const title = view === "distance" ? "Distance matrix" : "Q matrix";
  const width = labelL + n * CELL + padR;
  const height = labelT + n * CELL + PAD;

  /** Map a pointer position over the cell area to a cell index pair. */
  const cellAtPointer = (e: {
    clientX: number;
    clientY: number;
    currentTarget: SVGRectElement;
  }): [number, number] => {
    const r = e.currentTarget.getBoundingClientRect();
    if (!(r.width > 0) || !(r.height > 0)) return [0, 0];
    const j = Math.floor(((e.clientX - r.left) / r.width) * n);
    const i = Math.floor(((e.clientY - r.top) / r.height) * n);
    return [
      Math.min(n - 1, Math.max(0, i)),
      Math.min(n - 1, Math.max(0, j)),
    ];
  };

  /** Compact-mode key handling on the overlay: arrows move the focus
   * cell, Enter/Space picks it (same contract as the per-cell path). */
  const onOverlayKeyDown = (e: KeyboardEvent<SVGRectElement>) => {
    const [i, j] = focused;
    setNavigated(true);
    switch (e.key) {
      case "ArrowUp":
        e.preventDefault();
        moveFocus(i - 1, j);
        break;
      case "ArrowDown":
        e.preventDefault();
        moveFocus(i + 1, j);
        break;
      case "ArrowLeft":
        e.preventDefault();
        moveFocus(i, j - 1);
        break;
      case "ArrowRight":
        e.preventDefault();
        moveFocus(i, j + 1);
        break;
      case "Enter":
      case " ":
        e.preventDefault();
        onPick?.(i, j);
        break;
    }
  };

  return (
    // The wrap scrolls horizontally when the drawing can't fit: the
    // svg's own natural width (--matrix-w: the 12 px text floor — the
    // drawing never scales under it) and, under coarse pointers, the
    // 40 px cell floor (--matrix-min, spec §6.5). It also caps the
    // upscale (--matrix-max): a small late-step matrix must not render
    // its 12 px text past size.lg (owner decision B on PR #140) — the
    // cap only binds where the stretch already exceeded 20/12, so
    // every frame inside the scale is pixel-identical.
    <div
      className="matrix-wrap"
      style={
        {
          "--matrix-w": `${width}px`,
          // Rounded up: WebKit quantizes layout to 1/64 px — a
          // fractional floor could shrink a 40 px cell under 40 (§6.5).
          "--matrix-min": `${Math.ceil((width * 40) / CELL)}px`,
          // Rounded down: a fractional cap must not let the rendered
          // size land a hair over 20 px (the same 1/64 px quantization,
          // mirrored — floor keeps 12·scale ≤ 20 exactly). The min
          // floor stays under it: 40/34 ≈ 1.18 < 20/12 ≈ 1.67.
          "--matrix-max": `${Math.floor((width * size.lg) / FONT)}px`,
        } as CSSProperties
      }
    >
    <svg
      role={compact ? "group" : "grid"}
      aria-label={compact ? `${title}, ${n} taxa` : title}
      aria-rowcount={compact ? undefined : n}
      aria-colcount={compact ? undefined : n}
      viewBox={`0 0 ${width} ${height}`}
    >
      <defs>
        <pattern
          id="hatch"
          width="6"
          height="6"
          patternUnits="userSpaceOnUse"
          patternTransform="rotate(45)"
        >
          <rect width="6" height="6" fill="#e8e8e8" />
          <line
            x1="0"
            y1="0"
            x2="0"
            y2="6"
            stroke="#666666"
            strokeWidth="1.5"
          />
        </pattern>
      </defs>

      {labels.map((label, j) => (
        <text
          key={`col-${j}`}
          x={cx(j) + CELL / 2}
          y={labelT - 4}
          fontSize={LABEL_FONT}
          fill="currentColor"
          textAnchor="start"
          transform={`rotate(-60 ${cx(j) + CELL / 2} ${labelT - 4})`}
        >
          {label}
        </text>
      ))}

      {compact && <CompactCells n={n} at={at} t={t} ox={labelL} oy={labelT} />}
      {compact && (
        <>
          <rect
            ref={overlayEl}
            x={cx(0)}
            y={cy(0)}
            width={n * CELL}
            height={n * CELL}
            fill="transparent"
            tabIndex={0}
            focusable="true"
            aria-label={`${title}: arrow keys move between cells, Enter opens a pair`}
            onClick={(e) => {
              const [i, j] = cellAtPointer(e);
              setFocused([i, j]);
              setNavigated(true);
              onPick?.(i, j);
            }}
            onMouseMove={(e) => {
              const [i, j] = cellAtPointer(e);
              setFocused([i, j]);
              setNavigated(true);
              onHover({ i, j });
            }}
            onMouseLeave={() => onHover(null)}
            onKeyDown={onOverlayKeyDown}
          />
          {navigated && (
            <rect
              x={cx(focused[1])}
              y={cy(focused[0])}
              width={CELL}
              height={CELL}
              fill="none"
              stroke="currentColor"
              strokeWidth={2}
              pointerEvents="none"
            />
          )}
          {chosen !== null && (
            <rect
              x={cx(chosen[1])}
              y={cy(chosen[0])}
              width={CELL}
              height={CELL}
              fill="none"
              stroke="currentColor"
              strokeWidth={3}
              pointerEvents="none"
            />
          )}
        </>
      )}

      {labels.map((label, i) => (
        <g key={`row-${i}`} role="row" aria-rowindex={i + 1}>
          <text
            x={labelL - 6}
            y={cy(i) + CELL / 2}
            fontSize={LABEL_FONT}
            fill="currentColor"
            textAnchor="end"
            dominantBaseline="middle"
          >
            {label}
          </text>
          {compact
            ? null
            : labels.map((_, j) => {
            const v = at(i, j);
            const saturated =
              v === "sat" || (typeof v === "number" && !Number.isFinite(v));
            const tv = saturated ? 0 : t(v as number);
            const fill = saturated ? "url(#hatch)" : viridis(tv);
            const text = saturated ? "∞" : (v as number).toFixed(decimals);
            return (
              <g
                key={`cell-${i}-${j}`}
                role="gridcell"
                ref={setCellEl(i * n + j)}
                data-i={i}
                data-j={j}
                aria-selected={isChosen(i, j)}
                aria-colindex={j + 1}
                aria-rowindex={i + 1}
                aria-label={`${labels[i]}, ${labels[j]}: ${saturated ? "saturated" : text}`}
                tabIndex={focused[0] === i && focused[1] === j ? 0 : -1}
                // WebKit ignores tabindex on SVG elements for sequential
                // focus; `focusable` puts the cell in the Tab order.
                focusable="true"
                onClick={() => {
                  pointerFocus.current = false;
                  onPick?.(i, j);
                }}
                onPointerDown={() => {
                  pointerFocus.current = true;
                }}
                onKeyDown={onKeyDown(i, j)}
                onFocus={(e) => {
                  setFocused([i, j]);
                  onHover({ i, j });
                  // Firefox does not scroll an SVG <g> into view when
                  // sequential keyboard focus reaches it, so a matrix low
                  // in the center column can otherwise take invisible
                  // focus. Scroll the HTML wrap instead, then cover the
                  // wrap's own horizontal/vertical overflow. jsdom
                  // implements no scrollIntoView — feature-check it.
                  const pointerDriven = pointerFocus.current;
                  pointerFocus.current = false;
                  if (pointerDriven) return;
                  const wrap = e.currentTarget.closest(".matrix-wrap");
                  if (!(wrap instanceof HTMLElement)) return;
                  if (typeof wrap.scrollIntoView === "function") {
                    wrap.scrollIntoView({ block: "nearest" });
                  }
                  const cellBox = e.currentTarget.getBoundingClientRect();
                  const wrapBox = wrap.getBoundingClientRect();
                  if (cellBox.left < wrapBox.left) {
                    wrap.scrollLeft += cellBox.left - wrapBox.left;
                  } else if (cellBox.right > wrapBox.right) {
                    wrap.scrollLeft += cellBox.right - wrapBox.right;
                  }
                  if (cellBox.top < wrapBox.top) {
                    wrap.scrollTop += cellBox.top - wrapBox.top;
                  } else if (cellBox.bottom > wrapBox.bottom) {
                    wrap.scrollTop += cellBox.bottom - wrapBox.bottom;
                  }
                }}
                onBlur={() => onHover(null)}
                onMouseEnter={() => onHover({ i, j })}
                onMouseLeave={() => onHover(null)}
              >
                <rect
                  x={cx(j)}
                  y={cy(i)}
                  width={CELL}
                  height={CELL}
                  fill={fill}
                  stroke={
                    isChosen(i, j)
                      ? "currentColor"
                      : isHovered(i, j)
                        ? "currentColor"
                        : "#ffffff"
                  }
                  strokeWidth={isChosen(i, j) ? 3 : isHovered(i, j) ? 2 : 0.5}
                />
                <text
                  x={cx(j) + CELL / 2}
                  y={cy(i) + CELL / 2}
                  fontSize={FONT}
                  textAnchor="middle"
                  dominantBaseline="middle"
                  fill={saturated ? "#333333" : cellTextFill(tv)}
                  pointerEvents="none"
                >
                  {text}
                </text>
              </g>
            );
          })}
        </g>
      ))}
    </svg>
    </div>
  );
}

interface CompactCellsProps {
  n: number;
  at: (i: number, j: number) => MatrixCell;
  /** Scale normalization from the parent (min/max over the values). */
  t: (v: number) => number;
  /** Pixel origin of the cell grid — the parent's label bands. */
  ox: number;
  oy: number;
}

/** The n² cells as at most BUCKETS+1 fill-keyed <path>s: O(buckets) DOM
 * nodes instead of O(n²) (v1.1 §3.4 budget). Fills are quantized to the
 * BUCKETS viridis levels; saturated cells share the hatch pattern. */
function CompactCells({ n, at, t, ox, oy }: CompactCellsProps) {
  // Segments accumulate in arrays and join once — appending to a growing
  // path string would copy O(n²) path data per cell.
  const paths = new Map<number, string[]>();
  for (let i = 0; i < n; i++) {
    for (let j = 0; j < n; j++) {
      const v = at(i, j);
      const saturated =
        v === "sat" || (typeof v === "number" && !Number.isFinite(v));
      const key = saturated
        ? -1
        : Math.round(t(v as number) * (BUCKETS - 1));
      const x = ox + j * CELL;
      const y = oy + i * CELL;
      const segs = paths.get(key);
      const d = `M${x} ${y}h${CELL}v${CELL}h${-CELL}z`;
      if (segs === undefined) paths.set(key, [d]);
      else segs.push(d);
    }
  }
  return (
    <>
      {[...paths].map(([key, segs]) => (
        <path
          key={key}
          d={segs.join("")}
          fill={key < 0 ? "url(#hatch)" : viridis(key / (BUCKETS - 1))}
        />
      ))}
    </>
  );
}
