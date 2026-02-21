import { execFile } from 'child_process';
import * as fs from 'fs';
import * as path from 'path';
import { findJinxMem } from './shared.js';
import { getFrameIndex } from './cache.js';

export interface SearchResult {
  frameId: string;
  uri: string;
  content: string;
  score: number;
  importance: number;
  recency: number;
  timestamp?: string;
  citation: string;
}

const HYBRID_WEIGHTS = {
  vector: 0.3,
  importance: 0.35,
  recency: 0.35,
};

export async function searchMemory(
  config: { brainPath: string; graphPath?: string; jinxMemPath?: string }, 
  query: string, 
  limit: number = 10
): Promise<SearchResult[]> {
  const jinxMem = findJinxMem(config.jinxMemPath);
  const brainPath = config.brainPath.replace(/^~/, process.env.HOME || '');
  
  if (!brainPath || !fs.existsSync(brainPath)) {
    throw new Error(`Brain file not found at ${brainPath}`);
  }

  let output: string;
  try {
    output = await new Promise((resolve, reject) => {
      execFile(jinxMem, [brainPath, query], { encoding: 'utf8', timeout: 30000 }, (err, stdout) => {
        if (err) reject(err);
        else resolve(stdout || '');
      });
    });
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : String(err);
    throw new Error(`jinx-mem search failed: ${msg}`);
  }

  const frameIndex = getFrameIndex(brainPath);

  const results: SearchResult[] = [];
  const lines = output.split('\n');
  
  for (const line of lines) {
    const match = line.match(/^#\d+\s+\[(\d+)\]\s+(mv2:\/\/(frames|memory)(?:\/\d+)?):\s*(.+)/);
    if (!match) continue;

    const [, frameId, uri, , text] = match;
    const meta = frameIndex[frameId] ?? {};
    const importance = meta.importance ? meta.importance / 10 : 0.5;
    
    let recency = 0.5;
    if (meta.timestamp) {
      const days = (Date.now() - new Date(meta.timestamp).getTime()) / (1000 * 60 * 60 * 24);
      recency = Math.exp(-0.03 * days);
    }
    
    const vectorScore = results.length === 0 
      ? 1.0 
      : Math.max(0.1, 0.9 - (results.length * 0.1));
    
    const finalScore = (
      vectorScore * HYBRID_WEIGHTS.vector +
      importance * HYBRID_WEIGHTS.importance +
      recency * HYBRID_WEIGHTS.recency
    );
    
    results.push({
      frameId,
      uri,
      content: text,
      score: parseFloat(finalScore.toFixed(3)),
      importance,
      recency: parseFloat(recency.toFixed(2)),
      timestamp: meta.timestamp,
      citation: `${path.basename(brainPath)}#${frameId}`
    });
  }
  
  results.sort((a, b) => b.score - a.score);
  return results.slice(0, limit);
}
