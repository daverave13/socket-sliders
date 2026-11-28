import * as THREE from "three";

const EPS = 1e-3;

/**
 * Catalog slider STLs are a single merged mesh: the slider body with its label
 * raised on top. Reorders the triangles so the body comes first and the label
 * second, and adds two geometry groups (0 = body, 1 = label) so each can be
 * given its own material.
 *
 * The label is every triangle lying entirely at or above the body's top face
 * and rising above it. The top face height is the lowest point of any triangle
 * that touches the highest point of the mesh.
 *
 * Expects non-indexed geometry (what STLLoader produces). If no raised label is
 * found, the whole mesh goes in the body group.
 */
export function splitLabelGeometry(
  geometry: THREE.BufferGeometry
): THREE.BufferGeometry {
  const position = geometry.getAttribute("position");
  const normal = geometry.getAttribute("normal");
  const triCount = position.count / 3;

  const triZ = (t: number) => {
    const a = position.getZ(t * 3);
    const b = position.getZ(t * 3 + 1);
    const c = position.getZ(t * 3 + 2);
    return { min: Math.min(a, b, c), max: Math.max(a, b, c) };
  };

  let zMax = -Infinity;
  let zMin = Infinity;
  for (let t = 0; t < triCount; t++) {
    const z = triZ(t);
    zMax = Math.max(zMax, z.max);
    zMin = Math.min(zMin, z.min);
  }

  let topFace = Infinity;
  for (let t = 0; t < triCount; t++) {
    const z = triZ(t);
    if (z.max > zMax - EPS) topFace = Math.min(topFace, z.min);
  }

  // Walls running from the bottom to the top mean nothing is raised above a face
  const hasLabel = topFace > zMin + EPS;

  const body: number[] = [];
  const label: number[] = [];
  for (let t = 0; t < triCount; t++) {
    const z = triZ(t);
    const isLabel =
      hasLabel && z.min >= topFace - EPS && z.max > topFace + EPS;
    (isLabel ? label : body).push(t);
  }

  const order = [...body, ...label];
  const copy = (attr: THREE.BufferAttribute | THREE.InterleavedBufferAttribute) => {
    const out = new Float32Array(order.length * 9);
    order.forEach((t, i) => {
      for (let v = 0; v < 3; v++) {
        out[i * 9 + v * 3] = attr.getX(t * 3 + v);
        out[i * 9 + v * 3 + 1] = attr.getY(t * 3 + v);
        out[i * 9 + v * 3 + 2] = attr.getZ(t * 3 + v);
      }
    });
    return new THREE.BufferAttribute(out, 3);
  };

  const result = new THREE.BufferGeometry();
  result.setAttribute("position", copy(position));
  if (normal) result.setAttribute("normal", copy(normal));
  result.addGroup(0, body.length * 3, 0);
  if (label.length) result.addGroup(body.length * 3, label.length * 3, 1);
  return result;
}
