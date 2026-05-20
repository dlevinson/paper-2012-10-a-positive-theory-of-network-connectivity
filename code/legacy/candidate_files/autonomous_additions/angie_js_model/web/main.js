"use strict";

const SCENARIO_SKYWAY = "Minneapolis skyways";
const SCENARIO_SKYWAY_LEGACY = "Minneapolis skways";
const SCENARIOS = [
  "Single-center grid-like city",
  "Two-center grid-like city",
  "Four-center grid-like city",
  "Nine-center grid-like city",
  SCENARIO_SKYWAY,
];

const INF = Number.POSITIVE_INFINITY;

function createRngEngine(seed) {
  let state = seed >>> 0;
  return {
    next() {
      state = (state + 0x6d2b79f5) >>> 0;
      let t = Math.imul(state ^ (state >>> 15), 1 | state);
      t ^= t + Math.imul(t ^ (t >>> 7), 61 | t);
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    },
    getState() {
      return state >>> 0;
    },
    setState(nextState) {
      state = (nextState >>> 0);
    },
  };
}

function parseSeed(value) {
  const raw = String(value ?? "").trim();
  if (!raw) return null;
  const n = Number(raw);
  if (!Number.isFinite(n)) return null;
  return Math.trunc(n);
}

function clamp(value, low, high) {
  return Math.min(high, Math.max(low, value));
}

function shuffledIds(length, rand) {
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

function edgeKey(a, b) {
  return a < b ? `${a}-${b}` : `${b}-${a}`;
}

function normalizeHeader(value) {
  return String(value ?? "")
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "");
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
      if (ch === "\r" && text[i + 1] === "\n") {
        i += 1;
      }
      row.push(cell.trim());
      cell = "";
      if (row.some((entry) => entry.length > 0)) {
        rows.push(row);
      }
      row = [];
      continue;
    }

    cell += ch;
  }

  row.push(cell.trim());
  if (row.some((entry) => entry.length > 0)) {
    rows.push(row);
  }

  return rows;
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

function readCell(row, column) {
  if (column === undefined) return undefined;
  const value = row[column];
  if (value === undefined) return undefined;
  const trimmed = value.trim();
  return trimmed.length > 0 ? trimmed : undefined;
}

function parseNumber(value) {
  if (value === undefined) return undefined;
  const parsed = Number.parseFloat(value);
  return Number.isFinite(parsed) ? parsed : undefined;
}

function parseInteger(value, label, rowNumber) {
  if (value === undefined) {
    throw new Error(`Missing ${label} at CSV row ${rowNumber}`);
  }
  const parsed = Number.parseFloat(value);
  if (!Number.isFinite(parsed)) {
    throw new Error(`Invalid ${label} "${value}" at CSV row ${rowNumber}`);
  }
  const rounded = Math.trunc(parsed);
  if (Math.abs(parsed - rounded) > 1e-9) {
    throw new Error(`Expected integer ${label}, got "${value}" at CSV row ${rowNumber}`);
  }
  return rounded;
}

