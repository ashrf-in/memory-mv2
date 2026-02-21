import { Type } from "@sinclair/typebox";
import { searchMemory } from './tools/memory-search.js';
import { putMemory } from './tools/memory-put.js';
import { getStats } from './tools/memory-stats.js';
import { getMemory } from './tools/memory-get.js';
import { searchGraph, addRelation } from './tools/memory-graph.js';

const DEFAULT_BRAIN_PATH = "~/.openclaw/workspace/ashrf_brain.mv2";
const DEFAULT_GRAPH_PATH = "~/.openclaw/workspace/ashrf_graph.db";

function parseConfig(value: unknown) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    throw new Error('memory config required');
  }
  const cfg = value as Record<string, unknown>;
  
  const allowedKeys = [
    'brainPath', 'graphPath', 'autoRecall', 'autoCapture',
    'importanceThreshold', 'recallLimit', 'captureMaxChars', 'jinxMemPath'
  ];
  const unknown = Object.keys(cfg).filter(k => !allowedKeys.includes(k));
  if (unknown.length > 0) {
    throw new Error(`Unknown config keys: ${unknown.join(', ')}`);
  }

  return {
    brainPath: typeof cfg.brainPath === 'string' ? cfg.brainPath : DEFAULT_BRAIN_PATH,
    graphPath: typeof cfg.graphPath === 'string' ? cfg.graphPath : DEFAULT_GRAPH_PATH,
    autoRecall: cfg.autoRecall !== false,
    autoCapture: cfg.autoCapture !== false,
    importanceThreshold: typeof cfg.importanceThreshold === 'number' 
      ? Math.max(0, Math.min(1, cfg.importanceThreshold)) : 0.5,
    recallLimit: typeof cfg.recallLimit === 'number' ? Math.max(1, cfg.recallLimit) : 3,
    captureMaxChars: typeof cfg.captureMaxChars === 'number' 
      ? Math.max(100, Math.min(10000, cfg.captureMaxChars)) : 2000,
    jinxMemPath: typeof cfg.jinxMemPath === 'string' ? cfg.jinxMemPath : undefined,
  };
}

