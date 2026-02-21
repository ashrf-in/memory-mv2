import { execFile } from 'child_process';
import * as fs from 'fs';
import * as path from 'path';
import { findJinxMem } from './shared.js';
import { getFrameIndex, invalidateFrameIndex } from './cache.js';

export interface PutResult {
  success: boolean;
  frameId: string;
  citation: string;
}

export async function putMemory(
  config: { brainPath: string; graphPath?: string; jinxMemPath?: string }, 
  content: string, 
  tag: string = 'auto', 
  title: string = 'plugin',
  importance: number = 0.7
): Promise<PutResult> {
  const jinxMem = findJinxMem(config.jinxMemPath);
  const brainPath = config.brainPath.replace(/^~/, process.env.HOME || '');
  const frameIndexPath = path.join(path.dirname(brainPath), 'memory', 'frame-index.json');

  if (!fs.existsSync(brainPath)) {
    throw new Error(`Brain file not found at ${brainPath}`);
  }
  
  try {
    const output = await new Promise<string>((resolve, reject) => {
      execFile(jinxMem, [brainPath, 'put', content, tag, title], { encoding: 'utf8', timeout: 15000 }, (err, stdout) => {
        if (err) reject(err);
        else resolve(stdout || '');
      });
    });
    
    let frameIdMatch = output.match(/#(\d+)/) || output.match(/frame\s+(\d+)/i);
    let frameId: string | undefined = frameIdMatch ? frameIdMatch[1] : undefined;
    
    if (!frameId) {
      const statsOutput = await new Promise<string>((resolve, reject) => {
        execFile(jinxMem, [brainPath, 'stats'], { encoding: 'utf8', timeout: 10000 }, (err, stdout) => {
          if (err) reject(err);
          else resolve(stdout || '');
        });
      });
      const countMatch = statsOutput.match(/Frames:\s*(\d+)/i);
      if (countMatch) {
        frameId = countMatch[1];
      }
    }
    
    if (!frameId) {
      throw new Error(`Failed to extract frame ID from: ${output}`);
    }
    
    const indexDir = path.dirname(frameIndexPath);
    let frameIndex = getFrameIndex(brainPath);
    
    if (!fs.existsSync(frameIndexPath)) {
      fs.mkdirSync(indexDir, { recursive: true });
    }
    
    const importanceScore = Math.round(Math.max(0, Math.min(1, importance)) * 10);
    
    frameIndex[frameId] = {
      timestamp: new Date().toISOString(),
      importance: importanceScore,
      tags: tag,
      content: content.substring(0, 200),
      updatedAt: new Date().toISOString()
    };
    
    fs.writeFileSync(frameIndexPath, JSON.stringify(frameIndex, null, 2));
    invalidateFrameIndex(brainPath);
    
    return {
      success: true,
      frameId,
      citation: `${path.basename(brainPath)}#${frameId}`
    };
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : String(err);
    throw new Error(`Failed to put memory: ${msg}`);
  }
}
