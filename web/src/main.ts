import cytoscape, { type Core, type ElementDefinition } from 'cytoscape';
import { normalizeSearchText } from '../../src/engine/normalize.js';

interface SourceCitation {
  bib_id: string;
  locator?: string;
  note?: string;
}

interface BibliographyEntry {
  id: string;
  title: string;
  title_ar?: string;
  author: string;
  category: string;
  notes: string;
}

interface AuthorNode {
  uri: string;
  slug: string;
  name: string;
  name_ar: string;
  full_name: string;
  death_ah: number;
  death_ah_note?: string;
  century_ah: number;
  madhhab: string;
  tabaqah: string;
  rank_in_madhhab: string;
  region: string;
  verified_summary: string;
  sources: SourceCitation[];
}

interface BookNode {
  uri: string;
  slug: string;
  title: string;
  title_ar: string;
  alternate_titles: string[];
  book_type: string;
  madhhab: string;
  is_comparative: boolean;
  author_uris: string[];
  century_ah: number;
  tarjih_tier?: number;
  external_uris: { shamela: string | null; openiti: string | null };
  verified_summary: string;
  sources: SourceCitation[];
}

interface TopicNode {
  uri: string;
  slug: string;
  name: string;
  name_ar: string;
  name_id: string;
  order: number;
  description: string;
}

interface MasalahNode {
  uri: string;
  slug: string;
  topic_uri: string;
  title: string;
  title_ar: string;
  title_id: string;
  question: string;
  question_id: string;
  dalil_uris: string[];
  consensus_note: string;
  sources: SourceCitation[];
}

interface RulingNode {
  uri: string;
  slug: string;
  masalah_uri: string;
  madhhab: 'hanafi' | 'maliki' | 'shafii' | 'hanbali';
  epistemic_rank: string;
  madhhab_term: string;
  summary: string;
  summary_id: string;
  conditions: string[];
  primary_book_uris: string[];
  dalil_uris: string[];
  notes?: string;
  sources: SourceCitation[];
}

interface TarjihHierarchy {
  madhhab: 'hanafi' | 'maliki' | 'shafii' | 'hanbali';
  title: string;
  summary: string;
  tiers: Array<{
    rank: number;
    label: string;
    label_ar: string;
    description: string;
    key_book_uris: string[];
  }>;
  regional_conventions: Array<{
    region: string;
    preferred_authority: string;
    preferred_book_uris: string[];
    note: string;
  }>;
  tie_breaking_rules: string[];
  sources: SourceCitation[];
}

interface GraphEdge {
  id: string;
  type: string;
  source: string;
  target: string;
  note?: string;
  sources: SourceCitation[];
}

interface DatasetBundle {
  bibliography: BibliographyEntry[];
  authors: AuthorNode[];
  books: BookNode[];
  topics: TopicNode[];
  masalah: MasalahNode[];
  rulings: RulingNode[];
  tarjih_hierarchies: TarjihHierarchy[];
  edges: GraphEdge[];
  stats: {
    books: number;
    authors: number;
    masalah: number;
    edges: number;
    rulings: number;
  };
}

type TabName = 'graph' | 'tarjih' | 'compare' | 'authors';
type FourMadhhab = 'shafii' | 'hanafi' | 'maliki' | 'hanbali';

interface BrowserPathStep {
  direction: 'upstream' | 'downstream';
  edge: GraphEdge;
  fromUri: string;
  toUri: string;
}

interface BrowserPathResult {
  connected: boolean;
  steps: BrowserPathStep[];
  commonAncestors: Array<{ uri: string; distance: number }>;
}

const MADHHAB_COLORS: Record<string, string> = {
  shafii: '#0f766e',
  hanafi: '#1d4ed8',
  maliki: '#b45309',
  hanbali: '#881337',
  comparative: '#475569'
};

const BOOK_TYPE_SHAPES: Record<string, string> = {
  matan: 'round-rectangle',
  sharh: 'ellipse',
  hashiyah: 'hexagon',
  mukhtashar: 'diamond',
  nazm: 'star',
  taqrirat: 'triangle',
  fatwa_collection: 'barrel',
  comparative_fiqh: 'octagon'
};

const LINEAGE_EDGE_COLORS: Record<string, string> = {
  SHARH_OF: '#0f766e',
  HASHIYAH_OF: '#b45309',
  TAQRIRAT_OF: '#9333ea',
  MUKHTASHAR_OF: '#2563eb',
  NAZM_OF: '#db2777',
  DEPENDS_ON: '#64748b',
  SUPERSEDES_IN_TARJIH: '#dc2626'
};

const BOOK_GENRES = [
  'matan',
  'mukhtashar',
  'sharh',
  'hashiyah',
  'taqrirat',
  'nazm',
  'fatwa_collection',
  'comparative_fiqh'
];

const MADHHAB_LIST = ['all', 'shafii', 'hanafi', 'maliki', 'hanbali', 'comparative'];

