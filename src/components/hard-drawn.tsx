import { useCallback, useEffect, useRef, useState } from "react";
import type { FormEvent, PointerEvent } from "react";
import { Braces, Brain, Download, Eraser, Gamepad2, Heart, MessageCircle, Pause, Play, RotateCcw, Settings2, Sparkles, X } from "lucide-react";
import { EXPRESSIONS, INKS, POSES, type ExpressionId, type InkId, type PoseId, type StageSettings } from "@/character/types";
import { askLocalMira, makeQuietDoodle, validateDecision, type MiraDecision, type Stroke } from "@/character/creative-agent";
import { miraNativeBrain } from "@/character/native-brain";

type JsonNode = { name?: string; type?: string; children?: JsonNode[] };
type ModelFile = { geometries?: unknown[]; object?: JsonNode & { userData?: { description?: string } } };
type Memory = { title: string; thought: string; at: string; strokes?: Stroke[] };

const MEMORY_KEY = "mira.memories.v1";
const BRAIN_KEY = "mira.local-brain.v1";
const DEFAULT_ENDPOINT = "http://127.0.0.1:1234/v1/chat/completions";

function countMeshes(node: JsonNode | undefined): number {
  if (!node) return 0;
  return (node.type === "Mesh" ? 1 : 0) + (node.children ?? []).reduce((sum, child) => sum + countMeshes(child), 0);
}

function RigTree({ node }: { node: JsonNode }) {
  const children = node.children ?? [];
  return <li><p className="font-mono text-xs leading-5 text-ink"><span className="text-wash">{node.type}</span>{node.name ? <span> {node.name}</span> : null}</p>{children.length ? <ul className="mt-1 space-y-1 border-l border-rule pl-3">{children.map((child, index) => <RigTree key={`${child.name ?? child.type ?? "node"}-${index}`} node={child} />)}</ul> : null}</li>;
}

function paint(ctx: CanvasRenderingContext2D, strokes: Stroke[]) {
  ctx.clearRect(0, 0, 600, 400);
  ctx.fillStyle = "#fffefa";
  ctx.fillRect(0, 0, 600, 400);
  ctx.strokeStyle = "#e9e1d5";
  ctx.lineWidth = 1;
  for (let y = 48; y < 400; y += 48) { ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(600, y); ctx.stroke(); }
  for (const stroke of strokes) {
    ctx.strokeStyle = stroke.color ?? "#28221c";
    ctx.fillStyle = stroke.color ?? "#28221c";
    ctx.lineWidth = stroke.width ?? 3;
    ctx.lineCap = "round";
    ctx.lineJoin = "round";
    ctx.beginPath();
    if (stroke.type === "line") { ctx.moveTo(stroke.x1, stroke.y1); ctx.lineTo(stroke.x2, stroke.y2); }
    if (stroke.type === "circle") { ctx.arc(stroke.x, stroke.y, stroke.r, 0, Math.PI * 2); }
    if (stroke.type === "ellipse") { ctx.ellipse(stroke.x, stroke.y, stroke.rx, stroke.ry, 0, 0, Math.PI * 2); }
    if (stroke.type === "rect") { ctx.rect(stroke.x, stroke.y, stroke.w, stroke.h); }
    if (stroke.type === "path") { stroke.points.forEach((point, index) => index === 0 ? ctx.moveTo(point.x, point.y) : ctx.lineTo(point.x, point.y)); }
    if ("fill" in stroke && stroke.fill) ctx.fill(); else ctx.stroke();
  }
}

