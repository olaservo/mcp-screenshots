import { exec } from "node:child_process";
import * as fs from "node:fs";
import * as os from "node:os";
import * as path from "node:path";
import { promisify } from "node:util";
import type {
  CaptureService,
  CaptureOptions,
  RegionCaptureOptions,
  CaptureResult,
  ListScreensResult,
  ScreenInfo,
} from "./types.js";

const execAsync = promisify(exec);

export class MacOSCaptureService implements CaptureService {
  isSupported(): boolean {
    return os.platform() === "darwin";
  }

  supportsRegionCapture(): boolean {
    // macOS screencapture doesn't have an easy interactive region mode via CLI
    return false;
  }

  async listScreens(): Promise<ListScreensResult> {
    try {
      const { stdout } = await execAsync("system_profiler SPDisplaysDataType");
      const screens = this.parseDisplayInfo(stdout);

      return {
        ok: true,
        screens,
        count: screens.length,
      };
    } catch (error) {
      console.error("Error listing screens:", error);
      return {
        ok: true,
        screens: [
          {
            id: 1,
            name: "Main Display",
            primary: true,
            bounds: { x: 0, y: 0, width: 0, height: 0 },
          },
        ],
        count: 1,
      };
    }
  }

  private parseDisplayInfo(stdout: string): ScreenInfo[] {
    const screens: ScreenInfo[] = [];

    try {
      // Parse resolutions from system_profiler output
      const resolutionMatches = stdout.match(/Resolution:\s*(.+)/g) || [];

      if (resolutionMatches.length === 0) {
        return [
          {
            id: 1,
            name: "Main Display",
            primary: true,
            bounds: { x: 0, y: 0, width: 0, height: 0 },
          },
        ];
      }

      for (let i = 0; i < resolutionMatches.length; i++) {
        const resolutionLine = resolutionMatches[i];
        const resolution = resolutionLine.split(":")[1]?.trim() || "";

        // Try to parse dimensions from resolution string (e.g., "2560 x 1440")
        const dimMatch = resolution.match(/(\d+)\s*x\s*(\d+)/);
        const width = dimMatch ? parseInt(dimMatch[1], 10) : 0;
        const height = dimMatch ? parseInt(dimMatch[2], 10) : 0;

        screens.push({
          id: i + 1, // macOS screencapture uses 1-based display IDs
          name: i === 0 ? "Main Display" : `External Display ${i}`,
          primary: i === 0,
          bounds: { x: 0, y: 0, width, height },
        });
      }
    } catch {
      screens.push({
        id: 1,
        name: "Main Display",
        primary: true,
        bounds: { x: 0, y: 0, width: 0, height: 0 },
      });
    }

    return screens;
  }

  async captureFullScreen(options: CaptureOptions): Promise<CaptureResult> {
    try {
      // Ensure output directory exists
      const dir = path.dirname(options.outputPath);
      await fs.promises.mkdir(dir, { recursive: true });

      // Build screencapture command
      // -D <id> specifies display (1-based)
      // -x disables sound
      const screenId = options.screenId !== undefined ? options.screenId + 1 : 1; // Convert to 1-based

      let cmd: string;
      if (options.allScreens) {
        // Capture all screens by not specifying -D
        cmd = `screencapture -x "${options.outputPath}"`;
      } else {
        cmd = `screencapture -D ${screenId} -x "${options.outputPath}"`;
      }

      await execAsync(cmd);

      // Get image dimensions
      let width = 0;
      let height = 0;

      try {
        // Use sips to get image info (built into macOS)
        const { stdout } = await execAsync(
          `sips -g pixelWidth -g pixelHeight "${options.outputPath}"`
        );
        const widthMatch = stdout.match(/pixelWidth:\s*(\d+)/);
        const heightMatch = stdout.match(/pixelHeight:\s*(\d+)/);
        width = widthMatch ? parseInt(widthMatch[1], 10) : 0;
        height = heightMatch ? parseInt(heightMatch[1], 10) : 0;
      } catch {
        // Ignore dimension detection errors
      }

      return {
        ok: true,
        path: options.outputPath,
        mode: "full",
        monitorIndex: options.allScreens ? null : (options.screenId ?? 0),
        all: options.allScreens ?? false,
        rect: { x: 0, y: 0, width, height },
        width,
        height,
      };
    } catch (error) {
      return {
        ok: false,
        mode: "full",
        error: error instanceof Error ? error.message : String(error),
      };
    }
  }

  async captureRegion(_options: RegionCaptureOptions): Promise<CaptureResult> {
    // macOS doesn't support interactive region capture via CLI easily
    return {
      ok: false,
      mode: "region",
      error:
        "Region capture is not supported on macOS. Use takeScreenshot for full screen capture.",
    };
  }
}
