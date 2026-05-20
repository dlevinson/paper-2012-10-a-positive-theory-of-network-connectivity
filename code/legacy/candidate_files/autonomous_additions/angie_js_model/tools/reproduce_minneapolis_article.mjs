#!/usr/bin/env node

import fs from "node:fs";
import path from "node:path";

const INF = Number.POSITIVE_INFINITY;

function createRngEngine(seed) {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t ^= t + Math.imul(t ^ (t >>> 7), 61 | t);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function parseCsvRows(text) {
  const rows = [];
  let row = [];
  let cell = "";
  let inQuotes = false;

  for (let i = 0; i < text.length; i += 1) {
    const ch = text[i];
    if (ch === '"') {
      if (inQuotes && text[i + 1] === '"') {
        cell += '"';
        i += 1;
      } else {
        inQuotes = !inQuotes;
      }
      continue;
    }
    if (ch === "," && !inQuotes) {
      row.push(cell.trim());
      cell = "";
      continue;
    }
    if ((ch === "\n" || ch === "\r") && !inQuotes) {
      if (ch === "\r" && text[i + 1] === "\n") i += 1;
      row.push(cell.trim());
      cell = "";
      if (row.some((v) => v.length > 0)) rows.push(row);
      row = [];
      continue;
    }
    cell += ch;
  }
  row.push(cell.trim());
  if (row.some((v) => v.length > 0)) rows.push(row);
  return rows;
}

function normalizeHeader(value) {
  return String(value ?? "")
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "");
}

function buildHeaderIndex(header) {
  const index = new Map();
  for (let i = 0; i < header.length; i += 1) {
    const key = normalizeHeader(header[i]);
    if (!key || index.has(key)) continue;
    index.set(key, i);
  }
  return index;
}

function findColumn(index, aliases) {
  for (const alias of aliases) {
    const col = index.get(normalizeHeader(alias));
    if (col !== undefined) return col;
  }
  return undefined;
}

function readCell(row, col) {
  if (col === undefined) return undefined;
  const value = row[col];
  if (value === undefined) return undefined;
  const trimmed = value.trim();
  return trimmed.length > 0 ? trimmed : undefined;
}

function parseNumber(value) {
  if (value === undefined) return undefined;
  const out = Number.parseFloat(value);
  return Number.isFinite(out) ? out : undefined;
}

function parseInteger(value) {
  if (value === undefined) return undefined;
  const out = Number.parseFloat(value);
  if (!Number.isFinite(out)) return undefined;
  return Math.trunc(out);
}

function edgeKey(a, b) {
  return a < b ? `${a}-${b}` : `${b}-${a}`;
}

function distance(a, b) {
  const ax = Number.isFinite(a.metricX) ? a.metricX : a.x;
  const ay = Number.isFinite(a.metricY) ? a.metricY : a.y;
  const bx = Number.isFinite(b.metricX) ? b.metricX : b.x;
  const by = Number.isFinite(b.metricY) ? b.metricY : b.y;
  const dx = ax - bx;
  const dy = ay - by;
  return Math.sqrt(dx * dx + dy * dy);
}

