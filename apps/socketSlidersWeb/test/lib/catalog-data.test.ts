import { describe, it, expect } from "vitest";
import {
  catalogItems,
  railItems,
  sliderItems,
  filterRails,
  filterSliders,
  generatorLinkFor,
  measurementSystemOf,
  railLengthUnits,
  railWidthUnits,
  railWidthOf,
  sliderSizeMm,
  sortRails,
  sortSliders,
  type RailItem,
  type SliderItem,
} from "~/lib/catalog-data";

const slider = (id: string, stlPath: string, name = id): SliderItem => ({
  id,
  name,
  category: "slider",
  description: "",
  stlPath,
  downloadUrl: "",
});

describe("catalog partitions", () => {
  it("splits every item into exactly one of rails or sliders", () => {
    expect(railItems.length + sliderItems.length).toBe(catalogItems.length);
    expect(railItems.every((item) => item.category === "rail")).toBe(true);
    expect(sliderItems.every((item) => item.category === "slider")).toBe(true);
  });
});

describe("filterSliders", () => {
  const items = [
    slider("m10", "/STL/slider-vertical-10mm.stl", "10mm Slider"),
    slider("i38", "/STL/slider-vertical-3-8in.stl", "3/8in Slider"),
  ];

  it("classifies sliders by measurement system", () => {
    expect(items.map(measurementSystemOf)).toEqual(["metric", "imperial"]);
  });

  it("filters by measurement system", () => {
    expect(filterSliders(items, { query: "", system: "all" })).toHaveLength(2);
    expect(filterSliders(items, { query: "", system: "metric" }).map((i) => i.id)).toEqual(["m10"]);
    expect(filterSliders(items, { query: "", system: "imperial" }).map((i) => i.id)).toEqual(["i38"]);
  });

  it("combines search query with the system filter", () => {
    expect(filterSliders(items, { query: "3/8", system: "all" }).map((i) => i.id)).toEqual(["i38"]);
    expect(filterSliders(items, { query: "3/8", system: "metric" })).toEqual([]);
  });

  it("finds both systems in the real catalog", () => {
    expect(filterSliders(sliderItems, { query: "", system: "metric" }).length).toBeGreaterThan(0);
    expect(filterSliders(sliderItems, { query: "", system: "imperial" }).length).toBeGreaterThan(0);
  });
});

describe("filterRails", () => {
  it("matches rails by name, case-insensitively", () => {
    const result = filterRails(railItems, { query: "RAIL 1X1" });
    expect(result.map((i) => i.id)).toEqual(["rail-1x1"]);
  });

  it("filters by rail width", () => {
    const single = filterRails(railItems, { query: "", width: "single" });
    const double = filterRails(railItems, { query: "", width: "double" });
    expect(single.length).toBeGreaterThan(0);
    expect(double.map((i) => i.id)).toEqual([
      "rail-2x1", "rail-2x2", "rail-2x3", "rail-2x4", "rail-2x5", "rail-2x6",
    ]);
    expect(single.length + double.length).toBe(railItems.length);
    expect(filterRails(railItems, { query: "", width: "all" })).toHaveLength(railItems.length);
  });
});

const rail = (id: string, stlPath: string, downloadUrl = ""): RailItem => ({
  id,
  name: id,
  category: "rail",
  description: "",
  stlPath,
  downloadUrl,
});

describe("size parsing", () => {
  it("reads millimetre, fractional-inch and whole-inch slider sizes", () => {
    expect(sliderSizeMm(slider("a", "/STL/slider-vertical-10mm.stl"))).toBe(10);
    expect(sliderSizeMm(slider("b", "/STL/slider-vertical-1-2in.stl"))).toBeCloseTo(12.7);
    expect(sliderSizeMm(slider("c", "/STL/slider-vertical-1in.stl"))).toBeCloseTo(25.4);
    expect(sliderSizeMm(slider("d", "/STL/odd.stl"))).toBeNaN();
  });

  it("reads rail width and length", () => {
    const r = rail("r", "/STL/gridfinity - rail 2x4.stl");
    expect(railWidthUnits(r)).toBe(2);
    expect(railLengthUnits(r)).toBe(4);
    expect(railWidthOf(r)).toBe("double");
    expect(railWidthOf(rail("s", "/STL/gridfinity - rail 1x4.stl"))).toBe("single");
    expect(railLengthUnits(rail("x", "/STL/odd.stl"))).toBeNaN();
  });

  it("parses every catalog item", () => {
    expect(sliderItems.every((i) => !Number.isNaN(sliderSizeMm(i)))).toBe(true);
    expect(railItems.every((i) => !Number.isNaN(railLengthUnits(i)))).toBe(true);
    expect(railItems.every((i) => [1, 2].includes(railWidthUnits(i)))).toBe(true);
  });
});

