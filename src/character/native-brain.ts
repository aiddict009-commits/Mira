export type ImportedModel = { name: string; path: string; bytes: number };
type MiraNativePlugin = {
  pickModel(): Promise<ImportedModel>;
  loadModel(options: { path: string; contextSize?: number }): Promise<{ loaded: boolean; path: string }>;
  generate(options: { prompt: string; maxTokens?: number }): Promise<{ text: string }>;
};

declare global { interface Window { Capacitor?: { isNativePlatform?: () => boolean; Plugins?: { MiraBrain?: MiraNativePlugin } } } }

export function miraNativeBrain() {
  const plugin = typeof window !== "undefined" ? window.Capacitor?.Plugins?.MiraBrain : undefined;
  return {
    available: Boolean(plugin && window.Capacitor?.isNativePlatform?.()),
    pickModel: async () => {
      if (!plugin) throw new Error("Native model loading is available in the Android APK, not the browser preview.");
      return plugin.pickModel();
    },
    loadModel: async (path: string) => {
      if (!plugin) throw new Error("Native model engine is unavailable in this build.");
      return plugin.loadModel({ path, contextSize: 2048 });
    },
    generate: async (prompt: string) => {
      if (!plugin) throw new Error("Native model engine is unavailable in this build.");
      return (await plugin.generate({ prompt, maxTokens: 1200 })).text;
    },
  };
}
