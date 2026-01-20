import { spawn } from "node:child_process";
import path from "node:path";
import { existsSync } from "node:fs";
import { fileURLToPath } from "node:url";
import type {
  CaptureService,
  CaptureOptions,
  RegionCaptureOptions,
  CaptureResult,
  ListScreensResult,
} from "./types.js";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

// Go up from dist/capture to package root, then to bin
const PACKAGE_ROOT = path.resolve(__dirname, "..", "..");
const EXE_PATH = path.join(PACKAGE_ROOT, "bin", "RegionSnip.exe");

async function runHelper(
  args: string[],
  timeoutMs = 120_000
): Promise<Record<string, unknown>> {
  if (!existsSync(EXE_PATH)) {
    throw new Error(
      `Missing helper EXE at: ${EXE_PATH}. Please build the C# helper first.`
    );
  }

  return new Promise((resolve, reject) => {
    const child = spawn(EXE_PATH, args, {
      windowsHide: true,
      stdio: ["ignore", "pipe", "pipe"],
    });

    let stdout = "";
    let stderr = "";

    const killTimer =
      timeoutMs > 0
        ? setTimeout(() => {
            child.kill();
            reject(new Error(`Helper timed out after ${timeoutMs}ms`));
          }, timeoutMs)
        : null;

    child.stdout.on("data", (d) => (stdout += d.toString("utf8")));
    child.stderr.on("data", (d) => (stderr += d.toString("utf8")));

    child.on("error", (err) => {
      if (killTimer) clearTimeout(killTimer);
      reject(err);
    });

    child.on("close", (code) => {
      if (killTimer) clearTimeout(killTimer);

      const trimmed = stdout.trim();
      if (!trimmed) {
        reject(
          new Error(
            `Helper produced no stdout JSON. Exit=${code}. stderr=${stderr.trim()}`
          )
        );
        return;
      }

      try {
        const parsed = JSON.parse(trimmed);
        resolve(parsed);
      } catch {
        reject(
          new Error(
            `Failed to parse helper JSON.\nstdout=${trimmed}\nstderr=${stderr.trim()}`
          )
        );
      }
    });
  });
}

export class WindowsCaptureService implements CaptureService {
  isSupported(): boolean {
    return existsSync(EXE_PATH);
  }

  supportsRegionCapture(): boolean {
    return true;
  }

  async listScreens(): Promise<ListScreensResult> {
    try {
      const result = await runHelper(["--mode", "list"], 10_000);
      return result as unknown as ListScreensResult;
    } catch {
      // Fallback if helper doesn't support list mode
      // Return a basic response indicating the primary screen
      return {
        ok: true,
        screens: [
          {
            id: 0,
            name: "Primary Display",
            primary: true,
            bounds: { x: 0, y: 0, width: 0, height: 0 },
          },
        ],
        count: 1,
      };
    }
  }

  async captureFullScreen(options: CaptureOptions): Promise<CaptureResult> {
    const args: string[] = ["--mode", "full", "--out", options.outputPath];

    if (options.allScreens) {
      args.push("--all");
    }
    if (options.screenId !== undefined) {
      args.push("--monitor", String(options.screenId));
    }
    if (options.scale !== undefined) {
      args.push("--scale", String(options.scale));
    }
    if (options.quality !== undefined) {
      args.push("--quality", String(options.quality));
    }

    const result = await runHelper(args, 60_000);
    return result as unknown as CaptureResult;
  }

  async captureRegion(options: RegionCaptureOptions): Promise<CaptureResult> {
    const args: string[] = ["--mode", "region", "--out", options.outputPath];

    if (options.prompt) {
      args.push("--prompt", options.prompt);
    }
    if (options.scale !== undefined) {
      args.push("--scale", String(options.scale));
    }
    if (options.quality !== undefined) {
      args.push("--quality", String(options.quality));
    }

    const timeoutMs = options.timeoutMs ?? 120_000;
    const result = await runHelper(args, timeoutMs);
    return result as unknown as CaptureResult;
  }
}
