import * as fs from 'fs';
import * as path from 'path';
import { execSync } from 'child_process';

export type RelationType = 
  | 'PREFERS_OVER'
  | 'LEADS_TO'
  | 'CONTRADICTS'
  | 'REINFORCES'
  | 'DERIVED_FROM'
  | 'EXEMPLIFIES'
  | 'EVOLVED_INTO'
  | 'INVALIDATED_BY'
  | 'OCCURRED_BEFORE'
  | 'PART_OF'
  | 'RELATES_TO';

export interface GraphRelation {
  from: string;
  to: string;
  type: RelationType;
  confidence: number;
  source?: string;
}

export interface GraphStats {
  status?: string;
  path?: string;
  entities?: number;
  relations?: number;
  type?: string;
}

const GRAPH_TOOL_PATHS = [
  '/home/ubuntu/.cargo/bin/jinx-graph',
  '/usr/local/bin/jinx-graph',
  '/usr/bin/jinx-graph',
];

let cachedGraphTool: string | null = null;

function findGraphTool(): string | null {
  if (cachedGraphTool) return cachedGraphTool;
  
  for (const p of GRAPH_TOOL_PATHS) {
    if (fs.existsSync(p)) {
      cachedGraphTool = p;
      return p;
    }
  }
  
  try {
    const which = execSync('which jinx-graph', { encoding: 'utf8' }).trim();
    if (which && fs.existsSync(which)) {
      cachedGraphTool = which;
      return which;
    }
  } catch {}
  
  return null;
}

export async function searchGraph(
  config: { brainPath?: string; graphPath?: string; jinxMemPath?: string }, 
  entity: string, 
  limit: number = 5
): Promise<GraphRelation[]> {
  const graphPath = (config.graphPath || '').replace(/^~/, process.env.HOME || '');
  
  if (!graphPath || !fs.existsSync(graphPath)) {
    return [];
  }

  const jinxGraph = findGraphTool();
  
  if (jinxGraph) {
    try {
      const output = execSync(`${jinxGraph} "${graphPath}" search "${entity}"`, { 
        encoding: 'utf8', 
        timeout: 10000 
      });
      
      const results: GraphRelation[] = [];
      const lines = output.split('\n');
      
      for (const line of lines) {
        const match = line.match(/^(.+?)\s+(-->|→)\s+(.+?)\s+\[(\w+)\]/);
        if (match) {
          results.push({
            from: match[1].trim(),
            to: match[3].trim(),
            type: (match[4] || 'RELATES_TO') as RelationType,
            confidence: 0.8,
          });
        }
      }
      
      return results.slice(0, limit);
    } catch {}
  }

  try {
    const lines = fs.readFileSync(graphPath + '.jsonl', 'utf8').split('\n').filter(Boolean);
    const results: GraphRelation[] = [];
    const entityLower = entity.toLowerCase();
    
    for (const line of lines) {
      try {
        const entry = JSON.parse(line);
        if (
          entry.from?.toLowerCase().includes(entityLower) ||
          entry.to?.toLowerCase().includes(entityLower) ||
          entry.entity?.toLowerCase().includes(entityLower)
        ) {
          results.push({
            from: entry.from || entry.entity || '',
            to: entry.to || '',
            type: (entry.type || 'RELATES_TO') as RelationType,
            confidence: entry.confidence || 0.7,
            source: entry.source,
          });
        }
      } catch {}
      
      if (results.length >= limit) break;
    }
    
    return results;
  } catch {}
  
  return [];
}

export async function addRelation(
  config: { graphPath?: string }, 
  from: string, 
  to: string, 
  type: RelationType
): Promise<boolean> {
  const graphPath = (config.graphPath || '').replace(/^~/, process.env.HOME || '');
  
  if (!graphPath) {
    throw new Error('Graph path not configured');
  }

  const jsonlPath = graphPath + '.jsonl';
  
  try {
    const entry = {
      from,
      to,
      type,
      timestamp: new Date().toISOString(),
      confidence: 0.8,
      source: 'plugin',
    };
    
    fs.appendFileSync(jsonlPath, JSON.stringify(entry) + '\n');
    return true;
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : String(err);
    throw new Error(`Failed to add relation: ${msg}`);
  }
}

export async function getGraphStats(config: { graphPath?: string }): Promise<GraphStats> {
  const graphPath = (config.graphPath || '').replace(/^~/, process.env.HOME || '');
  
  if (!graphPath || !fs.existsSync(graphPath)) {
    return { status: 'not_found' };
  }

  const stats: GraphStats = { path: graphPath };

  try {
    const jsonlPath = graphPath + '.jsonl';
    if (fs.existsSync(jsonlPath)) {
      const lines = fs.readFileSync(jsonlPath, 'utf8').split('\n').filter(Boolean);
      const entities = new Set<string>();
      
      for (const line of lines) {
        try {
          const entry = JSON.parse(line);
          if (entry.entity) entities.add(entry.entity);
          if (entry.from) entities.add(entry.from);
        } catch {}
      }
      
      stats.entities = entities.size;
      stats.relations = lines.length;
      stats.type = 'jsonl';
      return stats;
    }
  } catch {}

  return { status: 'unknown', path: graphPath };
}
