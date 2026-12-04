export type Stroke =
  | { type: "line"; x1: number; y1: number; x2: number; y2: number; color?: string; width?: number }
  | { type: "circle"; x: number; y: number; r: number; color?: string; width?: number; fill?: boolean }
  | { type: "ellipse"; x: number; y: number; rx: number; ry: number; color?: string; width?: number; fill?: boolean }
  | { type: "rect"; x: number; y: number; w: number; h: number; color?: string; width?: number; fill?: boolean }
  | { type: "path"; points: { x: number; y: number }[]; color?: string; width?: number };

export type MiraDecision = {
  action: "draw" | "play_game" | "explore" | "idle";
  thought: string;
  title: string;
  mood: "calm" | "grin" | "stern";
  pose: "idle" | "wave" | "think" | "stride";
  strokes: Stroke[];
};

const clamp = (value: unknown, min: number, max: number, fallback: number) =>
  typeof value === "number" && Number.isFinite(value) ? Math.min(max, Math.max(min, value)) : fallback;

export function validateDecision(value: unknown): MiraDecision {
  if (!value || typeof value !== "object") throw new Error("Mira returned an empty idea.");
  const raw = value as Record<string, unknown>;
  const allowedMoods = ["calm", "grin", "stern"] as const;
  const allowedPoses = ["idle", "wave", "think", "stride"] as const;
  const rawStrokes = Array.isArray(raw.strokes) ? raw.strokes.slice(0, 100) : [];
  const strokes: Stroke[] = [];

  for (const item of rawStrokes) {
    if (!item || typeof item !== "object") continue;
    const s = item as Record<string, unknown>;
    const color = typeof s.color === "string" && /^#[\da-f]{6}$/i.test(s.color) ? s.color : "#28221c";
    const width = clamp(s.width, 1, 12, 3);
    const fill = s.fill === true;
    if (s.type === "line") {
      strokes.push({ type: "line", x1: clamp(s.x1, 0, 600, 0), y1: clamp(s.y1, 0, 400, 0), x2: clamp(s.x2, 0, 600, 0), y2: clamp(s.y2, 0, 400, 0), color, width });
    } else if (s.type === "circle") {
      strokes.push({ type: "circle", x: clamp(s.x, 0, 600, 300), y: clamp(s.y, 0, 400, 200), r: clamp(s.r, 1, 180, 30), color, width, fill });
    } else if (s.type === "ellipse") {
      strokes.push({ type: "ellipse", x: clamp(s.x, 0, 600, 300), y: clamp(s.y, 0, 400, 200), rx: clamp(s.rx, 1, 220, 40), ry: clamp(s.ry, 1, 180, 25), color, width, fill });
    } else if (s.type === "rect") {
      strokes.push({ type: "rect", x: clamp(s.x, 0, 600, 100), y: clamp(s.y, 0, 400, 100), w: clamp(s.w, 1, 400, 100), h: clamp(s.h, 1, 300, 80), color, width, fill });
    } else if (s.type === "path" && Array.isArray(s.points)) {
      const points = s.points.slice(0, 80).flatMap((point) => {
        if (!point || typeof point !== "object") return [];
        const p = point as Record<string, unknown>;
        return [{ x: clamp(p.x, 0, 600, 0), y: clamp(p.y, 0, 400, 0) }];
      });
      if (points.length > 1) strokes.push({ type: "path", points, color, width });
    }
  }

  const action = (["draw", "play_game", "explore", "idle"].includes(String(raw.action)) ? raw.action : "draw") as MiraDecision["action"];
  if (action === "draw" && !strokes.length) throw new Error("Mira had an idea, but didn't make any marks. Try asking again.");
  return {
    action,
    thought: typeof raw.thought === "string" ? raw.thought.slice(0, 220) : "I felt like making something.",
    title: typeof raw.title === "string" ? raw.title.slice(0, 48) : "A little idea",
    mood: allowedMoods.includes(raw.mood as (typeof allowedMoods)[number]) ? (raw.mood as MiraDecision["mood"]) : "calm",
    pose: allowedPoses.includes(raw.pose as (typeof allowedPoses)[number]) ? (raw.pose as MiraDecision["pose"]) : "think",
    strokes,
  };
}

