import { describe, it, expect } from "vitest";
import {
  createVerticalSocketGeometry,
  createHorizontalSocketGeometry,
  getTopSurfaceHeight,
  getBodyLength,
  sliderSilhouettePoints,
  VERTICAL,
  HORIZONTAL,
} from "~/lib/socket-geometry";

// Helper to check if something is a BufferGeometry-like object
// (avoids instanceof issues with multiple THREE.js instances)
function isBufferGeometry(obj: unknown): boolean {
  return (
    obj !== null &&
    typeof obj === "object" &&
    "getAttribute" in obj &&
    "computeBoundingBox" in obj &&
    "attributes" in obj
  );
}

describe("socket-geometry", () => {
  describe("sliderSilhouettePoints", () => {
    // Measured from the label-side-up slider blank exported from Onshape
    const widthAt = (pts: [number, number][], y: number) => {
      const xs = pts.filter(([, py]) => Math.abs(py - y) < 1e-6).map(([x]) => x);
      return Math.max(...xs) - Math.min(...xs);
    };

    it("matches the vertical slider blank profile", () => {
      const pts = sliderSilhouettePoints(VERTICAL);
      const xs = pts.map(([x]) => x);
      const ys = pts.map(([, y]) => y);
      expect(Math.max(...xs) - Math.min(...xs)).toBeCloseTo(40.88, 6);
      expect(Math.max(...ys)).toBeCloseTo(11.6, 6);
      expect(Math.min(...ys)).toBe(0);
      expect(widthAt(pts, 0)).toBeCloseTo(37.88, 6);
      expect(widthAt(pts, 3.2318)).toBeCloseTo(33.9092, 6); // neck
      expect(widthAt(pts, 5.4682)).toBeCloseTo(33.9092, 6);
      expect(widthAt(pts, 8.9536)).toBeCloseTo(40.88, 6);
    });

    it("has 45-degree flare and chamfer so it prints label-side up", () => {
      const pts = sliderSilhouettePoints(VERTICAL);
      const slope = (a: number, b: number) =>
        Math.abs((pts[b][1] - pts[a][1]) / (pts[b][0] - pts[a][0]));
      expect(slope(2, 3)).toBeCloseTo(1, 6); // top flare
      expect(slope(4, 5)).toBeCloseTo(1, 6); // bottom chamfer
    });

    // The 2x rail channel is 0.1mm narrower than a 1x channel plus one
    // Gridfinity unit, so the horizontal profile is too: same fit as vertical
    it("makes the horizontal profile one Gridfinity unit (less 0.1mm) wider", () => {
      expect(HORIZONTAL.topL - VERTICAL.topL).toBeCloseTo(41.9, 6);
      expect(HORIZONTAL.bottomL - VERTICAL.bottomL).toBeCloseTo(41.9, 6);
      expect(2 * (HORIZONTAL.neckHalf - VERTICAL.neckHalf)).toBeCloseTo(41.9, 6);
    });

    it("keeps the horizontal flare and chamfer at 45 degrees", () => {
      const pts = sliderSilhouettePoints(HORIZONTAL);
      const slope = (a: number, b: number) =>
        Math.abs((pts[b][1] - pts[a][1]) / (pts[b][0] - pts[a][0]));
      expect(slope(2, 3)).toBeCloseTo(1, 6);
      expect(slope(4, 5)).toBeCloseTo(1, 6);
    });
  });

  describe("getTopSurfaceHeight", () => {
    it("returns correct height for vertical orientation", () => {
      expect(getTopSurfaceHeight("vertical")).toBe(11.6);
    });

    it("returns correct height for horizontal orientation", () => {
      expect(getTopSurfaceHeight("horizontal")).toBe(11.6);
    });
  });

  describe("getBodyLength", () => {
    it("returns correct length for vertical orientation", () => {
      expect(getBodyLength("vertical")).toBe(40.88);
    });

    it("returns correct length for horizontal orientation", () => {
      expect(getBodyLength("horizontal")).toBe(82.78);
    });
  });

  describe("createVerticalSocketGeometry", () => {
    it("returns a BufferGeometry", () => {
      const geometry = createVerticalSocketGeometry({ socketDiameter: 15 });
      expect(isBufferGeometry(geometry)).toBe(true);
    });

    it("creates geometry with position attribute", () => {
      const geometry = createVerticalSocketGeometry({ socketDiameter: 15 });
      expect(geometry.getAttribute("position")).toBeDefined();
    });

    it("creates geometry with normal attribute", () => {
      const geometry = createVerticalSocketGeometry({ socketDiameter: 15 });
      expect(geometry.getAttribute("normal")).toBeDefined();
    });

    it("creates geometry with bounding box", () => {
      const geometry = createVerticalSocketGeometry({ socketDiameter: 15 });
      geometry.computeBoundingBox();
      expect(geometry.boundingBox).not.toBeNull();
      // Verify bounding box has min/max properties
      expect(geometry.boundingBox!.min).toBeDefined();
      expect(geometry.boundingBox!.max).toBeDefined();
    });

    it("creates larger geometry for larger socket diameter", () => {
      const smallGeometry = createVerticalSocketGeometry({ socketDiameter: 10 });
      const largeGeometry = createVerticalSocketGeometry({ socketDiameter: 25 });

      smallGeometry.computeBoundingBox();
      largeGeometry.computeBoundingBox();

      // Calculate size from bounding box min/max
      const smallBox = smallGeometry.boundingBox!;
      const largeBox = largeGeometry.boundingBox!;

      const smallVolume =
        (smallBox.max.x - smallBox.min.x) *
        (smallBox.max.y - smallBox.min.y) *
        (smallBox.max.z - smallBox.min.z);
      const largeVolume =
        (largeBox.max.x - largeBox.min.x) *
        (largeBox.max.y - largeBox.min.y) *
        (largeBox.max.z - largeBox.min.z);

      // Larger diameter should produce larger volume
      expect(largeVolume).toBeGreaterThan(smallVolume);
    });

    it("handles minimum socket diameter", () => {
      const geometry = createVerticalSocketGeometry({ socketDiameter: 5 });
      expect(isBufferGeometry(geometry)).toBe(true);
      expect(geometry.getAttribute("position")).toBeDefined();
    });

    it("handles maximum socket diameter", () => {
      const geometry = createVerticalSocketGeometry({ socketDiameter: 28 });
      expect(isBufferGeometry(geometry)).toBe(true);
      expect(geometry.getAttribute("position")).toBeDefined();
    });
  });

  describe("createHorizontalSocketGeometry", () => {
    it("returns a BufferGeometry", () => {
      const geometry = createHorizontalSocketGeometry({
        socketDiameter: 15,
        socketLength: 50,
        labelPosition: "top",
      });
      expect(isBufferGeometry(geometry)).toBe(true);
    });

    it("creates geometry with position attribute", () => {
      const geometry = createHorizontalSocketGeometry({
        socketDiameter: 15,
        socketLength: 50,
        labelPosition: "top",
      });
      expect(geometry.getAttribute("position")).toBeDefined();
    });

    it("creates geometry with normal attribute", () => {
      const geometry = createHorizontalSocketGeometry({
        socketDiameter: 15,
        socketLength: 50,
        labelPosition: "bottom",
      });
      expect(geometry.getAttribute("normal")).toBeDefined();
    });

    it("creates geometry with bounding box", () => {
      const geometry = createHorizontalSocketGeometry({
        socketDiameter: 15,
        socketLength: 50,
        labelPosition: "top",
      });
      geometry.computeBoundingBox();
      expect(geometry.boundingBox).not.toBeNull();
      expect(geometry.boundingBox!.min).toBeDefined();
      expect(geometry.boundingBox!.max).toBeDefined();
    });

    it("creates larger geometry for larger socket diameter", () => {
      const smallGeometry = createHorizontalSocketGeometry({
        socketDiameter: 10,
        socketLength: 50,
        labelPosition: "top",
      });
      const largeGeometry = createHorizontalSocketGeometry({
        socketDiameter: 25,
        socketLength: 50,
        labelPosition: "top",
      });

      smallGeometry.computeBoundingBox();
      largeGeometry.computeBoundingBox();

      const smallBox = smallGeometry.boundingBox!;
      const largeBox = largeGeometry.boundingBox!;

      const smallVolume =
        (smallBox.max.x - smallBox.min.x) *
        (smallBox.max.y - smallBox.min.y) *
        (smallBox.max.z - smallBox.min.z);
      const largeVolume =
        (largeBox.max.x - largeBox.min.x) *
        (largeBox.max.y - largeBox.min.y) *
        (largeBox.max.z - largeBox.min.z);

      expect(largeVolume).toBeGreaterThan(smallVolume);
    });

    it("handles top label position", () => {
      const geometry = createHorizontalSocketGeometry({
        socketDiameter: 15,
        socketLength: 50,
        labelPosition: "top",
      });
      expect(isBufferGeometry(geometry)).toBe(true);
      expect(geometry.getAttribute("position")).toBeDefined();
    });

    it("handles bottom label position", () => {
      const geometry = createHorizontalSocketGeometry({
        socketDiameter: 15,
        socketLength: 50,
        labelPosition: "bottom",
      });
      expect(isBufferGeometry(geometry)).toBe(true);
      expect(geometry.getAttribute("position")).toBeDefined();
    });

    it("handles minimum socket length", () => {
      const geometry = createHorizontalSocketGeometry({
        socketDiameter: 15,
        socketLength: 20,
        labelPosition: "top",
      });
      expect(isBufferGeometry(geometry)).toBe(true);
      expect(geometry.getAttribute("position")).toBeDefined();
    });

    it("handles maximum socket length (clamped at 66)", () => {
      const geometry = createHorizontalSocketGeometry({
        socketDiameter: 15,
        socketLength: 100, // Should be clamped
        labelPosition: "top",
      });
      expect(isBufferGeometry(geometry)).toBe(true);
      expect(geometry.getAttribute("position")).toBeDefined();
    });

    it("produces geometries for different label positions", () => {
      // Both should produce valid geometries
      const topGeometry = createHorizontalSocketGeometry({
        socketDiameter: 15,
        socketLength: 50,
        labelPosition: "top",
      });
      const bottomGeometry = createHorizontalSocketGeometry({
        socketDiameter: 15,
        socketLength: 50,
        labelPosition: "bottom",
      });

      // Both should be valid geometries with position attributes
      expect(isBufferGeometry(topGeometry)).toBe(true);
      expect(isBufferGeometry(bottomGeometry)).toBe(true);
      expect(topGeometry.getAttribute("position")).toBeDefined();
      expect(bottomGeometry.getAttribute("position")).toBeDefined();
    });
  });

  describe("geometry dimensions", () => {
    it("horizontal socket is longer than vertical socket", () => {
      const verticalGeometry = createVerticalSocketGeometry({ socketDiameter: 15 });
      const horizontalGeometry = createHorizontalSocketGeometry({
        socketDiameter: 15,
        socketLength: 50,
        labelPosition: "top",
      });

      verticalGeometry.computeBoundingBox();
      horizontalGeometry.computeBoundingBox();

      const verticalBox = verticalGeometry.boundingBox!;
      const horizontalBox = horizontalGeometry.boundingBox!;

      // Calculate dimensions from bounding box
      const verticalDims = {
        x: verticalBox.max.x - verticalBox.min.x,
        y: verticalBox.max.y - verticalBox.min.y,
        z: verticalBox.max.z - verticalBox.min.z,
      };
      const horizontalDims = {
        x: horizontalBox.max.x - horizontalBox.min.x,
        y: horizontalBox.max.y - horizontalBox.min.y,
        z: horizontalBox.max.z - horizontalBox.min.z,
      };

      // The max dimension of horizontal should be larger
      const verticalMaxDim = Math.max(verticalDims.x, verticalDims.y, verticalDims.z);
      const horizontalMaxDim = Math.max(
        horizontalDims.x,
        horizontalDims.y,
        horizontalDims.z
      );
      expect(horizontalMaxDim).toBeGreaterThan(verticalMaxDim);
    });
  });
});
