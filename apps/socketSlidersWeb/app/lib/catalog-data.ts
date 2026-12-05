import catalogJson from "./catalog.json";

interface CatalogItemBase {
  id: string;
  name: string;
  description: string;
  stlPath: string;
  /** MakerWorld link; empty string until the model is published. */
  downloadUrl: string;
}

export interface RailItem extends CatalogItemBase {
  category: "rail";
  // Width (1x/2x) comes from the file name; see railWidthUnits. Other variants
  // (e.g. magnet-embedded) will be described by optional fields here; add a
  // matching key to RailFilters and a case in filterRails.
}

export interface SliderItem extends CatalogItemBase {
  category: "slider";
  /** Nominal socket size, e.g. "10mm" or "3/8in". */
  size?: string;
  /** Outer diameter (mm) the slider's hole is sized for. */
  outerDiameterMm?: number;
}

/**
 * Generator URL pre-filled from a catalog item: a slider's size and outer
 * diameter, or the horizontal orientation for double-wide (2x) rails.
 */
export function generatorLinkFor(item: CatalogItem): string {
  if (item.category !== "slider") {
    return railWidthUnits(item) === 2 ? "/generators?orientation=horizontal" : "/generators";
  }
  const params = new URLSearchParams();
  if (item.size) params.set("size", item.size);
  if (item.outerDiameterMm) params.set("od", String(item.outerDiameterMm));
  const query = params.toString();
  return query ? `/generators?${query}` : "/generators";
}

export type CatalogItem = RailItem | SliderItem;

export const catalogItems: CatalogItem[] = catalogJson as CatalogItem[];

export const railItems: RailItem[] = catalogItems.filter(
  (item): item is RailItem => item.category === "rail"
);

export const sliderItems: SliderItem[] = catalogItems.filter(
  (item): item is SliderItem => item.category === "slider"
);

/** Metric items have a millimetre size in their file name (e.g. "-10mm.stl"); SAE ones use inches. */
export const isMetricItem = (item: CatalogItem): boolean =>
  /\dmm\.stl$/i.test(item.stlPath);

export type MeasurementSystem = "metric" | "imperial";

export const measurementSystemOf = (item: SliderItem): MeasurementSystem =>
  isMetricItem(item) ? "metric" : "imperial";

/** Case-insensitive match against an item's name and description. */
export function matchesQuery(item: CatalogItem, query: string): boolean {
  const q = query.trim().toLowerCase();
  if (!q) return true;
  return (
    item.name.toLowerCase().includes(q) ||
    item.description.toLowerCase().includes(q)
  );
}

export interface SliderFilters {
  query: string;
  system: MeasurementSystem | "all";
}

export function filterSliders(items: SliderItem[], filters: SliderFilters): SliderItem[] {
  return items.filter(
    (item) =>
      (filters.system === "all" || measurementSystemOf(item) === filters.system) &&
      matchesQuery(item, filters.query)
  );
}

/** Single (1x) rails hold vertical sliders; double (2x) rails hold horizontal ones. */
export type RailWidth = "single" | "double";

export const railWidthOf = (item: RailItem): RailWidth =>
  railWidthUnits(item) === 2 ? "double" : "single";

export interface RailFilters {
  query: string;
  width?: RailWidth | "all";
}

export function filterRails(items: RailItem[], filters: RailFilters): RailItem[] {
  const width = filters.width ?? "all";
  return items.filter(
    (item) =>
      (width === "all" || railWidthOf(item) === width) && matchesQuery(item, filters.query)
  );
}

const MM_PER_INCH = 25.4;

/**
 * Nominal socket size in millimetres, parsed from the file name
 * ("-10mm.stl", "-7-16in.stl", "-1in.stl"). NaN if unrecognised.
 */
