#!/usr/bin/env node
import { z } from "zod";
import { McpServer, type CallToolResult } from "@modelcontextprotocol/server";
import { StdioServerTransport } from "@modelcontextprotocol/server/stdio";

import { getCaptureService, getPlatform, isWindows } from "./capture/index.js";
import { fileToBase64, getMimeType } from "./utils/base64.js";
import {
  makeScreenshotPath,
  listScreenshotFiles,
  ensureScreenshotsDir,
} from "./utils/paths.js";

// Create the MCP server
const server = new McpServer(
  {
    name: "mcp-screenshots",
    version: "1.0.0",
  },
  {
    capabilities: {
      tools: {},
    },
  }
);

// Tool: listScreens
// Lists all available screens/monitors
server.registerTool(
  "listScreens",
  {
    inputSchema: z.object({
      // No parameters needed
    }),
  },
  async (): Promise<CallToolResult> => {
    try {
      const capture = getCaptureService();
      const result = await capture.listScreens();

      const screenList = result.screens
        .map(
          (s) =>
            `Screen ${s.id}: ${s.name}${s.primary ? " (Primary)" : ""} - ${s.bounds.width}x${s.bounds.height}`
        )
        .join("\n");

      return {
        content: [
          {
            type: "text",
            text: `Available screens on ${getPlatform()}:\n\n${screenList}\n\nTotal: ${result.count} screen(s)`,
          },
        ],
      };
    } catch (error) {
      return {
        content: [
          {
            type: "text",
            text: `Error listing screens: ${error instanceof Error ? error.message : String(error)}`,
          },
        ],
        isError: true,
      };
    }
  }
);

// Tool: takeScreenshot
// Captures a full screen screenshot
server.registerTool(
  "takeScreenshot",
  {
    inputSchema: z.object({
      screenId: z
        .number()
        .int()
        .min(0)
        .optional()
        .describe(
          "Screen ID to capture (0-based). Omit to capture the primary screen."
        ),
      allScreens: z
        .boolean()
        .optional()
        .default(false)
        .describe("Capture all screens combined into one image."),
      includeImage: z
        .boolean()
        .optional()
        .default(true)
        .describe("Include base64 image data in response."),
      scale: z
        .number()
        .min(0.1)
        .max(1.0)
        .optional()
        .default(0.75)
        .describe("Scale factor for output image (0.1-1.0)."),
      format: z
        .enum(["png", "jpeg"])
        .optional()
        .default("png")
        .describe("Output image format."),
    }),
  },
  async ({
    screenId,
    allScreens,
    includeImage,
    scale,
    format,
  }): Promise<CallToolResult> => {
    try {
      await ensureScreenshotsDir();
      const capture = getCaptureService();
      const outputPath = makeScreenshotPath("full", format);

      const result = await capture.captureFullScreen({
        outputPath,
        screenId,
        allScreens,
        scale,
        format,
      });

      if (!result.ok) {
        return {
          content: [
            {
              type: "text",
              text: `Screenshot failed: ${result.error || "Unknown error"}`,
            },
          ],
          isError: true,
        };
      }

      const content: CallToolResult["content"] = [
        {
          type: "text",
          text: JSON.stringify(
            {
              ok: result.ok,
              path: result.path,
              mode: result.mode,
              width: result.width,
              height: result.height,
              screenId: result.monitorIndex,
              allScreens: result.all,
            },
            null,
            2
          ),
        },
      ];

      if (includeImage && result.path) {
        const base64 = await fileToBase64(result.path);
        content.push({
          type: "image",
          data: base64,
          mimeType: getMimeType(result.path),
        });
      }

      return { content };
    } catch (error) {
      return {
        content: [
          {
            type: "text",
            text: `Error taking screenshot: ${error instanceof Error ? error.message : String(error)}`,
          },
        ],
        isError: true,
      };
    }
  }
);

