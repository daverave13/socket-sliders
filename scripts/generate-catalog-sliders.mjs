#!/usr/bin/env node
/**
 * Renders vertical sliders for the standard socket sizes and upserts matching
 * entries into the web app's catalog.json.
 *
 * For each size it writes:
 * - apps/socketSlidersWeb/public/3MF/slider-vertical-<slug>.3mf — the file to
 *   upload to MakerWorld: one object with the slider and its label as separate,
 *   coloured parts (same format the generator produces)
 * - apps/socketSlidersWeb/public/STL/slider-vertical-<slug>.stl — single-mesh
 *   STL used by the catalog page's 3D preview
 *
 * Existing catalog entries are matched by id; their downloadUrl is preserved,
 * so re-running after MakerWorld links are added won't erase them.
 * Sizes whose outer diameter exceeds the template limit (28mm) are skipped.
 *
 * Usage: pnpm catalog:sliders [--only=10mm,3-8in]   (runs under tsx)
 */
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { readFile, writeFile, stat, mkdir, mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";
import { build3mf } from "../apps/worker/src/services/threemf.ts";

const execFileAsync = promisify(execFile);

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const TEMPLATES_DIR = join(ROOT, "templates");
const TEMPLATE = join(TEMPLATES_DIR, "vertical-socket.scad");
const STL_DIR = join(ROOT, "apps/socketSlidersWeb/public/STL");
const THREEMF_DIR = join(ROOT, "apps/socketSlidersWeb/public/3MF");
// Part colours: the generator's defaults
const COLORS = { metric: "#4a90d9", imperial: "#d94a4a", label: "#fcfcfc" };
const CATALOG_PATH = join(ROOT, "apps/socketSlidersWeb/app/lib/catalog.json");
const OPENSCAD = process.env.OPENSCAD_BIN || "openscad";
const MAX_DIAMETER_MM = 28; // asserted by templates/vertical-socket.scad
const LABEL_POSITION = "topLeft"; // matches the generator's default

// Typical max outer diameters for 3/8"-drive chrome sockets. Brands vary,
// so these are approximate; users needing an exact fit use the Generator.
const METRIC = [
  [8, 17.0], [9, 17.0], [10, 17.0], [11, 17.5], [12, 18.0], [13, 19.0],
  [14, 20.0], [15, 21.0], [16, 22.0], [17, 23.5], [18, 24.5], [19, 25.5],
  [21, 28.0], [22, 29.0],
];
const IMPERIAL = [
  [1, 4, 17.0], [5, 16, 17.0], [11, 32, 17.0], [3, 8, 17.0], [13, 32, 17.5],
  [7, 16, 17.5], [1, 2, 19.0], [11, 16, 23.5], [3, 4, 25.5], [13, 16, 27.5],
  [7, 8, 29.0],
];

const sizes = [
  ...METRIC.map(([mm, od]) => ({
    slug: `${mm}mm`,
    label: `${mm}mm`,
    isMetric: true,
    metric: mm,
    od,
  })),
  ...IMPERIAL.map(([n, d, od]) => ({
    slug: `${n}-${d}in`,
    label: `${n}/${d}"`,
    isMetric: false,
    numerator: n,
    denominator: d,
    od,
  })),
];

function openscadArgs(size, outFile, part = "all") {
  const args = ["-D", `part="${part}"`, "-D", `socketDiameter=${size.od.toFixed(3)}`];
  if (size.isMetric) {
    args.push(
      "-D", `labelMetric=${size.metric}`,
      "-D", "labelNumerator=undef",
      "-D", "labelDenominator=undef",
      "-D", 'labelText=""'
    );
  } else {
    args.push(
      "-D", "labelMetric=undef",
      "-D", `labelNumerator=${size.numerator}`,
      "-D", `labelDenominator=${size.denominator}`,
      "-D", `labelText="${size.numerator}/${size.denominator}"`
    );
  }
  args.push(
    "-D", 'labelStyle="styled"',
    "-D", `labelPosition="${LABEL_POSITION}"`,
    "-o", outFile,
    TEMPLATE
  );
  return args;
}

function catalogEntry(size, existing) {
  const id = `slider-vertical-${size.slug}`;
  return {
    id,
    name: `Vertical Slider ${size.label}`,
    category: "slider",
    // Structured size so the catalog can pre-fill the Generator
    size: size.isMetric ? `${size.metric}mm` : `${size.numerator}/${size.denominator}in`,
    outerDiameterMm: size.od,
    // The fit disclaimer is shown once on the catalog's Sliders view
    description: `Vertical socket slider labeled ${size.label}. Hole fits sockets up to ${size.od.toFixed(1)}mm across.`,
    stlPath: `/STL/${id}.stl`,
    downloadUrl: existing?.downloadUrl ?? "",
  };
}

async function main() {
  const onlyArg = process.argv.find((a) => a.startsWith("--only="));
  const only = onlyArg ? new Set(onlyArg.slice(7).split(",")) : null;

  await mkdir(STL_DIR, { recursive: true });
  await mkdir(THREEMF_DIR, { recursive: true });
  const tmpDir = await mkdtemp(join(tmpdir(), "catalog-sliders-"));
  const catalog = JSON.parse(await readFile(CATALOG_PATH, "utf8"));
  const existingById = new Map(catalog.map((item) => [item.id, item]));

  const generated = [];
  const skipped = [];
  const failed = [];

  for (const size of sizes) {
    const id = `slider-vertical-${size.slug}`;
    if (size.od > MAX_DIAMETER_MM) {
      skipped.push(`${size.label} (OD ${size.od}mm > ${MAX_DIAMETER_MM}mm limit)`);
      continue;
    }
    const entry = catalogEntry(size, existingById.get(id));
    if (only && !only.has(size.slug)) {
      // Keep existing entry as-is if not regenerating it
      if (existingById.has(id)) generated.push(existingById.get(id));
      continue;
    }

    const outFile = join(STL_DIR, `${id}.stl`);
    process.stdout.write(`Rendering ${size.label.padEnd(7)} (OD ${size.od}mm)... `);
    try {
      await execFileAsync(OPENSCAD, openscadArgs(size, outFile), {
        cwd: TEMPLATES_DIR, // so ./labels/*.dxf resolves
        maxBuffer: 10 * 1024 * 1024,
      });
      const { size: bytes } = await stat(outFile);
      if (bytes === 0) throw new Error("empty STL");

      // Body and label rendered separately -> one 3MF with two coloured parts
      const partStls = {};
      for (const part of ["body", "label"]) {
        const partFile = join(tmpDir, `${id}-${part}.stl`);
        await execFileAsync(OPENSCAD, openscadArgs(size, partFile, part), {
          cwd: TEMPLATES_DIR,
          maxBuffer: 10 * 1024 * 1024,
        });
        partStls[part] = await readFile(partFile, "utf8");
      }
      const threeMf = build3mf(`Socket slider ${size.label} (vertical)`, [
        { name: "Slider", color: size.isMetric ? COLORS.metric : COLORS.imperial, stl: partStls.body },
        { name: "Label", color: COLORS.label, stl: partStls.label },
      ]);
      await writeFile(join(THREEMF_DIR, `${id}.3mf`), threeMf);

      console.log(`ok (3MF ${(threeMf.length / 1024).toFixed(0)} KB)`);
      generated.push(entry);
    } catch (err) {
      console.log("FAILED");
      // Don't drop a previously published entry (and its URL) on a bad render
      if (existingById.has(id)) generated.push(existingById.get(id));
      failed.push(`${size.label}: ${err.stderr?.trim().split("\n").pop() || err.message}`);
    }
  }

  await rm(tmpDir, { recursive: true, force: true });

  // Rails (and anything else non-slider) first, in their existing order,
  // then sliders in table order (metric ascending, imperial ascending).
  const nonSliders = catalog.filter((item) => !item.id.startsWith("slider-vertical-"));
  const next = [...nonSliders, ...generated];
  await writeFile(CATALOG_PATH, JSON.stringify(next, null, 2) + "\n");

  console.log(`\nWrote ${generated.length} slider entries to catalog.json`);
  console.log(`3MF files for MakerWorld are in ${THREEMF_DIR}`);
  if (skipped.length) console.log(`Skipped:\n  ${skipped.join("\n  ")}`);
  if (failed.length) {
    console.error(`Failed:\n  ${failed.join("\n  ")}`);
    process.exitCode = 1;
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