describe("sortSliders", () => {
  const items = [
    slider("i12", "/STL/slider-vertical-1-2in.stl"), // 12.7mm
    slider("m14", "/STL/slider-vertical-14mm.stl"),
    slider("m8", "/STL/slider-vertical-8mm.stl"),
    slider("i14", "/STL/slider-vertical-1-4in.stl"), // 6.35mm
  ];
  items[2].downloadUrl = "https://example.com";
  const ids = (list: SliderItem[]) => list.map((i) => i.id);

  it("groups metric first, each ascending", () => {
    expect(ids(sortSliders(items, "system"))).toEqual(["m8", "m14", "i14", "i12"]);
  });

  it("sorts by size across systems", () => {
    expect(ids(sortSliders(items, "size-asc"))).toEqual(["i14", "m8", "i12", "m14"]);
    expect(ids(sortSliders(items, "size-desc"))).toEqual(["m14", "i12", "m8", "i14"]);
  });

  it("puts published items first", () => {
    expect(ids(sortSliders(items, "available"))[0]).toBe("m8");
  });

  it("does not mutate its input", () => {
    const before = ids(items);
    sortSliders(items, "size-desc");
    expect(ids(items)).toEqual(before);
  });
});

describe("sortRails", () => {
  const items = [
    rail("r3", "/STL/gridfinity - rail 1x3.stl"),
    rail("r1", "/STL/gridfinity - rail 1x1.stl"),
    rail("r2", "/STL/gridfinity - rail 1x2.stl", "https://example.com"),
  ];
  const ids = (list: RailItem[]) => list.map((i) => i.id);

  it("sorts by length", () => {
    expect(ids(sortRails(items, "length-asc"))).toEqual(["r1", "r2", "r3"]);
    expect(ids(sortRails(items, "length-desc"))).toEqual(["r3", "r2", "r1"]);
  });

  it("puts published rails first, then by length", () => {
    expect(ids(sortRails(items, "available"))).toEqual(["r2", "r1", "r3"]);
  });

  it("keeps single-wide rails before double-wide ones", () => {
    const mixed = [
      rail("d3", "/STL/gridfinity - rail 2x3.stl"),
      rail("s6", "/STL/gridfinity - rail 1x6.stl"),
      rail("d1", "/STL/gridfinity - rail 2x1.stl"),
      rail("s2", "/STL/gridfinity - rail 1x2.stl"),
    ];
    expect(ids(sortRails(mixed, "length-asc"))).toEqual(["s2", "s6", "d1", "d3"]);
    expect(ids(sortRails(mixed, "length-desc"))).toEqual(["s6", "s2", "d3", "d1"]);
  });
});

describe("generatorLinkFor", () => {
  it("passes a slider's size and outer diameter to the Generator", () => {
    const item = { ...slider("s", "/STL/slider-vertical-3-8in.stl"), size: "3/8in", outerDiameterMm: 17.5 };
    const url = new URL(generatorLinkFor(item), "http://x");
    expect(url.pathname).toBe("/generators");
    expect(url.searchParams.get("size")).toBe("3/8in");
    expect(url.searchParams.get("od")).toBe("17.5");
  });

  it("links plainly when there's nothing to pre-fill", () => {
    expect(generatorLinkFor(slider("s", "/STL/x.stl"))).toBe("/generators");
    expect(generatorLinkFor(railItems[0])).toBe("/generators");
  });

  it("opens the Generator on horizontal sliders for double-wide rails", () => {
    expect(generatorLinkFor(rail("d", "/STL/gridfinity - rail 2x3.stl"))).toBe(
      "/generators?orientation=horizontal"
    );
  });

  it("every catalog slider has a size and outer diameter", () => {
    for (const item of sliderItems) {
      expect(item.size).toMatch(/^(\d+mm|\d+\/\d+in)$/);
      expect(item.outerDiameterMm).toBeGreaterThan(0);
    }
  });
});
