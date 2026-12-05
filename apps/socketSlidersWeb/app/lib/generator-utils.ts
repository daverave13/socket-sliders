import type {
  SocketConfig,
  MeasurementUnit,
  SocketOrientation,
  LabelPosition,
  HorizontalLabelPosition,
  LabelStyle,
} from "@socketSliders/shared";

// Available imperial sizes (sorted by actual size)
// These correspond to DXF labels in app/data/labels.json
export const IMPERIAL_SIZES = [
  { value: "1/4", label: '1/4"', numerator: 1, denominator: 4 },
  { value: "5/16", label: '5/16"', numerator: 5, denominator: 16 },
  { value: "11/32", label: '11/32"', numerator: 11, denominator: 32 },
  { value: "3/8", label: '3/8"', numerator: 3, denominator: 8 },
  { value: "13/32", label: '13/32"', numerator: 13, denominator: 32 },
  { value: "7/16", label: '7/16"', numerator: 7, denominator: 16 },
  { value: "1/2", label: '1/2"', numerator: 1, denominator: 2 },
  { value: "11/16", label: '11/16"', numerator: 11, denominator: 16 },
  { value: "3/4", label: '3/4"', numerator: 3, denominator: 4 },
  { value: "13/16", label: '13/16"', numerator: 13, denominator: 16 },
  { value: "7/8", label: '7/8"', numerator: 7, denominator: 8 },
];

// Form state for a single socket config card
export interface ConfigCardState {
  id: string;
  expanded: boolean;
  orientation: SocketOrientation;
  isMetric: boolean;
  nominalMetric: string;
  nominalImperial: string; // e.g., "3/8"
  labelStyle: LabelStyle; // "styled" (DXF) or "plain" (text)
  outerDiameter: string;
  outerDiameterUnit: MeasurementUnit;
  length: string;
  lengthUnit: MeasurementUnit;
  labelPosition: LabelPosition;
  horizontalLabelPosition: HorizontalLabelPosition;
  socketColor: string; // preview socket color (empty = default)
  labelColor: string; // preview label color
}

// Create a new empty config card
export const createEmptyCard = (expanded = true): ConfigCardState => ({
  id: crypto.randomUUID(),
  expanded,
  orientation: "vertical",
  isMetric: true,
  nominalMetric: "",
  nominalImperial: "",
  labelStyle: "styled",
  outerDiameter: "",
  outerDiameterUnit: "mm",
  length: "",
  lengthUnit: "mm",
  labelPosition: "topLeft",
  horizontalLabelPosition: "bottom",
  socketColor: "", // empty = use default based on metric/imperial
  labelColor: DEFAULT_LABEL_COLOR,
});

export const METRIC_SIZES = Array.from({ length: 22 }, (_, i) => i + 1);
export const MAX_OUTER_DIAMETER_MM = 28; // asserted by templates/vertical-socket.scad

/**
 * Builds the first config card from Generator URL params, so links from the
 * catalog arrive pre-filled. Recognised params:
 * - size: nominal socket size, "10mm" or "3/8in"
 * - od: outer diameter in mm
 * - orientation: "vertical" or "horizontal" (the 2x rails link here with horizontal)
 * Unrecognised or out-of-range values are ignored (the field stays empty).
 */
export const cardFromSearchParams = (params: URLSearchParams): ConfigCardState => {
  const card = createEmptyCard();

  const orientation = params.get("orientation")?.trim().toLowerCase();
  if (orientation === "vertical" || orientation === "horizontal") {
    card.orientation = orientation;
  }

  const size = params.get("size")?.trim().toLowerCase() ?? "";
  const metric = size.match(/^(\d+)mm$/);
  const imperial = size.match(/^(\d+\/\d+)in$/);
  if (metric && METRIC_SIZES.includes(Number(metric[1]))) {
    card.isMetric = true;
    card.nominalMetric = String(Number(metric[1]));
  } else if (imperial && IMPERIAL_SIZES.some((s) => s.value === imperial[1])) {
    card.isMetric = false;
    card.nominalImperial = imperial[1];
  }

  const od = Number(params.get("od"));
  if (params.get("od") && od > 0 && od <= MAX_OUTER_DIAMETER_MM) {
    card.outerDiameter = String(od);
    card.outerDiameterUnit = "mm";
  }

  return card;
};

// Build SocketConfig from card state
export const buildSocketConfig = (card: ConfigCardState): SocketConfig => {
  // Parse imperial fraction if needed
  const imperialSize = IMPERIAL_SIZES.find((s) => s.value === card.nominalImperial);

  return {
    orientation: card.orientation,
    isMetric: card.isMetric,
    ...(card.isMetric
      ? { nominalMetric: parseInt(card.nominalMetric) }
      : {
          nominalNumerator: imperialSize?.numerator ?? 0,
          nominalDenominator: imperialSize?.denominator ?? 1,
          labelStyle: card.labelStyle,
        }),
    outerDiameter: {
      value: parseFloat(card.outerDiameter),
      unit: card.outerDiameterUnit,
    },
    // Colours of the two parts in the generated 3MF (empty = default)
    ...(card.socketColor ? { socketColor: card.socketColor } : {}),
    ...(card.labelColor ? { labelColor: card.labelColor } : {}),
    ...(card.orientation === "horizontal"
      ? {
          length: {
            value: parseFloat(card.length),
            unit: card.lengthUnit,
          },
          labelPosition: card.horizontalLabelPosition,
        }
      : { labelPosition: card.labelPosition }),
  } as SocketConfig;
};

// Format card for collapsed display
export const formatCardSummary = (card: ConfigCardState): string => {
  if (!card.outerDiameter) return "New socket configuration";

  const sizeLabel = card.isMetric
    ? card.nominalMetric
      ? `${card.nominalMetric}mm`
      : "?"
    : card.nominalImperial || "?";

  if (card.orientation === "horizontal") {
    return `Horizontal ${sizeLabel}`;
  }
  return `Vertical ${sizeLabel} (${card.labelPosition})`;
};

// Check if a card has valid data for submission
export const isCardValid = (card: ConfigCardState): boolean => {
  if (!card.outerDiameter) return false;
  if (card.outerDiameter && parseFloat(card.outerDiameter) > 28) return false;
  if (!card.isMetric && !card.nominalImperial) return false;
  if (card.orientation === "horizontal" && !card.length) return false;
  return true;
};

// Default socket colors when none is chosen
export const DEFAULT_METRIC_SOCKET_COLOR = "#4a90d9";
export const DEFAULT_IMPERIAL_SOCKET_COLOR = "#d94a4a";
export const DEFAULT_LABEL_COLOR = "#fcfcfc";

export const defaultSocketColor = (isMetric: boolean): string =>
  isMetric ? DEFAULT_METRIC_SOCKET_COLOR : DEFAULT_IMPERIAL_SOCKET_COLOR;

// Colors shared by every slider when global colors are enabled
export interface GlobalColorState {
  enabled: boolean;
  socketColor: string; // empty = default based on metric/imperial
  labelColor: string;
}

export const createGlobalColors = (): GlobalColorState => ({
  enabled: false,
  socketColor: "",
  labelColor: DEFAULT_LABEL_COLOR,
});

// The card as it should be previewed/submitted: global colors override the
// card's own colors when enabled
export const applyGlobalColors = (
  card: ConfigCardState,
  global: GlobalColorState
): ConfigCardState =>
  global.enabled
    ? { ...card, socketColor: global.socketColor, labelColor: global.labelColor }
    : card;

// Generate a random hex color
export const randomColor = (): string => {
  return '#' + Math.floor(Math.random() * 16777215).toString(16).padStart(6, '0');
};
