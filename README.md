# turath-graph

> **Open Epistemic Knowledge Graph for Classical Sunni Islamic Jurisprudence (4 Madhahib)**
>
> *Graf Pengetahuan Epistemik Terbuka untuk Tradisi Kitab Fiqh 4 Madzhab (Hanafi, Maliki, Syafi'i, Hanbali)*

[![License: MIT](https://img.shields.io/badge/code-MIT-0f766e.svg)](./LICENSE)
[![Data License: CC-BY-4.0](https://img.shields.io/badge/data-CC--BY--4.0-b45309.svg)](./LICENSE-DATA)
[![Node.js >= 22](https://img.shields.io/badge/node-%3E%3D22.12-1d4ed8.svg)](https://nodejs.org/)
[![Live Explorer](https://img.shields.io/badge/web%20explorer-live-0f6d52.svg)](https://ridloabelian.github.io/turath-graph/)

**Interactive Web Explorer:** <https://ridloabelian.github.io/turath-graph/>

---

## Why `turath-graph` Exists / Misi Produk

**EN:** Digital Islamic text corpora (such as Shamela and OpenITI) preserve thousands of classical volumes as searchable text, yet flat text alone leaves AI systems unable to distinguish a **Matan** from its **Syarah**, **Hasyiyah**, **Taqrirat**, **Nazm**, or **Mukhtashar**, or to separate a school's authoritative **mu'tamad** ruling from **qaul qadim**, **marjuh**, **syadz**, or external **khilaf 'ali** positions. `turath-graph` complements existing digital libraries by providing a machine-verified epistemic layer mapping book lineages, *tarjih* authority hierarchies across the four Sunni *madhahib*, and comparative *mas'alah* rulings.

**ID:** Korpus teks Islam digital (seperti Shamela dan OpenITI) telah berjasa melestarikan ribuan kitab klasik dalam bentuk teks terindeks, namun teks datar (*flat text*) saja belum memetakan relasi **Matan → Syarah → Hasyiyah → Taqrirat → Nazm → Mukhtashar** maupun membedakan **pendapat *mu'tamad* (pegangan resmi madzhab)** dari **qaul qadim / marjuh / syadz / khilaf 'ali**. `turath-graph` melengkapi ekosistem pustaka turats digital sebagai graf pengetahuan epistemik terbuka untuk silsilah kitab 4 madzhab (Hanafi, Maliki, Syafi'i, Hanbali), hierarki *tarjih*, dan perbandingan hukum lintas madzhab.

---

## Verified Seed Corpus (`v0.2.0`)

Measured directly from the validated `data/graph/` corpus via `node dist/cli.js stats`:

| Metric | Count | Breakdown |
|---|---:|---|
| **Books** | **122** | Syafi'i: `47` · Hanafi: `27` · Maliki: `22` · Hanbali: `23` · Comparative: `3` |
| **Book Genres** | **8** | `matan` (`27`), `mukhtashar` (`22`), `sharh` (`47`), `hashiyah` (`15`), `taqrirat` (`1`), `nazm` (`2`), `fatwa_collection` (`5`), `comparative_fiqh` (`3`) |
| **Jurists (Authors)** | **98** | Syafi'i: `35` · Hanafi: `24` · Maliki: `21` · Hanbali: `16` · Comparative: `2` (2nd–15th AH) |
| **Topics (`Bab`)** | **9** | `taharah`, `salah`, `zakah`, `siyam`, `muamalat`, `munakahat`, `hajj`, `waqf`, `faraidh` |
| **Comparative Mas'alah** | **26** | Cross-school questions with canonical `quran:` / `hadith:` URIs |
| **Ruling Positions** | **115** | `104` `mutamad` rulings (all 4 madhahib × 26 mas'alah) + `11` explicit `marjuh` (`6`) / `khilaf_ali` (`3`) / `qadim` (`2`) contrasts |
| **Graph Edges** | **835** | `AUTHORED_BY` (`123`), `SHARH_OF` (`47`), `HASHIYAH_OF` (`15`), `TAQRIRAT_OF` (`1`), `MUKHTASHAR_OF` (`12`), `NAZM_OF` (`1`), `DEPENDS_ON` (`38`), `SUPERSEDES_IN_TARJIH` (`7`), `ADDRESSES_MASALAH` (`429`), `CITES_DALIL` (`162`) |
| **Bibliography Sources** | **14** | Classical *madkhal*, *tarjih*, *tabaqat*, comparative *fiqh*, & pesantren curriculum studies |
| **Verified Shamela IDs** | **93 / 122** | Live-verified against `shamela.ws/book/<id>` via `scripts/verify-shamela-uris.mjs` (`29` composite/absent works remain strictly `null`) |

---

## Canonical URI Contract

| Entity / Reference | Canonical Pattern | Example |
|---|---|---|
| **Book Node** | `turath:<book_slug>` | `turath:minhaj-al-talibin` |
| **Typed / Sub-Node** | `turath:<kind>:<slug>` | `turath:author:al-nawawi`, `turath:masalah:nikah-tanpa-wali` |
| **Shamela Link** | `shamela:<book_id>` / `shamela:<id>:<vol>:<page>` / `null` | `shamela:12096` (`null` if unverified/composite) |
| **Qur'an Reference** | `quran:<surah>:<ayah>` | `quran:5:6` |
| **Hadith Reference** | `hadith:<collection>:<number>` | `hadith:bukhari:756`, `hadith:muslim:1587` |
| **Fatwa Reference** | `fatwa:<authority>:<id>` | `fatwa:mui:12-2024` |

---

## Kitab Lineage Diagrams / Silsilah Kitab Induk

### 1. Shafi'i Curriculum & *Tarjih* Lineage (Al-Azhar & Pesantren Nusantara)

```mermaid
flowchart TD
  umm["Al-Umm (Imam al-Shafi'i, d. 204 AH)"]
  muzani["Mukhtashar al-Muzani (d. 264 AH)"]
  muhadzdzab["Al-Muhadzdzab (al-Shirazi, d. 476 AH)"]
  majmu["Al-Majmu' (al-Nawawi, d. 676 AH)"]
  nihayat_mathlab["Nihayat al-Mathlab (al-Juwayni, d. 478 AH)"]
  basith["Al-Basith (al-Ghazali, d. 505 AH)"]
  wasith["Al-Wasith (al-Ghazali, d. 505 AH)"]
  wajiz["Al-Wajiz (al-Ghazali, d. 505 AH)"]
  fath_aziz["Fath al-'Aziz (al-Rafi'i, d. 623 AH)"]
  muharrar["Al-Muharrar (al-Rafi'i, d. 623 AH)"]
  minhaj["Minhaj al-Thalibin (al-Nawawi, d. 676 AH)"]
  tuhfah["Tuhfat al-Muhtaj (Ibn Hajar, d. 974 AH)"]
  nihayah["Nihayat al-Muhtaj (al-Ramli, d. 1004 AH)"]
  mughni["Mughni al-Muhtaj (al-Shirbini, d. 977 AH)"]
  syarwani["Hashiyat al-Shirwani (d. 1301 AH)"]
  syabramallisi["Hashiyat al-Shabramallisi (d. 1087 AH)"]
  qurrah["Qurrat al-'Ain (al-Malibari, d. 987 AH)"]
  fath_muin["Fath al-Mu'in (al-Malibari, d. 987 AH)"]
  ianah["I'anat al-Thalibin (Bakri Shatha, d. 1310 AH)"]

  abi_syuja["Matan Abi Syuja' (d. 593 AH)"]
  fath_qarib["Fath al-Qarib (Ibn Qasim, d. 918 AH)"]
  bajuri["Hashiyat al-Bajuri (d. 1277 AH)"]
  kifayah["Kifayat al-Akhyar (al-Hisni, d. 829 AH)"]
  iqna["Al-Iqna' (al-Shirbini, d. 977 AH)"]

  safinah["Safinat al-Naja (Salim ibn Sumayr, d. 1271 AH)"]
  kasyifah["Kasyifat al-Saja (Nawawi al-Bantani, d. 1314 AH)"]

  muzani -->|MUKHTASHAR_OF| umm
  muhadzdzab -->|DEPENDS_ON| umm
  majmu -->|SHARH_OF| muhadzdzab
  nihayat_mathlab -->|SHARH_OF| muzani
  basith -->|MUKHTASHAR_OF| nihayat_mathlab
  wasith -->|MUKHTASHAR_OF| basith
  wajiz -->|MUKHTASHAR_OF| wasith
  fath_aziz -->|SHARH_OF| wajiz
  muharrar -->|DEPENDS_ON| wajiz
  minhaj -->|MUKHTASHAR_OF| muharrar
  tuhfah -->|SHARH_OF| minhaj
  nihayah -->|SHARH_OF| minhaj
  mughni -->|SHARH_OF| minhaj
  syarwani -->|HASHIYAH_OF| tuhfah
  syabramallisi -->|HASHIYAH_OF| nihayah
  qurrah -->|DEPENDS_ON| tuhfah
  fath_muin -->|SHARH_OF| qurrah
  ianah -->|HASHIYAH_OF| fath_muin

  fath_qarib -->|SHARH_OF| abi_syuja
  bajuri -->|HASHIYAH_OF| fath_qarib
  kifayah -->|SHARH_OF| abi_syuja
  iqna -->|SHARH_OF| abi_syuja
  kasyifah -->|SHARH_OF| safinah
```

### 2. Hanafi, Maliki & Hanbali *Tarjih* Spines

```mermaid
flowchart TD
  subgraph Hanafi
    ashl["Al-Ashl (al-Shaybani, d. 189 AH)"]
    kafi_h["Al-Kafi (al-Hakim al-Shahid, d. 334 AH)"]
    mabsuth["Al-Mabsuth (al-Sarakhsi, d. 483 AH)"]
    quduri["Mukhtashar al-Quduri (d. 428 AH)"]
    bidayah_h["Bidayat al-Mubtadi (d. 593 AH)"]
    hidayah["Al-Hidayah (al-Marghinani, d. 593 AH)"]
    tanwir["Tanwir al-Abshar (al-Timurtashi, d. 1004 AH)"]
    durr["Al-Durr al-Mukhtar (al-Haskafi, d. 1088 AH)"]
    radd["Radd al-Muhtar (Ibn 'Abidin, d. 1252 AH)"]
    taqrirat["Taqrirat al-Rafi'i (d. 1323 AH)"]
    kafi_h -->|MUKHTASHAR_OF| ashl
    mabsuth -->|SHARH_OF| kafi_h
    bidayah_h -->|DEPENDS_ON| quduri
    hidayah -->|SHARH_OF| bidayah_h
    durr -->|SHARH_OF| tanwir
    radd -->|HASHIYAH_OF| durr
    taqrirat -->|TAQRIRAT_OF| radd
  end

  subgraph Maliki
    muwaththa["Al-Muwaththa' (Imam Malik, d. 179 AH)"]
    mudawwanah["Al-Mudawwanah (Sahnun, d. 240 AH)"]
    khalil["Mukhtashar Khalil (d. 776 AH)"]
    dardir["Al-Syarh al-Kabir (al-Dardir, d. 1201 AH)"]
    dasuqi["Hashiyat al-Dasuqi (d. 1230 AH)"]
    mudawwanah -->|DEPENDS_ON| muwaththa
    khalil -->|DEPENDS_ON| mudawwanah
    dardir -->|SHARH_OF| khalil
    dasuqi -->|HASHIYAH_OF| dardir
  end

  subgraph Hanbali
    khiraqi["Mukhtashar al-Khiraqi (d. 334 AH)"]
    mughni_hb["Al-Mughni (Ibn Qudamah, d. 620 AH)"]
    muqni["Al-Muqni' (Ibn Qudamah, d. 620 AH)"]
    inshaf["Al-Inshaf (al-Mardawi, d. 885 AH)"]
    zad["Zad al-Mustaqni' (al-Hajjawi, d. 968 AH)"]
    raudh["Al-Raudh al-Murbi' (al-Buhuti, d. 1051 AH)"]
    muntaha["Muntaha al-Iradat (Ibn al-Najjar, d. 972 AH)"]
    mughni_hb -->|SHARH_OF| khiraqi
    inshaf -->|SHARH_OF| muqni
    zad -->|MUKHTASHAR_OF| muqni
    raudh -->|SHARH_OF| zad
    muntaha -->|DEPENDS_ON| muqni
  end
```

---

## Quick Start / Instalasi & Penggunaan

Requires **Node.js >= 22.12** (uses Node's native `node:sqlite` + FTS5 without native C++ add-on compilation).

```bash
git clone https://github.com/ridloabelian/turath-graph.git
cd turath-graph
npm ci
npm run typecheck && npm test && npm run validate && npm run build
```

### CLI Commands (`src/cli.ts` / `dist/cli.js`)

```bash
# Validate schema, DAG acyclicity, chronological integrity, and 4-madhhab completeness
node dist/cli.js validate

# Inspect dataset metrics
node dist/cli.js stats

# Trace Matan <-> Sharh <-> Hashiyah lineage tree
node dist/cli.js lineage minhaj-al-talibin
node dist/cli.js lineage matan-abi-syuja

# Trace shortest lineage path & shared ancestors between two books
node dist/cli.js path tuhfat-al-muhtaj nihayat-al-muhtaj
node dist/cli.js path tuhfat-al-muhtaj al-umm

# Inspect a book's tarjih authority tier and regional fatwa preference
node dist/cli.js authority tuhfat-al-muhtaj --region Nusantara
node dist/cli.js authority muntaha-al-iradat

# Inspect madhhab mu'tamad hierarchy (with optional region)
node dist/cli.js tarjih shafii --region Nusantara
node dist/cli.js tarjih hanafi

# Compare 4 madhahib on a mas'alah (highlighting mu'tamad vs qadim/marjuh/khilaf_ali)
node dist/cli.js compare --list
node dist/cli.js compare bacaan-alfatihah-makmum
node dist/cli.js compare wakaf-uang-tunai
node dist/cli.js compare talak-tiga-sekaligus

# SQLite FTS5 search with Arabic orthographic & transliteration normalization
node dist/cli.js search "تحفة المحتاج"
node dist/cli.js search "الام"
node dist/cli.js search "syafii"
node dist/cli.js search "Ibn Hajar"

# Inspect a jurist's works and commentary network
node dist/cli.js author al-nawawi

# Regenerate derived AUTHORED_BY / ADDRESSES_MASALAH / CITES_DALIL edges
npm run sync:edges
```

---

## MCP Server (`turath-graph-mcp`)

Expose **7 tools**, **3 resources**, and **2 prompts** over standard `stdio` JSON-RPC for Claude Code, Antigravity, Cursor, or OpenClaw:

### Tools
- `get_book_lineage`
- `find_lineage_path`
- `check_book_authority`
- `resolve_mutamad_hierarchy`
- `compare_madhahib`
- `search_turath_graph`
- `get_author_network`

### Resources
- `turath://stats` — Live dataset coverage statistics
- `turath://masalah` — Full topics (`bab`) & comparative *mas'alah* index
- `turath://tarjih/{madhhab}` — Ranked *mu'tamad* authority hierarchy per *madhhab*

### Prompts
- `comparative_fiqh_brief` — Grounded 4-school comparison prompt with optional regional convention
- `kitab_lineage_study_guide` — Grounded *Matan → Syarah → Hasyiyah* curriculum roadmap prompt

Example MCP client configuration:

```json
{
  "mcpServers": {
    "turath-graph": {
      "command": "node",
      "args": ["/absolute/path/to/turath-graph/dist/mcp.js"]
    }
  }
}
```

---

## Open Graph Exports & Static Web Explorer

Running `npm run build` produces:

- `dist/exports/turath-graph.sqlite` — SQLite Property Graph + `FTS5` search table (`nodes`, `edges`, `nodes_fts`, `tarjih_hierarchies`, `bibliography`)
- `dist/exports/turath-graph.graphml` — GraphML 1.0 XML for Gephi / Cytoscape Desktop / NetworkX
- `dist/exports/turath-graph.jsonld` — JSON-LD 1.1 with canonical `@context` namespaces
- `dist/exports/turath-graph.json` — Complete JSON bundle
- `web/dist/` — Zero-backend static Vite + Cytoscape.js explorer (with **Lineage Graph + Path Tracer**, **Tarjih Hierarchy**, **Compare Mas'alah**, **Authors & Tabaqat**, URL deep-linking, and bundled `./exports/` downloads) deployed to **GitHub Pages** at <https://ridloabelian.github.io/turath-graph/> (`npm run dev:web` for local preview)

---

## Bibliographic Provenance

Curated strictly from verified classical *madkhal*, *tarjih*, *tabaqat*, and comparative jurisprudence sources (no invented dates or unverified Shamela IDs):

- Akram Yusuf al-Qawasimi — *Al-Madkhal ila Madzhab al-Imam al-Syafi'i*
- 'Alawi ibn Ahmad al-Saqqaf — *Al-Fawa'id al-Makkiyyah*
- Taj al-Din al-Subki — *Tabaqat al-Syafi'iyyah al-Kubra*
- Ibn 'Abidin — *Syarh 'Uqud Rasm al-Mufti*
- Mustafa Ahmad al-Zarqa — *Al-Madkhal al-Fiqhi al-'Amm*
- Muhammad Ibrahim 'Ali — *Istilah al-Madzhab 'inda al-Malikiyyah*
- Muhammad ibn al-Hasan al-Hajawi — *Al-Fikr al-Sami fi Tarikh al-Fiqh al-Islami*
- 'Abd al-Qadir Ibn Badran — *Al-Madkhal ila Madzhab al-Imam Ahmad ibn Hanbal*
- Bakr ibn 'Abd Allah Abu Zaid — *Al-Madkhal al-Mufashshal ila Fiqh al-Imam Ahmad*
- Khair al-Din al-Zirikli — *Al-A'lam*
- Ibn Rusyd al-Hafid — *Bidayat al-Mujtahid wa Nihayat al-Muqtashid*
- 'Abd al-Rahman al-Jaziri — *Al-Fiqh 'ala al-Madzahib al-Arba'ah*
- Wahbah al-Zuhaili — *Al-Fiqh al-Islami wa Adillatuhu*
- Martin van Bruinessen — *Kitab Kuning, Pesantren dan Tarekat*

---

## Dual License

- **Source Code (`src/`, `web/`, `scripts/`, `tests/`)**: [MIT License](./LICENSE)
- **Dataset (`data/graph/*` and compiled graph exports)**: [CC-BY-4.0](./LICENSE-DATA)
