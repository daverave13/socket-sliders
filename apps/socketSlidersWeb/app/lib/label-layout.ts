/**
 * Label layout for the socket slider preview.
 *
 * KEEP IN SYNC with templates/label-layout.scad — this is a line-for-line port
 * of the rules OpenSCAD uses for the real STL, so the preview shows the label
 * exactly where it will be printed.
 *
 * Coordinates are on the slider's top surface: x across the slider width
 * (0..sliderWidth), y along its length (0..topL).
 */

export const LABEL_DEPTH = 0.6;
export const LABEL_MARGIN = 1.0;
export const LABEL_HOLE_CLEARANCE = 0.6;

export const STYLED_SCALE_METRIC = 0.8;
export const STYLED_SCALE_IMPERIAL_VERTICAL = 0.5;
export const STYLED_SCALE_IMPERIAL_HORIZONTAL = 0.4;

export const PLAIN_SIZE_METRIC = 5;
export const PLAIN_SIZE_IMPERIAL = 4;

/** OpenSCAD's text(size=s) uses an em of TEXT_EM * s (Liberation Sans Bold). */
export const TEXT_EM = 1.3563;

const HORIZONTAL_LABEL_ZONE = 8.5;

// Slider body dimensions (from the .scad templates)
export const VERTICAL_TOP_L = 40.88;
export const HORIZONTAL_TOP_L = 82.78;
export const HOLE_CLEARANCE = 0.75; // holeDiameter = socketDiameter + this
export const WALL = 2; // sliderWidth = holeDiameter + this
export const HORIZONTAL_MAX_HOLE_LENGTH = 70.5;

export const horizontalHoleStart = (position: "top" | "bottom") =>
  position === "top" ? 6.5 : 8.5;
export const horizontalHoleLength = (socketLength: number) =>
  Math.min(socketLength + 3, HORIZONTAL_MAX_HOLE_LENGTH);

/** Ink bounding box of a label at scale 1, relative to its own origin. */
export interface LabelBox {
  minX: number;
  minY: number;
  width: number;
  height: number;
}

/** Scale and min corner of the placed label's ink box on the top surface. */
export interface LabelLayout {
  scale: number;
  x: number;
  y: number;
}

const charAdvance = (c: string) => (c === "m" ? 1821 : c === "/" ? 569 : 1139);

/** Approximate ink box of a plain text() label (Liberation Sans Bold). */
export function plainLabelBox(text: string, size: number): LabelBox {
  let advance = 0;
  for (const c of text) advance += charAdvance(c);
  return {
    minX: 0.06 * size,
    minY: 0,
    width: (TEXT_EM * size * advance) / 2048 - 0.1 * size,
    height: 0.97 * size,
  };
}

function verticalHoleScale(
  w: number,
  h: number,
  W: number,
  L: number,
  r: number
): number {
  const R = r + LABEL_HOLE_CLEARANCE;
  const a = W / 2 - LABEL_MARGIN;
  const b = L / 2 - LABEL_MARGIN;
  const sFlat = (b - R) / h; // box stays entirely beyond the end of the hole
  const q = w * w + h * h;
  const p = a * w + b * h;
  const disc = p * p - q * (a * a + b * b - R * R);
  if (LABEL_MARGIN + sFlat * w >= W / 2 || disc < 0) return sFlat;
  // box corner touches the hole's clearance circle
  return Math.min((p - Math.sqrt(disc)) / q, a / w);
}

export function verticalLabelLayout(
  box: LabelBox,
  defaultScale: number,
  sliderWidth: number,
  holeRadius: number,
  position: "topLeft" | "bottomLeft"
): LabelLayout {
  const L = VERTICAL_TOP_L;
  const { width: w, height: h } = box;
  const scale = Math.max(
    0.01,
    Math.min(
      defaultScale,
      (sliderWidth - 2 * LABEL_MARGIN) / w,
      verticalHoleScale(w, h, sliderWidth, L, holeRadius)
    )
  );
  const y =
    position === "topLeft" ? L - LABEL_MARGIN - scale * h : LABEL_MARGIN;
  return { scale, x: LABEL_MARGIN, y };
}

export function horizontalLabelLayout(
  box: LabelBox,
  defaultScale: number,
  sliderWidth: number,
  holeStart: number,
  holeLength: number,
  position: "top" | "bottom"
): LabelLayout {
  const L = HORIZONTAL_TOP_L;
  const { width: w, height: h } = box;
  const zone = position === "top" ? L - holeStart - holeLength : holeStart;
  const scale = Math.max(
    0.01,
    Math.min(
      defaultScale,
      (sliderWidth - 2 * LABEL_MARGIN) / w,
      (zone - LABEL_MARGIN - LABEL_HOLE_CLEARANCE) / h
    )
  );
  const gap = Math.max(
    LABEL_MARGIN,
    (Math.min(zone, HORIZONTAL_LABEL_ZONE) - scale * h) / 2
  );
  const y = position === "top" ? L - gap - scale * h : gap;
  return { scale, x: (sliderWidth - scale * w) / 2, y };
}

export interface SliderLabelParams {
  orientation: "vertical" | "horizontal";
  socketDiameter: number; // mm
  socketLength?: number; // mm, horizontal only
  position: "topLeft" | "bottomLeft" | "top" | "bottom";
  metric: boolean;
  plain: boolean;
  /** Ink box of the label at scale 1 (DXF bounds, or plainLabelBox()). */
  box: LabelBox;
}

export interface SliderLabelPlacement extends LabelLayout {
  sliderWidth: number;
  topL: number;
  /**
   * Where the label's own origin lands on the top surface, i.e. translate by
   * this after scaling the raw label geometry by `scale`.
   */
  originX: number;
  originY: number;
}

/** Full placement of a label on a slider, mirroring the .scad templates. */
export function sliderLabelPlacement(
  params: SliderLabelParams
): SliderLabelPlacement {
  const { orientation, socketDiameter, position, metric, plain, box } = params;
  const holeDiameter = socketDiameter + HOLE_CLEARANCE;
  const sliderWidth = holeDiameter + WALL;

  let layout: LabelLayout;
  let topL: number;
  if (orientation === "vertical") {
    topL = VERTICAL_TOP_L;
    const defaultScale = plain
      ? 1
      : metric
        ? STYLED_SCALE_METRIC
        : STYLED_SCALE_IMPERIAL_VERTICAL;
    layout = verticalLabelLayout(
      box,
      defaultScale,
      sliderWidth,
      holeDiameter / 2,
      position === "bottomLeft" ? "bottomLeft" : "topLeft"
    );
  } else {
    topL = HORIZONTAL_TOP_L;
    const pos = position === "top" ? "top" : "bottom";
    const defaultScale = plain
      ? 1
      : metric
        ? STYLED_SCALE_METRIC
        : STYLED_SCALE_IMPERIAL_HORIZONTAL;
    layout = horizontalLabelLayout(
      box,
      defaultScale,
      sliderWidth,
      horizontalHoleStart(pos),
      horizontalHoleLength(params.socketLength ?? 50),
      pos
    );
  }

  return {
    ...layout,
    sliderWidth,
    topL,
    originX: layout.x - layout.scale * box.minX,
    originY: layout.y - layout.scale * box.minY,
  };
}
