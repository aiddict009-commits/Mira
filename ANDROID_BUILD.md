# Mira Quill Android APK build

This project now includes a GitHub Actions workflow that builds an installable Android debug APK in the cloud. It keeps the existing ruled-paper notebook interface and packages the web app into a native Android WebView using Capacitor.

## Build the APK without a computer

1. Upload the contents of this project ZIP to a GitHub repository (the repository can be private).
2. Open the repository's **Actions** tab.
3. Select **Build Mira Quill Android APK**.
4. Tap **Run workflow** and confirm.
5. Wait for the workflow to finish successfully.
6. Open the completed run and download the **mira-quill-debug-apk** artifact.
7. Extract the artifact ZIP on Android and install `app-debug.apk`. Android may ask you to allow installs from the browser or file manager you used.

The workflow also runs automatically when code is pushed to `main` or `master`.

## Important scope and limitations

- This creates a debug-signed APK suitable for installing and testing. It is not a Play Store release or a permanent production signing setup.
- The app opens directly into its packaged notebook UI; it does not require a browser tab or a local development server.
- Mira's drawings, game and memories are browser-local data stored inside the app's WebView storage.
- The current app does **not** bundle a local language model or native inference engine. Its Brain setting still expects a separate OpenAI-compatible local model server. Without one, autonomous mode uses its built-in procedural doodle behaviour; prompted open-ended AI drawing is unavailable.
- The workflow verifies that the production web build emits `.output/public/index.html` before packaging. If the project build fails or does not emit that file, the workflow stops rather than producing a broken APK.

## Offline GGUF engine (Android)

The Android workflow now stages `native/android` into the generated Capacitor project. It uses Android's system document picker to import a `.gguf` file into app-private storage, then builds the native `llama.cpp` backend for `arm64-v8a`. Mira's notebook UI exposes **Load model (.gguf)** in the private brain settings. The selected model path is saved locally and the model is reloaded on later launches. The local agent prompt can choose a bounded action (`draw`, `play_game`, `explore`, or `idle`); it cannot execute arbitrary code or access arbitrary phone files.

The native build fetches the current upstream `ggml-org/llama.cpp` source during the GitHub Actions build. It requires network access in the build runner. The first model load can take time and needs free RAM; start with a small instruct/chat GGUF (roughly 0.5B–1B, Q4) on an 8 GB phone. This is a CPU-first integration and does not promise that every GGUF architecture or chat template will work.

The APK has not been built or device-tested in this workspace. Run the repository's **Build Mira Quill Android APK** GitHub Actions workflow and test the resulting artifact on the phone. If the native C++ build reports an upstream API incompatibility, the llama.cpp bridge needs adjustment before the feature can be considered verified.
