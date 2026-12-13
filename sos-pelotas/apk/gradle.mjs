// gradle.mjs: gera o APK de teste (gradlew clean assembleDebug) no Linux, no macOS e no Windows.
// O npm roda os scripts no cmd.exe no Windows, que não entende "./gradlew"; aqui cada sistema usa o seu.
// Uso: npm run apk (depois de npm run sincronizar, que o próprio script apk já chama).
// No fim, copia o APK para apk/SOS-Pelotas.apk, com o nome do app (é esse arquivo que vai para os celulares).
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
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
if (r.status !== 0) process.exit(r.status ?? 1);

const GERADO = path.join(ANDROID, 'app', 'build', 'outputs', 'apk', 'debug', 'app-debug.apk');
const FINAL = path.join(path.dirname(ANDROID), 'SOS-Pelotas.apk');
fs.copyFileSync(GERADO, FINAL);
console.log(`APK pronto: ${FINAL}`);
