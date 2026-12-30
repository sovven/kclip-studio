// Install/update a complete official yt-dlp distribution in the project only.
import { spawnSync, execFileSync } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { mkdirSync, existsSync } from 'node:fs';
const root = fileURLToPath(new URL('../', import.meta.url));
const envDir = path.join(root, 'vendor', 'yt-dlp-venv');
const win = process.platform === 'win32';
const candidates = win ? [['py',['-3']], ['python',[]]] : [['python3',[]], ['python',[]]];
const python = candidates.find(([binary,args]) => spawnSync(binary,[...args,'--version'],{stdio:'ignore'}).status === 0);
if (!python) { console.error('请先从 python.org 安装 Python 3.10+，然后重试 npm run setup:ytdlp。'); process.exit(1); }
const venvPython = path.join(envDir, win ? 'Scripts/python.exe' : 'bin/python');
try {
  mkdirSync(path.dirname(envDir),{recursive:true});
  if (!existsSync(venvPython)) execFileSync(python[0],[...python[1],'-m','venv',envDir],{stdio:'inherit'});
  execFileSync(venvPython,['-m','pip','install','--upgrade','yt-dlp[default]','--disable-pip-version-check'],{stdio:'inherit'});
  execFileSync(venvPython,['-m','yt_dlp','--version'],{stdio:'inherit'});
  console.log('官方 yt-dlp 及其依赖已准备好，请重启工作台。');
} catch (error) { console.error('下载工具安装失败，请检查网络、Python 版本和目录权限。');process.exitCode=1; }