// Tool: takeRegionScreenshot (Windows only)
// Captures an interactive region selection screenshot
server.registerTool(
  "takeRegionScreenshot",
  {
    inputSchema: z.object({
      prompt: z
        .string()
        .optional()
        .default("Drag to select an area. Press Esc to cancel.")
        .describe("Hint text shown to user during selection."),
      includeImage: z
        .boolean()
        .optional()
        .default(true)
        .describe("Include base64 image data in response."),
      scale: z
        .number()
        .min(0.1)
        .max(1.0)
        .optional()
        .default(1.0)
        .describe("Scale factor for output image (0.1-1.0)."),
      format: z
        .enum(["png", "jpeg"])
        .optional()
        .default("png")
        .describe("Output image format."),
      timeoutMs: z
        .number()
        .int()
        .min(0)
        .optional()
        .default(120000)
        .describe("Timeout in milliseconds (0 for no timeout)."),
    }),
  },
  async ({
    prompt,
    includeImage,
    scale,
    format,
    timeoutMs,
  }): Promise<CallToolResult> => {
    try {
      const capture = getCaptureService();

      if (!capture.supportsRegionCapture()) {
        return {
          content: [
            {
              type: "text",
              text: `Region capture is not supported on ${getPlatform()}. This feature is only available on Windows.`,
            },
          ],
          isError: true,
        };
      }

      await ensureScreenshotsDir();
      const outputPath = makeScreenshotPath("region", format);

      const result = await capture.captureRegion({
        outputPath,
        prompt,
        scale,
        format,
        timeoutMs,
      });

      if (!result.ok) {
        const message = result.cancelled
          ? "Region selection was cancelled."
          : `Region capture failed: ${result.error || "Unknown error"}`;

        return {
          content: [{ type: "text", text: message }],
          isError: !result.cancelled,
        };
      }

      const content: CallToolResult["content"] = [
        {
          type: "text",
          text: JSON.stringify(
            {
              ok: result.ok,
              path: result.path,
              mode: result.mode,
              rect: result.rect,
              width: result.width,
              height: result.height,
            },
            null,
            2
          ),
        },
      ];

      if (includeImage && result.path) {
        const base64 = await fileToBase64(result.path);
        content.push({
          type: "image",
          data: base64,
          mimeType: getMimeType(result.path),
        });
      }

      return { content };
    } catch (error) {
      return {
        content: [
          {
            type: "text",
            text: `Error taking region screenshot: ${error instanceof Error ? error.message : String(error)}`,
          },
        ],
        isError: true,
      };
    }
  }
);

// Tool: listScreenshots
// Lists previously captured screenshots
server.registerTool(
  "listScreenshots",
  {
    inputSchema: z.object({
      limit: z
        .number()
        .int()
        .min(1)
        .max(200)
        .optional()
        .default(50)
        .describe("Maximum number of screenshots to return."),
    }),
  },
  async ({ limit }): Promise<CallToolResult> => {
    try {
      const screenshots = await listScreenshotFiles(limit);

      if (screenshots.length === 0) {
        return {
          content: [
            {
              type: "text",
              text: "No screenshots found. Use takeScreenshot or takeRegionScreenshot to capture screenshots.",
            },
          ],
        };
      }

      return {
        content: [
          {
            type: "text",
            text: JSON.stringify({ items: screenshots, count: screenshots.length }, null, 2),
          },
        ],
      };
    } catch (error) {
      return {
        content: [
          {
            type: "text",
            text: `Error listing screenshots: ${error instanceof Error ? error.message : String(error)}`,
          },
        ],
        isError: true,
      };
    }
  }
);

// Log startup info to stderr (not stdout, which is reserved for MCP protocol)
console.error(`mcp-screenshots server starting on ${getPlatform()}...`);
console.error(`Windows support: ${isWindows() ? "Full (with region capture)" : "N/A"}`);
console.error(`macOS support: ${getPlatform() === "darwin" ? "Full screen only" : "N/A"}`);

// Start the server with stdio transport
const transport = new StdioServerTransport();
await server.connect(transport);
