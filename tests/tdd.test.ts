import { describe, it, expect, vi, beforeEach } from 'vitest';
import * as fs from 'fs';
import { execFile } from 'child_process';

vi.mock('fs', async () => {
  const actual = await vi.importActual('fs');
  return {
    ...actual,
    existsSync: vi.fn(),
    readFileSync: vi.fn(),
    writeFileSync: vi.fn(),
    mkdirSync: vi.fn(),
  };
});

vi.mock('child_process', async () => ({
  execFile: vi.fn((cmd, args, opts, callback) => {
    if (typeof callback === 'function') {
      let output = 'default mock output';
      if (args.includes('put')) output = 'Added frame #123';
      else if (args.includes('stats')) output = 'Frames: 500\nSize: 100.5 MB';
      else if (args[args.length - 1]) output = `#1 [100] mv2://frames/100: Test memory content`;
      callback(null, output);
    }
    return {} as any;
  }),
}));

vi.mock('../src/tools/shared.js', () => ({
  findJinxMem: vi.fn(() => '/mock/jinx-mem'),
}));

vi.mock('../src/tools/cache.js', () => ({
  getFrameIndex: vi.fn((brainPath: string) => {
    if (brainPath.includes('/test/brain.mv2')) {
      return { '123': { content: 'Test', tags: 't', importance: 5, timestamp: '2026', updatedAt: '2026' } };
    }
    return {};
  }),
  invalidateFrameIndex: vi.fn(),
}));

import { putMemory } from '../src/tools/memory-put.js';
import { searchMemory } from '../src/tools/memory-search.js';
import { getMemory } from '../src/tools/memory-get.js';
import { getStats } from '../src/tools/memory-stats.js';

const mockBrainPath = '/test/brain.mv2';

describe('Memory MV2 Tools', () => {
  beforeEach(() => vi.clearAllMocks());

  describe('putMemory', () => {
    it('throws if brain missing', async () => {
      vi.mocked(fs.existsSync).mockReturnValue(false);
      await expect(putMemory({ brainPath: mockBrainPath }, 'test')).rejects.toThrow('not found');
    });

    it('stores memory and returns frameId', async () => {
      vi.mocked(fs.existsSync).mockReturnValue(true);
      vi.mocked(fs.readFileSync).mockReturnValue('{}');
      const result = await putMemory({ brainPath: mockBrainPath }, 'test content');
      expect(result.frameId).toBe('123');
    });
  });

  describe('searchMemory', () => {
    it('throws if brain missing', async () => {
      vi.mocked(fs.existsSync).mockReturnValue(false);
      await expect(searchMemory({ brainPath: mockBrainPath }, 'query')).rejects.toThrow('not found');
    });

    it('returns parsed results', async () => {
      vi.mocked(fs.existsSync).mockReturnValue(true);
      const results = await searchMemory({ brainPath: mockBrainPath }, 'test');
      expect(results[0].frameId).toBe('100');
    });
  });

  describe('getStats', () => {
    it('returns error if brain missing', async () => {
      vi.mocked(fs.existsSync).mockReturnValue(false);
      const stats = await getStats({ brainPath: mockBrainPath });
      expect(stats.status).toBe('error');
    });

    it('parses stats correctly', async () => {
      vi.mocked(fs.existsSync).mockReturnValue(true);
      const stats = await getStats({ brainPath: mockBrainPath });
      expect(stats.frameCount).toBe(500);
      expect(stats.status).toBe('online');
    });
  });

  describe('getMemory', () => {
    it('returns memory from index', async () => {
      vi.mocked(fs.existsSync).mockReturnValue(true);
      vi.mocked(fs.readFileSync).mockReturnValue(JSON.stringify({ '123': { content: 'Test', tags: 't', importance: 5, timestamp: '2026' } }));
      const result = await getMemory({ brainPath: mockBrainPath }, '123');
      expect(result.content).toBe('Test');
    });
  });
});
