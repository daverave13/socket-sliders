import { mkdir, writeFile, readFile, rm } from "fs/promises";
import { join } from "path";
import { exec } from "child_process";
import { promisify } from "util";
import archiver from "archiver";
import { createWriteStream } from "fs";
import { stat } from "fs/promises";

/** The separately rendered parts of a slider */
type SliderPart = "body" | "label";
import {
  type SocketConfig,
  toMillimeters,
  formatNominalLabel,
  DEFAULT_METRIC_SOCKET_COLOR,
  DEFAULT_IMPERIAL_SOCKET_COLOR,
  DEFAULT_LABEL_COLOR,
} from "@socketsliders/shared";
import { build3mf } from "./threemf.js";
import { config } from "../config.js";
import { logger } from "../logger.js";

const execAsync = promisify(exec);

export class OpenSCADService {
  /**
   * Process a batch job: generate one 3MF per socket.
   * Each 3MF holds the slider as a single object with two parts (body and
   * label), each with its own colour.
   * - Single socket: returns the raw .3mf file
   * - Multiple sockets: returns .zip with all 3MFs + metadata
   */
  async processBatchJob(jobId: string, socketConfigs: SocketConfig[]): Promise<string> {
    const workspaceDir = join(config.openscad.workspaceDir, jobId);

    try {
      // Create isolated workspace
      await mkdir(workspaceDir, { recursive: true });
      logger.info({ jobId, workspaceDir, count: socketConfigs.length }, "Created batch workspace");

      // Generate all models
      const modelFiles: { path: string; config: SocketConfig }[] = [];
      for (let i = 0; i < socketConfigs.length; i++) {
        const socketConfig = socketConfigs[i];
        const modelFile = await this.generate3mf(workspaceDir, socketConfig, `${jobId}-${i}`);
        modelFiles.push({ path: modelFile, config: socketConfig });
        logger.info({ jobId, index: i, modelFile }, "Generated 3MF");
      }

      let artifactPath: string;

      if (modelFiles.length === 1) {
        // Single socket: store the 3MF directly
        artifactPath = await this.moveToArtifacts(modelFiles[0].path, jobId, ".3mf");
        logger.info({ jobId, artifactPath }, "Single 3MF artifact stored");
      } else {
        // Multiple sockets: create ZIP
        const zipPath = await this.createBatchZipArchive(jobId, modelFiles);
        artifactPath = await this.moveToArtifacts(zipPath, jobId, ".zip");
        logger.info({ jobId, artifactPath }, "Batch ZIP artifact stored");
      }

      return artifactPath;
    } finally {
      // Cleanup workspace
      await rm(workspaceDir, { recursive: true, force: true });
      logger.info({ jobId }, "Workspace cleaned up");
    }
  }

  /**
   * Render the body and the label separately and combine them into one 3MF
   * with two coloured parts.
   */
  private async generate3mf(
    workspaceDir: string,
    socketConfig: SocketConfig,
    name: string
  ): Promise<string> {
    const [bodyStl, labelStl] = await Promise.all(
      (["body", "label"] as const).map(async (part) => {
        const stlFile = await this.executeOpenSCAD(workspaceDir, socketConfig, `${name}-${part}`, part);
        await this.validateSTL(stlFile);
        return readFile(stlFile, "utf8");
      })
    );

    const title = `Socket slider ${formatNominalLabel(socketConfig)} (${socketConfig.orientation})`;
    const data = build3mf(title, [
      {
        name: "Slider",
        color:
          socketConfig.socketColor ??
          (socketConfig.isMetric ? DEFAULT_METRIC_SOCKET_COLOR : DEFAULT_IMPERIAL_SOCKET_COLOR),
        stl: bodyStl,
      },
      {
        name: "Label",
        color: socketConfig.labelColor ?? DEFAULT_LABEL_COLOR,
        stl: labelStl,
      },
    ]);

    const modelFile = join(workspaceDir, `${name}.3mf`);
    await writeFile(modelFile, data);
    return modelFile;
  }

  /**
   * Build OpenSCAD -D parameter flags based on socket config
   */
  private buildOpenSCADParams(socketConfig: SocketConfig): string[] {
    const params: string[] = [];

    // Convert measurements to millimeters
    const outerDiameterMm = toMillimeters(socketConfig.outerDiameter);
    params.push(`-D`, `socketDiameter=${outerDiameterMm.toFixed(3)}`);

    // Add length for horizontal sockets
    if (socketConfig.orientation === "horizontal" && socketConfig.length) {
      const lengthMm = toMillimeters(socketConfig.length);
      params.push(`-D`, `socketLength=${lengthMm.toFixed(3)}`);
    }

    // Add label parameters - must explicitly set unused ones to undef
    if (socketConfig.isMetric) {
      params.push(`-D`, `labelMetric=${socketConfig.nominalMetric}`);
      params.push(`-D`, `labelNumerator=undef`);
      params.push(`-D`, `labelDenominator=undef`);
      params.push(`-D`, `labelStyle=\\"styled\\"`);
      params.push(`-D`, `labelText=\\"\\"`);
    } else {
      params.push(`-D`, `labelMetric=undef`);
      params.push(`-D`, `labelNumerator=${socketConfig.nominalNumerator}`);
      params.push(`-D`, `labelDenominator=${socketConfig.nominalDenominator}`);
      // Label style: "styled" uses DXF, "plain" uses text()
      const labelStyle = socketConfig.labelStyle || "styled";
      params.push(`-D`, `labelStyle=\\"${labelStyle}\\"`);
      // Pass label text for plain style
      const labelText = `${socketConfig.nominalNumerator}/${socketConfig.nominalDenominator}`;
      params.push(`-D`, `labelText=\\"${labelText}\\"`);
    }

    // Add label position for vertical sockets
    if (socketConfig.orientation === "vertical" && socketConfig.labelPosition) {
      params.push(`-D`, `labelPosition=\\"${socketConfig.labelPosition}\\"`);
    }

    // Add label position for horizontal sockets
    if (socketConfig.orientation === "horizontal" && "labelPosition" in socketConfig && socketConfig.labelPosition) {
      params.push(`-D`, `labelPosition=\\"${socketConfig.labelPosition}\\"`);
    }

    return params;
  }

