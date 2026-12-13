// gradle.mjs: gera o APK de teste (gradlew clean assembleDebug) no Linux, no macOS e no Windows.
// O npm roda os scripts no cmd.exe no Windows, que não entende "./gradlew"; aqui cada sistema usa o seu.
// Uso: npm run apk (depois de npm run sincronizar, que o próprio script apk já chama).
import { spawnSync } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ANDROID = path.join(path.dirname(fileURLToPath(import.meta.url)), 'android');
const windows = process.platform === 'win32';
const r = spawnSync(windows ? 'gradlew.bat' : './gradlew', ['clean', 'assembleDebug'], {
  cwd: ANDROID,
  stdio: 'inherit',
  shell: windows, // .bat só roda pelo cmd
});
if (r.error) console.error(`Não consegui rodar o Gradle: ${r.error.message}`);
process.exit(r.status ?? 1);
