import cytoscape, { type Core, type ElementDefinition } from 'cytoscape';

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
  death_ah: number;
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

async function init(): Promise<void> {
  const res = await fetch('./turath-graph.json');
  if (!res.ok) {
    throw new Error(`Failed to fetch turath-graph.json (${res.status})`);
  }
  const bundle = (await res.json()) as DatasetBundle;

  const bibMap = new Map(bundle.bibliography.map((b) => [b.id, b]));
  const authorMap = new Map(bundle.authors.map((a) => [a.uri, a]));
  const bookMap = new Map(bundle.books.map((b) => [b.uri, b]));
  const topicMap = new Map(bundle.topics.map((t) => [t.uri, t]));
  const masalahMap = new Map(bundle.masalah.map((m) => [m.uri, m]));

  const bookGraphEdges = bundle.edges.filter((e) => e.type in LINEAGE_EDGE_COLORS);

  // Header dynamic stats
  const statsBar = document.getElementById('stats-bar')!;
  statsBar.innerHTML = [
    `${bundle.books.length} Books`,
    `${bundle.authors.length} Authors`,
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

  // Tab switching
  const tabBtns = Array.from(document.querySelectorAll<HTMLButtonElement>('.tab-btn'));
  const viewPanels = {
    graph: document.getElementById('view-graph')!,
    tarjih: document.getElementById('view-tarjih')!,
    compare: document.getElementById('view-compare')!
  };

  let cy: Core | null = null;
  let activeBookUri: string | null = null;

  function switchTab(target: 'graph' | 'tarjih' | 'compare'): void {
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
  }

  for (const btn of tabBtns) {
    btn.addEventListener('click', () => {
      const tab = btn.dataset.tab as 'graph' | 'tarjih' | 'compare';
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

  function renderInspector(bookUri: string | null): void {
    if (!bookUri) {
      inspectorEl.innerHTML = `
        <div class="inspector-empty">
          <h2>Select a Book Node</h2>
          <p>Click any kitab node to highlight its <strong>Matan ↔ Syarah ↔ Hasyiyah</strong> lineage, Hijri author dates, and bibliographic provenance.</p>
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

    inspectorEl.innerHTML = `
      <div>
        <span class="badge badge-${esc(book.madhhab)}">${esc(book.madhhab)}</span>
        <span class="badge badge-comparative">${esc(book.book_type)}</span>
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
            <strong>${esc(a.name)}</strong> (<span class="arabic">${esc(a.name_ar)}</span>) —
            <strong>d. ${a.death_ah} AH</strong> (${a.century_ah}th c.)<br/>
            <span style="font-size:12px;color:var(--ink-muted)">${esc(a.tabaqah)} · ${esc(a.region)}</span>
          </div>
        `
          )
          .join('')}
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
  }

  function applyHighlight(uri: string | null): void {
    if (!cy) return;
    cy.elements().removeClass('dimmed focused');
    if (!uri) return;
    const node = cy.getElementById(uri);
    if (node.length === 0) return;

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

    // Default: breadthfirst top-down from root matan nodes (nodes with 0 outgoing edges in visible subgraph)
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
    const q = searchQuery.trim().toLowerCase();
    const visibleBooks = bundle.books.filter((b) => {
      if (selectedMadhhab !== 'all' && b.madhhab !== selectedMadhhab) return false;
      if (b.century_ah < minCentury || b.century_ah > maxCentury) return false;
      if (!activeGenres.has(b.book_type)) return false;
      if (q.length > 0) {
        const authorsText = b.author_uris
          .map((u) => {
            const a = authorMap.get(u);
            return a ? `${a.name} ${a.name_ar} ${a.slug}` : '';
          })
          .join(' ');
        const haystack = `${b.title} ${b.title_ar} ${b.slug} ${b.alternate_titles.join(' ')} ${authorsText}`.toLowerCase();
        if (!haystack.includes(q)) return false;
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
      applyHighlight(activeBookUri);
      renderInspector(activeBookUri);
    });

    cy.on('tap', (evt) => {
      if (evt.target === cy) {
        activeBookUri = null;
        applyHighlight(null);
        renderInspector(null);
      }
    });

    if (activeBookUri && visibleIds.has(activeBookUri)) {
      applyHighlight(activeBookUri);
      renderInspector(activeBookUri);
    }
  }

  function focusBookInGraph(uri: string): void {
    switchTab('graph');
    // Ensure filters do not hide target book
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
    rebuildGraph();
    if (cy) {
      const node = cy.getElementById(uri);
      if (node.length > 0) {
        cy.animate({ center: { eles: node }, zoom: 1.25 }, { duration: 250 });
      }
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
  });

  // TAB 2: TARJIH HIERARCHY
  let selectedTarjihMadhhab: 'shafii' | 'hanafi' | 'maliki' | 'hanbali' = 'shafii';
  const tarjihPillsEl = document.getElementById('tarjih-madhhab-pills')!;
  const tarjihContentEl = document.getElementById('tarjih-content')!;

  function renderTarjih(): void {
    const four: Array<'shafii' | 'hanafi' | 'maliki' | 'hanbali'> = [
      'shafii',
      'hanafi',
      'maliki',
      'hanbali'
    ];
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
        selectedTarjihMadhhab = btn.dataset.madhhab as typeof selectedTarjihMadhhab;
        renderTarjih();
      });
    });

    tarjihContentEl.querySelectorAll<HTMLButtonElement>('[data-jump-book]').forEach((btn) => {
      btn.addEventListener('click', () => {
        focusBookInGraph(btn.dataset.jumpBook!);
      });
    });
  }

  // TAB 3: COMPARE MAS'ALAH
  const topicFilterEl = document.getElementById('topic-filter') as HTMLSelectElement;
  const masalahListEl = document.getElementById('masalah-list')!;
  const masalahDetailEl = document.getElementById('masalah-detail')!;

  let selectedTopicUri = 'all';
  let selectedMasalahUri = bundle.masalah[0]?.uri ?? '';

  topicFilterEl.innerHTML = [
    `<option value="all">All Topics (${bundle.masalah.length})</option>`,
    ...bundle.topics
      .slice()
      .sort((a, b) => a.order - b.order)
      .map((t) => `<option value="${esc(t.uri)}">${esc(t.name)}</option>`)
  ].join('');

  function renderMasalahList(): void {
    const filtered = bundle.masalah.filter(
      (m) => selectedTopicUri === 'all' || m.topic_uri === selectedTopicUri
    );
    if (!filtered.some((m) => m.uri === selectedMasalahUri) && filtered[0]) {
      selectedMasalahUri = filtered[0].uri;
    }

    masalahListEl.innerHTML = filtered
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
      });
    });
  }

  function renderMasalahDetail(): void {
    const m = masalahMap.get(selectedMasalahUri);
    if (!m) return;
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
        <span class="badge badge-comparative">${esc(topic?.name ?? m.topic_uri)}</span>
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

    masalahDetailEl.querySelectorAll<HTMLButtonElement>('[data-jump-book]').forEach((btn) => {
      btn.addEventListener('click', () => {
        focusBookInGraph(btn.dataset.jumpBook!);
      });
    });
  }

  function selectMasalahAndOpenCompare(mUri: string): void {
    selectedTopicUri = 'all';
    topicFilterEl.value = 'all';
    selectedMasalahUri = mUri;
    renderMasalahList();
    renderMasalahDetail();
    switchTab('compare');
  }

  topicFilterEl.addEventListener('change', () => {
    selectedTopicUri = topicFilterEl.value;
    renderMasalahList();
    renderMasalahDetail();
  });

  // Initial renders
  rebuildGraph();
  renderInspector(null);
  renderTarjih();
  renderMasalahList();
  renderMasalahDetail();
}

init().catch((err) => {
  const el = document.getElementById('app');
  if (el) {
    el.innerHTML = `<pre style="padding:24px;color:#991b1b">Failed to initialize turath-graph explorer: ${String(err)}</pre>`;
  }
});
