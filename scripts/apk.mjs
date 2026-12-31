// Gera o APK e, se houver um celular no cabo USB, instala e abre.
import { execFileSync, spawnSync } from 'node:child_process';
import { copyFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import musicas from '../musicas-iniciais.mjs';

const raiz = path.join(path.dirname(fileURLToPath(import.meta.url)), '..'), base = process.env.ANDROID_DEV || 'C:\\android-dev';
const env = { ...process.env, JAVA_HOME: path.join(base, 'jdk'), ANDROID_HOME: path.join(base, 'sdk'), GRADLE_USER_HOME: path.join(base, 'gradle') };
const adb = path.join(base, 'sdk', 'platform-tools', 'adb.exe');
const ID = 'br.com.tomeletra.app';

writeFileSync(path.join(raiz, 'public', 'musicas.json'), JSON.stringify(musicas.map((m) => ({ ...m, minha: false, dominioPublico: true }))));
execFileSync(process.execPath, [path.join(raiz, 'node_modules', '@capacitor', 'cli', 'bin', 'capacitor'), 'sync', 'android'], { cwd: raiz, env, stdio: 'inherit' });
const g = spawnSync('.\\gradlew.bat', ['assembleDebug', '--console=plain', '-q', '--parallel', '--build-cache'], { cwd: path.join(raiz, 'android'), env, stdio: 'inherit', shell: true });
if (g.status) process.exit(g.status);
const apk = path.join(raiz, 'tom-e-letra.apk');
copyFileSync(path.join(raiz, 'android', 'app', 'build', 'outputs', 'apk', 'debug', 'app-debug.apk'), apk);
console.log('APK pronto: ' + apk);

const linhas = execFileSync(adb, ['devices'], { encoding: 'utf8' }).split('\n').slice(1).map((l) => l.trim().split(/\s+/)).filter((l) => l[1]);
if (linhas.some((l) => l[1] === 'unauthorized')) { console.log('Celular encontrado, mas falta autorizar: desbloqueie a tela e aceite "Permitir depuração USB".'); process.exit(2); }
const cel = linhas.find((l) => l[1] === 'device');
if (!cel) { console.log('Nenhum celular no cabo. Ative a depuração USB e rode de novo.'); process.exit(2); }
const rodar = (...a) => execFileSync(adb, ['-s', cel[0], ...a], { stdio: 'inherit' });
rodar('install', '-r', apk);
rodar('reverse', 'tcp:3000', 'tcp:3000'); // o app alcança a plataforma deste PC pelo cabo
rodar('shell', 'am', 'start', '-n', `${ID}/.MainActivity`);