function parseNodes(nodeCsv) {
  const rows = parseCsvRows(nodeCsv);
  const index = buildHeaderIndex(rows[0]);
  const nodeIdCol = findColumn(index, ["node_id", "nodeid", "id"]);
  const xCol = findColumn(index, ["x_coord", "xcoord", "x"]);
  const yCol = findColumn(index, ["y_coord", "ycoord", "y"]);
  const employeeCol = findColumn(index, ["employee", "employees", "emp05"]);
  const isRestrictedCol = findColumn(index, ["is_restricted", "isrestricted", "restricted"]);
  const space2002Col = findColumn(index, ["space_2002", "space2002"]);

  const spaceCols = [];
  for (const [key, col] of index.entries()) {
    const m = /^space(19|20)\d\d$/.exec(key);
    if (!m) continue;
    const year = Number.parseInt(m[0].slice(5), 10);
    if (Number.isFinite(year)) spaceCols.push({ year, col });
  }
  spaceCols.sort((a, b) => a.year - b.year);

  const nodes = [];
  const externalToInternal = new Map();
  for (let i = 1; i < rows.length; i += 1) {
    const row = rows[i];
    if (row.every((v) => !v)) continue;
    const externalId = parseInteger(readCell(row, nodeIdCol));
    if (!Number.isInteger(externalId)) continue;
    const internalId = nodes.length;
    externalToInternal.set(externalId, internalId);

    const spaceByYear = {};
    for (const { year, col } of spaceCols) {
      const value = parseNumber(readCell(row, col));
      if (Number.isFinite(value)) spaceByYear[year] = value;
    }
    nodes.push({
      id: internalId,
      externalId,
      x: parseNumber(readCell(row, xCol)) ?? internalId,
      y: parseNumber(readCell(row, yCol)) ?? 0,
      employee: parseNumber(readCell(row, employeeCol)) ?? 0,
      isRestricted: readCell(row, isRestrictedCol) === "1",
      space2002: parseNumber(readCell(row, space2002Col)) ?? 0,
      spaceByYear,
      currentSpace: 0,
    });
  }

  return { nodes, externalToInternal };
}

function parseUndirectedEdges(linkCsv, externalToInternal, nodes) {
  const rows = parseCsvRows(linkCsv);
  const index = buildHeaderIndex(rows[0]);
  const fromCol = findColumn(index, ["from_node_id", "fromnodeid", "from"]);
  const toCol = findColumn(index, ["to_node_id", "tonodeid", "to"]);
  const lenCol = findColumn(index, ["length", "distance", "link_length"]);

  const seen = new Set();
  const edges = [];
  for (let i = 1; i < rows.length; i += 1) {
    const row = rows[i];
    const fromExt = parseInteger(readCell(row, fromCol));
    const toExt = parseInteger(readCell(row, toCol));
    const from = externalToInternal.get(fromExt);
    const to = externalToInternal.get(toExt);
    if (from === undefined || to === undefined || from === to) continue;
    const key = edgeKey(from, to);
    if (seen.has(key)) continue;
    seen.add(key);
    const len = parseNumber(readCell(row, lenCol));
    edges.push({
      a: from,
      b: to,
      length: Number.isFinite(len) && len > 0 ? len : distance(nodes[from], nodes[to]),
    });
  }
  return edges;
}

function buildCandidateList(nodes, candidateEdges) {
  const candidates = new Array(nodes.length);
  for (let i = 0; i < nodes.length; i += 1) candidates[i] = [];
  for (const e of candidateEdges) {
    candidates[e.a].push(e.b);
    candidates[e.b].push(e.a);
  }

  const restrictedInternal = new Set([
    91, 87, 88, 90, 77, 93, 85, 84, 79, 94, 100, 103, 83,
    104, 82, 80, 96, 81, 101, 97, 89, 92, 98, 99, 102,
  ]);
  for (let i = 0; i < nodes.length; i += 1) {
    if (nodes[i].isRestricted || restrictedInternal.has(i)) candidates[i] = [];
  }

  const removals = [
    [10, 82], [14, 82], [19, 82], [64, 82],
    [19, 101], [30, 101], [37, 101], [31, 101],
    [44, 83], [50, 83], [54, 83], [68, 83],
  ];
  for (const [from, removeId] of removals) {
    if (!candidates[from]) continue;
    candidates[from] = candidates[from].filter((id) => id !== removeId);
  }

  for (let i = 0; i < candidates.length; i += 1) {
    candidates[i] = Array.from(new Set(candidates[i]));
  }
  return candidates;
}

function applySpaceForRound(nodes, round) {
  const year = 1962 + Math.min(Math.max(0, round), 40);
  for (const node of nodes) {
    const byYear = node.spaceByYear[year];
    if (Number.isFinite(byYear) && byYear > 0) node.currentSpace = byYear;
    else if (Number.isFinite(node.space2002) && node.space2002 > 0) node.currentSpace = node.space2002;
    else if (Number.isFinite(node.employee) && node.employee > 0) node.currentSpace = node.employee * 240;
    else node.currentSpace = 0;
  }
}

