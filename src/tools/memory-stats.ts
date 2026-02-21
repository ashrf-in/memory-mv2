import { execFile } from 'child_process';
import * as fs from 'fs';
import * as path from 'path';
import { findJinxMem } from './shared.js';
import { getFrameIndex } from './cache.js';

export interface BrainStats {
  frameCount: number;
  size: string;
  tier?: string;
  capacity?: string;
  status: string;
  path: string;
  indexedFrames?: number;
  avgImportance?: string;
  message?: string;
}

export async function getStats(config: { brainPath: string; graphPath?: string; jinxMemPath?: string }): Promise<BrainStats> {
  const jinxMem = findJinxMem(config.jinxMemPath);
  const brainPath = config.brainPath.replace(/^~/, process.env.HOME || '');
  
  if (!fs.existsSync(brainPath)) {
    return {
      status: 'error',
      message: `Brain file not found at ${brainPath}`,
      path: brainPath,
      frameCount: 0,
      size: '0',
    };
  }

  try {
    const output = await new Promise<string>((resolve, reject) => {
      execFile(jinxMem, [brainPath, 'stats'], { encoding: 'utf8', timeout: 10000 }, (err, stdout) => {
        if (err) reject(err);
        else resolve(stdout || '');
      });
    });
    
    const frameMatch = output.match(/Frames:\s*(\d+)/i);
    const sizeMatch = output.match(/Size:\s*([\d.]+)\s*(bytes|MB|KB|GB)/i);
    const tierMatch = output.match(/Tier:\s*(\S+)/i);
    const capacityMatch = output.match(/Capacity:\s*([\d.]+)\s*(bytes|MB|KB|GB)/i);
    
    const stats: BrainStats = {
      frameCount: frameMatch ? parseInt(frameMatch[1]) : 0,
      size: sizeMatch ? `${sizeMatch[1]} ${sizeMatch[2]}` : 'unknown',
      tier: tierMatch?.[1],
      capacity: capacityMatch ? `${capacityMatch[1]} ${capacityMatch[2]}` : undefined,
      status: 'online',
      path: brainPath
    };
    
    const frameIndex = getFrameIndex(brainPath);
    const indexedFrames = Object.keys(frameIndex).length;
    
    if (indexedFrames > 0) {
      stats.indexedFrames = indexedFrames;
      
      let totalImportance = 0;
      for (const frame of Object.values(frameIndex)) {
        totalImportance += frame.importance || 5;
      }
      stats.avgImportance = (totalImportance / indexedFrames / 10).toFixed(2);
    }

    return stats;
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : String(err);
    return {
      status: 'error',
      message: msg,
      path: brainPath,
      frameCount: 0,
      size: '0',
    };
  }
}
