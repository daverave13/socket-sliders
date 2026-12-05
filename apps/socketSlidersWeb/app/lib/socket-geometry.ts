import * as THREE from "three";
import { CSG } from "three-csg-ts";
import { horizontalHoleLength, horizontalHoleStart } from "./label-layout";

export interface VerticalSocketParams {
  socketDiameter: number; // mm
}

export interface HorizontalSocketParams {
  socketDiameter: number; // mm
  socketLength: number; // mm
  labelPosition: "top" | "bottom";
}

export interface SingleWideRailParams {
  railLength: number; // mm - extrusion length of the rail
  sliderWidth: number; // mm - width of slider channel (socketDiameter + 0.75 + 2)
}

export interface DoubleWideRailParams {
  railLength: number; // mm - extrusion length of the rail
  sliderWidth: number; // mm - width of slider channel (socketDiameter + 0.75 + 2)
}

// Rail constants
const RAIL = {
  wallThickness: 3, // mm - wall thickness on sides
  clearance: 0.5, // mm - clearance for sliding fit
};

// Slider profile (from vertical-socket.scad / horizontal-socket.scad).
// Label-side-up design: the top overhang is a 45-degree flare rather than a
// flat ledge so the slider prints with its raised label facing up.
export interface SliderProfile {
  H: number; // total height; the label sits on top at z = H
  topL: number; // width of the top face
  bottomL: number; // width of the base
  neckHalf: number; // half-width of the narrow neck the rail grips
  topLipH: number; // vertical wall below the top face
  flareRun: number; // 45-degree flare from the neck out to the top lip
  botWallH: number; // vertical wall at the base
  botChamfer: number; // 45-degree chamfer from the base in to the neck
}

const PROFILE_COMMON = {
  H: 11.6,
  topLipH: 2.6464,
  flareRun: 3.4854,
  botWallH: 1.2464,
  botChamfer: 1.9854,
};

export const VERTICAL: SliderProfile = {
  ...PROFILE_COMMON,
  topL: 40.88,
  bottomL: 37.88,
  neckHalf: 16.9546,
};

// Horizontal sliders ride in the double-wide (2x) rails. That channel is 0.1mm
// narrower than a 1x channel plus one Gridfinity unit, so every width here is
// VERTICAL + 41.9mm, giving the same sliding clearance as vertical sliders.
export const HORIZONTAL: SliderProfile = {
  ...PROFILE_COMMON,
  topL: 82.78,
  bottomL: 79.78,
  neckHalf: 37.9046,
};

/** Outline of the slider cross-section, as [x, y] points (y up). */
export function sliderSilhouettePoints(p: SliderProfile): [number, number][] {
  const cx = p.topL / 2;
  const halfBottom = p.bottomL / 2;
  const flareBottom = p.H - p.topLipH - p.flareRun;
  const neckBottom = p.botWallH + p.botChamfer;
  return [
    [0, p.H],
    [p.topL, p.H],
    [p.topL, p.H - p.topLipH],
    [cx + p.neckHalf, flareBottom],
    [cx + p.neckHalf, neckBottom],
    [cx + halfBottom, p.botWallH],
    [cx + halfBottom, 0],
    [cx - halfBottom, 0],
    [cx - halfBottom, p.botWallH],
    [cx - p.neckHalf, neckBottom],
    [cx - p.neckHalf, flareBottom],
    [0, p.H - p.topLipH],
  ];
}

/** 2D silhouette matching the OpenSCAD silhouette_2d() module. */
function createSilhouette(p: SliderProfile): THREE.Shape {
  const [first, ...rest] = sliderSilhouettePoints(p);
  const shape = new THREE.Shape();
  shape.moveTo(...first);
  for (const pt of rest) shape.lineTo(...pt);
  shape.closePath();
  return shape;
}

/**
 * Create vertical socket geometry
 */
