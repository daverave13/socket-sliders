import { describe, it, expect } from "vitest";
import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import * as THREE from "three";
import { STLLoader } from "three/examples/jsm/loaders/STLLoader.js";
import { splitLabelGeometry } from "~/lib/stl-label-split";
import { catalogItems, isMetricItem } from "~/lib/catalog-data";

const STL_DIR = join(__dirname, "../../public/STL");

const load = (file: string) => {
  const buf = readFileSync(join(STL_DIR, file));
  return new STLLoader().parse(
    buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength)
  );
};

describe("splitLabelGeometry", () => {
  const sliderFiles = readdirSync(STL_DIR).filter((f) => f.startsWith("slider-"));

  it.each(sliderFiles)("splits %s into a body and a raised label", (file) => {
    const source = load(file);
    const split = splitLabelGeometry(source);

    expect(split.getAttribute("position").count).toBe(
      source.getAttribute("position").count
    );
    expect(split.groups).toHaveLength(2);
    const [body, label] = split.groups;
    expect(body.count).toBeGreaterThan(label.count);
    expect(label.count).toBeGreaterThan(0);

    // Every label vertex sits on or above the body's top face
    const pos = split.getAttribute("position");
    let bodyTop = -Infinity;
    for (let i = 0; i < body.count; i++) bodyTop = Math.max(bodyTop, pos.getZ(i));
    for (let i = label.start; i < label.start + label.count; i++) {
      expect(pos.getZ(i)).toBeGreaterThanOrEqual(bodyTop - 1e-3);
    }
  });

  it("puts everything in the body when there is no raised label", () => {
    const box = new THREE.BoxGeometry(10, 10, 10).toNonIndexed();
    const split = splitLabelGeometry(box);
    expect(split.groups).toEqual([
      { start: 0, count: box.getAttribute("position").count, materialIndex: 0 },
    ]);
  });
});

describe("isMetricItem", () => {
  it("tells metric sliders from SAE sliders", () => {
    const byId = (pattern: RegExp) =>
      catalogItems.filter((i) => i.category === "slider" && pattern.test(i.name));
    expect(byId(/\dmm$/).every(isMetricItem)).toBe(true);
    expect(byId(/"$/).some(isMetricItem)).toBe(false);
    expect(byId(/\dmm$/).length).toBeGreaterThan(0);
    expect(byId(/"$/).length).toBeGreaterThan(0);
  });
});