  /**
   * Execute OpenSCAD CLI to generate the STL of one part of the slider
   */
  private async executeOpenSCAD(
    workspaceDir: string,
    socketConfig: SocketConfig,
    name: string,
    part: SliderPart
  ): Promise<string> {
    const stlFile = join(workspaceDir, `${name}.stl`);
    const templateName = `${socketConfig.orientation}-socket.scad`;
    const templatePath = join(config.openscad.templatesDir, templateName);

    // Build -D parameter flags
    const paramFlags = this.buildOpenSCADParams(socketConfig);
    paramFlags.push(`-D`, `part=\\"${part}\\"`);

    const command = [
      config.openscad.executable,
      ...paramFlags,
      "-o",
      stlFile,
      templatePath,
    ].join(" ");

    logger.debug({ command }, "Executing OpenSCAD");

    try {
      const { stdout, stderr } = await execAsync(command, {
        timeout: config.worker.jobTimeout,
        // Run from templates dir so relative paths (e.g., ./labels/) work
        cwd: config.openscad.templatesDir,
      });

      if (stdout) {
        logger.debug({ stdout }, "OpenSCAD stdout");
      }
      if (stderr) {
        logger.warn({ stderr }, "OpenSCAD stderr");
      }

      return stlFile;
    } catch (error: any) {
      logger.error(
        { error, stderr: error.stderr },
        "OpenSCAD execution failed"
      );
      throw new Error(`OpenSCAD execution failed: ${error.message}`);
    }
  }

  /**
   * Validate STL file exists and has content
   */
  private async validateSTL(stlFile: string): Promise<void> {
    try {
      const stats = await stat(stlFile);

      if (!stats.isFile()) {
        throw new Error("STL output is not a file");
      }

      if (stats.size === 0) {
        throw new Error("STL output is empty");
      }

      // Minimum realistic STL size (header + minimal geometry)
      if (stats.size < 100) {
        throw new Error("STL output is suspiciously small");
      }

      logger.debug({ stlFile, size: stats.size }, "STL validation passed");
    } catch (error: any) {
      logger.error({ error, stlFile }, "STL validation failed");
      throw new Error(`STL validation failed: ${error.message}`);
    }
  }

  /**
   * Create ZIP archive with multiple 3MFs and metadata (for batch jobs)
   */
  private async createBatchZipArchive(
    jobId: string,
    modelFiles: { path: string; config: SocketConfig }[]
  ): Promise<string> {
    const zipPath = join(config.openscad.workspaceDir, jobId, `${jobId}.zip`);
    const output = createWriteStream(zipPath);
    const archive = archiver("zip", { zlib: { level: 9 } });

    return new Promise((resolve, reject) => {
      output.on("close", () => {
        logger.debug({ zipPath, size: archive.pointer(), count: modelFiles.length }, "Batch ZIP created");
        resolve(zipPath);
      });

      archive.on("error", (err) => {
        logger.error({ err }, "Batch ZIP creation failed");
        reject(err);
      });

      archive.pipe(output);

      // Add each 3MF file with descriptive name
      for (const { path, config: socketConfig } of modelFiles) {
        const modelFilename = `socket-${
          socketConfig.orientation
        }-${formatNominalLabel(socketConfig).replace(/[^a-zA-Z0-9]/g, "_")}.3mf`;
        archive.file(path, { name: modelFilename });
      }

      // Add metadata JSON
      const metadata = {
        jobId,
        generatedAt: new Date().toISOString(),
        socketConfigs: modelFiles.map(f => f.config),
        generator: "SocketSliders v1.0",
      };
      archive.append(JSON.stringify(metadata, null, 2), {
        name: "metadata.json",
      });

      archive.finalize();
    });
  }

  /**
   * Move file to artifacts directory
   */
  private async moveToArtifacts(
    filePath: string,
    jobId: string,
    extension: string = ".zip"
  ): Promise<string> {
    await mkdir(config.openscad.artifactsDir, { recursive: true });

    const artifactPath = join(config.openscad.artifactsDir, `${jobId}${extension}`);

    // Read and write to move across potential mount boundaries
    const fileData = await readFile(filePath);
    await writeFile(artifactPath, fileData);

    return artifactPath;
  }
}
