
import { McpServer } from "@modelcontextprotocol/server";
import { createMcpHandler } from "agents/mcp/server";
import { z } from "zod";

interface Env {
  AGNES_API_KEY: string;
  MCP_ACCESS_TOKEN: string;
}

const BASE = "https://apihub.agnes-ai.com/v1";
const HUB = "https://apihub.agnes-ai.com";

function createServer(env: Env) {
  const server = new McpServer({
    name: "Agnes AI Generator",
    version: "1.0.0"
  });

  async function agnes(
    url: string,
    method: string,
    body?: unknown
  ) {
    const response = await fetch(url, {
      method,
      headers: {
        Authorization: `Bearer ${env.AGNES_API_KEY}`,
        "Content-Type": "application/json"
      },
      ...(body ? { body: JSON.stringify(body) } : {})
    });

    const data = await response.json();

    if (!response.ok) {
      throw new Error(
        `Agnes API error ${response.status}: ${JSON.stringify(data)}`
      );
    }

    return data;
  }

  server.registerTool(
    "text_to_image",
    {
      description: "Generate images using Agnes AI.",
      inputSchema: z.object({
        prompt: z.string().min(1),
        size: z.string().default("1024x1024"),
        n: z.number().int().min(1).max(4).default(1)
      })
    },
    async ({ prompt, size, n }) => {
      const data = await agnes(
        `${BASE}/images/generations`,
        "POST",
        {
          model: "agnes-image-2.1-flash",
          prompt,
          size,
          ...(n > 1 ? { n } : {}),
          extra_body: { response_format: "url" }
        }
      );

      return {
        content: [{
          type: "text",
          text: JSON.stringify(data)
        }]
      };
    }
  );

  server.registerTool(
    "text_to_video",
    {
      description: "Generate a video from a text prompt.",
      inputSchema: z.object({
        prompt: z.string().min(1),
        width: z.number().default(1152),
        height: z.number().default(768),
        num_frames: z.number().int().default(121),
        frame_rate: z.number().int().default(24)
      })
    },
    async (args) => {
      const data = await agnes(
        `${BASE}/videos`,
        "POST",
        {
          model: "agnes-video-v2.0",
          ...args
        }
      );

      return {
        content: [{
          type: "text",
          text: JSON.stringify(data)
        }]
      };
    }
  );

  server.registerTool(
    "image_to_video",
    {
      description: "Animate an existing public image URL into a video.",
      inputSchema: z.object({
        prompt: z.string().min(1),
        image: z.string().url(),
        num_frames: z.number().int().default(121),
        frame_rate: z.number().int().default(24)
      })
    },
    async ({ prompt, image, num_frames, frame_rate }) => {
      const data = await agnes(
        `${BASE}/videos`,
        "POST",
        {
          model: "agnes-video-v2.0",
          prompt,
          image,
          width: 1152,
          height: 768,
          num_frames,
          frame_rate
        }
      );

      return {
        content: [{
          type: "text",
          text: JSON.stringify(data)
        }]
      };
    }
  );

  server.registerTool(
    "check_video_status",
    {
      description: "Check an Agnes video generation task.",
      inputSchema: z.object({
        video_id: z.string().optional(),
        task_id: z.string().optional()
      })
    },
    async ({ video_id, task_id }) => {
      if (!video_id && !task_id) {
        throw new Error("Provide video_id or task_id.");
      }

      const url = video_id
        ? `${HUB}/agnesapi?video_id=${encodeURIComponent(video_id)}`
        : `${BASE}/videos/${encodeURIComponent(task_id!)}`;

      const data = await agnes(url, "GET");

      return {
        content: [{
          type: "text",
          text: JSON.stringify(data)
        }]
      };
    }
  );

  return server;
}

export default {
  fetch(request: Request, env: Env, ctx: ExecutionContext) {
    if (
      !env.MCP_ACCESS_TOKEN ||
      request.headers.get("x-api-key") !== env.MCP_ACCESS_TOKEN
    ) {
      return new Response("Unauthorized", { status: 401 });
    }

    const handler = createMcpHandler(() => createServer(env));
    return handler(request, env, ctx);
  }
};
          