function shortestPathDistances(sourceId, extraNeighborId, nodes, adj) {
  const n = nodes.length;
  const dist = new Array(n).fill(INF);
  const used = new Array(n).fill(false);
  dist[sourceId] = 0;
  const extraLength = extraNeighborId === null ? null : distance(nodes[sourceId], nodes[extraNeighborId]);

  for (let iter = 0; iter < n; iter += 1) {
    let u = -1;
    let best = INF;
    for (let i = 0; i < n; i += 1) {
      if (!used[i] && dist[i] < best) {
        best = dist[i];
        u = i;
      }
    }
    if (u < 0) break;
    used[u] = true;
    for (const [v, len] of adj[u]) {
      const nd = dist[u] + len;
      if (nd < dist[v]) dist[v] = nd;
    }
    if (extraNeighborId !== null) {
      if (u === sourceId) {
        const nd = dist[u] + extraLength;
        if (nd < dist[extraNeighborId]) dist[extraNeighborId] = nd;
      } else if (u === extraNeighborId) {
        const nd = dist[u] + extraLength;
        if (nd < dist[sourceId]) dist[sourceId] = nd;
      }
    }
  }
  return dist;
}

function computeAccessibility(sourceId, extraNeighborId, nodes, adj, delta, unitBenefit) {
  const dist = shortestPathDistances(sourceId, extraNeighborId, nodes, adj);
  let revenue = 0;
  for (let j = 0; j < dist.length; j += 1) {
    const d = dist[j];
    if (j === sourceId || !Number.isFinite(d) || d <= 0) continue;
    const beta = Number.isFinite(nodes[j].currentSpace) ? (nodes[j].currentSpace / 240) : 0;
    revenue += unitBenefit * beta * Math.pow(d, -delta);
  }
  return revenue;
}

function collectMetrics(nodes, adj, edges, referenceEdgeSet) {
  const degrees = adj.map((neighbors) => neighbors.size);
  let connectedNodes = 0;
  let sumDegree = 0;
  let maxDegree = 0;
  for (const deg of degrees) {
    if (deg > 0) {
      connectedNodes += 1;
      sumDegree += deg;
    }
    if (deg > maxDegree) maxDegree = deg;
  }
  const n = nodes.length;
  const m = edges.length;
  const meshedness = (m - n + 1) / ((2 * n) - 5);
  const avgDegree = connectedNodes > 0 ? sumDegree / connectedNodes : 0;

  let overlap = 0;
  for (const edge of edges) {
    if (referenceEdgeSet.has(edgeKey(edge.a, edge.b))) overlap += 1;
  }
  const skywayMatch = m > 0 ? overlap / m : 0;
  const skywayCoverage = referenceEdgeSet.size > 0 ? overlap / referenceEdgeSet.size : 0;
  return { connectedNodes, links: m, meshedness, avgDegree, overlap, skywayMatch, skywayCoverage, maxDegree };
}

function shuffleIds(length, rand) {
  const out = [];
  for (let i = 0; i < length; i += 1) out.push(i);
  for (let i = out.length - 1; i > 0; i -= 1) {
    const j = Math.floor(rand() * (i + 1));
    const tmp = out[i];
    out[i] = out[j];
    out[j] = tmp;
  }
  return out;
}

