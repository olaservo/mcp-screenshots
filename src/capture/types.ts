export interface ScreenInfo {
  id: number;
  name: string;
  primary: boolean;
  bounds: {
    x: number;
    y: number;
    width: number;
    height: number;
  };
  workingArea?: {
    x: number;
    y: number;
    width: number;
    height: number;
  };
}

export interface ListScreensResult {
  ok: boolean;
  screens: ScreenInfo[];
  count: number;
  error?: string;
}

export interface CaptureResult {
  ok: boolean;
  path?: string;
  mode: "full" | "region";
  rect?: {
    x: number;
    y: number;
    width: number;
    height: number;
  };
  width?: number;
  height?: number;
  monitorIndex?: number | null;
  all?: boolean;
  cancelled?: boolean;
  error?: string;
}

export interface CaptureOptions {
  outputPath: string;
  screenId?: number;
  allScreens?: boolean;
  scale?: number;
  format?: "png" | "jpeg";
  quality?: number;
}

export interface RegionCaptureOptions {
  outputPath: string;
  prompt?: string;
  scale?: number;
  format?: "png" | "jpeg";
  quality?: number;
  timeoutMs?: number;
}

export interface CaptureService {
  listScreens(): Promise<ListScreensResult>;
  captureFullScreen(options: CaptureOptions): Promise<CaptureResult>;
  captureRegion(options: RegionCaptureOptions): Promise<CaptureResult>;
  isSupported(): boolean;
  supportsRegionCapture(): boolean;
}
