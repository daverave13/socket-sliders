import { describe, it, expect } from "vitest";
import labels from "~/data/labels.json";
import {
  PLAIN_SIZE_IMPERIAL,
  PLAIN_SIZE_METRIC,
  plainLabelBox,
  sliderLabelPlacement,
  type LabelBox,
  type SliderLabelParams,
} from "~/lib/label-layout";

type Bounds = { minX: number; minY: number; width: number; height: number };
const dxfBox = (key: string): LabelBox => {
  const b = (labels as unknown as Record<string, { bounds: Bounds }>)[key]
    .bounds;
  return { minX: b.minX, minY: b.minY, width: b.width, height: b.height };
};

/** Placed ink box [x0, y0, x1, y1] on the top surface. */
function placedBox(params: SliderLabelParams) {
  const p = sliderLabelPlacement(params);
  return {
    x0: p.x,
    y0: p.y,
    x1: p.x + p.scale * params.box.width,
    y1: p.y + p.scale * params.box.height,
    scale: p.scale,
    W: p.sliderWidth,
    L: p.topL,
  };
}

describe("label-layout", () => {
  // Reference values are the label bounds measured from STLs rendered by
  // OpenSCAD with templates/*.scad. If these change, the preview no longer
  // matches the printed part: update templates/label-layout.scad to match.
  describe("matches OpenSCAD output", () => {
    const cases: [string, SliderLabelParams, number[]][] = [
      [
        "vertical styled metric, topLeft",
        { orientation: "vertical", socketDiameter: 17, position: "topLeft", metric: true, plain: false, box: dxfBox("13mm") },
        [1, 34.217, 10.138, 39.98, 0.8],
      ],
      [
        "vertical styled imperial shrinks to clear a large hole",
        { orientation: "vertical", socketDiameter: 27.3, position: "bottomLeft", metric: false, plain: false, box: dxfBox("13_over_16") },
        [1, 1, 9.362, 7.006, 0.3425],
      ],
      [
        "vertical plain shrinks to the slider width",
        { orientation: "vertical", socketDiameter: 12, position: "topLeft", metric: true, plain: true, box: plainLabelBox("13mm", PLAIN_SIZE_METRIC) },
        [1, 36.743, 13.75, 39.98, 0.667],
      ],
      [
        "horizontal styled imperial, top",
        { orientation: "horizontal", socketDiameter: 17, socketLength: 50, position: "top", metric: false, plain: false, box: dxfBox("13_over_16") },
        [4.995, 74.971, 14.755, 81.98, 0.4],
      ],
      [
        "horizontal styled metric, bottom",
        { orientation: "horizontal", socketDiameter: 27.3, socketLength: 66.5, position: "bottom", metric: true, plain: false, box: dxfBox("21mm") },
        [10.287, 1.422, 19.763, 7.078, 0.8],
      ],
      [
        "horizontal plain on a narrow slider",
        { orientation: "horizontal", socketDiameter: 6, socketLength: 25, position: "bottom", metric: true, plain: true, box: plainLabelBox("8mm", PLAIN_SIZE_METRIC) },
        [1, 3.182, 7.75, 5.318, 0.44],
      ],
    ];

    it.each(cases)("%s", (_name, params, [x0, y0, x1, y1, scale]) => {
      const b = placedBox(params);
      expect(b.x0).toBeCloseTo(x0, 2);
      expect(b.y0).toBeCloseTo(y0, 2);
      expect(b.x1).toBeCloseTo(x1, 2);
      expect(b.y1).toBeCloseTo(y1, 2);
      expect(b.scale).toBeCloseTo(scale, 2);
    });
  });

  it("keeps every label on the slider and clear of the hole", () => {
    const keys = Object.keys(labels);
    for (const d of [5, 8, 12, 17, 22, 28]) {
      for (const key of keys) {
        const metric = key.endsWith("mm");
        const text = metric ? key : key.replace("_over_", "/");
        for (const plain of [false, true]) {
          const box = plain
            ? plainLabelBox(text, metric ? PLAIN_SIZE_METRIC : PLAIN_SIZE_IMPERIAL)
            : dxfBox(key);

          for (const position of ["topLeft", "bottomLeft"] as const) {
            const b = placedBox({ orientation: "vertical", socketDiameter: d, position, metric, plain, box });
            expect(b.x0).toBeGreaterThanOrEqual(0.999);
            expect(b.x1).toBeLessThanOrEqual(b.W - 0.999);
            expect(b.y0).toBeGreaterThanOrEqual(0.999);
            expect(b.y1).toBeLessThanOrEqual(b.L - 0.999);
            // distance from hole centre to the nearest point of the label box
            const r = (d + 0.75) / 2;
            const cx = b.W / 2;
            const cy = b.L / 2;
            const nx = Math.max(b.x0, Math.min(cx, b.x1));
            const ny = Math.max(b.y0, Math.min(cy, b.y1));
            expect(Math.hypot(nx - cx, ny - cy)).toBeGreaterThanOrEqual(r + 0.599);
          }

          for (const position of ["top", "bottom"] as const) {
            for (const socketLength of [20, 45, 67]) {
              const b = placedBox({ orientation: "horizontal", socketDiameter: d, socketLength, position, metric, plain, box });
              const holeStart = position === "top" ? 6.5 : 8.5;
              const holeEnd = holeStart + Math.min(socketLength + 3, 70.5);
              expect(b.x0).toBeGreaterThanOrEqual(0.999);
              expect(b.x1).toBeLessThanOrEqual(b.W - 0.999);
              // centred across the width
              expect(b.x0 + b.x1).toBeCloseTo(b.W, 6);
              if (position === "bottom") {
                expect(b.y0).toBeGreaterThanOrEqual(0.999);
                expect(b.y1).toBeLessThanOrEqual(holeStart - 0.599);
              } else {
                expect(b.y0).toBeGreaterThanOrEqual(holeEnd + 0.599);
                expect(b.y1).toBeLessThanOrEqual(b.L - 0.999);
              }
            }
          }
        }
      }
    }
  });
});
