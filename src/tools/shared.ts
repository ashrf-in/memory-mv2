import { execSync } from 'child_process';
import * as fs from 'fs';
import * as path from 'path';

const JINX_MEM_PATHS = [
  '/home/ubuntu/.cargo/bin/jinx-mem',
  '/usr/local/bin/jinx-mem',
  '/usr/bin/jinx-mem',
];

let cachedJinxMem: string | null = null;

export function findJinxMem(customPath?: string): string {
  if (cachedJinxMem) return cachedJinxMem;
  
  if (customPath && fs.existsSync(customPath)) {
    cachedJinxMem = customPath;
    return customPath;
  }
  
  for (const p of JINX_MEM_PATHS) {
    if (fs.existsSync(p)) {
      cachedJinxMem = p;
      return p;
    }
  }
  
  try {
    const which = execSync('which jinx-mem', { encoding: 'utf8' }).trim();
    if (which && fs.existsSync(which)) {
      cachedJinxMem = which;
      return which;
    }
  } catch {}
  
  cachedJinxMem = JINX_MEM_PATHS[0];
  return cachedJinxMem;
}

export function clearJinxMemCache(): void {
  cachedJinxMem = null;
}

export function resolvePath(p: string): string {
  return p.replace(/^~/, process.env.HOME || '');
}
