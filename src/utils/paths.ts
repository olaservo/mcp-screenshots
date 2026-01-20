import * as path from "node:path";
import * as fs from "node:fs/promises";

// Screenshots are saved relative to the user's current working directory
const PROJECT_ROOT = process.cwd();
const SCREENSHOTS_DIR = path.join(PROJECT_ROOT, "screenshots");

export function getScreenshotsDir(): string {
  return SCREENSHOTS_DIR;
}

export async function ensureScreenshotsDir(): Promise<void> {
  await fs.mkdir(SCREENSHOTS_DIR, { recursive: true });
}

export function makeScreenshotPath(
  prefix: string,
  format: "png" | "jpeg" = "png"
): string {
  const timestamp = new Date().toISOString().replace(/[:.]/g, "-");
  const ext = format === "jpeg" ? "jpg" : "png";
  return path.join(SCREENSHOTS_DIR, `${prefix}-${timestamp}.${ext}`);
}

export interface ScreenshotInfo {
  path: string;
  sizeBytes: number;
  createdAt: string;
}

export async function listScreenshotFiles(
  limit: number = 50
): Promise<ScreenshotInfo[]> {
  try {
    await ensureScreenshotsDir();

    const files = await fs.readdir(SCREENSHOTS_DIR);
    const imageFiles = files.filter((f) => {
      const ext = f.toLowerCase();
      return (
        ext.endsWith(".png") || ext.endsWith(".jpg") || ext.endsWith(".jpeg")
      );
    });

    const fileInfos = await Promise.all(
      imageFiles.map(async (f) => {
        const filePath = path.join(SCREENSHOTS_DIR, f);
        const stats = await fs.stat(filePath);
        return {
          path: filePath,
          sizeBytes: stats.size,
          createdMs: stats.birthtimeMs,
        };
      })
    );

    // Sort by creation time (newest first)
    fileInfos.sort((a, b) => b.createdMs - a.createdMs);

    return fileInfos.slice(0, limit).map((info) => ({
      path: info.path,
      sizeBytes: info.sizeBytes,
      createdAt: new Date(info.createdMs).toISOString(),
    }));
  } catch {
    return [];
  }
}