export function HardDrawn() {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const artRef = useRef<HTMLCanvasElement>(null);
  const floorRef = useRef<HTMLCanvasElement>(null);
  const floorPointerRef = useRef<{ x: number; y: number } | null>(null);
  const settingsRef = useRef<StageSettings>({ pose: "idle", expression: "calm", ink: "charcoal" });
  const autonomousRef = useRef(false);
  const busyRef = useRef(false);
  const seedRef = useRef(1);
  const [pose, setPose] = useState<PoseId>("idle");
  const [expression, setExpression] = useState<ExpressionId>("calm");
  const [ink, setInk] = useState<InkId>("charcoal");
  const [ready, setReady] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [panel, setPanel] = useState(false);
  const [tab, setTab] = useState<"rig" | "source">("rig");
  const [model, setModel] = useState<ModelFile | null>(null);
  const [source, setSource] = useState("");
  const [autonomous, setAutonomous] = useState(false);
  const [thinking, setThinking] = useState(false);
  const [prompt, setPrompt] = useState("");
  const [thought, setThought] = useState("I'm here. I might draw something if an idea finds me.");
  const [artTitle, setArtTitle] = useState("An empty page");
  const [strokes, setStrokes] = useState<Stroke[]>([]);
  const [floorStrokes, setFloorStrokes] = useState<Stroke[]>([]);
  const [floorDrawMode, setFloorDrawMode] = useState(false);
  const [gamesOpen, setGamesOpen] = useState(false);
  const [gameBoard, setGameBoard] = useState<Array<"X" | "O" | null>>(Array(9).fill(null));
  const [gameMessage, setGameMessage] = useState("Your move. You are X.");
  const [roomMoment, setRoomMoment] = useState("");
  const [memories, setMemories] = useState<Memory[]>([]);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [endpoint, setEndpoint] = useState(DEFAULT_ENDPOINT);
  const [brainModel, setBrainModel] = useState("");
  const [brainSaved, setBrainSaved] = useState(false);
  const [loadedModel, setLoadedModel] = useState<{ name: string; path: string; bytes: number } | null>(null);
  const [modelBusy, setModelBusy] = useState(false);
  const [memoriesOpen, setMemoriesOpen] = useState(false);
  const makeDecisionRef = useRef<(userPrompt: string, selfDirected: boolean) => Promise<void>>(async () => {});
  const [notice, setNotice] = useState("Local brain not connected");

  settingsRef.current = { pose, expression, ink };
  autonomousRef.current = autonomous;

  useEffect(() => {
    try {
      const savedMemories = localStorage.getItem(MEMORY_KEY);
      if (savedMemories) setMemories(JSON.parse(savedMemories) as Memory[]);
      const brain = localStorage.getItem(BRAIN_KEY);
      if (brain) {
        const parsed = JSON.parse(brain) as { endpoint?: string; model?: string };
        if (parsed.endpoint) setEndpoint(parsed.endpoint);
        if (parsed.model) setBrainModel(parsed.model);
        const savedModel = localStorage.getItem("mira.gguf-model.v1");
        if (savedModel) setLoadedModel(JSON.parse(savedModel) as { name: string; path: string; bytes: number });
      }
    } catch { /* Ignore corrupt local preferences. */ }
  }, []);

  useEffect(() => {
    if (!loadedModel) return;
    let cancelled = false;
    void miraNativeBrain().loadModel(loadedModel.path).then(() => {
      if (!cancelled) setNotice(`Offline brain ready · ${loadedModel.name}`);
    }).catch((reason: unknown) => {
      if (!cancelled) setNotice(reason instanceof Error ? reason.message : "Saved model could not be reloaded");
    });
    return () => { cancelled = true; };
  }, [loadedModel]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    let dispose = () => {};
    let dead = false;
    void import("@/character/stage").then(({ mountStage }) => {
      if (dead) return;
      dispose = mountStage(canvas, () => settingsRef.current, () => { if (!dead) setReady(true); }, (message) => { if (!dead) setError(message); });
    });
    return () => { dead = true; dispose(); };
  }, []);

  useEffect(() => {
    const canvas = artRef.current;
    const context = canvas?.getContext("2d");
    if (context) paint(context, strokes);
  }, [strokes]);

  useEffect(() => {
    const canvas = floorRef.current;
    const ctx = canvas?.getContext("2d");
    if (!ctx || !canvas) return;
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    ctx.strokeStyle = "rgba(40,34,28,.14)";
    ctx.lineWidth = 1;
    for (let y = 24; y < canvas.height; y += 38) {
      ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(canvas.width, y + 3); ctx.stroke();
    }
    ctx.save();
    ctx.scale(1, 0.42);
    for (const stroke of floorStrokes) {
      ctx.strokeStyle = stroke.color ?? "#28221c";
      ctx.fillStyle = stroke.color ?? "#28221c";
      ctx.lineWidth = stroke.width ?? 4;
      ctx.lineCap = "round"; ctx.lineJoin = "round"; ctx.beginPath();
      if (stroke.type === "line") { ctx.moveTo(stroke.x1, stroke.y1); ctx.lineTo(stroke.x2, stroke.y2); }
      if (stroke.type === "circle") ctx.arc(stroke.x, stroke.y, stroke.r, 0, Math.PI * 2);
      if (stroke.type === "ellipse") ctx.ellipse(stroke.x, stroke.y, stroke.rx, stroke.ry, 0, 0, Math.PI * 2);
      if (stroke.type === "rect") ctx.rect(stroke.x, stroke.y, stroke.w, stroke.h);
      if (stroke.type === "path") stroke.points.forEach((point, index) => index === 0 ? ctx.moveTo(point.x, point.y) : ctx.lineTo(point.x, point.y));
      if ("fill" in stroke && stroke.fill) ctx.fill(); else ctx.stroke();
    }
    ctx.restore();
  }, [floorStrokes]);

  useEffect(() => {
    if (!panel || model) return;
    let dead = false;
    void fetch("/models/mira.json").then((response) => {
      if (!response.ok) throw new Error("The character file did not load.");
      return response.text();
    }).then((text) => {
      if (dead) return;
      setSource(text);
      setModel(JSON.parse(text) as ModelFile);
    }).catch((reason: unknown) => { if (!dead) setError(reason instanceof Error ? reason.message : "The character file did not load."); });
    return () => { dead = true; };
  }, [panel, model]);

  const saveMemory = useCallback((decision: MiraDecision) => {
    const next = [{ title: decision.title, thought: decision.thought, at: new Date().toISOString(), strokes: decision.strokes }, ...memories].slice(0, 30);
    setMemories(next);
    try { localStorage.setItem(MEMORY_KEY, JSON.stringify(next)); } catch { /* Storage can be unavailable. */ }
  }, [memories]);

  const makeDecision = useCallback(async (userPrompt: string, selfDirected: boolean) => {
    if (busyRef.current) return;
    busyRef.current = true;
    setThinking(true);
    setNotice(selfDirected ? "Mira is following an idea" : "Mira is thinking");
    try {
      const nativeBrain = miraNativeBrain();
      if (nativeBrain.available && loadedModel) {
        const instruction = `You are Mira Quill, a curious independent artist in her notebook studio. Decide on one action: draw an original illustration. Return only JSON with action,thought,title,mood,pose,strokes. Choose action draw, play_game, explore, or idle. If play_game, Mira wants a tic-tac-toe rematch; if explore, she notices something in her studio; if idle, she wants a quiet moment. Include strokes only for draw. Canvas 600x400. Use valid line/circle/ellipse/rect/path shapes, 8-25 marks, palette #28221c #c4492c #243456 #6a4324 #1e3d2c. Recent memories: ${memories.slice(-6).map((m) => `${m.title}: ${m.thought}`).join(" | ")}. User prompt: ${userPrompt || "Choose what you want to draw."}`;
        const raw = await nativeBrain.generate(instruction);
        const start = raw.indexOf("{"); const end = raw.lastIndexOf("}");
        if (start < 0 || end <= start) throw new Error("Mira's local model did not return a drawing. Try a chat/instruct GGUF model.");
        const decision = validateDecision(JSON.parse(raw.slice(start, end + 1)));
        setThought(decision.thought); setPose(decision.pose); setExpression(decision.mood);
        if (decision.action === "play_game") { setGamesOpen(true); setGameMessage("Mira chose a game. Your move."); }
        else if (decision.action === "explore") { setRoomMoment("Mira wandered around her little studio"); setNotice("Mira is exploring her room"); }
        else if (decision.action === "draw") { setStrokes(decision.strokes); setFloorStrokes(decision.strokes); setArtTitle(decision.title); }
        saveMemory(decision); setNotice(`Offline brain · ${loadedModel.name}`);
        return;
      }
      if (!brainModel.trim()) {
        if (selfDirected) {
          const decision = makeQuietDoodle(seedRef.current++);
          setStrokes(decision.strokes);
          setFloorStrokes(decision.strokes);
          setArtTitle(decision.title);
          setThought(`${decision.thought} (A quiet doodle — connect a local model for open-ended ideas.)`);
          setPose(decision.pose);
          setExpression(decision.mood);
          saveMemory(decision);
          setNotice("Quiet mode · local model not connected");
        } else {
          setNotice("Connect a private local model first");
          setThought("I need a local model to understand a prompt and make a new drawing. Open the brain settings to connect one.");
        }
        return;
      }
      const decision = await askLocalMira({ endpoint, model: brainModel.trim(), prompt: userPrompt || "What do you feel like drawing today? Choose for yourself.", memories: memories.map((memory) => `${memory.title}: ${memory.thought}`) });
      setStrokes(decision.strokes);
      setFloorStrokes(decision.strokes);
      setArtTitle(decision.title);
      setThought(decision.thought);
      setPose(decision.pose);
      setExpression(decision.mood);
      saveMemory(decision);
      setNotice("Private local model · connected");
    } catch (reason) {
      const message = reason instanceof Error ? reason.message : "Mira couldn't reach the local model.";
      setThought(message);
      setNotice("Brain connection failed");
    } finally {
      setThinking(false);
      busyRef.current = false;
    }
  }, [brainModel, endpoint, memories, saveMemory]);

  makeDecisionRef.current = makeDecision;

  useEffect(() => {
    if (!autonomous) return;
    let cancelled = false;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const wander = async () => {
      if (cancelled) return;
      await makeDecisionRef.current("", true);
      if (!cancelled && autonomousRef.current) timer = setTimeout(wander, brainModel.trim() ? 45000 : 18000);
    };
    void wander();
    return () => { cancelled = true; if (timer) clearTimeout(timer); };
  }, [autonomous, brainModel]);

  const gameWinner = (board: Array<"X" | "O" | null>) => {
    const lines = [[0,1,2],[3,4,5],[6,7,8],[0,3,6],[1,4,7],[2,5,8],[0,4,8],[2,4,6]];
    for (const [a,b,c] of lines) if (board[a] && board[a] === board[b] && board[a] === board[c]) return board[a];
    return board.every(Boolean) ? "draw" : null;
  };

  const playSquare = (index: number) => {
    if (gameBoard[index] || gameWinner(gameBoard)) return;
    const next = [...gameBoard]; next[index] = "X";
    const result = gameWinner(next);
    if (result === "X") { setGameBoard(next); setGameMessage("You won! Mira says: well played."); return; }
    if (result === "draw") { setGameBoard(next); setGameMessage("A draw. Rematch?"); return; }
    const lines = [[0,1,2],[3,4,5],[6,7,8],[0,3,6],[1,4,7],[2,5,8],[0,4,8],[2,4,6]];
    const completes = (mark: "X" | "O") => {
      for (const line of lines) { const empty = line.find((cell) => next[cell] === null); if (empty !== undefined && line.filter((cell) => next[cell] === mark).length === 2) return empty; }
      return -1;
    };
    let move = completes("O");
    if (move < 0) move = completes("X");
    if (move < 0 && next[4] === null) move = 4;
    if (move < 0) move = [0,2,6,8,1,3,5,7].find((cell) => next[cell] === null) ?? -1;
    if (move >= 0) next[move] = "O";
    const final = gameWinner(next);
    setGameBoard(next);
    setGameMessage(final === "O" ? "Mira wins. She looks rather pleased." : final === "draw" ? "A draw. Mira wants another round." : "Mira is thinking… your move.");
  };

  const resetGame = () => { setGameBoard(Array(9).fill(null)); setGameMessage("Your move. You are X."); };

  const visitWindow = () => {
    const moments = ["A little bird landed on the windowsill. I think it noticed me.", "The clouds look like a sleepy rabbit today.", "I watched the sunlight move across the floor. It was rather nice.", "A breeze came in. I nearly chased a loose page.", "I wonder what the world looks like beyond this room."];
    setThought(moments[Math.floor(Math.random() * moments.length)]);
    setExpression("grin"); setPose("think"); setRoomMoment("Something outside caught her eye"); setNotice("A little room moment");
  };
  const visitPlant = () => {
    const moments = ["I think this little plant needs a drink.", "There is a new leaf! I am counting it as a tiny victory.", "I wonder if plants get lonely when nobody talks to them.", "I gave the leaves a gentle hello. They seem content."];
    setThought(moments[Math.floor(Math.random() * moments.length)]);
    setExpression("calm"); setPose("wave"); setRoomMoment("Mira checked on her plant"); setNotice("A little room moment");
  };

  const floorPointerDown = (event: PointerEvent<HTMLCanvasElement>) => {
    if (!floorDrawMode) return;
    const rect = event.currentTarget.getBoundingClientRect();
    const point = { x: ((event.clientX - rect.left) / rect.width) * 600, y: ((event.clientY - rect.top) / rect.height) * 400 };
    floorPointerRef.current = point;
    event.currentTarget.setPointerCapture(event.pointerId);
    setFloorStrokes((current) => [...current, { type: "path", points: [point], color: ink === "charcoal" ? "#28221c" : ink === "indigo" ? "#243456" : ink === "sepia" ? "#6a4324" : "#1e3d2c", width: 5 }]);
  };
  const floorPointerMove = (event: PointerEvent<HTMLCanvasElement>) => {
    if (!floorDrawMode || !floorPointerRef.current) return;
    const rect = event.currentTarget.getBoundingClientRect();
    const point = { x: ((event.clientX - rect.left) / rect.width) * 600, y: ((event.clientY - rect.top) / rect.height) * 400 };
    floorPointerRef.current = point;
    setFloorStrokes((current) => {
      const copy = [...current]; const last = copy[copy.length - 1];
      if (last?.type === "path") copy[copy.length - 1] = { ...last, points: [...last.points, point] };
      return copy;
    });
  };

  const submitPrompt = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const value = prompt.trim();
    if (!value || thinking) return;
    setPrompt("");
    void makeDecision(value, false);
  };

  const saveDrawing = () => {
    const canvas = artRef.current;
    if (!canvas) return;
    const anchor = document.createElement("a");
    anchor.download = `${artTitle.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || "mira-drawing"}.png`;
    anchor.href = canvas.toDataURL("image/png");
    anchor.click();
  };

  const clearDrawing = () => { setStrokes([]); setArtTitle("An empty page"); setThought("A fresh page. I wonder what belongs here."); };
  const meshes = countMeshes(model?.object);
  const geometries = model?.geometries?.length ?? 0;

  return (
    <main className="flex h-dvh min-h-0 flex-col overflow-hidden bg-paper text-ink">
      <header className="flex shrink-0 items-center justify-between gap-3 px-4 py-3 sm:px-6">
        <div className="min-w-0">
          <p className="flex items-center gap-2 font-mono text-micro tracking-widest text-wash"><span className="size-2 rounded-full bg-seal" /> MIRA'S NOTEBOOK</p>
          <h1 className="font-display text-2xl leading-none sm:text-3xl">Mira Quill</h1>
        </div>
        <div className="flex shrink-0 items-center gap-2">
          <span className={`hidden rounded-full border px-3 py-2 font-mono text-micro sm:inline-flex ${brainModel ? "border-rule text-ink" : "border-rule text-wash"}`}><span className={`mr-2 inline-block size-1.5 rounded-full align-middle ${loadedModel || brainModel ? "bg-ink-vine" : "bg-seal"}`} />{loadedModel ? "OFFLINE MODEL" : brainModel ? "LOCAL BRAIN" : "NO BRAIN"}</span>
          <button type="button" onClick={() => setGamesOpen(true)} className="inline-flex h-10 items-center gap-2 rounded-full border border-rule px-3 font-mono text-xs"><Gamepad2 className="size-4" /> Play</button>
          <button type="button" onClick={() => setSettingsOpen(true)} className="inline-flex h-10 items-center gap-2 rounded-full border border-rule px-3 font-mono text-xs"><Settings2 className="size-4" /> Settings</button>
        </div>
      </header>

      <section className="relative h-[32%] min-h-[190px] shrink-0 border-y border-rule bg-paper">
        <div className="sketch-rules absolute inset-0"><canvas ref={canvasRef} className="block h-full w-full touch-none" aria-label="Mira Quill character view. Drag to turn her." /></div>
        <button type="button" onClick={visitWindow} className="absolute left-5 top-5 text-wash/70 transition-transform hover:-translate-y-0.5" aria-label="Look out the window"><svg viewBox="0 0 72 64" className="h-12 w-14 sm:h-16 sm:w-16" fill="none" stroke="currentColor" strokeWidth="1.7"><path d="M5 5h62v48H5zM10 10h52v38H10zM36 10v38M10 29h52"/><path d="M18 43c4-9 8-9 12 0M46 43c4-9 8-9 12 0"/></svg></button>
        <button type="button" onClick={visitPlant} className="absolute right-5 top-7 text-wash/70 transition-transform hover:-translate-y-0.5" aria-label="Check on the plant"><svg viewBox="0 0 70 90" className="h-16 w-12 sm:h-20 sm:w-16" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round"><path d="M24 82h26l-4-20H28zM37 62V25M37 43C13 39 12 20 18 13c15 3 22 14 19 30ZM38 48c3-25 20-31 27-26 0 17-12 27-27 26ZM35 36C20 23 24 8 32 5c11 9 10 22 3 31Z"/></svg></button>
        <div className="pointer-events-none absolute bottom-0 left-0 right-0 h-[25%] border-t border-rule/80 bg-paper/35" />
        <canvas ref={floorRef} width={600} height={170} onPointerDown={floorPointerDown} onPointerMove={floorPointerMove} onPointerUp={() => { floorPointerRef.current = null; }} onPointerCancel={() => { floorPointerRef.current = null; }} className={`absolute bottom-0 left-0 z-[2] h-[25%] w-full ${floorDrawMode ? "touch-none cursor-crosshair" : "pointer-events-none"}`} aria-label="Floor drawings" />
        <div className="absolute bottom-2 right-3 z-[3] flex items-center gap-1 rounded-full border border-rule bg-paper/90 p-1">
          <button type="button" onClick={() => setFloorDrawMode((value) => !value)} className={`rounded-full px-3 py-1.5 font-mono text-micro ${floorDrawMode ? "bg-ink text-paper" : "text-wash"}`}>{floorDrawMode ? "Drawing on floor" : "Draw on floor"}</button>
          <button type="button" onClick={() => setFloorStrokes([])} className="rounded-full p-1.5 text-wash" aria-label="Clear floor drawings"><Eraser className="size-3.5" /></button>
        </div>
        {!ready && !error ? <p className="pointer-events-none absolute inset-x-0 top-4 text-center font-display text-xl">Inking Mira…</p> : null}
        {error ? <p className="absolute inset-x-5 top-4 text-center font-mono text-xs text-seal" role="alert">{error}</p> : null}
        <div className="absolute bottom-2 left-4 rounded-full border border-rule bg-paper/90 px-3 py-1 font-mono text-micro text-wash">{thinking ? "Mira is thinking…" : roomMoment || (autonomous ? "Doing her own thing" : "Drag to turn · scroll to zoom")}</div>
        {panel ? <aside className="absolute inset-0 z-10 flex flex-col border-l border-rule bg-paper/95 sm:left-auto sm:w-80">
          <div className="flex items-center justify-between px-4 py-3"><div><p className="font-display text-lg">mira.json</p><p className="font-mono text-micro text-wash">{model ? `${meshes} meshes · ${geometries} geometries` : "Opening figure…"}</p></div><button type="button" onClick={() => setPanel(false)} className="inline-flex size-10 items-center justify-center rounded-full border border-rule" aria-label="Close JSON"><X className="size-4" /></button></div>
          <div className="flex gap-2 px-4 pb-3"><button type="button" aria-pressed={tab === "rig"} onClick={() => setTab("rig")} className={`h-10 rounded-full border px-4 font-mono text-xs ${tab === "rig" ? "border-ink bg-ink text-paper" : "border-rule"}`}>Rig</button><button type="button" aria-pressed={tab === "source"} onClick={() => setTab("source")} className={`h-10 rounded-full border px-4 font-mono text-xs ${tab === "source" ? "border-ink bg-ink text-paper" : "border-rule"}`}>Source</button><a href="/models/mira.json" download="mira.json" className="inline-flex h-10 items-center rounded-full border border-rule px-3 font-mono text-xs">Download</a></div>
          <div className="min-h-0 flex-1 overflow-auto px-4 pb-4">{tab === "rig" && model?.object ? <><p className="mb-3 font-mono text-xs text-wash">{model.object.userData?.description}</p><ul><RigTree node={model.object} /></ul></> : null}{tab === "source" ? <pre className="whitespace-pre-wrap break-all font-mono text-micro leading-relaxed">{source}</pre> : null}</div>
        </aside> : null}
      </section>

      <section className="flex min-h-0 flex-1 flex-col px-4 pt-3 sm:px-6">
        <div className="mb-2 flex shrink-0 items-center justify-between gap-3">
          <div className="min-w-0"><p className="font-mono text-micro tracking-widest text-wash">MIRA'S WHITE ROOM</p><h2 className="truncate font-display text-xl leading-tight">{artTitle}</h2></div>
          <div className="flex shrink-0 gap-2"><button type="button" onClick={clearDrawing} className="inline-flex size-10 items-center justify-center rounded-full border border-rule" aria-label="Clear drawing"><Eraser className="size-4" /></button><button type="button" onClick={saveDrawing} disabled={!strokes.length} className="inline-flex size-10 items-center justify-center rounded-full border border-rule disabled:opacity-40" aria-label="Save drawing"><Download className="size-4" /></button></div>
        </div>
        <div className="relative min-h-[125px] flex-1 overflow-hidden rounded-xl border border-rule bg-white shadow-sm">
          <canvas ref={artRef} width={600} height={400} className="block h-full w-full object-contain" aria-label="Mira's drawing canvas" />
          {!strokes.length ? <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center gap-1 text-center"><Sparkles className="size-5 text-seal" /><p className="font-display text-lg">A blank page</p><p className="font-mono text-micro text-wash">Ask Mira to draw, or let her follow her own curiosity.</p></div> : null}
        </div>
        <div className="mt-2 flex shrink-0 items-start gap-2 pb-2">
          <div className="mt-0.5 flex size-8 shrink-0 items-center justify-center rounded-full bg-paper-deep"><Heart className="size-4 text-seal" /></div>
          <div className="min-w-0 flex-1"><p className="font-mono text-tiny tracking-widest text-wash">MIRA'S THOUGHT</p><p className="text-pretty text-xs leading-relaxed">{thought}</p></div>
          <span className="shrink-0 pt-1 font-mono text-tiny text-wash">{notice}</span>
        </div>
      </section>

      <footer className="shrink-0 border-t border-rule bg-paper px-4 pt-2 pb-[max(0.65rem,env(safe-area-inset-bottom))] sm:px-6">
        <div className="mb-2 flex items-center justify-between gap-2">
          <div className="flex min-w-0 gap-2 overflow-x-auto">
            {POSES.map((item) => <button key={item.id} type="button" aria-pressed={pose === item.id} onClick={() => setPose(item.id)} className={`h-8 shrink-0 rounded-full border px-3 font-mono text-micro ${pose === item.id ? "border-ink bg-ink text-paper" : "border-rule"}`}>{item.label}</button>)}
            <span className="mx-1 h-8 border-l border-rule" />
            {EXPRESSIONS.map((item) => <button key={item.id} type="button" aria-pressed={expression === item.id} onClick={() => setExpression(item.id)} className={`h-8 shrink-0 rounded-full border px-3 font-mono text-micro ${expression === item.id ? "border-ink bg-ink text-paper" : "border-rule"}`}>{item.label}</button>)}
            <span className="mx-1 h-8 border-l border-rule" />
            {INKS.map((item) => <button key={item.id} type="button" aria-pressed={ink === item.id} aria-label={`${item.label} ink`} onClick={() => setInk(item.id)} className={`size-7 shrink-0 rounded-full ${item.swatch} ${ink === item.id ? "ring-2 ring-ink ring-offset-1 ring-offset-paper" : "ring-1 ring-rule"}`} />)}
          </div>
          <button type="button" onClick={() => { setAutonomous((value) => !value); }} className={`inline-flex h-10 shrink-0 items-center gap-2 rounded-full px-3 font-mono text-micro ${autonomous ? "bg-seal text-paper" : "border border-rule"}`}>{autonomous ? <Pause className="size-3.5" /> : <Play className="size-3.5" />}{autonomous ? "Pause" : "Wander"}</button>
        </div>
        <form onSubmit={submitPrompt} className="flex items-center gap-2">
          <div className="flex h-12 min-w-0 flex-1 items-center gap-2 rounded-full border border-rule bg-white px-4"><MessageCircle className="size-4 shrink-0 text-wash" /><input value={prompt} onChange={(event) => setPrompt(event.target.value)} placeholder="Write to Mira…" className="min-w-0 flex-1 bg-transparent font-mono text-xs outline-none placeholder:text-wash/70" /></div>
          <button type="submit" disabled={!prompt.trim() || thinking} className="inline-flex h-12 shrink-0 items-center gap-2 rounded-full bg-ink px-4 font-mono text-xs text-paper disabled:opacity-40"><Sparkles className="size-4" /> Send</button>
        </form>
        <div className="mt-2 flex items-center justify-between font-mono text-tiny text-wash"><span className="inline-flex items-center gap-1"><Brain className="size-3" /> {memories.length} memories saved on this device</span><button type="button" onClick={() => setMemoriesOpen(true)} className="underline underline-offset-2">View memories</button></div>
      </footer>

      {gamesOpen ? <div className="fixed inset-0 z-40 flex items-end justify-center bg-ink/35 p-3 sm:items-center" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget) setGamesOpen(false); }}><section className="w-full max-w-sm rounded-sm border border-rule bg-paper p-5 shadow-2xl sketch-rules" role="dialog" aria-modal="true" aria-labelledby="game-title"><div className="mb-4 flex items-start justify-between"><div><p className="font-mono text-micro tracking-[.2em] text-wash">A LITTLE BREAK</p><h2 id="game-title" className="font-display text-3xl">Tic-tac-toe</h2><p className="mt-1 font-mono text-xs text-wash">You: X · Mira: O</p></div><button type="button" onClick={() => setGamesOpen(false)} className="inline-flex size-10 items-center justify-center rounded-full border border-rule" aria-label="Close game"><X className="size-4" /></button></div><p className="mb-3 min-h-5 font-mono text-xs text-wash">{gameMessage}</p><div className="mx-auto grid aspect-square w-full max-w-[270px] grid-cols-3 gap-2">{gameBoard.map((cell, index) => <button key={index} type="button" onClick={() => playSquare(index)} disabled={!!cell || !!gameWinner(gameBoard)} className="flex items-center justify-center rounded-sm border border-rule bg-white/75 font-display text-5xl text-ink shadow-sm disabled:cursor-default">{cell === "X" ? <span className="text-seal">X</span> : cell === "O" ? "O" : null}</button>)}</div><div className="mt-5 flex items-center justify-between"><button type="button" onClick={resetGame} className="inline-flex h-10 items-center gap-2 rounded-full border border-rule px-4 font-mono text-xs"><RotateCcw className="size-3.5" /> Rematch</button><span className="font-mono text-micro text-wash">Mira's little game book</span></div></section></div> : null}

      {memoriesOpen ? <div className="fixed inset-0 z-30 flex items-end justify-center bg-ink/35 p-3 sm:items-center" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget) setMemoriesOpen(false); }}><section className="max-h-[75dvh] w-full max-w-md overflow-hidden rounded-2xl border border-rule bg-paper p-5 shadow-xl" role="dialog" aria-modal="true" aria-labelledby="memories-title"><div className="mb-4 flex items-center justify-between"><div><p className="font-mono text-micro tracking-widest text-wash">LOCAL MEMORY</p><h2 id="memories-title" className="font-display text-2xl">Things Mira made</h2></div><button type="button" onClick={() => setMemoriesOpen(false)} className="inline-flex size-10 items-center justify-center rounded-full border border-rule" aria-label="Close memories"><X className="size-4" /></button></div><div className="max-h-[52dvh] space-y-3 overflow-y-auto">{memories.length ? memories.map((memory, index) => <button type="button" key={`${memory.at}-${index}`} onClick={() => { if (memory.strokes?.length) setStrokes(memory.strokes); setArtTitle(memory.title); setThought(memory.thought); setMemoriesOpen(false); }} className="block w-full border-b border-rule pb-3 text-left"><p className="font-display text-lg">{memory.title}</p><p className="text-xs leading-relaxed text-wash">{memory.thought}</p><p className="mt-1 font-mono text-tiny text-wash">{new Date(memory.at).toLocaleString()} · tap to revisit</p></button>) : <p className="py-8 text-center font-mono text-xs text-wash">Nothing remembered yet. Let Mira make something.</p>}</div></section></div> : null}

      {settingsOpen ? <div className="fixed inset-0 z-30 flex items-end justify-center bg-ink/35 p-3 sm:items-center" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget) setSettingsOpen(false); }}><section className="w-full max-w-md rounded-2xl border border-rule bg-paper p-5 shadow-xl" role="dialog" aria-modal="true" aria-labelledby="brain-title"><div className="mb-4 flex items-start justify-between"><div><p className="font-mono text-micro tracking-widest text-wash">PRIVATE INFERENCE</p><h2 id="brain-title" className="font-display text-2xl">Connect Mira's brain</h2></div><button type="button" onClick={() => setSettingsOpen(false)} className="inline-flex size-10 items-center justify-center rounded-full border border-rule" aria-label="Close settings"><X className="size-4" /></button></div><p className="mb-4 text-xs leading-relaxed text-wash">Load a GGUF file to run Mira privately on this phone. You can also connect an OpenAI-compatible local server. Model performance depends on its size and your phone's available memory.</p><div className="mb-4 rounded-xl border border-rule p-3"><div className="mb-2 flex items-center justify-between"><div><p className="font-mono text-micro tracking-widest text-wash">ON-DEVICE GGUF</p><p className="text-sm">{loadedModel ? loadedModel.name : "No offline model selected"}</p></div><span className="font-mono text-micro text-wash">{loadedModel ? `${(loadedModel.bytes / 1073741824).toFixed(2)} GB` : "OFFLINE"}</span></div><button type="button" disabled={modelBusy} onClick={async () => { setModelBusy(true); try { const nativeBrain = miraNativeBrain(); const picked = await nativeBrain.pickModel(); setNotice("Model copied. Loading offline engine…"); setLoadedModel(picked); localStorage.setItem("mira.gguf-model.v1", JSON.stringify(picked)); setNotice(`Offline brain ready · ${picked.name}`); } catch (reason) { setNotice(reason instanceof Error ? reason.message : "Could not load model"); } finally { setModelBusy(false); } }} className="h-11 w-full rounded-full border border-ink font-mono text-xs disabled:opacity-50">{modelBusy ? "Loading model…" : loadedModel ? "Change / load GGUF model" : "Load model (.gguf)"}</button><p className="mt-2 text-xs leading-relaxed text-wash">Choose a GGUF file from your phone. Mira imports a private copy, then loads it for offline inference. Large models may exceed available memory.</p></div><label className="mb-1 block font-mono text-micro tracking-widest text-wash">LOCAL API ADDRESS</label><input value={endpoint} onChange={(event) => setEndpoint(event.target.value)} className="mb-3 h-11 w-full rounded-lg border border-rule bg-white px-3 font-mono text-xs outline-none focus:border-ink" placeholder={DEFAULT_ENDPOINT} /><label className="mb-1 block font-mono text-micro tracking-widest text-wash">MODEL ID</label><input value={brainModel} onChange={(event) => setBrainModel(event.target.value)} className="mb-4 h-11 w-full rounded-lg border border-rule bg-white px-3 font-mono text-xs outline-none focus:border-ink" placeholder="e.g. gemma-3-1b-it" /><div className="mb-4 rounded-lg bg-paper-deep/60 p-3 text-xs leading-relaxed text-wash">Offline GGUF runs inside the Android APK. The browser preview cannot run the native engine. For an external local server, enter its reachable address here.</div><button type="button" onClick={() => { try { localStorage.setItem(BRAIN_KEY, JSON.stringify({ endpoint: endpoint.trim(), model: brainModel.trim() })); } catch { /* Storage unavailable. */ } setBrainSaved(true); setNotice(brainModel.trim() ? "Local model configured · not yet tested" : "Local brain not connected"); setSettingsOpen(false); }} className="h-12 w-full rounded-full bg-ink font-mono text-xs text-paper">Save local brain settings</button>{brainSaved ? <p className="mt-2 text-center font-mono text-micro text-wash">Settings saved on this device.</p> : null}</section></div> : null}
    </main>
  );
}
