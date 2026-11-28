/**
 * Minimal 3MF writer.
 *
 * STL can only hold a single, colourless mesh. 3MF lets us ship the slider as
 * ONE object made of separate parts (body + label), each with its own colour,
 * so slicers can assign a filament per part.
 *
 * Dependency-free on purpose (node:zlib only) so the catalog script can use it
 * too.
 */
import { deflateRawSync } from "node:zlib";

export interface ThreeMfPart {
  name: string;
  /** #rrggbb */
  color: string;
  /** ASCII STL text, as written by OpenSCAD */
  stl: string;
}

interface Mesh {
  vertices: string[]; // "x y z" as printed in the STL
  triangles: [number, number, number][];
}

/** Parse an ASCII STL into an indexed mesh (vertices de-duplicated). */
export function parseAsciiStl(stl: string): Mesh {
  const vertices: string[] = [];
  const index = new Map<string, number>();
  const triangles: [number, number, number][] = [];
  const re = /vertex\s+(\S+)\s+(\S+)\s+(\S+)/g;
  let corner: number[] = [];
  let m: RegExpExecArray | null;

  while ((m = re.exec(stl)) !== null) {
    const key = `${m[1]} ${m[2]} ${m[3]}`;
    let i = index.get(key);
    if (i === undefined) {
      i = vertices.length;
      vertices.push(key);
      index.set(key, i);
    }
    corner.push(i);
    if (corner.length === 3) {
      // Skip degenerate triangles; they are invalid in 3MF
      if (corner[0] !== corner[1] && corner[1] !== corner[2] && corner[0] !== corner[2]) {
        triangles.push([corner[0], corner[1], corner[2]]);
      }
      corner = [];
    }
  }

  if (triangles.length === 0) {
    throw new Error("STL contains no triangles (expected ASCII STL)");
  }
  return { vertices, triangles };
}

const xmlEscape = (s: string) =>
  s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

/**
 * Build the 3D/3dmodel.model XML: one object whose components are the parts.
 *
 * Colours use the 3MF Materials extension with ONE colour group per part and
 * the part's object pointing at it (pid/pindex). That exact shape is what Bambu
 * Studio and OrcaSlicer recognise as "standard 3MF colour" on import; they do
 * not read core-spec <basematerials> colours.
 */
export function buildModelXml(title: string, parts: ThreeMfPart[]): string {
  const n = parts.length;
  // ids: colour groups 1..n, part objects n+1..2n, assembly 2n+1
  const groupId = (i: number) => i + 1;
  const objectId = (i: number) => n + i + 1;
  const assemblyId = 2 * n + 1;

  const out: string[] = [];
  out.push('<?xml version="1.0" encoding="UTF-8"?>');
  out.push(
    '<model unit="millimeter" xml:lang="en-US" xmlns="http://schemas.microsoft.com/3dmanufacturing/core/2015/02" xmlns:m="http://schemas.microsoft.com/3dmanufacturing/material/2015/02">'
  );
  out.push(` <metadata name="Title">${xmlEscape(title)}</metadata>`);
  out.push(' <metadata name="Application">SocketSliders</metadata>');
  out.push(" <resources>");

  parts.forEach((part, i) => {
    // color is #RRGGBBAA
    out.push(`  <m:colorgroup id="${groupId(i)}">`);
    out.push(`   <m:color color="${part.color.toUpperCase()}FF"/>`);
    out.push("  </m:colorgroup>");
  });

  parts.forEach((part, i) => {
    const mesh = parseAsciiStl(part.stl);
    out.push(
      `  <object id="${objectId(i)}" type="model" name="${xmlEscape(part.name)}" pid="${groupId(i)}" pindex="0">`
    );
    out.push("   <mesh>");
    out.push("    <vertices>");
    for (const v of mesh.vertices) {
      const [x, y, z] = v.split(" ");
      out.push(`     <vertex x="${x}" y="${y}" z="${z}"/>`);
    }
    out.push("    </vertices>");
    out.push("    <triangles>");
    for (const [a, b, c] of mesh.triangles) {
      out.push(`     <triangle v1="${a}" v2="${b}" v3="${c}"/>`);
    }
    out.push("    </triangles>");
    out.push("   </mesh>");
    out.push("  </object>");
  });

  // The assembly: a single object containing every part
  out.push(`  <object id="${assemblyId}" type="model" name="${xmlEscape(title)}">`);
  out.push("   <components>");
  parts.forEach((_, i) => out.push(`    <component objectid="${objectId(i)}"/>`));
  out.push("   </components>");
  out.push("  </object>");

  out.push(" </resources>");
  out.push(" <build>");
  out.push(`  <item objectid="${assemblyId}"/>`);
  out.push(" </build>");
  out.push("</model>");
  return out.join("\n") + "\n";
}