const memoryPlugin = {
  id: "memory-mv2",
  name: "MV2 Brain Memory",
  description: "Production memory plugin using MV2 brain + Graph DB with auto-recall/capture",
  kind: "memory" as const,

  configSchema: {
    type: "object",
    properties: {
      brainPath: {
        type: "string",
        description: "Path to the .mv2 brain file",
        default: DEFAULT_BRAIN_PATH
      },
      graphPath: {
        type: "string",
        description: "Path to the Graph DB file",
        default: DEFAULT_GRAPH_PATH
      },
      autoRecall: {
        type: "boolean",
        description: "Enable automatic context recall before agent starts",
        default: true
      },
      autoCapture: {
        type: "boolean",
        description: "Enable automatic fact capture from conversations",
        default: true
      },
      importanceThreshold: {
        type: "number",
        description: "Minimum importance score (0-1) to capture",
        default: 0.5
      },
      recallLimit: {
        type: "number",
        description: "Max memories to recall per query",
        default: 3
      },
      captureMaxChars: {
        type: "number",
        description: "Maximum message length eligible for auto-capture",
        default: 2000
      },
      jinxMemPath: {
        type: "string",
        description: "Path to jinx-mem binary (auto-detected if not set)",
      }
    },
    required: ["brainPath", "graphPath"]
  },

  parse: parseConfig,

  register(api) {
    const rawConfig = api.pluginConfig || {};
    let config: ReturnType<typeof parseConfig>;
    
    try {
      config = parseConfig(rawConfig);
    } catch (err) {
      api.logger.error(`memory-mv2: config parse failed: ${err}`);
      config = parseConfig({});
    }

    const resolvedBrainPath = api.resolvePath(config.brainPath);
    const resolvedGraphPath = api.resolvePath(config.graphPath);
    const toolConfig = { 
      brainPath: resolvedBrainPath, 
      graphPath: resolvedGraphPath,
      jinxMemPath: config.jinxMemPath 
    };

    api.logger.info(`memory-mv2: initializing (brain: ${resolvedBrainPath}, graph: ${resolvedGraphPath}, autoRecall: ${config.autoRecall}, autoCapture: ${config.autoCapture})`);

    api.registerTool(
      {
        name: "memory_search",
        description: "Search through memories in the MV2 brain. Use for finding past information, preferences, or context.",
        parameters: Type.Object({
          query: Type.String({ description: "Search query text" }),
          limit: Type.Optional(Type.Number({ description: "Max results (default: 5)" })),
        }),
        async execute(_toolCallId, params) {
          const { query, limit = 5 } = params;
          try {
            const results = await searchMemory(toolConfig, query, limit);
            const filtered = results.filter(r => r.score >= config.importanceThreshold);
            
            if (filtered.length === 0) {
              return {
                content: [{ type: "text", text: "No relevant memories found above importance threshold." }],
                details: { count: 0, threshold: config.importanceThreshold },
              };
            }
            
            const text = filtered
              .map((r, i) => `${i + 1}. [score: ${r.score}] ${r.content}`)
              .join('\n\n');
            
            return {
              content: [{ type: "text", text: `Found ${filtered.length} memories:\n\n${text}` }],
              details: { count: filtered.length, memories: filtered.map(r => ({
                frameId: r.frameId, score: r.score, content: r.content.substring(0, 100)
              }))},
            };
          } catch (err) {
            api.logger.error(`memory_search failed: ${err}`);
            return {
              content: [{ type: "text", text: `Search failed: ${err}` }],
              details: { error: String(err) },
            };
          }
        },
      },
      { name: "memory_search" },
    );

    api.registerTool(
      {
        name: "memory_put",
        description: "Store important information in long-term memory. Use for preferences, facts, decisions.",
        parameters: Type.Object({
          content: Type.String({ description: "Information to remember" }),
          tag: Type.Optional(Type.String({ description: "Tag/category (default: auto)" })),
          title: Type.Optional(Type.String({ description: "Short title (default: plugin)" })),
          importance: Type.Optional(Type.Number({ description: "Importance 0-1 (default: 0.7)" })),
        }),
        async execute(_toolCallId, params) {
          const { content, tag = "auto", title = "plugin", importance = 0.7 } = params;
          
          if (!content || content.trim().length < 3) {
            return {
              content: [{ type: "text", text: "Content too short to store." }],
              details: { error: "min_length" },
            };
          }
          
          try {
            const existing = await searchMemory(toolConfig, content, 1);
            if (existing.length > 0 && existing[0].score > 0.9) {
              return {
                content: [{ type: "text", text: `Similar memory already exists: "${existing[0].content.substring(0, 100)}..."` }],
                details: { action: "duplicate", existingId: existing[0].frameId, score: existing[0].score },
              };
            }

            const result = await putMemory(toolConfig, content, tag, title, importance);
            return {
              content: [{ type: "text", text: `Stored memory: "${content.substring(0, 50)}..." (frame #${result.frameId})` }],
              details: { action: "created", frameId: result.frameId, citation: result.citation },
            };
          } catch (err) {
            api.logger.error(`memory_put failed: ${err}`);
            return {
              content: [{ type: "text", text: `Failed to store memory: ${err}` }],
              details: { error: String(err) },
            };
          }
        },
      },
      { name: "memory_put" },
    );

    api.registerTool(
      {
        name: "memory_stats",
        description: "Get memory statistics - frame count, size, status",
        parameters: Type.Object({}),
        async execute(_toolCallId, _params) {
          try {
            const stats = await getStats(toolConfig);
            return {
              content: [{ type: "text", text: JSON.stringify(stats, null, 2) }],
              details: stats,
            };
          } catch (err) {
            return {
              content: [{ type: "text", text: `Failed to get stats: ${err}` }],
              details: { error: String(err) },
            };
          }
        },
      },
      { name: "memory_stats" },
    );

    api.registerTool(
      {
        name: "memory_get",
        description: "Get a specific memory by frame ID",
        parameters: Type.Object({
          frameId: Type.String({ description: "Frame ID to retrieve" }),
        }),
        async execute(_toolCallId, params) {
          const { frameId } = params;
          try {
            const result = await getMemory(toolConfig, frameId);
            return {
              content: [{ type: "text", text: result?.formatted || result?.content || "Memory not found" }],
              details: { frameId, found: !!result },
            };
          } catch (err) {
            return {
              content: [{ type: "text", text: `Memory not found: ${err}` }],
              details: { frameId, found: false, error: String(err) },
            };
          }
        },
      },
      { name: "memory_get" },
    );

    api.registerTool(
      {
        name: "memory_relations",
        description: "Query relationships between memories in the graph",
        parameters: Type.Object({
          entity: Type.String({ description: "Entity to find relationships for" }),
          limit: Type.Optional(Type.Number({ description: "Max results (default: 5)" })),
        }),
        async execute(_toolCallId, params) {
          const { entity, limit = 5 } = params;
          try {
            const results = await searchGraph(toolConfig, entity, limit);
            if (results.length === 0) {
              return {
                content: [{ type: "text", text: "No relationships found." }],
                details: { count: 0 },
              };
            }
            const text = results.map(r => `${r.type}: ${r.from} → ${r.to}`).join('\n');
            return {
              content: [{ type: "text", text: `Found ${results.length} relationships:\n${text}` }],
              details: { count: results.length, relations: results },
            };
          } catch (err) {
            return {
              content: [{ type: "text", text: `Graph query failed: ${err}` }],
              details: { error: String(err) },
            };
          }
        },
      },
      { name: "memory_relations" },
    );

    if (config.autoRecall) {
      api.on("before_agent_start", async (event) => {
        if (!event.prompt || event.prompt.length < 10) {
          return;
        }
        try {
          const results = await searchMemory(toolConfig, event.prompt, config.recallLimit);
          const filtered = results.filter(r => r.score >= config.importanceThreshold);
          
          if (filtered.length > 0) {
            api.logger.info(`memory-mv2: auto-recall injecting ${filtered.length} memories`);
            return {
              prependContext: `<relevant-memories>\n${filtered.map(r => r.content).join('\n---\n')}\n</relevant-memories>`,
            };
          }
        } catch (err) {
          api.logger.warn(`memory-mv2: recall failed: ${String(err)}`);
        }
      });
    }

    if (config.autoCapture) {
      api.on("agent_end", async (event) => {
        if (!event.success || !event.messages || event.messages.length === 0) {
          return;
        }
        
        try {
          const texts: string[] = [];
          for (const msg of event.messages) {
            if (!msg || typeof msg !== 'object') continue;
            const m = msg as Record<string, unknown>;
            if (m.role !== 'user') continue;
            
            const content = m.content;
            if (typeof content === 'string') {
              texts.push(content);
            } else if (Array.isArray(content)) {
              for (const block of content) {
                if (block && typeof block === 'object' && 'type' in block && 
                    (block as Record<string, unknown>).type === 'text' &&
                    'text' in block && typeof (block as Record<string, unknown>).text === 'string') {
                  texts.push((block as Record<string, unknown>).text as string);
                }
              }
            }
          }

          const capturable = texts.filter(t => {
            if (t.length < 20 || t.length > config.captureMaxChars) return false;
            if (t.includes('<relevant-memories>')) return false;
            if (t.startsWith('<') && t.includes('</')) return false;
            return shouldCaptureMemory(t);
          });

          if (capturable.length > 0) {
            api.logger.info(`memory-mv2: auto-capturing ${capturable.length} items`);
          }

          let stored = 0;
          for (const text of capturable.slice(0, 3)) {
            const existing = await searchMemory(toolConfig, text, 1);
            if (existing.length > 0 && existing[0].score > 0.95) continue;
            
            const category = detectCategory(text);
            await putMemory(toolConfig, text, category, 'auto-capture', 0.7);
            stored++;
          }

          if (stored > 0) {
            api.logger.info(`memory-mv2: auto-captured ${stored} memories`);
          }
        } catch (err) {
          api.logger.warn(`memory-mv2: capture failed: ${String(err)}`);
        }
      });
    }

    api.registerCli(
      ({ program }) => {
        const memory = program.command("mem").description("MV2 Brain Memory commands");
        
        memory.command("search")
          .description("Search memories")
          .argument("<query>", "Search query")
          .option("-l, --limit <n>", "Max results", "5")
          .action(async (query, opts) => {
            const results = await searchMemory(toolConfig, query, parseInt(opts.limit));
            console.log(`Found ${results.length} results:\n`);
            results.forEach((r, i) => {
              console.log(`${i + 1}. [${r.score}] ${r.content.substring(0, 100)}...`);
            });
          });

        memory.command("put")
          .description("Store a memory")
          .argument("<content>", "Content to remember")
          .option("-t, --tag <tag>", "Tag", "cli")
          .option("-i, --importance <n>", "Importance 0-1", "0.7")
          .action(async (content, opts) => {
            const result = await putMemory(toolConfig, content, opts.tag, 'cli', parseFloat(opts.importance));
            console.log(`Stored: frame #${result.frameId}`);
          });

        memory.command("stats")
          .description("Show memory statistics")
          .action(async () => {
            const stats = await getStats(toolConfig);
            console.log(JSON.stringify(stats, null, 2));
          });

        memory.command("get")
          .description("Get memory by frame ID")
          .argument("<frameId>", "Frame ID")
          .action(async (frameId) => {
            const result = await getMemory(toolConfig, frameId);
            console.log(result?.formatted || "Not found");
          });
      },
      { commands: ["mem"] },
    );

    api.registerService({
      id: "memory-mv2",
      start: () => {
        api.logger.info(`memory-mv2: ready (brain: ${resolvedBrainPath}, graph: ${resolvedGraphPath})`);
      },
      stop: () => {
        api.logger.info("memory-mv2: stopped");
      },
    });
  },
};

function shouldCaptureMemory(text: string): boolean {
  const triggers = [
    /zapamatuj|pamatuj|remember/i,
    /preferuji|prefer|radši|chci/i,
    /rozhodli jsme|we decided|budeme používat/i,
    /\+\d{10,}/,
    /[\w.-]+@[\w.-]+\.\w+/,
    /můj\s+\w+|my\s+\w+/i,
    /(like|love|hate|want|need|always|never).*/i,
  ];
  return triggers.some(r => r.test(text));
}

function detectCategory(text: string): string {
  const lower = text.toLowerCase();
  if (/prefer|radši|like|love|hate|want/i.test(lower)) return 'preference';
  if (/rozhodli|decided|will use/i.test(lower)) return 'decision';
  if (/\+\d{10,}|@[\w.-]+|is called|jmenuje/i.test(lower)) return 'entity';
  return 'fact';
}

export default memoryPlugin;