function esc(str: string): string {
  return str
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function matchesNormalizedQuery(haystack: string, rawQuery: string): boolean {
  const normQ = normalizeSearchText(rawQuery);
  if (!normQ) return true;
  const normH = normalizeSearchText(haystack);
  return normQ.split(' ').every((tok) => normH.includes(tok));
}

async function init(): Promise<void> {
  const res = await fetch('./turath-graph.json');
  if (!res.ok) {
    throw new Error(`Failed to fetch turath-graph.json (${res.status})`);
  }
  const bundle = (await res.json()) as DatasetBundle;

  const bibMap = new Map(bundle.bibliography.map((b) => [b.id, b]));
  const authorMap = new Map(bundle.authors.map((a) => [a.uri, a]));
  const authorBySlug = new Map(bundle.authors.map((a) => [a.slug, a]));
  const bookMap = new Map(bundle.books.map((b) => [b.uri, b]));
  const bookBySlug = new Map(bundle.books.map((b) => [b.slug, b]));
  const topicMap = new Map(bundle.topics.map((t) => [t.uri, t]));
  const masalahMap = new Map(bundle.masalah.map((m) => [m.uri, m]));
  const masalahBySlug = new Map(bundle.masalah.map((m) => [m.slug, m]));

  const bookGraphEdges = bundle.edges.filter((e) => e.type in LINEAGE_EDGE_COLORS);
  const pureLineageEdges = bookGraphEdges.filter((e) => e.type !== 'SUPERSEDES_IN_TARJIH');

  // Header dynamic stats
  const statsBar = document.getElementById('stats-bar')!;
  statsBar.innerHTML = [
    `${bundle.books.length} Books`,
    `${bundle.authors.length} Authors`,
    `${bundle.topics.length} Topics`,
    `${bundle.masalah.length} Mas'alah`,
    `${bundle.rulings.length} Rulings`,
    `${bundle.edges.length} Edges`
  ]
    .map((label) => `<span class="stat-chip">${esc(label)}</span>`)
    .join('');

  // Legend
  const edgeLegendEl = document.getElementById('edge-legend')!;
  edgeLegendEl.innerHTML = Object.entries(LINEAGE_EDGE_COLORS)
    .map(
      ([type, color]) =>
        `<div class="legend-row"><span class="legend-swatch" style="background:${color}"></span><span>${esc(type)}</span></div>`
    )
    .join('');

  // Navigation & URL deep-link state
  const tabBtns = Array.from(document.querySelectorAll<HTMLButtonElement>('.tab-btn'));
  const viewPanels: Record<TabName, HTMLElement> = {
    graph: document.getElementById('view-graph')!,
    tarjih: document.getElementById('view-tarjih')!,
    compare: document.getElementById('view-compare')!,
    authors: document.getElementById('view-authors')!
  };

  let cy: Core | null = null;
  let activeTab: TabName = 'graph';
  let activeBookUri: string | null = null;
  let pathTargetUri: string | null = null;
  let selectedTarjihMadhhab: FourMadhhab = 'shafii';
  let selectedTopicUri = 'all';
  let masalahSearchQuery = '';
  let selectedMasalahUri = bundle.masalah[0]?.uri ?? '';
  let selectedAuthorMadhhab = 'all';
  let authorSearchQuery = '';
  const sortedAuthors = [...bundle.authors].sort(
    (a, b) => a.death_ah - b.death_ah || a.name.localeCompare(b.name)
  );
  let selectedAuthorUri = sortedAuthors[0]?.uri ?? '';

  function syncUrlState(): void {
    const params = new URLSearchParams();
    params.set('tab', activeTab);
    if (activeTab === 'graph' && activeBookUri) {
      const b = bookMap.get(activeBookUri);
      if (b) params.set('book', b.slug);
    } else if (activeTab === 'tarjih') {
      params.set('madhhab', selectedTarjihMadhhab);
    } else if (activeTab === 'compare' && selectedMasalahUri) {
      const m = masalahMap.get(selectedMasalahUri);
      if (m) params.set('masalah', m.slug);
    } else if (activeTab === 'authors' && selectedAuthorUri) {
      const a = authorMap.get(selectedAuthorUri);
      if (a) params.set('author', a.slug);
    }
    const nextUrl = `${window.location.pathname}?${params.toString()}`;
    window.history.replaceState(null, '', nextUrl);
  }

  function wireCopyButtons(container: HTMLElement): void {
    container.querySelectorAll<HTMLButtonElement>('[data-copy-link]').forEach((btn) => {
      btn.addEventListener('click', async () => {
        syncUrlState();
        const url = window.location.href;
        try {
          if (navigator.clipboard) {
            await navigator.clipboard.writeText(url);
          }
          const orig = btn.textContent ?? 'Copy Link';
          btn.textContent = 'Copied!';
          window.setTimeout(() => {
            btn.textContent = orig;
          }, 1400);
        } catch {
          // Clipboard may be unavailable in insecure contexts
        }
      });
    });
  }

  function switchTab(target: TabName, syncUrl = true): void {
    activeTab = target;
    for (const btn of tabBtns) {
      const isMatch = btn.dataset.tab === target;
      btn.classList.toggle('active', isMatch);
      btn.setAttribute('aria-selected', String(isMatch));
    }
    for (const [k, panel] of Object.entries(viewPanels)) {
      panel.classList.toggle('active', k === target);
    }
    if (target === 'graph' && cy) {
      cy.resize();
    }
    if (syncUrl) {
      syncUrlState();
    }
  }

  for (const btn of tabBtns) {
    btn.addEventListener('click', () => {
      const tab = btn.dataset.tab as TabName;
      switchTab(tab);
    });
  }

  // State for Graph filters
  let selectedMadhhab = 'all';
  let minCentury = 2;
  let maxCentury = 15;
  let searchQuery = '';
  const activeGenres = new Set(BOOK_GENRES);

  const madhhabFiltersEl = document.getElementById('madhhab-filters')!;
  madhhabFiltersEl.innerHTML = MADHHAB_LIST.map(
    (m) =>
      `<button type="button" class="pill-btn ${m === 'all' ? 'active' : ''}" data-madhhab="${m}">${m}</button>`
  ).join('');

  const genreFiltersEl = document.getElementById('book-type-filters')!;
  genreFiltersEl.innerHTML = BOOK_GENRES.map(
    (g) =>
      `<label class="chk-item"><input type="checkbox" value="${g}" checked /> <span>${esc(g)}</span></label>`
  ).join('');

  const searchInput = document.getElementById('graph-search') as HTMLInputElement;
  const centuryMinEl = document.getElementById('century-min') as HTMLInputElement;
  const centuryMaxEl = document.getElementById('century-max') as HTMLInputElement;
  const centuryLabel = document.getElementById('century-label')!;
  const layoutSelect = document.getElementById('layout-select') as HTMLSelectElement;
  const resetGraphBtn = document.getElementById('reset-graph-btn') as HTMLButtonElement;
  const canvasStatus = document.getElementById('canvas-status')!;
  const inspectorEl = document.getElementById('inspector-panel')!;

  function formatSourcesHtml(sources: SourceCitation[]): string {
    return sources
      .map((s) => {
        const bib = bibMap.get(s.bib_id);
        const title = bib ? `${bib.title} (${bib.author})` : s.bib_id;
        return `<li>${esc(title)}${s.locator ? ` — ${esc(s.locator)}` : ''}</li>`;
      })
      .join('');
  }

  function computeBrowserLineagePath(fromUri: string, toUri: string): BrowserPathResult {
    const computeUpstream = (start: string): Map<string, number> => {
      const dist = new Map<string, number>([[start, 0]]);
      const q: string[] = [start];
      let head = 0;
      while (head < q.length) {
        const curr = q[head++]!;
        const d = dist.get(curr) ?? 0;
        for (const e of pureLineageEdges) {
          if (e.source === curr && bookMap.has(e.target) && !dist.has(e.target)) {
            dist.set(e.target, d + 1);
            q.push(e.target);
          }
        }
      }
      return dist;
    };

    const dFrom = computeUpstream(fromUri);
    const dTo = computeUpstream(toUri);
    const commonAncestors: Array<{ uri: string; distance: number }> = [];
    for (const [uri, aDist] of dFrom.entries()) {
      const bDist = dTo.get(uri);
      if (bDist !== undefined) {
        commonAncestors.push({ uri, distance: aDist + bDist });
      }
    }
    commonAncestors.sort((a, b) => a.distance - b.distance);

    if (fromUri === toUri) {
      return { connected: true, steps: [], commonAncestors };
    }

    const parent = new Map<string, { prev: string; direction: 'upstream' | 'downstream'; edge: GraphEdge }>();
    const visited = new Set<string>([fromUri]);
    const queue: string[] = [fromUri];
    let head = 0;
    let found = false;

    while (head < queue.length && !found) {
      const curr = queue[head++]!;
      const neighbors: Array<{ next: string; direction: 'upstream' | 'downstream'; edge: GraphEdge }> = [];
      for (const e of bookGraphEdges) {
        if (e.source === curr && bookMap.has(e.target)) {
          neighbors.push({ next: e.target, direction: 'upstream', edge: e });
        } else if (e.target === curr && bookMap.has(e.source)) {
          neighbors.push({ next: e.source, direction: 'downstream', edge: e });
        }
      }
      neighbors.sort((a, b) => a.edge.id.localeCompare(b.edge.id));
      for (const nb of neighbors) {
        if (visited.has(nb.next)) continue;
        visited.add(nb.next);
        parent.set(nb.next, { prev: curr, direction: nb.direction, edge: nb.edge });
        if (nb.next === toUri) {
          found = true;
          break;
        }
        queue.push(nb.next);
      }
    }

    if (!found) {
      return { connected: false, steps: [], commonAncestors };
    }

    const steps: BrowserPathStep[] = [];
    let cursor = toUri;
    while (cursor !== fromUri) {
      const link = parent.get(cursor);
      if (!link) break;
      steps.push({
        direction: link.direction,
        edge: link.edge,
        fromUri: link.prev,
        toUri: cursor
      });
      cursor = link.prev;
    }
    steps.reverse();
    return { connected: true, steps, commonAncestors };
  }

  function applyPathHighlight(nodeUris: Set<string>, edgeIds: Set<string>): void {
    if (!cy) return;
    cy.elements().removeClass('dimmed focused').addClass('dimmed');
    cy.nodes().forEach((n) => {
      if (nodeUris.has(n.id())) {
        n.removeClass('dimmed').addClass('focused');
      }
    });
    cy.edges().forEach((e) => {
      if (edgeIds.has(e.id())) {
        e.removeClass('dimmed').addClass('focused');
      }
    });
  }

  function applyHighlight(uri: string | null): void {
    if (!cy) return;
    cy.elements().removeClass('dimmed focused');
    if (!uri) return;
    const node = cy.getElementById(uri);
    if (node.length === 0) return;

    if (pathTargetUri && pathTargetUri !== uri) {
      const pathRes = computeBrowserLineagePath(uri, pathTargetUri);
      if (pathRes.connected && pathRes.steps.length > 0) {
        const pathNodes = new Set<string>([uri, pathTargetUri]);
        const pathEdges = new Set<string>();
        for (const s of pathRes.steps) {
          pathNodes.add(s.fromUri);
          pathNodes.add(s.toUri);
          pathEdges.add(s.edge.id);
        }
        applyPathHighlight(pathNodes, pathEdges);
        return;
      }
    }

    // Collect connected ancestor and descendant paths in visible graph
    const visited = new Set<string>([uri]);
    const walk = (currId: string, dir: 'out' | 'in') => {
      const curr = cy!.getElementById(currId);
      const edges = dir === 'out' ? curr.outgoers('edge') : curr.incomers('edge');
      edges.forEach((edge) => {
        const nextNode = dir === 'out' ? edge.target() : edge.source();
        const nextId = nextNode.id();
        if (!visited.has(nextId)) {
          visited.add(nextId);
          walk(nextId, dir);
        }
      });
    };
    walk(uri, 'out');
    walk(uri, 'in');

    cy.elements().addClass('dimmed');
    cy.nodes().forEach((n) => {
      if (visited.has(n.id())) {
        n.removeClass('dimmed').addClass('focused');
      }
    });
    cy.edges().forEach((e) => {
      if (visited.has(e.source().id()) && visited.has(e.target().id())) {
        e.removeClass('dimmed').addClass('focused');
      }
    });
  }

  function renderInspector(bookUri: string | null): void {
    if (!bookUri) {
      inspectorEl.innerHTML = `
        <div class="inspector-empty">
          <h2>Select a Book Node</h2>
          <p>Click any kitab node to highlight its <strong>Matan ↔ Syarah ↔ Hasyiyah</strong> lineage, trace paths to another book, inspect Hijri author dates, and check bibliographic provenance.</p>
        </div>
      `;
      return;
    }

    const book = bookMap.get(bookUri);
    if (!book) return;

    const authors = book.author_uris
      .map((u) => authorMap.get(u))
      .filter((a): a is AuthorNode => Boolean(a));

    const upstream = bookGraphEdges.filter((e) => e.source === book.uri);
    const downstream = bookGraphEdges.filter((e) => e.target === book.uri);
    const linkedMasalah = bundle.edges
      .filter((e) => e.type === 'ADDRESSES_MASALAH' && e.source === book.uri)
      .map((e) => masalahMap.get(e.target))
      .filter((m): m is MasalahNode => Boolean(m));

    const otherBooks = [...bundle.books]
      .filter((b) => b.uri !== book.uri)
      .sort((a, b) => a.madhhab.localeCompare(b.madhhab) || a.title.localeCompare(b.title));

    const pathResult =
      pathTargetUri && pathTargetUri !== book.uri
        ? computeBrowserLineagePath(book.uri, pathTargetUri)
        : null;

    inspectorEl.innerHTML = `
      <div>
        <div style="display:flex;justify-content:space-between;align-items:center;gap:6px;flex-wrap:wrap">
          <div>
            <span class="badge badge-${esc(book.madhhab)}">${esc(book.madhhab)}</span>
            <span class="badge badge-comparative">${esc(book.book_type)}</span>
          </div>
          <button type="button" class="share-btn" data-copy-link>Copy Link</button>
        </div>
        <h2 style="margin:8px 0 4px">${esc(book.title)}</h2>
        <div class="arabic" style="font-size:19px;margin-bottom:6px">${esc(book.title_ar)}</div>
        <div class="uri-code">${esc(book.uri)}</div>
      </div>

      <div class="inspector-section">
        <h4>Author(s) &amp; Hijri Death Date</h4>
        ${authors
          .map(
            (a) => `
          <div style="margin-bottom:6px">
            <button type="button" class="inline-link-btn" data-jump-author="${esc(a.uri)}">${esc(a.name)}</button>
            (<span class="arabic">${esc(a.name_ar)}</span>) —
            <strong>d. ${a.death_ah} AH</strong> (${a.century_ah}th c.)<br/>
            <span style="font-size:12px;color:var(--ink-muted)">${esc(a.tabaqah)} · ${esc(a.region)}</span>
          </div>
        `
          )
          .join('')}
      </div>

      <div class="inspector-section">
        <h4>Trace Path to Another Book</h4>
        <div class="path-trace-box">
          <div style="display:flex;gap:6px;align-items:center">
            <select id="path-target-select" aria-label="Target book for lineage path">
              <option value="">Choose target kitab...</option>
              ${otherBooks
                .map(
                  (b) =>
                    `<option value="${esc(b.uri)}" ${b.uri === pathTargetUri ? 'selected' : ''}>[${esc(b.madhhab)}] ${esc(b.title)}</option>`
                )
                .join('')}
            </select>
            ${
              pathTargetUri
                ? `<button type="button" id="clear-path-btn" class="secondary-btn" style="padding:5px 8px;font-size:11px">Clear</button>`
                : ''
            }
          </div>
          ${
            pathResult
              ? pathResult.connected
                ? `
                  <div style="font-size:12px;color:var(--accent);font-weight:700">
                    Connected in ${pathResult.steps.length} hop(s)
                  </div>
                  <ul class="path-step-list">
                    ${pathResult.steps
                      .map((s, idx) => {
                        const fromTitle = bookMap.get(s.fromUri)?.title ?? s.fromUri;
                        const toTitle = bookMap.get(s.toUri)?.title ?? s.toUri;
                        const arrow = s.direction === 'upstream' ? '→ base' : '← deriv.';
                        return `<li class="path-step-item"><strong>${idx + 1}.</strong> ${esc(fromTitle)} <span style="color:var(--ink-muted)">${arrow} [${esc(s.edge.type)}]</span> <button type="button" class="inline-link-btn" data-jump-book="${esc(s.toUri)}">${esc(toTitle)}</button></li>`;
                      })
                      .join('')}
                  </ul>
                  ${
                    pathResult.commonAncestors.length > 0
                      ? `<div style="font-size:11px;color:var(--ink-muted)"><strong>Shared ancestor(s):</strong> ${pathResult.commonAncestors
                          .slice(0, 3)
                          .map((a) => esc(bookMap.get(a.uri)?.title ?? a.uri))
                          .join(', ')}</div>`
                      : ''
                  }
                `
                : `<div style="font-size:12px;color:var(--ink-muted)">No direct lineage path connects these two books in the graph.</div>`
              : ''
          }
        </div>
      </div>

      <div class="inspector-section">
        <h4>Verified Facts</h4>
        <p style="margin:0">${esc(book.verified_summary)}</p>
        ${
          book.tarjih_tier !== undefined
            ? `<p style="margin:6px 0 0;font-size:12px"><strong>Tarjih Tier:</strong> Rank ${book.tarjih_tier}</p>`
            : ''
        }
        <p style="margin:6px 0 0;font-size:12px">
          <strong>Shamela URI:</strong>
          <code>${esc(book.external_uris.shamela ?? 'null (pending live verification)')}</code>
        </p>
      </div>

      <div class="inspector-section">
        <h4>Bibliographic Sources</h4>
        <ul style="margin:0;padding-left:18px;font-size:12px">${formatSourcesHtml(book.sources)}</ul>
      </div>

      <div class="inspector-section">
        <h4>Ancestors / Base Texts (${upstream.length})</h4>
        ${
          upstream.length === 0
            ? '<p style="font-size:12px;color:var(--ink-muted);margin:0">Root matan / no upstream lineage edges.</p>'
            : `<ul class="link-list">${upstream
                .map((e) => {
                  const target = bookMap.get(e.target);
                  return target
                    ? `<li><button class="node-jump-btn" data-jump-book="${esc(target.uri)}">[${esc(e.type)}] ${esc(target.title)}</button></li>`
                    : '';
                })
                .join('')}</ul>`
        }
      </div>

      <div class="inspector-section">
        <h4>Descendants / Derivatives (${downstream.length})</h4>
        ${
          downstream.length === 0
            ? '<p style="font-size:12px;color:var(--ink-muted);margin:0">Leaf text / no downstream commentaries in seed graph.</p>'
            : `<ul class="link-list">${downstream
                .map((e) => {
                  const src = bookMap.get(e.source);
                  return src
                    ? `<li><button class="node-jump-btn" data-jump-book="${esc(src.uri)}">[${esc(e.type)}] ${esc(src.title)}</button></li>`
                    : '';
                })
                .join('')}</ul>`
        }
      </div>

      ${
        linkedMasalah.length > 0
          ? `<div class="inspector-section">
              <h4>Mas'alah Cited In (${linkedMasalah.length})</h4>
              <ul class="link-list">${linkedMasalah
                .slice(0, 8)
                .map(
                  (m) =>
                    `<li><button class="node-jump-btn" data-jump-masalah="${esc(m.uri)}">${esc(m.title_id)}</button></li>`
                )
                .join('')}</ul>
            </div>`
          : ''
      }
    `;

    wireCopyButtons(inspectorEl);

    const pathSelect = inspectorEl.querySelector<HTMLSelectElement>('#path-target-select');
    if (pathSelect) {
      pathSelect.addEventListener('change', () => {
        pathTargetUri = pathSelect.value || null;
        applyHighlight(activeBookUri);
        renderInspector(activeBookUri);
      });
    }

    const clearPathBtn = inspectorEl.querySelector<HTMLButtonElement>('#clear-path-btn');
    if (clearPathBtn) {
      clearPathBtn.addEventListener('click', () => {
        pathTargetUri = null;
        applyHighlight(activeBookUri);
        renderInspector(activeBookUri);
      });
    }

    inspectorEl.querySelectorAll<HTMLButtonElement>('[data-jump-book]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const uri = btn.dataset.jumpBook!;
        focusBookInGraph(uri);
      });
    });

    inspectorEl.querySelectorAll<HTMLButtonElement>('[data-jump-masalah]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const mUri = btn.dataset.jumpMasalah!;
        selectMasalahAndOpenCompare(mUri);
      });
    });

    inspectorEl.querySelectorAll<HTMLButtonElement>('[data-jump-author]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const aUri = btn.dataset.jumpAuthor!;
        selectAuthorAndOpenTab(aUri);
      });
    });
  }

  function runLayout(): void {
    if (!cy) return;
    const mode = layoutSelect.value;

    if (mode === 'chronological') {
      const byCentury = new Map<number, string[]>();
      cy.nodes().forEach((n) => {
        const c = Number(n.data('century_ah') || 5);
        const list = byCentury.get(c) ?? [];
        list.push(n.id());
        byCentury.set(c, list);
      });
      const centuries = Array.from(byCentury.keys()).sort((a, b) => a - b);
      const positions: Record<string, { x: number; y: number }> = {};
      centuries.forEach((c, cIdx) => {
        const ids = byCentury.get(c) ?? [];
        ids.forEach((id, rowIdx) => {
          positions[id] = {
            x: cIdx * 230,
            y: (rowIdx - (ids.length - 1) / 2) * 95
          };
        });
      });
      cy.layout({
        name: 'preset',
        positions,
        fit: true,
        padding: 40
      }).run();
      return;
    }

    if (mode === 'cose') {
      cy.layout({
        name: 'cose',
        animate: false,
        nodeRepulsion: () => 12000,
        idealEdgeLength: () => 120,
        padding: 40
      }).run();
      return;
    }

    const roots = cy
      .nodes()
      .filter((n) => n.outgoers('edge').length === 0)
      .map((n) => n.id());

    cy.layout({
      name: 'breadthfirst',
      directed: false,
      roots: roots.length > 0 ? roots : undefined,
      spacingFactor: 1.25,
      padding: 36,
      animate: false
    }).run();
  }

  function rebuildGraph(): void {
    const visibleBooks = bundle.books.filter((b) => {
      if (selectedMadhhab !== 'all' && b.madhhab !== selectedMadhhab) return false;
      if (b.century_ah < minCentury || b.century_ah > maxCentury) return false;
      if (!activeGenres.has(b.book_type)) return false;
      if (searchQuery.trim().length > 0) {
        const authorsText = b.author_uris
          .map((u) => {
            const a = authorMap.get(u);
            return a ? `${a.name} ${a.name_ar} ${a.full_name} ${a.slug}` : '';
          })
          .join(' ');
        const haystack = `${b.title} ${b.title_ar} ${b.slug} ${b.book_type} ${b.madhhab} ${b.alternate_titles.join(' ')} ${authorsText}`;
        if (!matchesNormalizedQuery(haystack, searchQuery)) return false;
      }
      return true;
    });

    const visibleIds = new Set(visibleBooks.map((b) => b.uri));
    const visibleEdges = bookGraphEdges.filter(
      (e) => visibleIds.has(e.source) && visibleIds.has(e.target)
    );

    const elements: ElementDefinition[] = [
      ...visibleBooks.map((b) => {
        const firstAuthor = authorMap.get(b.author_uris[0] ?? '');
        const shortLabel = b.title.length > 26 ? `${b.title.slice(0, 24)}…` : b.title;
        return {
          data: {
            id: b.uri,
            label: firstAuthor ? `${shortLabel}\n(${firstAuthor.death_ah} AH)` : shortLabel,
            madhhab: b.madhhab,
            book_type: b.book_type,
            century_ah: b.century_ah,
            color: MADHHAB_COLORS[b.madhhab] ?? '#475569',
            shape: BOOK_TYPE_SHAPES[b.book_type] ?? 'round-rectangle'
          }
        };
      }),
      ...visibleEdges.map((e) => ({
        data: {
          id: e.id,
          source: e.source,
          target: e.target,
          edge_type: e.type,
          color: LINEAGE_EDGE_COLORS[e.type] ?? '#64748b'
        }
      }))
    ];

    if (cy) {
      cy.destroy();
    }

    cy = cytoscape({
      container: document.getElementById('cy'),
      elements,
      style: [
        {
          selector: 'node',
          style: {
            'background-color': 'data(color)',
            shape: 'data(shape)' as never,
            label: 'data(label)',
            color: '#1a2228',
            'font-size': '10px',
            'font-weight': 600,
            'text-wrap': 'wrap',
            'text-max-width': '115px',
            'text-valign': 'bottom',
            'text-margin-y': 5,
            width: 30,
            height: 30,
            'border-width': 2,
            'border-color': '#ffffff'
          }
        },
        {
          selector: 'edge',
          style: {
            width: 2,
            'line-color': 'data(color)',
            'target-arrow-color': 'data(color)',
            'target-arrow-shape': 'triangle',
            'curve-style': 'bezier',
            label: 'data(edge_type)',
            'font-size': '8px',
            color: '#475569',
            'text-background-color': '#fffdf8',
            'text-background-opacity': 0.85,
            'text-background-padding': '2px'
          }
        },
        {
          selector: '.dimmed',
          style: {
            opacity: 0.16
          }
        },
        {
          selector: 'node.focused',
          style: {
            'border-width': 3,
            'border-color': '#111827',
            opacity: 1
          }
        },
        {
          selector: 'edge.focused',
          style: {
            width: 3,
            opacity: 1
          }
        }
      ]
    });

    runLayout();
    canvasStatus.textContent = `Showing ${visibleBooks.length} / ${bundle.books.length} books · ${visibleEdges.length} lineage edges`;

    cy.on('tap', 'node', (evt) => {
      activeBookUri = evt.target.id();
      pathTargetUri = null;
      applyHighlight(activeBookUri);
      renderInspector(activeBookUri);
      syncUrlState();
    });

    cy.on('tap', (evt) => {
      if (evt.target === cy) {
        activeBookUri = null;
        pathTargetUri = null;
        applyHighlight(null);
        renderInspector(null);
        syncUrlState();
      }
    });

    if (activeBookUri && visibleIds.has(activeBookUri)) {
      applyHighlight(activeBookUri);
      renderInspector(activeBookUri);
    }
  }

  function focusBookInGraph(uri: string, syncUrl = true): void {
    switchTab('graph', false);
    const book = bookMap.get(uri);
    if (!book) return;
    selectedMadhhab = 'all';
    searchQuery = '';
    searchInput.value = '';
    minCentury = 2;
    maxCentury = 15;
    centuryMinEl.value = '2';
    centuryMaxEl.value = '15';
    centuryLabel.textContent = '2 – 15 AH';
    BOOK_GENRES.forEach((g) => activeGenres.add(g));
    genreFiltersEl.querySelectorAll<HTMLInputElement>('input').forEach((chk) => {
      chk.checked = true;
    });
    madhhabFiltersEl.querySelectorAll<HTMLButtonElement>('.pill-btn').forEach((btn) => {
      btn.classList.toggle('active', btn.dataset.madhhab === 'all');
    });

    activeBookUri = uri;
    pathTargetUri = null;
    rebuildGraph();
    if (cy) {
      const node = cy.getElementById(uri);
      if (node.length > 0) {
        cy.animate({ center: { eles: node }, zoom: 1.25 }, { duration: 250 });
      }
    }
    if (syncUrl) {
      syncUrlState();
    }
  }

  // Wire Graph filters
  madhhabFiltersEl.addEventListener('click', (e) => {
    const btn = (e.target as HTMLElement).closest<HTMLButtonElement>('.pill-btn');
    if (!btn) return;
    selectedMadhhab = btn.dataset.madhhab ?? 'all';
    madhhabFiltersEl.querySelectorAll<HTMLButtonElement>('.pill-btn').forEach((b) => {
      b.classList.toggle('active', b === btn);
    });
    rebuildGraph();
  });

  genreFiltersEl.addEventListener('change', (e) => {
    const chk = e.target as HTMLInputElement;
    if (chk.checked) activeGenres.add(chk.value);
    else activeGenres.delete(chk.value);
    rebuildGraph();
  });

  searchInput.addEventListener('input', () => {
    searchQuery = searchInput.value;
    rebuildGraph();
  });

  const updateCentury = () => {
    let a = Number(centuryMinEl.value);
    let b = Number(centuryMaxEl.value);
    if (a > b) [a, b] = [b, a];
    minCentury = a;
    maxCentury = b;
    centuryLabel.textContent = `${a} – ${b} AH`;
    rebuildGraph();
  };
  centuryMinEl.addEventListener('input', updateCentury);
  centuryMaxEl.addEventListener('input', updateCentury);

  layoutSelect.addEventListener('change', () => runLayout());
  resetGraphBtn.addEventListener('click', () => {
    activeBookUri = null;
    pathTargetUri = null;
    selectedMadhhab = 'all';
    searchQuery = '';
    searchInput.value = '';
    minCentury = 2;
    maxCentury = 15;
    centuryMinEl.value = '2';
    centuryMaxEl.value = '15';
    centuryLabel.textContent = '2 – 15 AH';
    BOOK_GENRES.forEach((g) => activeGenres.add(g));
    genreFiltersEl.querySelectorAll<HTMLInputElement>('input').forEach((chk) => {
      chk.checked = true;
    });
    madhhabFiltersEl.querySelectorAll<HTMLButtonElement>('.pill-btn').forEach((b) => {
      b.classList.toggle('active', b.dataset.madhhab === 'all');
    });
    renderInspector(null);
    rebuildGraph();
    syncUrlState();
  });

  // TAB 2: TARJIH HIERARCHY
  const tarjihPillsEl = document.getElementById('tarjih-madhhab-pills')!;
  const tarjihContentEl = document.getElementById('tarjih-content')!;

  function renderTarjih(): void {
    const four: FourMadhhab[] = ['shafii', 'hanafi', 'maliki', 'hanbali'];
    tarjihPillsEl.innerHTML = four
      .map(
        (m) =>
          `<button type="button" class="pill-btn ${m === selectedTarjihMadhhab ? 'active' : ''}" data-madhhab="${m}">${m.toUpperCase()}</button>`
      )
      .join('');

    const th = bundle.tarjih_hierarchies.find((h) => h.madhhab === selectedTarjihMadhhab);
    if (!th) return;

    const supersedes = bundle.edges.filter((e) => {
      if (e.type !== 'SUPERSEDES_IN_TARJIH') return false;
      return bookMap.get(e.source)?.madhhab === selectedTarjihMadhhab;
    });

    tarjihContentEl.innerHTML = `
      <div class="rule-card">
        <span class="badge badge-${esc(th.madhhab)}">${esc(th.madhhab)}</span>
        <h3 style="margin:8px 0 6px">${esc(th.title)}</h3>
        <p style="margin:0">${esc(th.summary)}</p>
      </div>

      ${th.tiers
        .map(
          (tier) => `
        <div class="tier-card">
          <div style="display:flex;justify-content:space-between;align-items:baseline;gap:8px;flex-wrap:wrap">
            <h3 style="margin:0">${esc(tier.label)}</h3>
            <span class="arabic" style="font-size:17px">${esc(tier.label_ar)}</span>
          </div>
          <p style="margin:6px 0 8px;color:var(--ink-muted)">${esc(tier.description)}</p>
          <div>
            ${tier.key_book_uris
              .map((u) => {
                const b = bookMap.get(u);
                return b
                  ? `<button type="button" class="book-pill" data-jump-book="${esc(b.uri)}">${esc(b.title)} (${b.century_ah} AH)</button>`
                  : '';
              })
              .join('')}
          </div>
        </div>
      `
        )
        .join('')}

      ${
        th.regional_conventions.length > 0
          ? `<div class="rule-card">
              <h3 style="margin:0 0 8px">Regional Conventions</h3>
              ${th.regional_conventions
                .map(
                  (rc) => `
                <div style="margin-bottom:10px">
                  <strong>${esc(rc.region)}</strong> → ${esc(rc.preferred_authority)}<br/>
                  <span style="font-size:13px;color:var(--ink-muted)">${esc(rc.note)}</span>
                </div>
              `
                )
                .join('')}
            </div>`
          : ''
      }

      <div class="rule-card">
        <h3 style="margin:0 0 8px">Tie-Breaking Rules &amp; Tarjih Precedence</h3>
        <ul style="margin:0;padding-left:20px">
          ${th.tie_breaking_rules.map((r) => `<li>${esc(r)}</li>`).join('')}
          ${supersedes
            .map((e) => {
              const s = bookMap.get(e.source)?.title ?? e.source;
              const t = bookMap.get(e.target)?.title ?? e.target;
              return `<li><strong>SUPERSEDES_IN_TARJIH:</strong> ${esc(s)} supersedes ${esc(t)} — ${esc(e.note ?? '')}</li>`;
            })
            .join('')}
        </ul>
      </div>

      <div class="rule-card">
        <h4 style="margin:0 0 6px;font-size:12px;text-transform:uppercase;color:var(--ink-muted)">Bibliographic Sources</h4>
        <ul style="margin:0;padding-left:20px;font-size:12px">${formatSourcesHtml(th.sources)}</ul>
      </div>
    `;

    tarjihPillsEl.querySelectorAll<HTMLButtonElement>('.pill-btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        selectedTarjihMadhhab = btn.dataset.madhhab as FourMadhhab;
        renderTarjih();
        syncUrlState();
      });
    });

    tarjihContentEl.querySelectorAll<HTMLButtonElement>('[data-jump-book]').forEach((btn) => {
      btn.addEventListener('click', () => {
        focusBookInGraph(btn.dataset.jumpBook!);
      });
    });
  }

  // TAB 3: COMPARE MAS'ALAH
  const masalahSearchEl = document.getElementById('masalah-search') as HTMLInputElement;
  const topicFilterEl = document.getElementById('topic-filter') as HTMLSelectElement;
  const masalahListEl = document.getElementById('masalah-list')!;
  const masalahDetailEl = document.getElementById('masalah-detail')!;

  topicFilterEl.innerHTML = [
    `<option value="all">All Topics (${bundle.masalah.length})</option>`,
    ...bundle.topics
      .slice()
      .sort((a, b) => a.order - b.order)
      .map((t) => `<option value="${esc(t.uri)}">${esc(t.name)}</option>`)
  ].join('');

  function renderMasalahList(): void {
    const filtered = bundle.masalah.filter((m) => {
      if (selectedTopicUri !== 'all' && m.topic_uri !== selectedTopicUri) return false;
      if (masalahSearchQuery.trim().length > 0) {
        const rulingsText = bundle.rulings
          .filter((r) => r.masalah_uri === m.uri)
          .map((r) => `${r.epistemic_rank} ${r.madhhab_term} ${r.summary} ${r.summary_id}`)
          .join(' ');
        const haystack = `${m.title} ${m.title_ar} ${m.title_id} ${m.slug} ${m.question} ${m.question_id} ${rulingsText}`;
        if (!matchesNormalizedQuery(haystack, masalahSearchQuery)) return false;
      }
      return true;
    });
    if (!filtered.some((m) => m.uri === selectedMasalahUri) && filtered[0]) {
      selectedMasalahUri = filtered[0].uri;
    }

    masalahListEl.innerHTML =
      filtered.length === 0
        ? '<p style="font-size:12px;color:var(--ink-muted)">No matching mas\'alah found.</p>'
        : filtered
            .map(
              (m) => `
      <button type="button" class="masalah-item ${m.uri === selectedMasalahUri ? 'active' : ''}" data-masalah-uri="${esc(m.uri)}">
        <div style="font-weight:700;font-size:13px">${esc(m.title_id)}</div>
        <div style="font-size:11px;color:var(--ink-muted)">${esc(m.title)}</div>
      </button>
    `
            )
            .join('');

    masalahListEl.querySelectorAll<HTMLButtonElement>('.masalah-item').forEach((btn) => {
      btn.addEventListener('click', () => {
        selectedMasalahUri = btn.dataset.masalahUri!;
        renderMasalahList();
        renderMasalahDetail();
        syncUrlState();
      });
    });
  }

  function renderMasalahDetail(): void {
    const m = masalahMap.get(selectedMasalahUri);
    if (!m) {
      masalahDetailEl.innerHTML = '<div class="rule-card"><p>Select a mas\'alah from the list.</p></div>';
      return;
    }
    const topic = topicMap.get(m.topic_uri);
    const rulings = bundle.rulings.filter((r) => r.masalah_uri === m.uri);
    const four: Array<'hanafi' | 'maliki' | 'shafii' | 'hanbali'> = [
      'hanafi',
      'maliki',
      'shafii',
      'hanbali'
    ];

    masalahDetailEl.innerHTML = `
      <div class="rule-card">
        <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap">
          <span class="badge badge-comparative">${esc(topic?.name ?? m.topic_uri)}</span>
          <button type="button" class="share-btn" data-copy-link>Copy Link</button>
        </div>
        <h2 style="margin:8px 0 4px">${esc(m.title)}</h2>
        <div class="arabic" style="font-size:20px;margin-bottom:4px">${esc(m.title_ar)}</div>
        <div style="font-weight:600;color:var(--accent);margin-bottom:8px">${esc(m.title_id)}</div>
        <p style="margin:0 0 6px"><strong>Question:</strong> ${esc(m.question)}</p>
        <p style="margin:0 0 8px;color:var(--ink-muted)"><strong>Pertanyaan:</strong> ${esc(m.question_id)}</p>
        ${
          m.dalil_uris.length > 0
            ? `<div style="margin-bottom:8px"><strong>Dalil URIs:</strong> ${m.dalil_uris
                .map((d) => `<span class="dalil-chip">${esc(d)}</span>`)
                .join('')}</div>`
            : ''
        }
        <p style="margin:0;font-size:13px"><strong>Consensus &amp; Divergence Axis:</strong> ${esc(m.consensus_note)}</p>
      </div>

      <div class="ruling-grid">
        ${four
          .map((madhhab) => {
            const list = rulings.filter((r) => r.madhhab === madhhab);
            return `
            <div class="ruling-col">
              <div style="display:flex;justify-content:space-between;align-items:center">
                <span class="badge badge-${madhhab}">${madhhab.toUpperCase()}</span>
                <span style="font-size:11px;color:var(--ink-muted)">${list.length} position(s)</span>
              </div>
              ${list
                .map((r) => {
                  const isMutamad = r.epistemic_rank === 'mutamad';
                  return `
                  <div class="ruling-box ${isMutamad ? '' : 'is-secondary'}">
                    <div style="margin-bottom:6px">
                      <span class="badge ${isMutamad ? 'badge-mutamad' : 'badge-secondary'}">
                        ${esc(r.epistemic_rank.toUpperCase())} · ${esc(r.madhhab_term)}
                      </span>
                    </div>
                    <p style="margin:0 0 6px;font-size:13px">${esc(r.summary)}</p>
                    <p style="margin:0 0 8px;font-size:12px;color:var(--ink-muted)">${esc(r.summary_id)}</p>
                    <div>
                      ${r.primary_book_uris
                        .map((bu) => {
                          const bk = bookMap.get(bu);
                          return bk
                            ? `<button type="button" class="book-pill" data-jump-book="${esc(bk.uri)}">${esc(bk.title)}</button>`
                            : '';
                        })
                        .join('')}
                    </div>
                  </div>
                `;
                })
                .join('')}
            </div>
          `;
          })
          .join('')}
      </div>
    `;

    wireCopyButtons(masalahDetailEl);

    masalahDetailEl.querySelectorAll<HTMLButtonElement>('[data-jump-book]').forEach((btn) => {
      btn.addEventListener('click', () => {
        focusBookInGraph(btn.dataset.jumpBook!);
      });
    });
  }

  function selectMasalahAndOpenCompare(mUri: string, syncUrl = true): void {
    selectedTopicUri = 'all';
    topicFilterEl.value = 'all';
    masalahSearchQuery = '';
    masalahSearchEl.value = '';
    selectedMasalahUri = mUri;
    renderMasalahList();
    renderMasalahDetail();
    switchTab('compare', syncUrl);
  }

  topicFilterEl.addEventListener('change', () => {
    selectedTopicUri = topicFilterEl.value;
    renderMasalahList();
    renderMasalahDetail();
    syncUrlState();
  });

  masalahSearchEl.addEventListener('input', () => {
    masalahSearchQuery = masalahSearchEl.value;
    renderMasalahList();
    renderMasalahDetail();
  });

  // TAB 4: AUTHORS & TABAQAT
  const authorSearchEl = document.getElementById('author-search') as HTMLInputElement;
  const authorMadhhabFiltersEl = document.getElementById('author-madhhab-filters')!;
  const authorListEl = document.getElementById('author-list')!;
  const authorDetailEl = document.getElementById('author-detail')!;

  authorMadhhabFiltersEl.innerHTML = MADHHAB_LIST.map(
    (m) =>
      `<button type="button" class="pill-btn ${m === 'all' ? 'active' : ''}" data-madhhab="${m}">${m}</button>`
  ).join('');

  function renderAuthorList(): void {
    const filtered = sortedAuthors.filter((a) => {
      if (selectedAuthorMadhhab !== 'all' && a.madhhab !== selectedAuthorMadhhab) return false;
      if (authorSearchQuery.trim().length > 0) {
        const haystack = `${a.name} ${a.name_ar} ${a.full_name} ${a.slug} ${a.tabaqah} ${a.region} ${a.madhhab} ${a.verified_summary}`;
        if (!matchesNormalizedQuery(haystack, authorSearchQuery)) return false;
      }
      return true;
    });
    if (!filtered.some((a) => a.uri === selectedAuthorUri) && filtered[0]) {
      selectedAuthorUri = filtered[0].uri;
    }

    authorListEl.innerHTML =
      filtered.length === 0
        ? '<p style="font-size:12px;color:var(--ink-muted)">No matching jurist found.</p>'
        : filtered
            .map(
              (a) => `
      <button type="button" class="masalah-item ${a.uri === selectedAuthorUri ? 'active' : ''}" data-author-uri="${esc(a.uri)}">
        <div style="display:flex;justify-content:space-between;align-items:center;gap:6px">
          <span style="font-weight:700;font-size:13px">${esc(a.name)}</span>
          <span style="font-size:11px;color:var(--ink-muted)">d. ${a.death_ah} AH</span>
        </div>
        <div style="font-size:11px;color:var(--ink-muted)">${esc(a.madhhab.toUpperCase())} · ${esc(a.tabaqah)}</div>
      </button>
    `
            )
            .join('');

    authorListEl.querySelectorAll<HTMLButtonElement>('.masalah-item').forEach((btn) => {
      btn.addEventListener('click', () => {
        selectedAuthorUri = btn.dataset.authorUri!;
        renderAuthorList();
        renderAuthorDetail();
        syncUrlState();
      });
    });
  }

  function renderAuthorDetail(): void {
    const a = authorMap.get(selectedAuthorUri);
    if (!a) {
      authorDetailEl.innerHTML = '<div class="rule-card"><p>Select a jurist from the list.</p></div>';
      return;
    }

    const authoredBooks = bundle.books
      .filter((b) => b.author_uris.includes(a.uri))
      .sort((x, y) => x.century_ah - y.century_ah || x.title.localeCompare(y.title));

    authorDetailEl.innerHTML = `
      <div class="rule-card">
        <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap">
          <div>
            <span class="badge badge-${esc(a.madhhab)}">${esc(a.madhhab)}</span>
            <span class="badge badge-comparative">${esc(a.rank_in_madhhab)}</span>
          </div>
          <button type="button" class="share-btn" data-copy-link>Copy Link</button>
        </div>
        <h2 style="margin:8px 0 4px">${esc(a.name)}</h2>
        <div class="arabic" style="font-size:20px;margin-bottom:4px">${esc(a.name_ar)}</div>
        <div style="font-weight:600;color:var(--ink-muted);margin-bottom:6px">${esc(a.full_name)}</div>
        <div class="uri-code" style="margin-bottom:10px">${esc(a.uri)}</div>
        <p style="margin:0 0 6px">
          <strong>Death:</strong> ${a.death_ah} AH (${a.century_ah}th century) ·
          <strong>Tabaqah:</strong> ${esc(a.tabaqah)} ·
          <strong>Region:</strong> ${esc(a.region)}
        </p>
        <p style="margin:0">${esc(a.verified_summary)}</p>
      </div>

      <div class="rule-card">
        <h3 style="margin:0 0 8px">Authored Books &amp; Commentary Network (${authoredBooks.length})</h3>
        <div class="author-books-grid">
          ${authoredBooks
            .map((b) => {
              const basedOn = pureLineageEdges.filter((e) => e.source === b.uri);
              const commentedBy = pureLineageEdges.filter((e) => e.target === b.uri);
              return `
                <div class="ruling-box">
                  <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap">
                    <div>
                      <strong>${esc(b.title)}</strong>
                      <span class="arabic" style="margin-left:6px">${esc(b.title_ar)}</span>
                      <span class="badge badge-comparative" style="margin-left:6px">${esc(b.book_type)}</span>
                    </div>
                    <button type="button" class="book-pill" data-jump-book="${esc(b.uri)}">Open in Graph</button>
                  </div>
                  <p style="margin:6px 0;font-size:12px;color:var(--ink-muted)">${esc(b.verified_summary)}</p>
                  ${
                    basedOn.length > 0
                      ? `<div style="margin-top:4px;font-size:12px"><strong>Based on:</strong> ${basedOn
                          .map((e) => {
                            const tgt = bookMap.get(e.target);
                            return tgt
                              ? `<button type="button" class="book-pill" data-jump-book="${esc(tgt.uri)}">[${esc(e.type)}] ${esc(tgt.title)}</button>`
                              : '';
                          })
                          .join('')}</div>`
                      : ''
                  }
                  ${
                    commentedBy.length > 0
                      ? `<div style="margin-top:4px;font-size:12px"><strong>Commented by (${commentedBy.length}):</strong> ${commentedBy
                          .map((e) => {
                            const src = bookMap.get(e.source);
                            if (!src) return '';
                            const auths = src.author_uris
                              .map((u) => authorMap.get(u)?.name ?? u)
                              .join(', ');
                            return `<button type="button" class="book-pill" data-jump-book="${esc(src.uri)}">[${esc(e.type)}] ${esc(src.title)} (${esc(auths)})</button>`;
                          })
                          .join('')}</div>`
                      : ''
                  }
                </div>
              `;
            })
            .join('')}
        </div>
      </div>

      <div class="rule-card">
        <h4 style="margin:0 0 6px;font-size:12px;text-transform:uppercase;color:var(--ink-muted)">Bibliographic Sources</h4>
        <ul style="margin:0;padding-left:20px;font-size:12px">${formatSourcesHtml(a.sources)}</ul>
      </div>
    `;

    wireCopyButtons(authorDetailEl);

    authorDetailEl.querySelectorAll<HTMLButtonElement>('[data-jump-book]').forEach((btn) => {
      btn.addEventListener('click', () => {
        focusBookInGraph(btn.dataset.jumpBook!);
      });
    });
  }

  function selectAuthorAndOpenTab(aUri: string, syncUrl = true): void {
    selectedAuthorMadhhab = 'all';
    authorSearchQuery = '';
    authorSearchEl.value = '';
    authorMadhhabFiltersEl.querySelectorAll<HTMLButtonElement>('.pill-btn').forEach((btn) => {
      btn.classList.toggle('active', btn.dataset.madhhab === 'all');
    });
    selectedAuthorUri = aUri;
    renderAuthorList();
    renderAuthorDetail();
    switchTab('authors', syncUrl);
  }

  authorMadhhabFiltersEl.addEventListener('click', (e) => {
    const btn = (e.target as HTMLElement).closest<HTMLButtonElement>('.pill-btn');
    if (!btn) return;
    selectedAuthorMadhhab = btn.dataset.madhhab ?? 'all';
    authorMadhhabFiltersEl.querySelectorAll<HTMLButtonElement>('.pill-btn').forEach((b) => {
      b.classList.toggle('active', b === btn);
    });
    renderAuthorList();
    renderAuthorDetail();
  });

  authorSearchEl.addEventListener('input', () => {
    authorSearchQuery = authorSearchEl.value;
    renderAuthorList();
    renderAuthorDetail();
  });

  // Hydrate initial state from URL parameters
  function hydrateFromUrl(): void {
    const params = new URLSearchParams(window.location.search);
    const tabParam = params.get('tab');
    const bookParam = params.get('book');
    const madhhabParam = params.get('madhhab');
    const masalahParam = params.get('masalah');
    const authorParam = params.get('author');

    if (
      madhhabParam &&
      (['shafii', 'hanafi', 'maliki', 'hanbali'] as const).includes(madhhabParam as FourMadhhab)
    ) {
      selectedTarjihMadhhab = madhhabParam as FourMadhhab;
    }

    if (masalahParam) {
      const foundMasalah = masalahBySlug.get(masalahParam) ?? masalahMap.get(masalahParam);
      if (foundMasalah) {
        selectedMasalahUri = foundMasalah.uri;
      }
    }

    if (authorParam) {
      const foundAuthor = authorBySlug.get(authorParam) ?? authorMap.get(authorParam);
      if (foundAuthor) {
        selectedAuthorUri = foundAuthor.uri;
      }
    }

    const foundBook = bookParam ? bookBySlug.get(bookParam) ?? bookMap.get(bookParam) : undefined;

    rebuildGraph();
    renderInspector(null);
    renderTarjih();
    renderMasalahList();
    renderMasalahDetail();
    renderAuthorList();
    renderAuthorDetail();

    if (tabParam === 'tarjih' || tabParam === 'compare' || tabParam === 'authors' || tabParam === 'graph') {
      if (tabParam === 'graph' && foundBook) {
        focusBookInGraph(foundBook.uri, false);
      } else {
        switchTab(tabParam, false);
      }
      return;
    }

    if (foundBook) {
      focusBookInGraph(foundBook.uri, false);
    } else if (masalahParam && masalahMap.has(selectedMasalahUri)) {
      switchTab('compare', false);
    } else if (authorParam && authorMap.has(selectedAuthorUri)) {
      switchTab('authors', false);
    } else if (madhhabParam) {
      switchTab('tarjih', false);
    }
  }

  hydrateFromUrl();
}

init().catch((err) => {
  const el = document.getElementById('app');
  if (el) {
    el.innerHTML = `<pre style="padding:24px;color:#991b1b">Failed to initialize turath-graph explorer: ${String(err)}</pre>`;
  }
});
