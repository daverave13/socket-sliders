import { useMemo, Suspense } from "react";
import { Canvas } from "@react-three/fiber";
import { OrbitControls, Text, Center } from "@react-three/drei";
import * as THREE from "three";
import {
  createVerticalSocketGeometry,
  createHorizontalSocketGeometry,
  getTopSurfaceHeight,
} from "~/lib/socket-geometry";
import {
  LABEL_DEPTH,
  PLAIN_SIZE_IMPERIAL,
  PLAIN_SIZE_METRIC,
  TEXT_EM,
  plainLabelBox,
  sliderLabelPlacement,
  type LabelBox,
} from "~/lib/label-layout";
import type {
  LabelPosition,
  HorizontalLabelPosition,
  LabelStyle,
} from "@socketSliders/shared";
import labelGeometryData from "~/data/labels.json";

// Type definitions for label geometry data
interface LabelPath {
  points: [number, number][];
  isHole: boolean;
}

interface LabelGeometry {
  paths: LabelPath[];
  bounds: {
    minX: number;
    minY: number;
    maxX: number;
    maxY: number;
    width: number;
    height: number;
  };
}

interface LabelGeometryMap {
  [key: string]: LabelGeometry;
}

const labelGeometry = labelGeometryData as unknown as LabelGeometryMap;

// Subset (digits, "m", "/") of the font OpenSCAD uses for plain labels
const PLAIN_LABEL_FONT_URL = "/fonts/LiberationSans-Bold-labels.ttf";

