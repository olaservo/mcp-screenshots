import os from "node:os";
import type { CaptureService } from "./types.js";
import { WindowsCaptureService } from "./windows.js";
import { MacOSCaptureService } from "./macos.js";

export * from "./types.js";

const platform = os.platform();

let captureService: CaptureService | null = null;

export function getCaptureService(): CaptureService {
  if (captureService) {
    return captureService;
  }

  if (platform === "win32") {
    captureService = new WindowsCaptureService();
  } else if (platform === "darwin") {
    captureService = new MacOSCaptureService();
  } else {
    throw new Error(
      `Unsupported platform: ${platform}. Only Windows and macOS are supported.`
    );
  }

  return captureService;
}

export function getPlatform(): string {
  return platform;
}

export function isWindows(): boolean {
  return platform === "win32";
}

export function isMacOS(): boolean {
  return platform === "darwin";
}
