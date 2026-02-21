import { describe, it, expect, vi, beforeAll, afterAll } from 'vitest';
import * as fs from 'fs';
import * as path from 'path';
import { searchMemory } from '../src/tools/memory-search.js';
import { putMemory } from '../src/tools/memory-put.js';
import { getStats } from '../src/tools/memory-stats.js';
import { getMemory } from '../src/tools/memory-get.js';
import { searchGraph, getGraphStats } from '../src/tools/memory-graph.js';

const BRAIN_PATH = process.env.TEST_BRAIN_PATH || '/home/ubuntu/.openclaw/workspace/ashrf_brain.mv2';
const GRAPH_PATH = process.env.TEST_GRAPH_PATH || '/home/ubuntu/.openclaw/workspace/ashrf_graph.db';

const config = {
  brainPath: BRAIN_PATH,
  graphPath: GRAPH_PATH,
};

const hasBrain = fs.existsSync(BRAIN_PATH);
const hasGraph = fs.existsSync(GRAPH_PATH);

describe.skipIf(!hasBrain || !hasGraph)('E2E: memory-mv2', () => {
  describe('Prerequisites', () => {
    it('should have jinx-mem binary available', () => {
      const jinxMem = '/home/ubuntu/.cargo/bin/jinx-mem';
      expect(fs.existsSync(jinxMem)).toBe(true);
    });

    it('should have brain file accessible', () => {
      expect(fs.existsSync(BRAIN_PATH)).toBe(true);
    });

    it('should have graph file accessible', () => {
      expect(fs.existsSync(GRAPH_PATH)).toBe(true);
    });
  });

  describe('jinx-mem operations', () => {
    it('should get stats from brain', async () => {
      const stats = await getStats(config);
      
      expect(stats.status).toBe('online');
      expect(stats.frameCount).toBeGreaterThan(0);
      expect(stats.size).toBeDefined();
    });

    it('should search brain and return results', async () => {
      const results = await searchMemory(config, 'test', 5);
      
      expect(Array.isArray(results)).toBe(true);
      results.forEach(r => {
        expect(r.frameId).toBeDefined();
        expect(r.content).toBeDefined();
        expect(r.score).toBeGreaterThan(0);
      });
    });

    it('should put memory and retrieve it', async () => {
      const testContent = `E2E test memory ${Date.now()}`;
      const testTag = 'e2e-test';
      
      const putResult = await putMemory(config, testContent, testTag, 'e2e');
      
      expect(putResult.success).toBe(true);
      expect(putResult.frameId).toBeDefined();
      
      const getResult = await getMemory(config, putResult.frameId);
      
      expect(getResult).toBeDefined();
      expect(getResult.frameId).toBe(putResult.frameId);
    });

    it('should get memory by frame ID', async () => {
      const stats = await getStats(config);
      if (stats.frameCount > 0 && stats.indexedFrames && stats.indexedFrames > 0) {
        const indexPath = path.join(path.dirname(BRAIN_PATH), 'memory', 'frame-index.json');
        if (fs.existsSync(indexPath)) {
          const index = JSON.parse(fs.readFileSync(indexPath, 'utf8'));
          const frameIds = Object.keys(index);
          if (frameIds.length > 0) {
            const firstIndexedFrameId = frameIds[0];
            const result = await getMemory(config, firstIndexedFrameId);
            expect(result).toBeDefined();
            expect(result.frameId).toBe(firstIndexedFrameId);
          }
        }
      }
    });
  });

  describe('Graph operations', () => {
    it('should get graph stats', async () => {
      const stats = await getGraphStats(config);
      
      expect(stats).toBeDefined();
      if (stats.status !== 'not_found') {
        expect(stats.path).toBe(GRAPH_PATH);
      }
    });

    it('should search graph for entity', async () => {
      const results = await searchGraph(config, 'test', 5);
      
      expect(Array.isArray(results)).toBe(true);
    });
  });

  describe('Hybrid scoring', () => {
    it('should return results with importance and recency', async () => {
      const results = await searchMemory(config, 'test', 3);
      
      results.forEach(r => {
        expect(typeof r.importance).toBe('number');
        expect(typeof r.recency).toBe('number');
        expect(r.recency).toBeGreaterThanOrEqual(0);
        expect(r.recency).toBeLessThanOrEqual(1);
      });
    });

    it('should sort by score descending', async () => {
      const results = await searchMemory(config, 'test', 5);
      
      if (results.length > 1) {
        for (let i = 1; i < results.length; i++) {
          expect(results[i - 1].score).toBeGreaterThanOrEqual(results[i].score);
        }
      }
    });
  });

  describe('Frame index', () => {
    it('should track indexed frames', async () => {
      const stats = await getStats(config);
      
      if (stats.indexedFrames !== undefined) {
        expect(stats.indexedFrames).toBeGreaterThanOrEqual(0);
      }
    });
  });

  describe('Error handling', () => {
    it('should handle invalid brain path', async () => {
      const badConfig = { brainPath: '/nonexistent/brain.mv2', graphPath: GRAPH_PATH };
      
      await expect(searchMemory(badConfig, 'test')).rejects.toThrow();
    });

    it('should handle invalid frame ID', async () => {
      await expect(getMemory(config, '999999999')).rejects.toThrow();
    });
  });
});

describe('E2E: Plugin Registration', () => {
  const createMockApi = (cfg = {}) => ({
    pluginConfig: cfg,
    logger: { info: vi.fn(), error: vi.fn(), warn: vi.fn() },
    registerTool: vi.fn(),
    on: vi.fn(),
    registerService: vi.fn(),
    registerCli: vi.fn(),
    resolvePath: vi.fn((p: string) => p.replace(/^~/, '/home/ubuntu')),
  });

  it('should register all 5 tools when brain exists', async () => {
    if (!hasBrain) {
      return test.skip();
    }

    const memoryPlugin = (await import('../src/index.js')).default;
    const api = createMockApi({
      brainPath: BRAIN_PATH,
      graphPath: GRAPH_PATH,
    });

    memoryPlugin.register(api);

    expect(api.registerTool).toHaveBeenCalledTimes(5);
    expect(api.registerService).toHaveBeenCalledTimes(1);
    expect(api.registerCli).toHaveBeenCalledTimes(1);
  });

  it('should register auto-recall hook when enabled', async () => {
    if (!hasBrain) {
      return test.skip();
    }

    const memoryPlugin = (await import('../src/index.js')).default;
    const api = createMockApi({
      brainPath: BRAIN_PATH,
      graphPath: GRAPH_PATH,
      autoRecall: true,
      autoCapture: false,
    });

    memoryPlugin.register(api);

    expect(api.on).toHaveBeenCalledWith('before_agent_start', expect.any(Function));
  });

  it('should register auto-capture hook when enabled', async () => {
    if (!hasBrain) {
      return test.skip();
    }

    const memoryPlugin = (await import('../src/index.js')).default;
    const api = createMockApi({
      brainPath: BRAIN_PATH,
      graphPath: GRAPH_PATH,
      autoRecall: false,
      autoCapture: true,
    });

    memoryPlugin.register(api);

    expect(api.on).toHaveBeenCalledWith('agent_end', expect.any(Function));
  });

  it('should not register hooks when disabled', async () => {
    if (!hasBrain) {
      return test.skip();
    }

    const memoryPlugin = (await import('../src/index.js')).default;
    const api = createMockApi({
      brainPath: BRAIN_PATH,
      graphPath: GRAPH_PATH,
      autoRecall: false,
      autoCapture: false,
    });

    memoryPlugin.register(api);

    expect(api.on).not.toHaveBeenCalled();
  });
});