// Convert label text to geometry key
// "10mm" -> "10mm"
// "3/8" or '3/8"' -> "3_over_8"
function labelTextToKey(labelText: string): string {
  if (!labelText) return "";

  // Metric labels pass through
  if (labelText.endsWith("mm")) {
    return labelText;
  }

  // Imperial fractions: "3/8" or '3/8"' -> "3_over_8"
  const fractionMatch = labelText.match(/^(\d+)\/(\d+)"?$/);
  if (fractionMatch) {
    return `${fractionMatch[1]}_over_${fractionMatch[2]}`;
  }

  return "";
}

export interface SocketPreviewProps {
  orientation: "vertical" | "horizontal";
  socketDiameter: number; // in mm
  socketLength?: number; // in mm, for horizontal only
  labelText: string; // e.g., "10mm" or "3/8\""
  labelPosition?: LabelPosition | HorizontalLabelPosition;
  metric: boolean;
  labelStyle?: LabelStyle; // "styled" (DXF) or "plain" (text)
  socketColor?: string; // custom socket color
  labelColor?: string; // custom label color
}

// Socket mesh component
function SocketMesh({
  orientation,
  socketDiameter,
  socketLength = 50,
  labelPosition,
  metric,
  socketColor,
}: {
  orientation: "vertical" | "horizontal";
  socketDiameter: number;
  socketLength?: number;
  labelPosition?: LabelPosition | HorizontalLabelPosition;
  metric?: boolean;
  socketColor?: string;
}) {
  const geometry = useMemo(() => {
    if (orientation === "vertical") {
      return createVerticalSocketGeometry({ socketDiameter });
    }
    return createHorizontalSocketGeometry({
      socketDiameter,
      socketLength,
      labelPosition: labelPosition === "top" ? "top" : "bottom",
    });
  }, [orientation, socketDiameter, socketLength, labelPosition]);

  const defaultColor = metric ? "#4a90d9" : "#d94a4a";

  return (
    <mesh geometry={geometry}>
      <meshStandardMaterial
        color={socketColor || defaultColor}
        roughness={0.3}
        metalness={0.1}
      />
    </mesh>
  );
}

// Check if a point is inside a polygon using ray casting
function pointInPolygon(
  point: [number, number],
  polygon: [number, number][],
): boolean {
  let inside = false;
  const n = polygon.length;
  for (let i = 0, j = n - 1; i < n; j = i++) {
    const xi = polygon[i][0],
      yi = polygon[i][1];
    const xj = polygon[j][0],
      yj = polygon[j][1];
    if (
      yi > point[1] !== yj > point[1] &&
      point[0] < ((xj - xi) * (point[1] - yi)) / (yj - yi) + xi
    ) {
      inside = !inside;
    }
  }
  return inside;
}

// DXF-based extruded label. Raw DXF coordinates are scaled by `scale` and the
// label's own origin is placed at `position` (same transform as the .scad).
function DXFLabel({
  labelKey,
  position,
  scale,
  labelColor = "#fcfcfc",
}: {
  labelKey: string;
  position: [number, number, number];
  scale: number;
  labelColor?: string;
}) {
  const geometry = useMemo(() => {
    const data = labelGeometry[labelKey];
    if (!data || data.paths.length === 0) return null;

    // Separate outer paths from holes
    const outerPaths = data.paths.filter((p) => !p.isHole);
    const holePaths = data.paths.filter((p) => p.isHole);

    if (outerPaths.length === 0) return null;

    const shapes: THREE.Shape[] = [];

    for (const pathData of outerPaths) {
      const points = pathData.points;
      if (points.length < 3) continue;

      const shape = new THREE.Shape();
      shape.moveTo(points[0][0], points[0][1]);
      for (let i = 1; i < points.length; i++) {
        shape.lineTo(points[i][0], points[i][1]);
      }
      shape.closePath();

      // Only add holes that are contained within this shape
      for (const holeData of holePaths) {
        const holePoints = holeData.points;
        if (holePoints.length < 3) continue;

        const holeCentroid: [number, number] = [
          holePoints.reduce((s, p) => s + p[0], 0) / holePoints.length,
          holePoints.reduce((s, p) => s + p[1], 0) / holePoints.length,
        ];
        if (!pointInPolygon(holeCentroid, points)) continue;

        const holePath = new THREE.Path();
        holePath.moveTo(holePoints[0][0], holePoints[0][1]);
        for (let i = 1; i < holePoints.length; i++) {
          holePath.lineTo(holePoints[i][0], holePoints[i][1]);
        }
        holePath.closePath();
        shape.holes.push(holePath);
      }

      shapes.push(shape);
    }

    if (shapes.length === 0) return null;

    return new THREE.ExtrudeGeometry(shapes, {
      depth: LABEL_DEPTH,
      bevelEnabled: false,
    });
  }, [labelKey]);

  if (!geometry) return null;

  return (
    <mesh geometry={geometry} position={position} scale={[scale, scale, 1]}>
      <meshStandardMaterial color={labelColor} />
    </mesh>
  );
}

// Plain text label: same font, size and baseline origin as OpenSCAD's
// text(halign="left", valign="baseline", font="Liberation Sans:style=Bold")
function TextLabel({
  text,
  position,
  fontSize,
  labelColor = "#fcfcfc",
}: {
  text: string;
  position: [number, number, number];
  fontSize: number;
  labelColor?: string;
}) {
  return (
    <Text
      position={position}
      font={PLAIN_LABEL_FONT_URL}
      fontSize={fontSize}
      color={labelColor}
      anchorX="left"
      anchorY="bottom-baseline"
      rotation={[0, 0, 0]}
    >
      {text}
    </Text>
  );
}

// Label component with DXF geometry support and text fallback.
// Placement comes from ~/lib/label-layout, a port of templates/label-layout.scad.
function SocketLabel({
  text,
  position,
  orientation,
  socketDiameter,
  socketLength,
  metric,
  labelStyle = "styled",
  labelColor = "#fcfcfc",
}: {
  text: string;
  position: LabelPosition | HorizontalLabelPosition;
  orientation: "vertical" | "horizontal";
  socketDiameter: number;
  socketLength: number;
  metric: boolean;
  labelStyle?: LabelStyle;
  labelColor?: string;
}) {
  const labelKey = labelTextToKey(text);
  const dxf = labelKey ? labelGeometry[labelKey] : undefined;
  // Fall back to plain text when there is no DXF geometry for this label
  const plain = labelStyle === "plain" || !dxf;
  // The .scad templates print imperial plain labels without the inch mark
  const plainText = text.replace(/"$/, "");
  const plainSize = metric ? PLAIN_SIZE_METRIC : PLAIN_SIZE_IMPERIAL;

  const placement = useMemo(() => {
    if (!text) return null;
    const box: LabelBox = plain
      ? plainLabelBox(plainText, plainSize)
      : {
          minX: dxf!.bounds.minX,
          minY: dxf!.bounds.minY,
          width: dxf!.bounds.width,
          height: dxf!.bounds.height,
        };
    return sliderLabelPlacement({
      orientation,
      socketDiameter,
      socketLength,
      position,
      metric,
      plain,
      box,
    });
  }, [
    text,
    plain,
    plainText,
    plainSize,
    dxf,
    orientation,
    socketDiameter,
    socketLength,
    position,
    metric,
  ]);

  if (!placement) return null;

  // The slider mesh is centred on its bounding box; its top surface is at
  // z = H / 2 and spans sliderWidth (x) by topL (y).
  const x = placement.originX - placement.sliderWidth / 2;
  const y = placement.originY - placement.topL / 2;
  const topZ = getTopSurfaceHeight(orientation) / 2;

  if (plain) {
    return (
      <TextLabel
        text={plainText}
        position={[x, y, topZ + LABEL_DEPTH + 0.02]}
        fontSize={TEXT_EM * plainSize * placement.scale}
        labelColor={labelColor}
      />
    );
  }

  return (
    <DXFLabel
      labelKey={labelKey}
      position={[x, y, topZ]}
      scale={placement.scale}
      labelColor={labelColor}
    />
  );
}

// Loading fallback
function LoadingFallback() {
  return (
    <mesh>
      <boxGeometry args={[10, 10, 10]} />
      <meshStandardMaterial color="#cccccc" wireframe />
    </mesh>
  );
}

export function SocketPreview({
  orientation,
  socketDiameter,
  socketLength,
  labelText,
  labelPosition,
  metric,
  labelStyle,
  socketColor,
  labelColor,
}: SocketPreviewProps) {
  // Don't render if we don't have valid diameter
  const hasValidDiameter = socketDiameter && socketDiameter > 0;

  // Normalise once so the mesh and the label are laid out from the same
  // values (same limits and defaults as the .scad templates).
  const diameter = Math.max(5, Math.min(28, socketDiameter || 15));
  const length = Math.max(20, Math.min(67, socketLength || 50));
  const position: LabelPosition | HorizontalLabelPosition =
    orientation === "vertical"
      ? labelPosition === "bottomLeft"
        ? "bottomLeft"
        : "topLeft"
      : labelPosition === "top"
        ? "top"
        : "bottom";

  return (
    <div
      className={`w-full ${orientation === "vertical" ? "h-96" : "h-[500px]"} bg-slate-100 dark:bg-slate-800 rounded-lg overflow-hidden`}
    >
      {/* Keyed so the camera resets to frame the (much longer) horizontal slider */}
      <Canvas
        key={orientation}
        camera={{
          position: orientation === "vertical" ? [40, 30, 40] : [70, 52, 70],
          fov: 50,
        }}
        gl={{ antialias: true }}
      >
        <ambientLight intensity={0.5} />
        <directionalLight position={[10, 10, 5]} intensity={1} />
        <directionalLight position={[-10, -10, -5]} intensity={0.3} />

        <Suspense fallback={<LoadingFallback />}>
          {hasValidDiameter ? (
            <Center>
              <group>
                <SocketMesh
                  orientation={orientation}
                  socketDiameter={diameter}
                  socketLength={length}
                  labelPosition={position}
                  metric={metric}
                  socketColor={socketColor}
                />
                <SocketLabel
                  text={labelText}
                  position={position}
                  orientation={orientation}
                  socketDiameter={diameter}
                  socketLength={length}
                  metric={metric}
                  labelStyle={labelStyle}
                  labelColor={labelColor}
                />
              </group>
            </Center>
          ) : (
            <Text
              position={[0, 0, 0]}
              fontSize={3}
              color="#666666"
              anchorX="center"
              anchorY="middle"
            >
              Enter dimensions to preview
            </Text>
          )}
        </Suspense>

        <OrbitControls enablePan={false} minDistance={20} maxDistance={160} />
      </Canvas>
    </div>
  );
}
