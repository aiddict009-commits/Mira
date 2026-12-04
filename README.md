# Mira Quill — Private Creative Companion

Mira is a hand-drawn Three.js character living inside a ruled-paper notebook world. The notebook layout, original character, ink palette and handwritten visual style are intentionally preserved.

## First playable room

- Original Mira character with pose, expression, ink and orbit controls.
- A decorated little room: sketched window, potted plant and a floor drawing area.
- Mira's generated drawings appear in her sketchbook and on the room floor.
- Optional floor-drawing mode lets you draw directly on the floor with touch or a pointer.
- Click the window or plant for small spontaneous room moments.
- Play tic-tac-toe against Mira, with rematches.
- Local memories for Mira's drawings and thoughts.
- Autonomous wandering and prompt-based drawing.

## Private local AI

The project does not call a cloud AI provider. To give Mira open-ended language-model reasoning, connect an OpenAI-compatible local inference server from **Brain** settings.

Default endpoint: `http://127.0.0.1:1234/v1/chat/completions` (LM Studio default). The server must be running on the same device or reachable on the local network, expose the OpenAI-compatible chat-completions route, and allow browser CORS requests. Enter the model ID shown by your runner.

The app itself does not download or launch a model. A browser app cannot start a native inference server. For a fully self-contained Android APK, the local model runner needs to be packaged as a native service and the app's endpoint configured to reach it.

If no local model is connected, **Wander** uses a small procedural doodle routine. Prompted drawing requires a connected local model. Tic-tac-toe and the room interactions work without a model; Mira's tic-tac-toe opponent uses a lightweight local strategy.

## Development

Use the project's existing package scripts:

```sh
npm ci
npm run dev
```

The app is built with React, TanStack Start, Three.js and Tailwind CSS.


## Android APK

See [ANDROID_BUILD.md](./ANDROID_BUILD.md). A GitHub Actions workflow builds an installable debug APK in the cloud, so no Android Studio or local terminal is needed. The APK opens directly into the notebook UI. The local language-model runner is not bundled yet; see the limitations in the Android build guide.
