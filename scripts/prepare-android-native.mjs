import { cp, mkdir, readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
const root = process.cwd();
const android = join(root, 'android');
const app = join(android, 'app');
const kotlinDir = join(app, 'src/main/java/com/miraquill/brain');
const cppDir = join(app, 'src/main/cpp');
await mkdir(kotlinDir, { recursive: true });
await mkdir(cppDir, { recursive: true });
await cp(join(root, 'native/android/src/main/java/com/miraquill/brain/MiraBrainPlugin.kt'), join(kotlinDir, 'MiraBrainPlugin.kt'));
await cp(join(root, 'native/android/src/main/cpp'), cppDir, { recursive: true });
const gradlePath = join(app, 'build.gradle');
let gradle = await readFile(gradlePath, 'utf8');
if (!gradle.includes('externalNativeBuild')) {
  gradle = gradle.replace(/android\s*\{/, `android {\n    defaultConfig {\n        ndk { abiFilters 'arm64-v8a' }\n        externalNativeBuild { cmake { cppFlags '-std=c++17' } }\n    }\n    externalNativeBuild { cmake { path 'src/main/cpp/CMakeLists.txt' } }`);
}
await writeFile(gradlePath, gradle);
const mainCandidates = [
  join(app, 'src/main/java/com/getcapacitor/myapp/MainActivity.java'),
  join(app, 'src/main/java/com/miraquill/privatecompanion/MainActivity.java'),
];
let mainPath;
for (const path of mainCandidates) { try { await readFile(path, 'utf8'); mainPath = path; break; } catch {} }
if (!mainPath) throw new Error('Could not locate generated Capacitor MainActivity.java');
let main = await readFile(mainPath, 'utf8');
if (!main.includes('MiraBrainPlugin')) {
  main = main.replace(/import com\.getcapacitor\.android\.BridgeActivity;/, 'import com.getcapacitor.android.BridgeActivity;\nimport com.miraquill.brain.MiraBrainPlugin;');
  main = main.replace(/public class MainActivity extends BridgeActivity \{/, 'public class MainActivity extends BridgeActivity {\n    @Override\n    public void onCreate(android.os.Bundle savedInstanceState) {\n        registerPlugin(MiraBrainPlugin.class);\n        super.onCreate(savedInstanceState);\n    }');
}
await writeFile(mainPath, main);
console.log('Native Mira GGUF bridge staged into android/app.');