export function createVerticalSocketGeometry(
  params: VerticalSocketParams
): THREE.BufferGeometry {
  const { socketDiameter } = params;
  const holeDiameter = socketDiameter + 0.75;
  const sliderWidth = holeDiameter + 2;

  // Create extruded body
  const silhouette = createSilhouette(VERTICAL);
  const extrudeSettings: THREE.ExtrudeGeometryOptions = {
    depth: sliderWidth,
    bevelEnabled: false,
  };
  const bodyGeometry = new THREE.ExtrudeGeometry(silhouette, extrudeSettings);

  // Create hole cylinder
  // In OpenSCAD: positioned at (topL/2, H+1, sliderWidth/2), oriented along Y
  const holeGeometry = new THREE.CylinderGeometry(
    holeDiameter / 2,
    holeDiameter / 2,
    VERTICAL.topL * 2, // long enough to cut through
    64
  );

  // Position the hole
  const holeMesh = new THREE.Mesh(holeGeometry);
  holeMesh.position.set(VERTICAL.topL / 2, VERTICAL.H + 1, sliderWidth / 2);
  holeMesh.updateMatrix();

  // Create body mesh for CSG
  const bodyMesh = new THREE.Mesh(bodyGeometry);
  bodyMesh.updateMatrix();

  // Perform boolean subtraction
  const resultMesh = CSG.subtract(bodyMesh, holeMesh);

  // Apply rotation to match OpenSCAD output: rotate([90, 0, 90])
  // This makes Y become Z (height up)
  const finalGeometry = resultMesh.geometry.clone();
  finalGeometry.rotateX(Math.PI / 2);
  finalGeometry.rotateZ(Math.PI / 2);

  // Center the geometry
  finalGeometry.computeBoundingBox();
  const center = new THREE.Vector3();
  finalGeometry.boundingBox!.getCenter(center);
  finalGeometry.translate(-center.x, -center.y, -center.z);

  return finalGeometry;
}

/**
 * Create horizontal socket geometry
 */
export function createHorizontalSocketGeometry(
  params: HorizontalSocketParams
): THREE.BufferGeometry {
  const { socketDiameter, socketLength, labelPosition } = params;
  const holeDiameter = socketDiameter + 0.75;
  const sliderWidth = holeDiameter + 2;
  const holeLength = horizontalHoleLength(socketLength);

  // Create extruded body
  const silhouette = createSilhouette(HORIZONTAL);
  const extrudeSettings: THREE.ExtrudeGeometryOptions = {
    depth: sliderWidth,
    bevelEnabled: false,
  };
  const bodyGeometry = new THREE.ExtrudeGeometry(silhouette, extrudeSettings);

  // Create hole cylinder
  const holeGeometry = new THREE.CylinderGeometry(
    holeDiameter / 2,
    holeDiameter / 2,
    holeLength,
    64
  );

  // The trough starts at 6.5 or 8.5 depending on label position (as in the .scad)
  const x0 = horizontalHoleStart(labelPosition);
  const holeMesh = new THREE.Mesh(holeGeometry);
  holeMesh.position.set(x0 + holeLength / 2, HORIZONTAL.H + 1, sliderWidth / 2);
  holeMesh.rotation.z = Math.PI / 2; // Orient along X axis
  holeMesh.updateMatrix();

  // Create body mesh for CSG
  const bodyMesh = new THREE.Mesh(bodyGeometry);
  bodyMesh.updateMatrix();

  // Perform boolean subtraction
  const resultMesh = CSG.subtract(bodyMesh, holeMesh);

  // Apply rotation to match OpenSCAD output: rotate([90, 0, 90])
  const finalGeometry = resultMesh.geometry.clone();
  finalGeometry.rotateX(Math.PI / 2);
  finalGeometry.rotateZ(Math.PI / 2);

  // Center the geometry
  finalGeometry.computeBoundingBox();
  const center = new THREE.Vector3();
  finalGeometry.boundingBox!.getCenter(center);
  finalGeometry.translate(-center.x, -center.y, -center.z);

  return finalGeometry;
}

/**
 * Get the top surface height for label positioning
 */
export function getTopSurfaceHeight(
  orientation: "vertical" | "horizontal"
): number {
  return orientation === "vertical" ? VERTICAL.H : HORIZONTAL.H;
}

/**
 * Get the length of the socket body for label positioning
 */
export function getBodyLength(orientation: "vertical" | "horizontal"): number {
  return orientation === "vertical" ? VERTICAL.topL : HORIZONTAL.topL;
}