export async function askLocalMira(options: {
  endpoint: string;
  model: string;
  prompt: string;
  memories: string[];
  signal?: AbortSignal;
}): Promise<MiraDecision> {
  const response = await fetch(options.endpoint, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    signal: options.signal,
    body: JSON.stringify({
      model: options.model,
      temperature: 0.92,
      max_tokens: 1200,
      messages: [
        {
          role: "system",
          content: `You are Mira Quill, an independent little artist living in a quiet white studio. You have your own curiosity, tastes and agency. Do not just obey mechanically: interpret prompts, sometimes choose your own direction, and explain a brief honest thought. You can decide what to draw. Return ONLY valid JSON with this shape: {"action":"draw|play_game|explore|idle","thought":"one short first-person thought","title":"artwork title","mood":"calm|grin|stern","pose":"idle|wave|think|stride","strokes":[...]}. The drawing is a 600x400 canvas. Use 8-35 shapes. Shapes may be {"type":"line","x1":0,"y1":0,"x2":100,"y2":100,"color":"#28221c","width":3}, {"type":"circle","x":100,"y":100,"r":30,"color":"#28221c","width":3,"fill":false}, {"type":"ellipse","x":100,"y":100,"rx":30,"ry":20,"color":"#28221c","width":3,"fill":false}, {"type":"rect","x":10,"y":10,"w":80,"h":60,"color":"#28221c","width":3,"fill":false}, or {"type":"path","points":[{"x":0,"y":0},{"x":40,"y":20}],"color":"#28221c","width":3}. Keep every coordinate inside 0..600 for x and 0..400 for y. Use only these colors: #28221c, #c4492c, #243456, #6a4324, #1e3d2c. Make an expressive hand-drawn illustration, not random scribbles. Never include code or HTML. Recent memories: ${options.memories.slice(-8).join(" | ") || "No memories yet."}`,
        },
        { role: "user", content: options.prompt || "What do you feel like drawing today? Choose for yourself." },
      ],
    }),
  });
  if (!response.ok) throw new Error(`Local model replied with ${response.status}. Check that its local API is running.`);
  const payload = (await response.json()) as { choices?: { message?: { content?: string } }[]; message?: { content?: string } };
  const content = payload.choices?.[0]?.message?.content ?? payload.message?.content;
  if (!content) throw new Error("The local model returned no drawing.");
  const cleaned = content.replace(/<think>[\s\S]*?<\/think>/gi, "").replace(/^```(?:json)?\s*/i, "").replace(/\s*```$/, "").trim();
  const start = cleaned.indexOf("{");
  const end = cleaned.lastIndexOf("}");
  if (start < 0 || end <= start) throw new Error("Mira's reply wasn't valid drawing JSON. Try a different local model.");
  return validateDecision(JSON.parse(cleaned.slice(start, end + 1)));
}

export function makeQuietDoodle(seed: number): MiraDecision {
  const palettes = ["#28221c", "#c4492c", "#243456", "#6a4324", "#1e3d2c"];
  const color = palettes[seed % palettes.length];
  const cx = 170 + ((seed * 73) % 250);
  const cy = 115 + ((seed * 47) % 145);
  const phase = seed % 4;
  const strokes: Stroke[] = [];
  if (phase === 0) {
    strokes.push({ type: "circle", x: cx, y: cy, r: 58, color, width: 3 }, { type: "circle", x: cx - 20, y: cy - 8, r: 5, color, fill: true }, { type: "circle", x: cx + 20, y: cy - 8, r: 5, color, fill: true }, { type: "path", points: [{ x: cx - 22, y: cy + 20 }, { x: cx, y: cy + 31 }, { x: cx + 22, y: cy + 20 }], color, width: 3 });
  } else if (phase === 1) {
    strokes.push({ type: "path", points: Array.from({ length: 22 }, (_, i) => ({ x: 70 + i * 21, y: 245 + Math.sin(i * 0.62 + seed) * 75 })), color, width: 4 }, { type: "circle", x: cx, y: cy - 55, r: 27, color: "#c4492c", width: 3 });
  } else if (phase === 2) {
    strokes.push({ type: "ellipse", x: cx, y: cy, rx: 82, ry: 42, color, width: 3 }, { type: "ellipse", x: cx, y: cy, rx: 48, ry: 22, color: "#c4492c", width: 3 }, { type: "path", points: [{ x: cx - 110, y: cy + 70 }, { x: cx - 55, y: cy + 85 }, { x: cx, y: cy + 70 }, { x: cx + 55, y: cy + 85 }, { x: cx + 110, y: cy + 70 }], color, width: 3 });
  } else {
    strokes.push({ type: "rect", x: cx - 55, y: cy - 45, w: 110, h: 95, color, width: 3 }, { type: "path", points: [{ x: cx - 70, y: cy - 45 }, { x: cx, y: cy - 105 }, { x: cx + 70, y: cy - 45 }], color: "#c4492c", width: 4 }, { type: "rect", x: cx - 14, y: cy + 10, w: 28, h: 40, color, width: 2 });
  }
  return {
    action: "draw",
    thought: ["I wanted to draw a face today.", "These lines reminded me of a windy afternoon.", "I keep thinking about little hidden places.", "I made a tiny house. I wonder who lives there."][phase],
    title: ["Someone quiet", "A windy thought", "Little orbit", "A place to hide"][phase],
    mood: (["grin", "calm", "think", "calm"] as const)[phase],
    pose: (["wave", "stride", "think", "idle"] as const)[phase],
    strokes,
  };
}
