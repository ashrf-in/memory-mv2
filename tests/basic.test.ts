import { describe, it, expect, vi } from 'vitest';
import memoryPlugin from '../src/index.js';

const createMockApi = (config = {}) => ({
  pluginConfig: config,
  logger: {
    info: vi.fn(),
    error: vi.fn(),
    warn: vi.fn(),
  },
  registerTool: vi.fn(),
  on: vi.fn(),
  registerService: vi.fn(),
  registerCli: vi.fn(),
  resolvePath: vi.fn((p) => p.replace(/^~/, '/home/ubuntu')),
});

describe('Memory MV2 Plugin', () => {
  it('should have correct id and name', () => {
    expect(memoryPlugin.id).toBe('memory-mv2');
    expect(memoryPlugin.name).toBe('MV2 Brain Memory');
  });

  it('should have configSchema', () => {
    expect(memoryPlugin.configSchema).toBeDefined();
    expect(memoryPlugin.configSchema.properties.brainPath).toBeDefined();
    expect(memoryPlugin.configSchema.properties.graphPath).toBeDefined();
  });

  it('should have parse method', () => {
    expect(memoryPlugin.parse).toBeDefined();
    expect(typeof memoryPlugin.parse).toBe('function');
  });

  it('should parse valid config', () => {
    const config = {
      brainPath: '~/.openclaw/test.mv2',
      graphPath: '~/.openclaw/test.db',
      autoRecall: true,
      autoCapture: false,
      importanceThreshold: 0.7,
    };
    const parsed = memoryPlugin.parse(config);
    expect(parsed.brainPath).toBe('~/.openclaw/test.mv2');
    expect(parsed.graphPath).toBe('~/.openclaw/test.db');
    expect(parsed.autoRecall).toBe(true);
    expect(parsed.autoCapture).toBe(false);
    expect(parsed.importanceThreshold).toBe(0.7);
  });

  it('should apply defaults for missing config', () => {
    const parsed = memoryPlugin.parse({});
    expect(parsed.brainPath).toBeDefined();
    expect(parsed.graphPath).toBeDefined();
    expect(parsed.autoRecall).toBe(true);
    expect(parsed.autoCapture).toBe(true);
    expect(parsed.importanceThreshold).toBe(0.5);
  });

  it('should validate importance threshold range', () => {
    const parsed1 = memoryPlugin.parse({ importanceThreshold: 1.5 });
    expect(parsed1.importanceThreshold).toBe(1);
    
    const parsed2 = memoryPlugin.parse({ importanceThreshold: -0.5 });
    expect(parsed2.importanceThreshold).toBe(0);
  });

  it('should register 5 tools', () => {
    const api = createMockApi();
    memoryPlugin.register(api);
    expect(api.registerTool).toHaveBeenCalledTimes(5);
  });

  it('should register memory_search tool', () => {
    const api = createMockApi();
    memoryPlugin.register(api);
    expect(api.registerTool).toHaveBeenCalledWith(
      expect.objectContaining({ name: 'memory_search' }),
      expect.any(Object)
    );
  });

  it('should register memory_put tool', () => {
    const api = createMockApi();
    memoryPlugin.register(api);
    expect(api.registerTool).toHaveBeenCalledWith(
      expect.objectContaining({ name: 'memory_put' }),
      expect.any(Object)
    );
  });

  it('should register memory_stats tool', () => {
    const api = createMockApi();
    memoryPlugin.register(api);
    expect(api.registerTool).toHaveBeenCalledWith(
      expect.objectContaining({ name: 'memory_stats' }),
      expect.any(Object)
    );
  });

  it('should register memory_get tool', () => {
    const api = createMockApi();
    memoryPlugin.register(api);
    expect(api.registerTool).toHaveBeenCalledWith(
      expect.objectContaining({ name: 'memory_get' }),
      expect.any(Object)
    );
  });

  it('should register memory_relations tool', () => {
    const api = createMockApi();
    memoryPlugin.register(api);
    expect(api.registerTool).toHaveBeenCalledWith(
      expect.objectContaining({ name: 'memory_relations' }),
      expect.any(Object)
    );
  });

  it('should register before_agent_start hook when autoRecall enabled', () => {
    const api = createMockApi({ autoRecall: true });
    memoryPlugin.register(api);
    expect(api.on).toHaveBeenCalledWith('before_agent_start', expect.any(Function));
  });

  it('should NOT register hook when autoRecall disabled', () => {
    const api = createMockApi({ autoRecall: false });
    memoryPlugin.register(api);
    expect(api.on).not.toHaveBeenCalledWith('before_agent_start', expect.any(Function));
  });

  it('should register agent_end hook when autoCapture enabled', () => {
    const api = createMockApi({ autoCapture: true });
    memoryPlugin.register(api);
    expect(api.on).toHaveBeenCalledWith('agent_end', expect.any(Function));
  });

  it('should NOT register agent_end hook when autoCapture disabled', () => {
    const api = createMockApi({ autoCapture: false });
    memoryPlugin.register(api);
    expect(api.on).not.toHaveBeenCalledWith('agent_end', expect.any(Function));
  });

  it('should register service', () => {
    const api = createMockApi();
    memoryPlugin.register(api);
    expect(api.registerService).toHaveBeenCalledWith(
      expect.objectContaining({ id: 'memory-mv2' })
    );
  });

  it('should register CLI commands', () => {
    const api = createMockApi();
    memoryPlugin.register(api);
    expect(api.registerCli).toHaveBeenCalledTimes(1);
  });

  it('should log initialization', () => {
    const api = createMockApi();
    memoryPlugin.register(api);
    expect(api.logger.info).toHaveBeenCalledWith(
      expect.stringContaining('memory-mv2: initializing')
    );
  });
});
