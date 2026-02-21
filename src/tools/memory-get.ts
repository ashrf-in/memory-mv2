import * as fs from 'fs';
import * as path from 'path';
import { searchMemory, type SearchResult } from './memory-search.js';
import { getFrameIndex } from './cache.js';

export interface MemoryResult {
  frameId: string;
  content?: string;
  formatted: string;
  metadata?: Record<string, unknown>;
  citation: string;
}

export async function getMemory(
  config: { brainPath: string; graphPath?: string; jinxMemPath?: string }, 
  frameId: string
): Promise<MemoryResult> {
  const brainPath = config.brainPath.replace(/^~/, process.env.HOME || '');

  if (!frameId || !/^\d+$/.test(frameId)) {
    throw new Error('Invalid frame ID format');
  }

  const frameIndex = getFrameIndex(brainPath);
  const memory = frameIndex[frameId];
  
  if (memory) {
    return {
      frameId,
      content: memory.content,
      formatted: `--- Memory #${frameId} ---
Tags: ${memory.tags || 'none'}
Importance: ${(memory.importance || 5)}/10
Timestamp: ${memory.timestamp || 'unknown'}
Updated: ${memory.updatedAt || 'unknown'}
Citation: ${path.basename(brainPath)}#${frameId}

${memory.content || 'No content'}`,
      metadata: memory,
      citation: `${path.basename(brainPath)}#${frameId}`
    };
  }

  const results = await searchMemory(config, `[${frameId}]`, 1);
  const result = results.find((r: SearchResult) => r.frameId === frameId);
  
  if (!result) {
    throw new Error(`Memory with frame ID ${frameId} not found`);
  }

  return {
    frameId,
    content: result.content,
    formatted: `--- Memory #${frameId} ---
Tags: unknown
Importance: ${(result.importance * 10).toFixed(0)}/10
Score: ${result.score}
Timestamp: ${result.timestamp || 'unknown'}
Citation: ${result.citation}

${result.content}`,
    metadata: result,
    citation: result.citation
  };
}