function safeCsv(value) {
  const text = String(value ?? "");
  if (/[,"\n\r]/.test(text)) {
    return `"${text.replace(/"/g, '""')}"`;
  }
  return text;
}

function triggerTextDownload(filename, text) {
  const blob = new Blob([text], { type: "text/csv;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = filename;
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  setTimeout(() => URL.revokeObjectURL(url), 0);
}

function sanitizeBaseName(value, fallback = "angie-network") {
  const candidate = String(value ?? "").trim();
  if (!candidate) return fallback;
  const cleaned = candidate.replace(/[^a-zA-Z0-9._-]+/g, "-").replace(/^-+|-+$/g, "");
  return cleaned || fallback;
}

function distanceBetweenNodes(a, b) {
  const ax = Number.isFinite(a.metricX) ? a.metricX : a.x;
  const ay = Number.isFinite(a.metricY) ? a.metricY : a.y;
  const bx = Number.isFinite(b.metricX) ? b.metricX : b.x;
  const by = Number.isFinite(b.metricY) ? b.metricY : b.y;
  const dx = ax - bx;
  const dy = ay - by;
  return Math.sqrt(dx * dx + dy * dy);
}

function geometricDistanceBetweenNodes(a, b) {
  const dx = a.x - b.x;
  const dy = a.y - b.y;
  return Math.sqrt(dx * dx + dy * dy);
}

function buildNearestCandidates(nodes) {
  const candidates = new Array(nodes.length);
  for (let i = 0; i < nodes.length; i += 1) {
    const pairs = [];
    for (let j = 0; j < nodes.length; j += 1) {
      if (i === j) continue;
      const dist = distanceBetweenNodes(nodes[i], nodes[j]);
      if (Number.isFinite(dist) && dist > 0) {
        pairs.push({ id: j, dist });
      }
    }

    if (pairs.length === 0) {
      candidates[i] = [];
      continue;
    }

    pairs.sort((lhs, rhs) => lhs.dist - rhs.dist || lhs.id - rhs.id);
    const minDist = pairs[0].dist;
    const tol = minDist * 1.000001 + 1e-9;
    const near = pairs.filter((entry) => entry.dist <= tol).map((entry) => entry.id);
    candidates[i] = near;
  }
  return candidates;
}

function parseIsCenter(value) {
  if (value === undefined) return false;
  const text = String(value).trim().toLowerCase();
  if (!text) return false;
  if (text === "1" || text === "true" || text === "yes" || text === "y") return true;
  return text.includes("center");
}

function parseIsTruthy(value) {
  if (value === undefined) return false;
  const text = String(value).trim().toLowerCase();
  return text === "1" || text === "true" || text === "yes" || text === "y";
}

function parseAngieGMNS(nodeCsv, linkCsv, options = {}) {
  const ignoreLinks = Boolean(options.ignoreLinks);
  const includeExternalMap = Boolean(options.includeExternalMap);
  const nodeRows = parseCsvRows(nodeCsv);
  if (nodeRows.length < 2) {
    throw new Error("GMNS node.csv must include a header and at least one row");
  }

  const nodeHeader = buildHeaderIndex(nodeRows[0]);
  const nodeIdCol = findColumn(nodeHeader, ["node_id", "nodeid", "id"]);
  if (nodeIdCol === undefined) {
    throw new Error("GMNS node.csv missing node_id column");
  }
  const xCol = findColumn(nodeHeader, ["x_coord", "xcoord", "x", "lon", "longitude"]);
  const yCol = findColumn(nodeHeader, ["y_coord", "ycoord", "y", "lat", "latitude"]);
  const isCenterCol = findColumn(nodeHeader, ["is_center", "iscenter", "center", "node_type", "nodetype"]);
  const isRestrictedCol = findColumn(nodeHeader, ["is_restricted", "isrestricted", "restricted"]);
  const employeeCol = findColumn(nodeHeader, ["employee", "employees", "emp05"]);
  const space2002Col = findColumn(nodeHeader, ["space_2002", "space2002"]);

  const spaceYearCols = [];
  for (const [key, column] of nodeHeader.entries()) {
    const match = /^space(19|20)\d\d$/.exec(key);
    if (!match) continue;
    const year = Number.parseInt(match[0].slice(5), 10);
    if (!Number.isFinite(year)) continue;
    spaceYearCols.push({ year, column });
  }
  spaceYearCols.sort((a, b) => a.year - b.year);

  const entries = [];
  const externalToInternal = new Map();

  for (let i = 1; i < nodeRows.length; i += 1) {
    const row = nodeRows[i];
    if (row.every((value) => value.trim().length === 0)) continue;

    const rowNumber = i + 1;
    const externalId = parseInteger(readCell(row, nodeIdCol), "node_id", rowNumber);
    if (externalToInternal.has(externalId)) {
      throw new Error(`Duplicate node_id ${externalId} at CSV row ${rowNumber}`);
    }

    const internalId = entries.length;
    externalToInternal.set(externalId, internalId);

    entries.push({
      id: internalId,
      externalId,
      x: parseNumber(readCell(row, xCol)),
      y: parseNumber(readCell(row, yCol)),
      isCenter: parseIsCenter(readCell(row, isCenterCol)),
      isRestricted: parseIsTruthy(readCell(row, isRestrictedCol)),
      employee: parseNumber(readCell(row, employeeCol)),
      space2002: parseNumber(readCell(row, space2002Col)),
      spaceByYear: Object.fromEntries(
        spaceYearCols
          .map(({ year, column }) => [year, parseNumber(readCell(row, column))])
          .filter((entry) => Number.isFinite(entry[1])),
      ),
    });
  }

  if (entries.length === 0) {
    throw new Error("GMNS node.csv has no usable rows");
  }

  for (let i = 0; i < entries.length; i += 1) {
    const e = entries[i];
    if (!Number.isFinite(e.x)) e.x = i;
    if (!Number.isFinite(e.y)) e.y = 0;
  }

  const edges = ignoreLinks ? [] : parseUndirectedGmnsEdges(linkCsv, externalToInternal, entries);
  const parsed = { nodes: entries, edges };
  if (includeExternalMap) parsed.externalToInternal = externalToInternal;
  return parsed;
}

function parseUndirectedGmnsEdges(linkCsv, externalToInternal, nodes) {
  const linkRows = parseCsvRows(linkCsv);
  if (linkRows.length < 2) {
    throw new Error("GMNS link.csv must include a header and at least one row");
  }

  const linkHeader = buildHeaderIndex(linkRows[0]);
  const fromCol = findColumn(linkHeader, ["from_node_id", "fromnodeid", "from", "from_node"]);
  const toCol = findColumn(linkHeader, ["to_node_id", "tonodeid", "to", "to_node"]);
  if (fromCol === undefined || toCol === undefined) {
    throw new Error("GMNS link.csv missing from/to node columns");
  }
  const lengthCol = findColumn(linkHeader, ["length", "distance", "link_length"]);

  const edges = [];
  const edgeDedup = new Set();
  for (let i = 1; i < linkRows.length; i += 1) {
    const row = linkRows[i];
    if (row.every((value) => value.trim().length === 0)) continue;

    const rowNumber = i + 1;
    const fromExternal = parseInteger(readCell(row, fromCol), "from_node_id", rowNumber);
    const toExternal = parseInteger(readCell(row, toCol), "to_node_id", rowNumber);

    const from = externalToInternal.get(fromExternal);
    const to = externalToInternal.get(toExternal);
    if (from === undefined || to === undefined) {
      throw new Error(`link row ${rowNumber} references unknown node_id`);
    }
    if (from === to) continue;

    const key = edgeKey(from, to);
    if (edgeDedup.has(key)) continue;

    const fromNode = nodes[from];
    const toNode = nodes[to];
    const parsedLength = parseNumber(readCell(row, lengthCol));
    const length = Number.isFinite(parsedLength) && parsedLength > 0
      ? parsedLength
      : distanceBetweenNodes(fromNode, toNode);

    edgeDedup.add(key);
    edges.push({ a: from, b: to, length });
  }

  if (edges.length === 0) {
    throw new Error("GMNS link.csv has no usable rows");
  }
  return edges;
}

class AngieModel {
  constructor(params, rand) {
    this.params = { ...params };
    this.rand = rand || Math.random;

    this.round = 0;
    this.unsupported = false;
    this.sourceMode = "grid";
    this.referenceEdgeSet = new Set();
    this.referenceEdgeCount = 0;
    this.referenceEdges = [];

    this.nodes = [];
    this.candidates = [];
    this.adj = [];
    this.edges = [];
    this.edgeSet = new Set();

    this.roundOrder = [];
    this.roundOrderIndex = 0;
    this.lastDecision = null;

    this.history = {
      connectedNodes: [],
      links: [],
      meshedness: [],
      avgDegree: [],
      skywayMatch: [],
      skywayCoverage: [],
    };

    this.lastMetrics = {
      connectedNodes: 0,
      links: 0,
      meshedness: 0,
      avgDegree: 0,
      degreeCounts: [],
      skywayMatch: 0,
      skywayCoverage: 0,
    };
  }

  resetSimulationState() {
    this.round = 0;
    this.roundOrder = [];
    this.roundOrderIndex = 0;
    this.lastDecision = null;
    this.history.connectedNodes = [];
    this.history.links = [];
    this.history.meshedness = [];
    this.history.avgDegree = [];
    this.history.skywayMatch = [];
    this.history.skywayCoverage = [];
  }

  initializeGraph(nodes, candidates, seedEdges, sourceMode = "grid") {
    this.sourceMode = sourceMode;
    this.nodes = nodes.map((node, idx) => ({
      id: idx,
      x: Number(node.x),
      y: Number(node.y),
      metricX: Number.isFinite(node.metricX) ? node.metricX : null,
      metricY: Number.isFinite(node.metricY) ? node.metricY : null,
      isCenter: Boolean(node.isCenter),
      gx: Number.isFinite(node.gx) ? node.gx : null,
      gy: Number.isFinite(node.gy) ? node.gy : null,
      externalId: Number.isFinite(node.externalId) ? node.externalId : idx + 1,
      employee: Number.isFinite(node.employee) ? node.employee : 0,
      space2002: Number.isFinite(node.space2002) ? node.space2002 : 0,
      currentSpace: Number.isFinite(node.currentSpace) ? node.currentSpace : 0,
      isRestricted: Boolean(node.isRestricted),
      spaceByYear: node.spaceByYear ? { ...node.spaceByYear } : {},
    }));

    this.candidates = candidates.map((arr) => Array.from(new Set(arr)).filter((id) => id >= 0 && id < this.nodes.length && Number.isInteger(id)));

    this.adj = new Array(this.nodes.length);
    for (let i = 0; i < this.adj.length; i += 1) {
      this.adj[i] = new Map();
    }

    this.edges = [];
    this.edgeSet.clear();

    for (const edge of seedEdges) {
      this.addEdge(edge.a, edge.b, edge.length);
    }

    this.resetSimulationState();
    this.prepareRoundOrder();
    this.collectMetrics();
  }

  setup() {
    this.unsupported = false;
    this.referenceEdgeSet = new Set();
    this.referenceEdgeCount = 0;
    this.referenceEdges = [];

    const nodes = [];
    const nodeByGrid = new Map();

    const size = this.params.gridSize;
    const half = Math.floor(size / 2);
    const centers = this.computeCenters();

    for (let gy = -half; gy <= half; gy += 1) {
      for (let gx = -half; gx <= half; gx += 1) {
        const x = gx * this.params.scale;
        const y = gy * this.params.scale;
        const centerKey = `${x},${y}`;
        const id = nodes.length;
        nodes.push({
          id,
          gx,
          gy,
          x,
          y,
          isCenter: centers.has(centerKey),
          externalId: id + 1,
        });
        nodeByGrid.set(`${gx},${gy}`, id);
      }
    }

    const candidates = new Array(nodes.length);
    const dirs = [
      [1, 0],
      [-1, 0],
      [0, 1],
      [0, -1],
    ];

    for (const node of nodes) {
      const cands = [];
      for (const [dx, dy] of dirs) {
        const nid = nodeByGrid.get(`${node.gx + dx},${node.gy + dy}`);
        if (nid !== undefined) cands.push(nid);
      }
      candidates[node.id] = cands;
    }

    this.initializeGraph(nodes, candidates, [], "grid");
  }

  loadFromGMNS(nodeCsv, linkCsv, options = {}) {
    this.unsupported = false;
    this.referenceEdgeSet = new Set();
    this.referenceEdgeCount = 0;
    this.referenceEdges = [];
    const parsed = parseAngieGMNS(nodeCsv, linkCsv, options);
    const nodes = parsed.nodes.map((node, idx) => ({
      id: idx,
      x: node.x,
      y: node.y,
      isCenter: node.isCenter,
      gx: null,
      gy: null,
      externalId: node.externalId,
    }));

    const candidates = buildNearestCandidates(nodes);
    this.initializeGraph(nodes, candidates, parsed.edges, "gmns");
  }

  loadMinneapolisFromGMNS(nodeCsv, skywayLinkCsv, completeLinkCsv) {
    this.unsupported = false;
    const parsedNodes = parseAngieGMNS(nodeCsv, "", { ignoreLinks: true, includeExternalMap: true });
    const referenceEdges = parseUndirectedGmnsEdges(
      skywayLinkCsv,
      parsedNodes.externalToInternal,
      parsedNodes.nodes,
    );
    const candidateEdges = parseUndirectedGmnsEdges(
      completeLinkCsv,
      parsedNodes.externalToInternal,
      parsedNodes.nodes,
    );

    let minX = INF;
    let minY = INF;
    let maxX = -INF;
    let maxY = -INF;
    for (const node of parsedNodes.nodes) {
      if (node.x < minX) minX = node.x;
      if (node.y < minY) minY = node.y;
      if (node.x > maxX) maxX = node.x;
      if (node.y > maxY) maxY = node.y;
    }
    const midX = (minX + maxX) / 2;
    const midY = (minY + maxY) / 2;
    const span = Math.max(1e-9, Math.max(maxX - minX, maxY - minY));
    const scaleToWorld = 32 / span;

    const nodes = parsedNodes.nodes.map((node, idx) => ({
      id: idx,
      x: node.x,
      y: node.y,
      metricX: (node.x - midX) * scaleToWorld,
      metricY: (node.y - midY) * scaleToWorld,
      isCenter: false,
      gx: null,
      gy: null,
      externalId: node.externalId,
      employee: node.employee,
      space2002: node.space2002,
      currentSpace: Number.isFinite(node.spaceByYear?.[1962]) && node.spaceByYear[1962] > 0
        ? node.spaceByYear[1962]
        : node.space2002,
      isRestricted: node.isRestricted,
      spaceByYear: { ...node.spaceByYear },
    }));

    const candidates = new Array(nodes.length);
    for (let i = 0; i < nodes.length; i += 1) {
      candidates[i] = [];
    }
    for (const edge of candidateEdges) {
      candidates[edge.a].push(edge.b);
      candidates[edge.b].push(edge.a);
    }

    const restrictedInternal = new Set([
      91, 87, 88, 90, 77, 93, 85, 84, 79, 94, 100, 103, 83,
      104, 82, 80, 96, 81, 101, 97, 89, 92, 98, 99, 102,
    ]);
    for (let i = 0; i < nodes.length; i += 1) {
      if (nodes[i].isRestricted || restrictedInternal.has(i)) {
        candidates[i] = [];
      }
    }

    const removals = [
      [10, 82], [14, 82], [19, 82], [64, 82],
      [19, 101], [30, 101], [37, 101], [31, 101],
      [44, 83], [50, 83], [54, 83], [68, 83],
    ];
    for (const [fromId, removeId] of removals) {
      if (fromId < 0 || fromId >= candidates.length) continue;
      candidates[fromId] = candidates[fromId].filter((id) => id !== removeId);
    }

    this.referenceEdgeSet = new Set();
    this.referenceEdges = referenceEdges.map((edge) => ({ ...edge }));
    for (const edge of referenceEdges) {
      this.referenceEdgeSet.add(edgeKey(edge.a, edge.b));
    }
    this.referenceEdgeCount = this.referenceEdgeSet.size;

    this.initializeGraph(nodes, candidates, [], "minneapolis");
    this.applyMinneapolisSpaceForRound(0);
  }

  applyMinneapolisSpaceForRound(round) {
    if (this.sourceMode !== "minneapolis") return;
    const year = 1962 + Math.min(Math.max(0, round), 40);
    for (const node of this.nodes) {
      const byYear = node.spaceByYear?.[year];
      if (Number.isFinite(byYear) && byYear > 0) {
        node.currentSpace = byYear;
      } else if (Number.isFinite(node.space2002) && node.space2002 > 0) {
        node.currentSpace = node.space2002;
      } else if (Number.isFinite(node.employee) && node.employee > 0) {
        node.currentSpace = node.employee * 240;
      } else {
        node.currentSpace = 0;
      }
    }
  }

  computeCenters() {
    const q = Math.trunc(this.params.gridSize / 4) * this.params.scale;
    const centers = [];

    if (this.params.scenario === "Single-center grid-like city") {
      centers.push([0, 0]);
    } else if (this.params.scenario === "Two-center grid-like city") {
      centers.push([-q, 0], [q, 0]);
    } else if (this.params.scenario === "Four-center grid-like city") {
      centers.push([-q, 0], [q, 0], [0, -q], [0, q]);
    } else if (this.params.scenario === "Nine-center grid-like city") {
      centers.push(
        [-q, 0], [q, 0], [0, -q], [0, q],
        [-q, q], [q, q], [0, 0], [q, -q], [-q, -q],
      );
    }

    return new Set(centers.map(([x, y]) => `${x},${y}`));
  }

  prepareRoundOrder() {
    if (this.nodes.length === 0) {
      this.roundOrder = [];
      this.roundOrderIndex = 0;
      return;
    }
    this.roundOrder = shuffledIds(this.nodes.length, this.rand);
    this.roundOrderIndex = 0;
  }

  isDone() {
    return this.round >= this.params.rounds;
  }

  hasEdge(a, b) {
    return this.edgeSet.has(edgeKey(a, b));
  }

  addEdge(a, b, explicitLength) {
    if (!Number.isInteger(a) || !Number.isInteger(b)) return false;
    if (a < 0 || b < 0 || a >= this.nodes.length || b >= this.nodes.length || a === b) return false;

    const key = edgeKey(a, b);
    if (this.edgeSet.has(key)) return false;

    const na = this.nodes[a];
    const nb = this.nodes[b];
    const derivedLength = distanceBetweenNodes(na, nb);
    const length = Number.isFinite(explicitLength) && explicitLength > 0 ? explicitLength : derivedLength;

    this.edgeSet.add(key);
    this.edges.push({ a, b, length });
    this.adj[a].set(b, length);
    this.adj[b].set(a, length);
    return true;
  }

  getDecisionProgress() {
    if (this.unsupported || this.nodes.length === 0) {
      return { completed: 0, total: 0 };
    }

    if (this.isDone()) {
      return { completed: this.nodes.length, total: this.nodes.length };
    }

    return {
      completed: this.roundOrderIndex,
      total: this.nodes.length,
    };
  }

  stepDecision() {
    if (this.unsupported || this.isDone()) {
      return { ok: false, reason: this.unsupported ? "unsupported" : "complete" };
    }

    if (this.roundOrder.length !== this.nodes.length) {
      this.prepareRoundOrder();
    }

    const sourceId = this.roundOrder[this.roundOrderIndex];
    this.roundOrderIndex += 1;

    const result = this.findBestCandidateDetailed(sourceId);
    let added = false;
    if (result.targetId !== null) {
      added = this.addEdge(sourceId, result.targetId);
    }

    let roundCompleted = false;
    let done = false;

    if (this.roundOrderIndex >= this.roundOrder.length) {
      roundCompleted = true;
      this.round += 1;
      if (!this.isDone() && this.sourceMode === "minneapolis") {
        this.applyMinneapolisSpaceForRound(this.round);
      }
      this.collectMetrics();
      done = this.isDone();
      if (!done) {
        this.prepareRoundOrder();
      }
    }

    this.lastDecision = {
      sourceId,
      targetId: result.targetId,
      gain: result.gain,
      added,
      roundCompleted,
      done,
    };

    return {
      ok: true,
      roundCompleted,
      done,
      decision: this.lastDecision,
    };
  }

  stepRound() {
    if (this.unsupported || this.isDone()) return false;

    const roundStart = this.round;
    while (!this.isDone() && this.round === roundStart) {
      const result = this.stepDecision();
      if (!result.ok) break;
    }

    return this.round > roundStart;
  }

  findBestCandidateDetailed(sourceId) {
    const baseline = this.computeAccessibility(sourceId, null);
    let bestTarget = null;
    let bestGain = -INF;

    for (const targetId of this.candidates[sourceId]) {
      if (this.hasEdge(sourceId, targetId)) continue;
      const withEdge = this.computeAccessibility(sourceId, targetId);
      const cost = this.sourceMode === "minneapolis"
        ? distanceBetweenNodes(this.nodes[sourceId], this.nodes[targetId]) * this.params.unitedgecost
        : this.params.newedgecost;
      const gain = withEdge - baseline - cost;
      if (gain > bestGain) {
        bestGain = gain;
        bestTarget = targetId;
      }
    }

    if (bestTarget !== null && bestGain > 0) {
      return { targetId: bestTarget, gain: bestGain };
    }

    return { targetId: null, gain: bestGain };
  }

  computeAccessibility(sourceId, extraNeighborId) {
    const dist = this.shortestPathDistances(sourceId, extraNeighborId);
    let revenue = 0;

    for (let j = 0; j < dist.length; j += 1) {
      const d = dist[j];
      if (j === sourceId || !Number.isFinite(d) || d <= 0) continue;
      let value;
      if (this.sourceMode === "minneapolis") {
        const beta = Number.isFinite(this.nodes[j].currentSpace) ? (this.nodes[j].currentSpace / 240) : 0;
        value = this.params.unitbenefit * beta;
      } else {
        value = this.nodes[j].isCenter ? this.params.wCenter : this.params.w;
      }
      revenue += value * Math.pow(d, -this.params.delta);
    }

    return revenue;
  }

  shortestPathDistances(sourceId, extraNeighborId) {
    const n = this.nodes.length;
    const dist = new Array(n).fill(INF);
    const used = new Array(n).fill(false);

    dist[sourceId] = 0;

    let extraLength = null;
    if (extraNeighborId !== null) {
      extraLength = distanceBetweenNodes(this.nodes[sourceId], this.nodes[extraNeighborId]);
    }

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

      for (const [v, length] of this.adj[u]) {
        const nd = dist[u] + length;
        if (nd < dist[v]) {
          dist[v] = nd;
        }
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

  collectMetrics() {
    if (this.unsupported) {
      this.lastMetrics = {
        connectedNodes: 0,
        links: 0,
        meshedness: 0,
        avgDegree: 0,
        degreeCounts: [],
        skywayMatch: 0,
        skywayCoverage: 0,
      };
      this.history.connectedNodes.push(0);
      this.history.links.push(0);
      this.history.meshedness.push(0);
      this.history.avgDegree.push(0);
      this.history.skywayMatch.push(0);
      this.history.skywayCoverage.push(0);
      return;
    }

    const degrees = this.adj.map((neighbors) => neighbors.size);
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

    const degreeCounts = new Array(maxDegree + 1).fill(0);
    for (const deg of degrees) {
      if (deg > 0) degreeCounts[deg] += 1;
    }

    const n = this.nodes.length;
    const m = this.edges.length;
    const meshednessDen = (2 * n) - 5;
    const meshedness = meshednessDen !== 0 ? (m - n + 1) / meshednessDen : 0;
    const avgDegree = connectedNodes > 0 ? sumDegree / connectedNodes : 0;
    let skywayMatch = 0;
    let skywayCoverage = 0;
    if (this.referenceEdgeCount > 0) {
      let overlap = 0;
      for (const edge of this.edges) {
        if (this.referenceEdgeSet.has(edgeKey(edge.a, edge.b))) {
          overlap += 1;
        }
      }
      skywayMatch = m > 0 ? overlap / m : 0;
      skywayCoverage = overlap / this.referenceEdgeCount;
    }

    this.lastMetrics = {
      connectedNodes,
      links: m,
      meshedness,
      avgDegree,
      degreeCounts,
      skywayMatch,
      skywayCoverage,
    };

    this.history.connectedNodes.push(connectedNodes);
    this.history.links.push(m);
    this.history.meshedness.push(meshedness);
    this.history.avgDegree.push(avgDegree);
    this.history.skywayMatch.push(skywayMatch);
    this.history.skywayCoverage.push(skywayCoverage);
  }

  serializeState() {
    return {
      params: { ...this.params },
      round: this.round,
      unsupported: this.unsupported,
      sourceMode: this.sourceMode,
      referenceEdges: Array.from(this.referenceEdgeSet),
      referenceEdgeCount: this.referenceEdgeCount,
      referenceEdgeList: this.referenceEdges.map((edge) => ({ ...edge })),
      nodes: this.nodes.map((node) => ({ ...node })),
      candidates: this.candidates.map((arr) => arr.slice()),
      edges: this.edges.map((edge) => ({ ...edge })),
      roundOrder: this.roundOrder.slice(),
      roundOrderIndex: this.roundOrderIndex,
      lastDecision: this.lastDecision ? { ...this.lastDecision } : null,
      history: {
        connectedNodes: this.history.connectedNodes.slice(),
        links: this.history.links.slice(),
        meshedness: this.history.meshedness.slice(),
        avgDegree: this.history.avgDegree.slice(),
        skywayMatch: this.history.skywayMatch.slice(),
        skywayCoverage: this.history.skywayCoverage.slice(),
      },
      lastMetrics: {
        connectedNodes: this.lastMetrics.connectedNodes,
        links: this.lastMetrics.links,
        meshedness: this.lastMetrics.meshedness,
        avgDegree: this.lastMetrics.avgDegree,
        degreeCounts: this.lastMetrics.degreeCounts.slice(),
        skywayMatch: this.lastMetrics.skywayMatch,
        skywayCoverage: this.lastMetrics.skywayCoverage,
      },
    };
  }

  loadState(state) {
    this.params = { ...state.params };
    this.round = state.round;
    this.unsupported = state.unsupported;
    this.sourceMode = state.sourceMode;
    this.referenceEdgeSet = new Set((state.referenceEdges || []).map((value) => String(value)));
    this.referenceEdgeCount = Number(state.referenceEdgeCount) || 0;
    this.referenceEdges = (state.referenceEdgeList || []).map((edge) => ({ ...edge }));

    this.nodes = state.nodes.map((node) => ({ ...node }));
    this.candidates = state.candidates.map((arr) => arr.slice());
    this.edges = state.edges.map((edge) => ({ ...edge }));

    this.edgeSet = new Set();
    this.adj = new Array(this.nodes.length);
    for (let i = 0; i < this.nodes.length; i += 1) {
      this.adj[i] = new Map();
    }

    for (const edge of this.edges) {
      const key = edgeKey(edge.a, edge.b);
      this.edgeSet.add(key);
      this.adj[edge.a].set(edge.b, edge.length);
      this.adj[edge.b].set(edge.a, edge.length);
    }

    this.roundOrder = state.roundOrder.slice();
    this.roundOrderIndex = state.roundOrderIndex;
    this.lastDecision = state.lastDecision ? { ...state.lastDecision } : null;
    this.history = {
      connectedNodes: state.history.connectedNodes.slice(),
      links: state.history.links.slice(),
      meshedness: state.history.meshedness.slice(),
      avgDegree: state.history.avgDegree.slice(),
      skywayMatch: (state.history.skywayMatch || []).slice(),
      skywayCoverage: (state.history.skywayCoverage || []).slice(),
    };
    this.lastMetrics = {
      connectedNodes: state.lastMetrics.connectedNodes,
      links: state.lastMetrics.links,
      meshedness: state.lastMetrics.meshedness,
      avgDegree: state.lastMetrics.avgDegree,
      degreeCounts: state.lastMetrics.degreeCounts.slice(),
      skywayMatch: Number(state.lastMetrics.skywayMatch) || 0,
      skywayCoverage: Number(state.lastMetrics.skywayCoverage) || 0,
    };
  }

  exportGMNSNodeCsv() {
    const header = ["node_id", "x_coord", "y_coord", "node_type", "is_center"];
    const lines = [header.join(",")];

    for (const node of this.nodes) {
      lines.push([
        safeCsv(node.externalId),
        safeCsv(node.x),
        safeCsv(node.y),
        safeCsv(node.isCenter ? "center" : "ordinary"),
        safeCsv(node.isCenter ? 1 : 0),
      ].join(","));
    }

    return lines.join("\n") + "\n";
  }

  exportGMNSLinkCsv() {
    const header = [
      "link_id",
      "from_node_id",
      "to_node_id",
      "length",
      "lanes",
      "capacity",
      "free_speed",
      "facility_type",
      "directed",
    ];
    const lines = [header.join(",")];

    let linkId = 1;
    for (const edge of this.edges) {
      const from = this.nodes[edge.a].externalId;
      const to = this.nodes[edge.b].externalId;
      const length = this.sourceMode === "minneapolis"
        ? geometricDistanceBetweenNodes(this.nodes[edge.a], this.nodes[edge.b])
        : (Number.isFinite(edge.length) ? edge.length : distanceBetweenNodes(this.nodes[edge.a], this.nodes[edge.b]));

      lines.push([
        safeCsv(linkId++),
        safeCsv(from),
        safeCsv(to),
        safeCsv(Number(length.toFixed(6))),
        safeCsv(1),
        safeCsv(9999),
        safeCsv(1),
        safeCsv("local"),
        safeCsv(1),
      ].join(","));

      lines.push([
        safeCsv(linkId++),
        safeCsv(to),
        safeCsv(from),
        safeCsv(Number(length.toFixed(6))),
        safeCsv(1),
        safeCsv(9999),
        safeCsv(1),
        safeCsv("local"),
        safeCsv(1),
      ].join(","));
    }

    return lines.join("\n") + "\n";
  }
}

const ui = {
  setupBtn: document.getElementById("setup-btn"),
  startBtn: document.getElementById("start-btn"),
  pauseBtn: document.getElementById("pause-btn"),
  stepNodeBackBtn: document.getElementById("step-node-back-btn"),
  stepNodeForwardBtn: document.getElementById("step-node-forward-btn"),
  stepRoundBackBtn: document.getElementById("step-round-back-btn"),
  stepRoundForwardBtn: document.getElementById("step-round-forward-btn"),
  scenario: document.getElementById("scenario"),
  rounds: document.getElementById("rounds"),
  stepsPerFrame: document.getElementById("steps-per-frame"),
  seed: document.getElementById("seed"),
  delta: document.getElementById("delta"),
  gridSize: document.getElementById("grid-size"),
  scale: document.getElementById("scale"),
  newedgecost: document.getElementById("newedgecost"),
  wCenter: document.getElementById("w-center"),
  w: document.getElementById("w"),
  unitedgecost: document.getElementById("unitedgecost"),
  unitbenefit: document.getElementById("unitbenefit"),
  gmnsBaseName: document.getElementById("gmns-base-name"),
  gmnsNodeFile: document.getElementById("gmns-node-file"),
  gmnsLinkFile: document.getElementById("gmns-link-file"),
  gmnsIgnoreLinks: document.getElementById("gmns-ignore-links"),
  applyJournalDefaultsBtn: document.getElementById("apply-journal-defaults-btn"),
  loadMinneapolisArticleBtn: document.getElementById("load-minneapolis-article-btn"),
  loadGmnsBtn: document.getElementById("load-gmns-btn"),
  loadMinneapolisSkywayBtn: document.getElementById("load-minneapolis-skyway-btn"),
  loadMinneapolisCompleteBtn: document.getElementById("load-minneapolis-complete-btn"),
  exportGmnsNodeBtn: document.getElementById("export-gmns-node-btn"),
  exportGmnsLinkBtn: document.getElementById("export-gmns-link-btn"),
  gridGroup: document.getElementById("grid-group"),
  skywayGroup: document.getElementById("skyway-group"),
  statusText: document.getElementById("status-text"),
  roundText: document.getElementById("round-text"),
  decisionText: document.getElementById("decision-text"),
  noteText: document.getElementById("note-text"),
  mConnected: document.getElementById("m-connected"),
  mLinks: document.getElementById("m-links"),
  mMeshed: document.getElementById("m-meshed"),
  mDegree: document.getElementById("m-degree"),
  mMatch: document.getElementById("m-match"),
  mCoverage: document.getElementById("m-coverage"),
  worldCanvas: document.getElementById("world-canvas"),
  trendCanvas: document.getElementById("trend-canvas"),
  histCanvas: document.getElementById("hist-canvas"),
  values: {
    rounds: document.getElementById("rounds-value"),
    stepsPerFrame: document.getElementById("steps-per-frame-value"),
    delta: document.getElementById("delta-value"),
    gridSize: document.getElementById("grid-size-value"),
    scale: document.getElementById("scale-value"),
    newedgecost: document.getElementById("newedgecost-value"),
    wCenter: document.getElementById("w-center-value"),
    w: document.getElementById("w-value"),
    unitedgecost: document.getElementById("unitedgecost-value"),
    unitbenefit: document.getElementById("unitbenefit-value"),
  },
};

const worldCtx = ui.worldCanvas.getContext("2d");
const trendCtx = ui.trendCanvas.getContext("2d");
const histCtx = ui.histCanvas.getContext("2d");

const app = {
  model: null,
  running: false,
  rafId: 0,
  rng: Math.random,
  rngEngine: null,
  snapshots: [],
  snapshotIndex: -1,
  stickyNote: "",
};

function normalizeScenarioValue(value) {
  if (value === SCENARIO_SKYWAY_LEGACY) return SCENARIO_SKYWAY;
  return value;
}

function prepareCanvas(canvas, ctx) {
  const dpr = window.devicePixelRatio || 1;
  const rect = canvas.getBoundingClientRect();
  const width = Math.max(1, Math.round(rect.width));
  const height = Math.max(1, Math.round(rect.height));
  const pixelWidth = Math.max(1, Math.round(width * dpr));
  const pixelHeight = Math.max(1, Math.round(height * dpr));

  if (canvas.width !== pixelWidth || canvas.height !== pixelHeight) {
    canvas.width = pixelWidth;
    canvas.height = pixelHeight;
  }

  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  return { width, height };
}

function formatNumber(value, digits = 2) {
  if (!Number.isFinite(value)) return "0";
  return value.toFixed(digits);
}

function snapshotMetaFromModel(model) {
  const progress = model.getDecisionProgress();
  return {
    round: model.round,
    decisionCompleted: progress.completed,
    decisionTotal: progress.total,
  };
}

function captureSnapshot() {
  if (!app.model) return;
  const snapshot = {
    modelState: app.model.serializeState(),
    rngState: app.rngEngine ? app.rngEngine.getState() : null,
    ...snapshotMetaFromModel(app.model),
  };

  if (app.snapshotIndex < app.snapshots.length - 1) {
    app.snapshots = app.snapshots.slice(0, app.snapshotIndex + 1);
  }

  app.snapshots.push(snapshot);
  app.snapshotIndex = app.snapshots.length - 1;
}

function restoreSnapshot(index) {
  if (!app.model) return false;
  if (index < 0 || index >= app.snapshots.length) return false;

  const snapshot = app.snapshots[index];
  if (app.rngEngine && Number.isFinite(snapshot.rngState)) {
    app.rngEngine.setState(snapshot.rngState);
  }
  app.model.loadState(snapshot.modelState);
  app.snapshotIndex = index;
  return true;
}

function stepNodeBackward() {
  if (!app.model) return false;
  if (app.snapshotIndex <= 0) return false;
  return restoreSnapshot(app.snapshotIndex - 1);
}

function stepNodeForward(options = {}) {
  const render = options.render !== false;
  if (!app.model) initializeModel();
  if (!app.model || app.model.unsupported) return false;

  if (app.snapshotIndex < app.snapshots.length - 1) {
    const ok = restoreSnapshot(app.snapshotIndex + 1);
    if (ok && render) renderAll();
    return ok;
  }

  const result = app.model.stepDecision();
  if (!result.ok) return false;
  captureSnapshot();
  if (render) renderAll();
  return true;
}

function stepRoundForward(options = {}) {
  const render = options.render !== false;
  if (!app.model) initializeModel();
  if (!app.model || app.model.unsupported) return false;

  const currentRound = app.model.round;

  if (app.snapshotIndex < app.snapshots.length - 1) {
    for (let i = app.snapshotIndex + 1; i < app.snapshots.length; i += 1) {
      const snap = app.snapshots[i];
      if (snap.round > currentRound || (snap.round === currentRound + 1 && snap.decisionCompleted === 0)) {
        const ok = restoreSnapshot(i);
        if (ok && render) renderAll();
        return ok;
      }
    }
  }

  let progressed = false;
  while (!app.model.isDone() && app.model.round === currentRound) {
    const ok = stepNodeForward({ render: false });
    if (!ok) break;
    progressed = true;
  }

  if (render) renderAll();
  return progressed;
}

function stepRoundBackward() {
  if (!app.model) return false;
  const currentRound = app.model.round;
  if (currentRound <= 0 && app.snapshotIndex <= 0) return false;

  const targetRound = Math.max(0, currentRound - 1);
  let bestIndex = -1;

  for (let i = app.snapshotIndex - 1; i >= 0; i -= 1) {
    const snap = app.snapshots[i];
    if (snap.round === targetRound && snap.decisionCompleted === 0) {
      bestIndex = i;
      break;
    }
  }

  if (bestIndex < 0) {
    for (let i = app.snapshotIndex - 1; i >= 0; i -= 1) {
      const snap = app.snapshots[i];
      if (snap.round <= targetRound) {
        bestIndex = i;
        break;
      }
    }
  }

  if (bestIndex < 0) return false;
  return restoreSnapshot(bestIndex);
}

function getParamsFromUI() {
  return {
    scenario: normalizeScenarioValue(ui.scenario.value),
    rounds: Number(ui.rounds.value),
    delta: Number(ui.delta.value),
    gridSize: Number(ui.gridSize.value),
    scale: Number(ui.scale.value),
    newedgecost: Number(ui.newedgecost.value),
    wCenter: Number(ui.wCenter.value),
    w: Number(ui.w.value),
    unitedgecost: Number(ui.unitedgecost.value),
    unitbenefit: Number(ui.unitbenefit.value),
  };
}

function syncValueLabels() {
  ui.values.rounds.textContent = ui.rounds.value;
  ui.values.stepsPerFrame.textContent = ui.stepsPerFrame.value;
  ui.values.delta.textContent = Number(ui.delta.value).toFixed(2);
  ui.values.gridSize.textContent = ui.gridSize.value;
  ui.values.scale.textContent = Number(ui.scale.value).toFixed(1);
  ui.values.newedgecost.textContent = ui.newedgecost.value;
  ui.values.wCenter.textContent = ui.wCenter.value;
  ui.values.w.textContent = ui.w.value;
  ui.values.unitedgecost.textContent = Number(ui.unitedgecost.value).toFixed(0);
  ui.values.unitbenefit.textContent = Number(ui.unitbenefit.value).toFixed(2);
}

function syncScenarioVisibility() {
  const isSkyway = normalizeScenarioValue(ui.scenario.value) === SCENARIO_SKYWAY;
  ui.gridGroup.style.opacity = isSkyway ? "0.45" : "1";
  ui.gridGroup.style.pointerEvents = isSkyway ? "none" : "auto";
  ui.skywayGroup.style.opacity = isSkyway ? "1" : "0.7";
}

function buildNoteText() {
  if (!app.model) return app.stickyNote;

  if (app.model.unsupported) {
    return "Scenario is not available.";
  }

  if (app.model.lastDecision) {
    const d = app.model.lastDecision;
    const fromId = d.sourceId + 1;
    const toId = d.targetId !== null ? d.targetId + 1 : "none";
    const gain = Number.isFinite(d.gain) ? formatNumber(d.gain, 3) : "n/a";
    return `Last decision: node ${fromId} -> ${toId} (gain ${gain})${d.roundCompleted ? " | round complete" : ""}`;
  }

  if (app.model.sourceMode === "gmns") {
    if (app.model.edges.length === 0) {
      return "GMNS node geometry loaded without seed links. Growth will build links from scratch.";
    }
    return "GMNS network loaded with seed links. Growth continues from this connected baseline.";
  }

  if (app.model.sourceMode === "minneapolis") {
    return "Minneapolis article baseline: candidates from complete downtown links, growth from empty simulated skyways.";
  }

  return app.stickyNote;
}

function applyJournalDefaults() {
  ui.scenario.value = SCENARIO_SKYWAY;
  ui.delta.value = "0.68";
  ui.rounds.value = "45";
  ui.unitedgecost.value = "320";
  ui.unitbenefit.value = "1.40";
  syncValueLabels();
  syncScenarioVisibility();
}

function getEmbeddedMinneapolisGmns() {
  const embedded = window.ANGIE_MINNEAPOLIS_GMNS;
  if (!embedded) {
    throw new Error(
      "Embedded Minneapolis GMNS data is missing. " +
      "Ensure web/minneapolis-gmns-data.js is present and loaded.",
    );
  }
  return embedded;
}

function initializeMinneapolisArticleModel(model) {
  const embedded = getEmbeddedMinneapolisGmns();
  if (!embedded.skyway_node || !embedded.skyway_link || !embedded.complete_link) {
    throw new Error("Embedded Minneapolis article baseline data is incomplete.");
  }
  model.loadMinneapolisFromGMNS(embedded.skyway_node, embedded.skyway_link, embedded.complete_link);
}

function initializeModel() {
  stopAnimation();

  const parsedSeed = parseSeed(ui.seed.value);
  const effectiveSeed = parsedSeed === null
    ? Math.floor(Math.random() * 0xffffffff)
    : (parsedSeed >>> 0);
  app.rngEngine = createRngEngine(effectiveSeed);
  app.rng = () => app.rngEngine.next();

  const params = getParamsFromUI();
  params.gridSize = clamp(params.gridSize | 1, 3, 25);

  app.model = new AngieModel(params, app.rng);
  if (params.scenario === SCENARIO_SKYWAY) {
    initializeMinneapolisArticleModel(app.model);
  } else {
    app.model.setup();
  }
  app.snapshots = [];
  app.snapshotIndex = -1;
  captureSnapshot();

  app.stickyNote = "";
  ui.statusText.textContent = "Status: ready";
  renderAll();
}

function stopAnimation() {
  app.running = false;
  if (app.rafId) {
    cancelAnimationFrame(app.rafId);
    app.rafId = 0;
  }
}

function runFrame() {
  if (!app.running || !app.model) return;

  const steps = Number(ui.stepsPerFrame.value);
  for (let i = 0; i < steps; i += 1) {
    const progressed = stepRoundForward({ render: false });
    if (!progressed) {
      app.running = false;
      ui.statusText.textContent = "Status: completed";
      break;
    }
  }

  renderAll();

  if (app.running) {
    app.rafId = requestAnimationFrame(runFrame);
  }
}

function startAnimation() {
  if (!app.model) initializeModel();
  if (!app.model || app.model.unsupported) return;
  if (app.model.isDone()) return;

  if (!app.running) {
    app.running = true;
    ui.statusText.textContent = "Status: running";
    app.rafId = requestAnimationFrame(runFrame);
  }
}

function stepRoundOnce() {
  if (!app.model) initializeModel();
  if (!app.model || app.model.unsupported) return;

  const progressed = stepRoundForward({ render: false });
  ui.statusText.textContent = progressed ? "Status: stepped round" : "Status: completed";
  renderAll();
}

function stepNodeOnce() {
  if (!app.model) initializeModel();
  if (!app.model || app.model.unsupported) return;

  const progressed = stepNodeForward({ render: false });
  ui.statusText.textContent = progressed ? "Status: stepped node" : "Status: completed";
  renderAll();
}

async function loadGmnsFromInputs() {
  const nodeFile = ui.gmnsNodeFile.files?.[0];
  const linkFile = ui.gmnsLinkFile.files?.[0];
  const ignoreLinks = Boolean(ui.gmnsIgnoreLinks?.checked);

  if (!nodeFile) {
    throw new Error("Select a GMNS node.csv file.");
  }
  if (!ignoreLinks && !linkFile) {
    throw new Error("Select GMNS link.csv or enable node-only load mode.");
  }

  if (!app.model) {
    initializeModel();
  }

  const nodeText = await nodeFile.text();
  const linkText = linkFile ? await linkFile.text() : "";
  app.model.loadFromGMNS(nodeText, linkText, { ignoreLinks });
  app.snapshots = [];
  app.snapshotIndex = -1;
  captureSnapshot();

  const modeLabel = ignoreLinks ? "nodes only" : "nodes + links";
  const linkLabel = linkFile ? ` + ${linkFile.name}` : "";
  app.stickyNote = `Loaded GMNS (${modeLabel}): ${nodeFile.name}${linkLabel}`;
  ui.statusText.textContent = "Status: GMNS loaded";
  renderAll();
}

async function loadBundledMinneapolisGmns(kind) {
  const embedded = getEmbeddedMinneapolisGmns();

  const isComplete = kind === "complete";
  const base = isComplete ? "minneapolis-complete" : "minneapolis-skyway";
  const nodeText = isComplete ? embedded.complete_node : embedded.skyway_node;
  const linkText = isComplete ? embedded.complete_link : embedded.skyway_link;
  if (!nodeText || !linkText) {
    throw new Error(`Embedded ${base} GMNS data is incomplete.`);
  }

  if (!app.model) {
    initializeModel();
  }

  app.model.loadFromGMNS(nodeText, linkText, { ignoreLinks: false });
  app.snapshots = [];
  app.snapshotIndex = -1;
  captureSnapshot();
  app.stickyNote = `Loaded bundled ${base} GMNS network (nodes + links).`;
  ui.statusText.textContent = "Status: Minneapolis seeded GMNS loaded";
  renderAll();
}

function exportNodeGmns() {
  if (!app.model || app.model.unsupported) {
    throw new Error("Setup or load a network before exporting GMNS.");
  }

  const base = sanitizeBaseName(ui.gmnsBaseName.value);
  const text = app.model.exportGMNSNodeCsv();
  triggerTextDownload(`${base}-node.csv`, text);
  app.stickyNote = `Exported ${base}-node.csv`;
  renderAll();
}

function exportLinkGmns() {
  if (!app.model || app.model.unsupported) {
    throw new Error("Setup or load a network before exporting GMNS.");
  }

  const base = sanitizeBaseName(ui.gmnsBaseName.value);
  const text = app.model.exportGMNSLinkCsv();
  triggerTextDownload(`${base}-link.csv`, text);
  app.stickyNote = `Exported ${base}-link.csv`;
  renderAll();
}

function drawWorld() {
  const ctx = worldCtx;
  const { width, height } = prepareCanvas(ui.worldCanvas, ctx);

  ctx.clearRect(0, 0, width, height);

  if (!app.model || app.model.unsupported || app.model.nodes.length === 0) {
    ctx.fillStyle = "#556773";
    ctx.font = "600 20px IBM Plex Sans, sans-serif";
    ctx.textAlign = "center";
    ctx.fillText("Setup a scenario to visualize network growth.", width / 2, height / 2);
    return;
  }

  const nodes = app.model.nodes;
  let minX = INF;
  let minY = INF;
  let maxX = -INF;
  let maxY = -INF;

  for (const n of nodes) {
    if (n.x < minX) minX = n.x;
    if (n.x > maxX) maxX = n.x;
    if (n.y < minY) minY = n.y;
    if (n.y > maxY) maxY = n.y;
  }

  const pad = 48;
  const spanX = Math.max(1, maxX - minX);
  const spanY = Math.max(1, maxY - minY);
  const sx = (width - pad * 2) / spanX;
  const sy = (height - pad * 2) / spanY;
  const scale = Math.min(sx, sy);

  const toPx = (x, y) => {
    const px = pad + ((x - minX) * scale);
    const py = height - (pad + ((y - minY) * scale));
    return [px, py];
  };

  ctx.strokeStyle = "rgba(95, 113, 123, 0.2)";
  ctx.lineWidth = 1;
  for (const n of nodes) {
    const [x, y] = toPx(n.x, n.y);
    ctx.beginPath();
    ctx.moveTo(x - 3, y);
    ctx.lineTo(x + 3, y);
    ctx.moveTo(x, y - 3);
    ctx.lineTo(x, y + 3);
    ctx.stroke();
  }

  if (app.model.sourceMode === "minneapolis" && app.model.referenceEdges.length > 0) {
    ctx.strokeStyle = "rgba(70, 70, 70, 0.18)";
    ctx.lineWidth = 1.4;
    for (const edge of app.model.referenceEdges) {
      const na = nodes[edge.a];
      const nb = nodes[edge.b];
      if (!na || !nb) continue;
      const [x1, y1] = toPx(na.x, na.y);
      const [x2, y2] = toPx(nb.x, nb.y);
      ctx.beginPath();
      ctx.moveTo(x1, y1);
      ctx.lineTo(x2, y2);
      ctx.stroke();
    }
  }

  ctx.strokeStyle = "#c3682b";
  ctx.lineWidth = 2.1;
  for (const edge of app.model.edges) {
    const na = nodes[edge.a];
    const nb = nodes[edge.b];
    const [x1, y1] = toPx(na.x, na.y);
    const [x2, y2] = toPx(nb.x, nb.y);
    ctx.beginPath();
    ctx.moveTo(x1, y1);
    ctx.lineTo(x2, y2);
    ctx.stroke();
  }

  for (const n of nodes) {
    const [x, y] = toPx(n.x, n.y);
    const degree = app.model.adj[n.id].size;
    const r = n.isCenter ? 5 : (degree > 0 ? 4 : 3);

    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fillStyle = n.isCenter ? "#d0482c" : (degree > 0 ? "#2f8e5b" : "#7da88f");
    ctx.fill();

    if (n.isCenter) {
      ctx.strokeStyle = "#912916";
      ctx.lineWidth = 1;
      ctx.stroke();
    }
  }

  if (app.model.lastDecision) {
    const d = app.model.lastDecision;
    const source = nodes[d.sourceId];
    if (source) {
      const [sxPx, syPx] = toPx(source.x, source.y);
      ctx.beginPath();
      ctx.arc(sxPx, syPx, 9, 0, Math.PI * 2);
      ctx.strokeStyle = "#3d66a1";
      ctx.lineWidth = 2;
      ctx.stroke();
    }

    if (d.targetId !== null) {
      const target = nodes[d.targetId];
      if (target) {
        const [txPx, tyPx] = toPx(target.x, target.y);
        ctx.beginPath();
        ctx.arc(txPx, tyPx, 9, 0, Math.PI * 2);
        ctx.strokeStyle = "#b97820";
        ctx.lineWidth = 2;
        ctx.stroke();
      }
    }
  }
}

function drawTrendChart() {
  const ctx = trendCtx;
  const { width, height } = prepareCanvas(ui.trendCanvas, ctx);
  ctx.clearRect(0, 0, width, height);

  ctx.fillStyle = "#284357";
  ctx.font = "600 13px IBM Plex Sans, sans-serif";
  ctx.fillText("Connected nodes and links by round", 12, 18);

  if (!app.model || app.model.unsupported) return;

  const connected = app.model.history.connectedNodes;
  const links = app.model.history.links;
  if (connected.length <= 1) return;

  const maxY = Math.max(1, ...connected, ...links);

  const padL = 42;
  const padR = 16;
  const padT = 26;
  const padB = 26;
  const w = width - padL - padR;
  const h = height - padT - padB;

  ctx.strokeStyle = "#d0d8de";
  ctx.lineWidth = 1;
  ctx.strokeRect(padL, padT, w, h);

  function drawSeries(values, color) {
    ctx.strokeStyle = color;
    ctx.lineWidth = 2;
    ctx.beginPath();
    for (let i = 0; i < values.length; i += 1) {
      const x = padL + (i / (values.length - 1)) * w;
      const y = padT + h - ((values[i] / maxY) * h);
      if (i === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    }
    ctx.stroke();
  }

  drawSeries(connected, "#1f8f66");
  drawSeries(links, "#ca5e21");

  ctx.fillStyle = "#1f8f66";
  ctx.fillRect(width - 192, 10, 10, 10);
  ctx.fillStyle = "#36566f";
  ctx.font = "12px IBM Plex Sans, sans-serif";
  ctx.fillText("Connected", width - 176, 19);

  ctx.fillStyle = "#ca5e21";
  ctx.fillRect(width - 102, 10, 10, 10);
  ctx.fillStyle = "#36566f";
  ctx.fillText("Links", width - 86, 19);
}

function drawHistogram() {
  const ctx = histCtx;
  const { width, height } = prepareCanvas(ui.histCanvas, ctx);
  ctx.clearRect(0, 0, width, height);

  ctx.fillStyle = "#284357";
  ctx.font = "600 13px IBM Plex Sans, sans-serif";
  ctx.fillText("Degree distribution (current round)", 12, 18);

  if (!app.model || app.model.unsupported) return;

  const counts = app.model.lastMetrics.degreeCounts;
  if (!counts || counts.length <= 1) return;

  const maxCount = Math.max(1, ...counts);
  const padL = 44;
  const padR = 16;
  const padT = 26;
  const padB = 28;
  const w = width - padL - padR;
  const h = height - padT - padB;

  ctx.strokeStyle = "#d0d8de";
  ctx.lineWidth = 1;
  ctx.strokeRect(padL, padT, w, h);

  const bins = counts.length - 1;
  const barGap = 4;
  const barWidth = Math.max(4, (w - barGap * (bins + 1)) / Math.max(1, bins));

  for (let degree = 1; degree < counts.length; degree += 1) {
    const count = counts[degree];
    const x = padL + barGap + (degree - 1) * (barWidth + barGap);
    const barHeight = (count / maxCount) * h;
    const y = padT + h - barHeight;

    ctx.fillStyle = "#7ea3bf";
    ctx.fillRect(x, y, barWidth, barHeight);

    ctx.fillStyle = "#506b80";
    ctx.font = "11px IBM Plex Sans, sans-serif";
    ctx.textAlign = "center";
    ctx.fillText(String(degree), x + barWidth / 2, height - 10);
  }

  ctx.textAlign = "start";
}

function renderMonitors() {
  if (!app.model) {
    ui.mConnected.textContent = "0";
    ui.mLinks.textContent = "0";
    ui.mMeshed.textContent = "0";
    ui.mDegree.textContent = "0";
    ui.mMatch.textContent = "0%";
    ui.mCoverage.textContent = "0%";
    ui.roundText.textContent = "Round: 0 / 0";
    ui.decisionText.textContent = "Decision: 0 / 0";
    ui.noteText.textContent = app.stickyNote;
    return;
  }

  const m = app.model.lastMetrics;
  const progress = app.model.getDecisionProgress();

  ui.mConnected.textContent = String(m.connectedNodes);
  ui.mLinks.textContent = String(m.links);
  ui.mMeshed.textContent = formatNumber(m.meshedness, 3);
  ui.mDegree.textContent = formatNumber(m.avgDegree, 3);
  ui.mMatch.textContent = `${formatNumber((m.skywayMatch || 0) * 100, 1)}%`;
  ui.mCoverage.textContent = `${formatNumber((m.skywayCoverage || 0) * 100, 1)}%`;
  ui.roundText.textContent = `Round: ${app.model.round} / ${app.model.params.rounds}`;
  ui.decisionText.textContent = `Decision: ${progress.completed} / ${progress.total}`;
  ui.noteText.textContent = buildNoteText();
}

function renderAll() {
  renderMonitors();
  drawWorld();
  drawTrendChart();
  drawHistogram();
}

function handleError(error, fallbackStatus = "Status: error") {
  const message = error instanceof Error ? error.message : String(error);
  ui.statusText.textContent = fallbackStatus;
  app.stickyNote = message;
  renderAll();
}

function bindEvents() {
  ui.setupBtn.addEventListener("click", () => {
    try {
      initializeModel();
    } catch (error) {
      handleError(error);
    }
  });

  ui.startBtn.addEventListener("click", () => {
    try {
      startAnimation();
    } catch (error) {
      handleError(error);
    }
  });

  ui.pauseBtn.addEventListener("click", () => {
    stopAnimation();
    if (app.model) ui.statusText.textContent = "Status: paused";
    renderAll();
  });

  ui.stepRoundForwardBtn.addEventListener("click", () => {
    try {
      stopAnimation();
      stepRoundOnce();
    } catch (error) {
      handleError(error);
    }
  });

  ui.stepRoundBackBtn.addEventListener("click", () => {
    try {
      stopAnimation();
      const moved = stepRoundBackward();
      ui.statusText.textContent = moved ? "Status: stepped round backward" : "Status: at earliest round";
      renderAll();
    } catch (error) {
      handleError(error);
    }
  });

  ui.stepNodeForwardBtn.addEventListener("click", () => {
    try {
      stopAnimation();
      stepNodeOnce();
    } catch (error) {
      handleError(error);
    }
  });

  ui.stepNodeBackBtn.addEventListener("click", () => {
    try {
      stopAnimation();
      const moved = stepNodeBackward();
      ui.statusText.textContent = moved ? "Status: stepped node backward" : "Status: at earliest decision";
      renderAll();
    } catch (error) {
      handleError(error);
    }
  });

  ui.loadGmnsBtn.addEventListener("click", async () => {
    try {
      stopAnimation();
      await loadGmnsFromInputs();
    } catch (error) {
      handleError(error, "Status: GMNS load failed");
    }
  });

  ui.applyJournalDefaultsBtn.addEventListener("click", () => {
    try {
      applyJournalDefaults();
      ui.statusText.textContent = "Status: journal defaults applied";
      app.stickyNote = "Journal defaults set: delta=0.68, rounds=45, unitedgecost=320, unitbenefit=1.40";
      renderAll();
    } catch (error) {
      handleError(error, "Status: defaults apply failed");
    }
  });

  ui.loadMinneapolisArticleBtn.addEventListener("click", () => {
    try {
      stopAnimation();
      applyJournalDefaults();
      initializeModel();
      app.stickyNote = "Loaded Minneapolis article baseline (nodes only, complete-candidate growth, actual skyway reference).";
      ui.statusText.textContent = "Status: Minneapolis article baseline loaded";
      renderAll();
    } catch (error) {
      handleError(error, "Status: Minneapolis article load failed");
    }
  });

  ui.loadMinneapolisSkywayBtn.addEventListener("click", async () => {
    try {
      stopAnimation();
      await loadBundledMinneapolisGmns("skyway");
    } catch (error) {
      handleError(error, "Status: Minneapolis skyway load failed");
    }
  });

  ui.loadMinneapolisCompleteBtn.addEventListener("click", async () => {
    try {
      stopAnimation();
      await loadBundledMinneapolisGmns("complete");
    } catch (error) {
      handleError(error, "Status: Minneapolis complete load failed");
    }
  });

  ui.exportGmnsNodeBtn.addEventListener("click", () => {
    try {
      exportNodeGmns();
      ui.statusText.textContent = "Status: node GMNS exported";
    } catch (error) {
      handleError(error, "Status: node export failed");
    }
  });

  ui.exportGmnsLinkBtn.addEventListener("click", () => {
    try {
      exportLinkGmns();
      ui.statusText.textContent = "Status: link GMNS exported";
    } catch (error) {
      handleError(error, "Status: link export failed");
    }
  });

  window.addEventListener("keydown", (event) => {
    const target = document.activeElement;
    const tag = target ? target.tagName : "";
    if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT") {
      return;
    }

    if (event.key === "ArrowLeft" && event.shiftKey) {
      event.preventDefault();
      try {
        stopAnimation();
        const moved = stepRoundBackward();
        ui.statusText.textContent = moved ? "Status: stepped round backward" : "Status: at earliest round";
        renderAll();
      } catch (error) {
        handleError(error);
      }
    } else if (event.key === "ArrowRight" && event.shiftKey) {
      event.preventDefault();
      try {
        stopAnimation();
        stepRoundOnce();
      } catch (error) {
        handleError(error);
      }
    } else if (event.key === "ArrowLeft") {
      event.preventDefault();
      try {
        stopAnimation();
        const moved = stepNodeBackward();
        ui.statusText.textContent = moved ? "Status: stepped node backward" : "Status: at earliest decision";
        renderAll();
      } catch (error) {
        handleError(error);
      }
    } else if (event.key === "ArrowRight") {
      event.preventDefault();
      try {
        stopAnimation();
        stepNodeOnce();
      } catch (error) {
        handleError(error);
      }
    }
  });

  window.addEventListener("resize", () => {
    renderAll();
  });

  ui.scenario.addEventListener("change", () => {
    syncScenarioVisibility();
    syncValueLabels();
    renderAll();
  });

  const valueInputs = [
    ui.rounds,
    ui.stepsPerFrame,
    ui.delta,
    ui.gridSize,
    ui.scale,
    ui.newedgecost,
    ui.wCenter,
    ui.w,
    ui.unitedgecost,
    ui.unitbenefit,
  ];

  for (const input of valueInputs) {
    input.addEventListener("input", () => {
      syncValueLabels();
      renderAll();
    });
  }
}

function bootstrap() {
  if (normalizeScenarioValue(ui.scenario.value) !== ui.scenario.value) {
    ui.scenario.value = normalizeScenarioValue(ui.scenario.value);
  }

  for (const scenario of SCENARIOS) {
    if (!Array.from(ui.scenario.options).some((option) => option.value === scenario)) {
      const option = document.createElement("option");
      option.value = scenario;
      option.textContent = scenario;
      ui.scenario.appendChild(option);
    }
  }

  bindEvents();
  syncValueLabels();
  syncScenarioVisibility();
  renderAll();
}

bootstrap();