export function sliderSizeMm(item: SliderItem): number {
  const mm = item.stlPath.match(/-(\d+(?:\.\d+)?)mm\.stl$/i);
  if (mm) return Number(mm[1]);
  const fraction = item.stlPath.match(/-(\d+)-(\d+)in\.stl$/i);
  if (fraction) return (Number(fraction[1]) / Number(fraction[2])) * MM_PER_INCH;
  const whole = item.stlPath.match(/-(\d+(?:\.\d+)?)in\.stl$/i);
  if (whole) return Number(whole[1]) * MM_PER_INCH;
  return NaN;
}

const railFootprint = (item: RailItem) => item.stlPath.match(/(\d+)x(\d+)/i);

/** Rail width in Gridfinity units, the "2" in "2x4" in the file name. NaN if unrecognised. */
export function railWidthUnits(item: RailItem): number {
  const match = railFootprint(item);
  return match ? Number(match[1]) : NaN;
}

/** Rail length in Gridfinity units, the "4" in "2x4" in the file name. NaN if unrecognised. */
export function railLengthUnits(item: RailItem): number {
  const match = railFootprint(item);
  return match ? Number(match[2]) : NaN;
}

export interface SortOption<T extends string> {
  value: T;
  label: string;
}

export type SliderSort = "system" | "size-asc" | "size-desc" | "available";
export type RailSort = "length-asc" | "length-desc" | "available";

export const SLIDER_SORTS: SortOption<SliderSort>[] = [
  { value: "system", label: "Metric, then imperial" },
  { value: "size-asc", label: "Size: small to large" },
  { value: "size-desc", label: "Size: large to small" },
  { value: "available", label: "On MakerWorld first" },
];

export const RAIL_SORTS: SortOption<RailSort>[] = [
  { value: "length-asc", label: "Length: short to long" },
  { value: "length-desc", label: "Length: long to short" },
  { value: "available", label: "On MakerWorld first" },
];

export const DEFAULT_SLIDER_SORT: SliderSort = "system";
export const DEFAULT_RAIL_SORT: RailSort = "length-asc";

type Comparator<T> = (a: T, b: T) => number;

/** Unrecognised (NaN) values sort last. */
const byNumber =
  <T,>(key: (item: T) => number, direction: 1 | -1 = 1): Comparator<T> =>
  (a, b) => {
    const x = key(a);
    const y = key(b);
    if (Number.isNaN(x) || Number.isNaN(y)) return Number(Number.isNaN(x)) - Number(Number.isNaN(y));
    return (x - y) * direction;
  };

const chain =
  <T,>(...comparators: Comparator<T>[]): Comparator<T> =>
  (a, b) => {
    for (const compare of comparators) {
      const result = compare(a, b);
      if (result !== 0) return result;
    }
    return 0;
  };

const availableFirst: Comparator<CatalogItem> = (a, b) =>
  Number(!a.downloadUrl) - Number(!b.downloadUrl);

const metricFirst: Comparator<SliderItem> = (a, b) =>
  Number(!isMetricItem(a)) - Number(!isMetricItem(b));

const SLIDER_COMPARATORS: Record<SliderSort, Comparator<SliderItem>> = {
  system: chain(metricFirst, byNumber(sliderSizeMm)),
  "size-asc": byNumber(sliderSizeMm),
  "size-desc": byNumber(sliderSizeMm, -1),
  available: chain(availableFirst, metricFirst, byNumber(sliderSizeMm)),
};

// Single-wide rails before double-wide, so each width stays grouped
const byRailWidth = byNumber(railWidthUnits);

const RAIL_COMPARATORS: Record<RailSort, Comparator<RailItem>> = {
  "length-asc": chain(byRailWidth, byNumber(railLengthUnits)),
  "length-desc": chain(byRailWidth, byNumber(railLengthUnits, -1)),
  available: chain(availableFirst, byRailWidth, byNumber(railLengthUnits)),
};

export const sortSliders = (items: SliderItem[], sort: SliderSort): SliderItem[] =>
  [...items].sort(SLIDER_COMPARATORS[sort]);

export const sortRails = (items: RailItem[], sort: RailSort): RailItem[] =>
  [...items].sort(RAIL_COMPARATORS[sort]);