function runSimulation({ seed, rounds, delta, unitedgecost, unitbenefit, nodeCsv, skywayCsv, completeCsv }) {
  const rand = createRngEngine(seed);
  const parsed = parseNodes(nodeCsv);
  const nodes = parsed.nodes;
  let minX = INF;
  let minY = INF;
  let maxX = -INF;
  let maxY = -INF;
  for (const node of nodes) {
    if (node.x < minX) minX = node.x;
    if (node.y < minY) minY = node.y;
    if (node.x > maxX) maxX = node.x;
    if (node.y > maxY) maxY = node.y;
  }
  const midX = (minX + maxX) / 2;
  const midY = (minY + maxY) / 2;
  const span = Math.max(1e-9, Math.max(maxX - minX, maxY - minY));
  const scaleToWorld = 32 / span;
  for (const node of nodes) {
    node.metricX = (node.x - midX) * scaleToWorld;
    node.metricY = (node.y - midY) * scaleToWorld;
  }
  const referenceEdges = parseUndirectedEdges(skywayCsv, parsed.externalToInternal, nodes);
  const candidateEdges = parseUndirectedEdges(completeCsv, parsed.externalToInternal, nodes);
  const candidates = buildCandidateList(nodes, candidateEdges);
  const referenceEdgeSet = new Set(referenceEdges.map((e) => edgeKey(e.a, e.b)));

  const adj = new Array(nodes.length);
  for (let i = 0; i < nodes.length; i += 1) adj[i] = new Map();
  const edgeSet = new Set();
  const edges = [];
  const addEdge = (a, b) => {
    const key = edgeKey(a, b);
    if (edgeSet.has(key)) return false;
    const len = distance(nodes[a], nodes[b]);
    edgeSet.add(key);
    edges.push({ a, b, length: len });
    adj[a].set(b, len);
    adj[b].set(a, len);
    return true;
  };

  const roundsOut = [];
  for (let round = 0; round < rounds; round += 1) {
    applySpaceForRound(nodes, round);
    const order = shuffleIds(nodes.length, rand);
    for (const sourceId of order) {
      const baseline = computeAccessibility(sourceId, null, nodes, adj, delta, unitbenefit);
      let bestTarget = null;
      let bestGain = -INF;
      for (const targetId of candidates[sourceId]) {
        if (edgeSet.has(edgeKey(sourceId, targetId))) continue;
        const withEdge = computeAccessibility(sourceId, targetId, nodes, adj, delta, unitbenefit);
        const cost = distance(nodes[sourceId], nodes[targetId]) * unitedgecost;
        const gain = withEdge - baseline - cost;
        if (gain > bestGain) {
          bestGain = gain;
          bestTarget = targetId;
        }
      }
      if (bestTarget !== null && bestGain > 0) addEdge(sourceId, bestTarget);
    }
    roundsOut.push({ round: round + 1, ...collectMetrics(nodes, adj, edges, referenceEdgeSet) });
  }

  return {
    seed,
    params: { rounds, delta, unitedgecost, unitbenefit },
    nodes: nodes.length,
    referenceSkywayLinks: referenceEdgeSet.size,
    final: roundsOut[roundsOut.length - 1],
    rounds: roundsOut,
  };
}

function parseArgs(argv) {
  const out = {
    seed: 1,
    rounds: 45,
    delta: 0.68,
    unitedgecost: 320,
    unitbenefit: 1.4,
  };
  for (let i = 2; i < argv.length; i += 1) {
    const key = argv[i];
    const value = argv[i + 1];
    if (!key.startsWith("--") || value === undefined) continue;
    const name = key.slice(2);
    if (!(name in out)) continue;
    out[name] = Number(value);
    i += 1;
  }
  return out;
}

const root = path.resolve(path.dirname(new URL(import.meta.url).pathname), "..");
const gmnsDir = path.join(root, "assets", "gmns");
const nodeCsv = fs.readFileSync(path.join(gmnsDir, "minneapolis-skyway-node.csv"), "utf8");
const skywayCsv = fs.readFileSync(path.join(gmnsDir, "minneapolis-skyway-link.csv"), "utf8");
const completeCsv = fs.readFileSync(path.join(gmnsDir, "minneapolis-complete-link.csv"), "utf8");

const params = parseArgs(process.argv);
const result = runSimulation({ ...params, nodeCsv, skywayCsv, completeCsv });
process.stdout.write(`${JSON.stringify(result, null, 2)}\n`);