const CONTENT_TYPES = `<?xml version="1.0" encoding="UTF-8"?>
<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">
 <Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>
 <Default Extension="model" ContentType="application/vnd.ms-package.3dmanufacturing-3dmodel+xml"/>
</Types>
`;

const RELS = `<?xml version="1.0" encoding="UTF-8"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
 <Relationship Target="/3D/3dmodel.model" Id="rel0" Type="http://schemas.microsoft.com/3dmanufacturing/2013/01/3dmodel"/>
</Relationships>
`;

/** Build a complete .3mf file (a ZIP package) from the given parts. */
export function build3mf(title: string, parts: ThreeMfPart[]): Buffer {
  return zip([
    { name: "[Content_Types].xml", data: Buffer.from(CONTENT_TYPES) },
    { name: "_rels/.rels", data: Buffer.from(RELS) },
    { name: "3D/3dmodel.model", data: Buffer.from(buildModelXml(title, parts)) },
  ]);
}

// ---- tiny ZIP writer (deflate, no zip64) ----

const CRC_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    table[n] = c >>> 0;
  }
  return table;
})();

function crc32(buf: Buffer): number {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) c = CRC_TABLE[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

function zip(files: { name: string; data: Buffer }[]): Buffer {
  const chunks: Buffer[] = [];
  const central: Buffer[] = [];
  let offset = 0;
  // Fixed timestamp (1980-01-01) keeps output reproducible
  const DOS_TIME = 0;
  const DOS_DATE = 0x21;

  for (const file of files) {
    const name = Buffer.from(file.name, "utf8");
    const compressed = deflateRawSync(file.data, { level: 9 });
    const crc = crc32(file.data);

    const local = Buffer.alloc(30);
    local.writeUInt32LE(0x04034b50, 0);
    local.writeUInt16LE(20, 4); // version needed
    local.writeUInt16LE(0x0800, 6); // UTF-8 names
    local.writeUInt16LE(8, 8); // deflate
    local.writeUInt16LE(DOS_TIME, 10);
    local.writeUInt16LE(DOS_DATE, 12);
    local.writeUInt32LE(crc, 14);
    local.writeUInt32LE(compressed.length, 18);
    local.writeUInt32LE(file.data.length, 22);
    local.writeUInt16LE(name.length, 26);
    local.writeUInt16LE(0, 28);
    chunks.push(local, name, compressed);

    const entry = Buffer.alloc(46);
    entry.writeUInt32LE(0x02014b50, 0);
    entry.writeUInt16LE(20, 4); // version made by
    entry.writeUInt16LE(20, 6); // version needed
    entry.writeUInt16LE(0x0800, 8);
    entry.writeUInt16LE(8, 10);
    entry.writeUInt16LE(DOS_TIME, 12);
    entry.writeUInt16LE(DOS_DATE, 14);
    entry.writeUInt32LE(crc, 16);
    entry.writeUInt32LE(compressed.length, 20);
    entry.writeUInt32LE(file.data.length, 24);
    entry.writeUInt16LE(name.length, 28);
    entry.writeUInt32LE(offset, 42);
    central.push(entry, name);

    offset += local.length + name.length + compressed.length;
  }

  const centralSize = central.reduce((n, b) => n + b.length, 0);
  const end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0);
  end.writeUInt16LE(files.length, 8);
  end.writeUInt16LE(files.length, 10);
  end.writeUInt32LE(centralSize, 12);
  end.writeUInt32LE(offset, 16);

  return Buffer.concat([...chunks, ...central, end]);
}
