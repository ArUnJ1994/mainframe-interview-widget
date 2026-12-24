// MainframePrepWidget.js — Scriptable iOS Widget (Zero Mac / Zero Xcode!)
// Setup on iPhone:
// 1. Install the free "Scriptable" app from the App Store.
// 2. Create a new script, paste this entire file, name it "Mainframe Prep".
// 3. Home Screen -> Long Press -> "+" -> Scriptable -> pick Small/Medium/Large.
// 4. Edit Widget -> Script: "Mainframe Prep" -> Parameter (optional):
//      DYK | QA | DELOITTE | KPMG | EY | DB2 | CICS | COBOL | RANDOM
// 5. Tap the widget anytime to view the full Big-4 Answer, Follow-Up Probe,
//    and mark cards as Mastered.
//
// Auto-updating daily feed (RECOMMENDED):
//   Paste your GitHub Raw URL or GitHub Gist Raw URL below.
//   The widget checks once every 24h (with ETag caching + offline fallback),
//   merges brand-new cards automatically, and highlights today's NEW card!
const REMOTE_FEED_URL = "https://raw.githubusercontent.com/ArUnJ1994/mainframe-interview-widget/main/mainframe_questions.json";
const SYNC_INTERVAL_MS = 24 * 60 * 60 * 1000; // check daily
const STATE_FILE = "mainframe_prep_state.json";
const CACHE_FILE = "mainframe_deck_cache.json";
const EXTERNAL_DECK = "mainframe_questions.json";

const BUILTIN_DECK = [
  {
    id: 1,
    type: "qa",
    firmStyle: "Deloitte",
    topic: "DB2 Performance",
    difficulty: "9+ YoE Lead",
    didYouKnow: "DB2 z/OS can skip shared locks on committed rows with CURRENTDATA(NO) and ISOLATION(CS)—often cutting locking CPU by 15–30% on high-concurrency OLTP.",
    question: "A critical payment batch reading a 400M-row DB2 table jumped from 18 min to 2 hr 10 min after a minor release. Walk through your exact triage.",
    answer: "1) Compare SMF 101 / DB2 Accounting trace deltas (Class 1 vs 2 vs 3 waits) to separate CPU/access-path regression from lock/I-O waits. 2) Check PLAN_TABLE / SYSPACKSTMT for access path flip or stale RUNSTATS. 3) Review bufferpool hit ratio & GBP dependency. 4) Mitigate via PLANMGMT EXTENDED -> SWITCH(PREVIOUS) or APREUSE/OPTHINT. 5) Fix permanently with automated RUNSTATS histograms and CI EXPLAIN regression gates.",
    followUp: "How do you decide between SWITCH(PREVIOUS) vs running RUNSTATS immediately during a live SLA breach?"
  },
  {
    id: 2,
    type: "qa",
    firmStyle: "KPMG",
    topic: "CICS Internals",
    difficulty: "9+ YoE Lead",
    didYouKnow: "A single non-threadsafe CICS command forces a TCB switch back to the quasi-reentrant (QR) TCB—turning a multi-core z16 into a single-threaded bottleneck.",
    question: "Peak-hour card authorizations queue in CICS with high QR TCB dispatch delay while LPAR CPU is only 58%. What is happening and how do you fix it?",
    answer: "Workload is single-threading on the QR TCB instead of scaling across Open TCBs (L8/L9). Check SMF 110 / PA trace for DSCHMDLY, QRMODDLY, and CHGTCB switch counts. Audit modules for static WORKING-STORAGE and CWA/TWA mutation, then migrate eligible programs to CONCURRENCY(THREADSAFE) + API(OPENAPI). Route around non-threadsafe vendor exits across multiple AORs via CICSPlex SM WLM.",
    followUp: "What hidden data-corruption bug appears when flipping COBOL to THREADSAFE without auditing WORKING-STORAGE vs LOCAL-STORAGE?"
  },
  {
    id: 3,
    type: "dyk",
    firmStyle: "EY",
    topic: "Modernization",
    difficulty: "Architecture",
    didYouKnow: "Naive 'lift-and-shift' emulation of tightly coupled COBOL + DB2 batch to cloud often INCREASES latency 5–15× because cross-memory calls and hiperspace sorts have no 1:1 cloud equivalent.",
    question: "A client wants to 'exit the mainframe in 18 months' to cut MIPS cost. How do you push back constructively with a defensible roadmap?",
    answer: "Quantify true baseline cost (R4HA MSU, Tailored Fit Pricing vs MLC, zIIP offload). Run a 6R disposition: keep high-throughput ledgers temporarily on z/OS while offloading read-heavy analytics, APIs, and channels first. Decouple via Strangler Fig + CDC event streaming (IIDR/Kafka). Capture 90-day quick MIPS wins (COBOL v6 ARCH, DFSORT tuning, batch shifting). Tie every phase to parallel-run SOX reconciliation.",
    followUp: "How do you validate financial parity between legacy mainframe ledgers and cloud microservices during a 6-month dual-run?"
  },
  {
    id: 4,
    type: "qa",
    firmStyle: "Deloitte",
    topic: "COBOL v6 & Compiler",
    difficulty: "9+ YoE Lead",
    didYouKnow: "Enterprise COBOL v6 aggressively optimizes undefined behavior—frequently exposing decade-old table-subscript overflows (SSRANGE) and uninitialized fields that silently 'worked' in v4.",
    question: "During COBOL v4.2 to v6.4 migration, a settlement job produces different totals and occasional S0C4 ONLY at OPT(2). How do you lead remediation?",
    answer: "v6 OPT(2) rearranges code assuming valid bounds, valid packed-decimal sign nibbles, and matched LINKAGE lengths. Compile QA builds with SSRANGE, NUMCHECK, PARMCHECK, INITCHECK, and ZONEDATA(PFD/MIG). Check ARITH(COMPAT vs EXTEND) and TRUNC mismatches between caller/callee. Build binary/numeric golden diff harnesses. Remediate data hygiene and keep OPT(2)+ARCH(14) in prod.",
    followUp: "Why shouldn't you leave ZONEDATA(NOPFD) and OPT(0) enabled in production permanently?"
  },
  {
    id: 5,
    type: "qa",
    firmStyle: "KPMG",
    topic: "Batch & JCL Resilience",
    difficulty: "9+ YoE Lead",
    didYouKnow: "Restarting a non-idempotent DB2/VSAM batch job without synchronized commit + file repositioning is the #1 cause of duplicate financial postings in prod incidents.",
    question: "Design a restartable, SOX-auditable nightly settlement batch processing 80M transactions across DB2, sequential files, and IBM MQ in a 2-hour window.",
    answer: "Store logical checkpoints (last key, record count, run ID, hash checksum) in a DB2 control table inside the EXACT same UOW commit as business updates. Write outputs to per-step GDGs or enforce downstream idempotency keys. Partition input by non-overlapping hash/account range into parallel streams to avoid hot index leaves. Log immutable debit/credit hash totals for ITGC audits and add a reject-rate circuit breaker.",
    followUp: "How do you recover when 3 of 8 parallel partitions committed and partition 4 abended with -911 deadlock?"
  },
  {
    id: 6,
    type: "dyk",
    firmStyle: "Deloitte",
    topic: "Cost & zIIP",
    difficulty: "Executive",
    didYouKnow: "Work executed on IBM zIIP specialty engines does NOT count toward billable GCP MSUs—offloading DRDA SQL, DB2 utilities, and Java/z/OS Connect directly lowers IBM licensing spend.",
    question: "What are the top 5 architectural levers to cut a bank's Rolling 4-Hour Average (R4HA) MSU bill without rewriting core COBOL?",
    answer: "1) Flatten peak R4HA windows by shifting flexible batch/REORG/RUNSTATS jobs. 2) Maximize zIIP offload (DRDA, utilities, DFSORT zIIP, z/OS Connect). 3) Recompile top 20% CPU modules with COBOL v6 OPT(2) + ARCH(current z-box). 4) Remove accidental MIPS (tablespace scans, excessive commits, chatty CICS/MQ calls, prod tracing). 5) Right-size bufferpools & DASD caching.",
    followUp: "Explain Tailored Fit Pricing (TFP) vs classic R4HA/AWLC billing to a CFO."
  },
  {
    id: 7,
    type: "qa",
    firmStyle: "EY",
    topic: "IBM MQ & 2PC",
    difficulty: "9+ YoE Lead",
    didYouKnow: "Calling MQPUT without MQPMO_SYNCPOINT in CICS+DB2 commits the message immediately—if DB2 later rolls back on -911, downstream systems process a ghost payment.",
    question: "Downstream microservices receive duplicate or 'ghost' wire events from your CICS-COBOL payment engine during DB2 spikes. Diagnose and fix.",
    answer: "Ghost events stem from MQPMO_NO_SYNCPOINT bypassing CICS two-phase commit (RRS). Enforce MQPMO_SYNCPOINT / MQGMO_SYNCPOINT across the UOW. Duplicates happen from backout retries or ambiguous timeouts: configure BOTHRESH + Backout Queue (BOQ), stamp a deterministic business UUID/CorrelationId, make consumers idempotent via an inbox dedup table, and inspect MQMD-BACKOUT-COUNT to prevent poison-message abend loops.",
    followUp: "Trade-off: at-least-once delivery with idempotency vs end-to-end distributed XA transactions?"
  },
  {
    id: 8,
    type: "qa",
    firmStyle: "Deloitte",
    topic: "DB2 Locking",
    difficulty: "9+ YoE Lead",
    didYouKnow: "DB2 lock escalation silently upgrades thousands of row/page locks into a single TABLESPACE lock once NUMLKTS is crossed—freezing unrelated online CICS users.",
    question: "Compare SQLCODE -911, -913, and -904, and explain how to eliminate recurring lock escalations and deadlocks in mixed CICS + batch.",
    answer: "-911: deadlock/timeout WITH auto-rollback; -913: deadlock/timeout WITHOUT rollback; -904: unavailable resource (STOP/COPY/extents/EDM). Fix: tune NUMLKTS/NUMLKUS/IRLMRWT & LOCKSIZE; enforce deterministic update ordering (Parent -> Child, sorted key); use optimistic locking for conversational screens; commit batches every 1k–10k rows (never per row); use SKIP LOCKED DATA only for work queues.",
    followUp: "Why is COMMIT EVERY 1 ROW often slower than committing every 5,000 rows?"
  },
  {
    id: 9,
    type: "dyk",
    firmStyle: "KPMG",
    topic: "Security & Compliance",
    difficulty: "9+ YoE Lead",
    didYouKnow: "Under PCI-DSS and SOX ITGC audits, shared mainframe batch IDs with PROD DB2 UPDATE access are consistently flagged as High/Critical audit findings.",
    question: "How do you modernize mainframe CI/CD and RACF security to pass a Big-4 SOX ITGC audit without slowing developer velocity?",
    answer: "Enforce Segregation of Duties (no developer PROD writes/submits): automate Git PR -> IBM DBB/Zowe pipeline promoting under non-human RACF service IDs. Tie every load module/DBRM/JCL change to a ticket + commit SHA + dual approval. Replace standing SPECIAL/UPDATE access with time-bound JIT break-glass logged to SMF 80/102. Enable ICSF dataset encryption and mask all non-prod PII/PAN.",
    followUp: "How do you handle a 2 AM Sev-1 hotfix while keeping SOX compliance intact?"
  },
  {
    id: 10,
    type: "qa",
    firmStyle: "EY",
    topic: "VSAM Internals",
    difficulty: "9+ YoE Lead",
    didYouKnow: "Legacy VSAM flags IMBED and REPLICATE were built for 1980s spinning DASD—on modern cached storage controllers they waste I/O and degrade throughput.",
    question: "A high-volume KSDS slows badly during heavy inserts and concurrent CICS reads. Explain CI/CA splits, tuning, and when to move to RLS or DB2.",
    answer: "CI splits move half a Control Interval when full; CA splits allocate new cylinders and serialize I/O when no free CIs remain. Run LISTCAT ALL to check splits/extents/FREESPACE skew. Tune CISZ (larger for sequential, lean for random), set FREESPACE based on key distribution (not monotonic appends), use LSR + BUFNI >= index levels + set count. Use VSAM RLS for multi-LPAR sharing or DB2 for hot mutable state.",
    followUp: "How do you spot a healthy sequential CA append vs a harmful mid-key CA split in LISTCAT?"
  },
  {
    id: 11,
    type: "qa",
    firmStyle: "Deloitte",
    topic: "API & Integration",
    difficulty: "9+ YoE Lead",
    didYouKnow: "z/OS Connect EE lets cloud microservices invoke CICS COMMAREA/Channel and IMS transactions via OpenAPI/JSON with OAuth2 -> RACF identity mapping.",
    question: "Compare 4 patterns to expose COBOL/DB2 logic to cloud mobile apps: z/OS Connect, MQ async, DB2 REST/DRDA, and CDC streaming.",
    answer: "z/OS Connect (Sync REST -> CICS/IMS): reuses validated business rules with low latency; guard against thread exhaustion. MQ (Async): burst-tolerant, resilient across maintenance windows. DB2 Native REST/JDBC: good for simple read-only lookups; avoid bypassing COBOL rules on writes. CDC (IIDR -> Kafka): best for offloading high-TPS reads to cloud stores with near-real-time consistency.",
    followUp: "For 10,000 TPS 'available balance' reads under 120ms, which pattern wins and why?"
  },
  {
    id: 12,
    type: "qa",
    firmStyle: "KPMG",
    topic: "Storage & DFSORT",
    difficulty: "9+ YoE Lead",
    didYouKnow: "Replacing hand-coded COBOL sort/filter loops with DFSORT/SYNCSORT ICETOOL often cuts CPU 60–80% using hardware vector instructions and memory objects.",
    question: "A 600GB daily extract takes 95 min to filter, deduplicate, and aggregate in COBOL. Redesign it without new hardware.",
    answer: "Offload INCLUDE/OMIT, INREC, SUM FIELDS, and JOINKEYS to DFSORT/SYNCSORT. Use SMS BLKSIZE=0 (half-track 27998 for FB), BUFNO=20–30 for QSAM, and hiperspace/memory objects + parallel SORTWK. Collapse multi-job passes into a single multi-OUTFIL scan. Consider zEDC compression for staging files and push filters upstream into DB2 UNLOAD.",
    followUp: "When does DFSORT JOINKEYS beat a DB2 SQL JOIN on a 500M-row reconciliation?"
  },
  {
    id: 13,
    type: "dyk",
    firmStyle: "EY",
    topic: "Abends & Root Cause",
    difficulty: "9+ YoE Lead",
    didYouKnow: "An S0C7 Data Exception is often NOT bad external data—it frequently comes from uninitialized WORKING-STORAGE COMP-3 fields or CALL USING passing spaces (X'4040').",
    question: "Walk through your 5-step diagnosis of an intermittent S0C4 or S0C7 in a 20,000-line legacy COBOL + Assembler job with no recent changes.",
    answer: "1) Capture CEEDUMP / Abend-AID / Fault Analyzer offset, PSW, registers, and key. 2) Check operand hex (X'40'/X'00') for S0C7 or pointer/OCCURS/LINKAGE mismatch for S0C4. 3) Map offset to compiler MAP/LIST/SOURCE. 4) Check LE options, runtime updates, PARM length, or missing DB2 NULL indicators. 5) Quarantine bad inputs, fix root cause, and enforce SSRANGE/NUMCHECK tests.",
    followUp: "Exact difference between S0C4 Reason Code 04 vs Reason Code 10/11?"
  },
  {
    id: 14,
    type: "qa",
    firmStyle: "Deloitte",
    topic: "DB2 Design & Partitioning",
    difficulty: "9+ YoE Lead",
    didYouKnow: "UTS Partition-by-Range (PBR) with Relative Page Numbering (RPN) breaks the 64GB limit—supporting up to 1TB per partition with online partition-level REORG.",
    question: "Redesign a 2B-row Transaction History table with 7-year retention and heavy daily inserts. How do you model it physically in DB2?",
    answer: "Use UTS PBR with RPN partitioned by accounting month/quarter so 7-year purge is a near-instant partition drop/ROTATE instead of a lock-heavy DELETE. Prevent last-page hot spots via hash/account prefix or MEMBER CLUSTER. Enable zEDC/Huffman compression (50–80% DASD reduction). Keep indexes lean; weigh DPSI vs NPSI for pruning vs cross-partition lookups.",
    followUp: "Compare DPSI vs NPSI for query latency and REORG availability."
  },
  {
    id: 15,
    type: "qa",
    firmStyle: "KPMG",
    topic: "DR & High Availability",
    difficulty: "Architecture",
    didYouKnow: "GDPS Metro Mirror delivers RPO=0 within ~300km fiber limits; Global Mirror handles cross-region async replication with seconds of RPO.",
    question: "A Tier-1 regulator mandates RPO <= 5 min and RTO <= 2 hr for core banking. How do you prove the mainframe DR architecture truly meets it?",
    answer: "Verify consistency groups cover ALL state (DB2 logs, VSAM RLS, MQ logs, GDGs, ICSF keys), not just DASD. Audit external dependencies (IAM, DNS, API gateways, SWIFT/SFTP). Inspect timed live DR test evidence—IPL, DB2 restart/in-doubt resolution, batch catch-up, reconciliation. Add immutable Safeguarded Copy cyber vaults for ransomware protection.",
    followUp: "Why doesn't synchronous Metro Mirror protect against ransomware or bad batch UPDATEs?"
  },
  {
    id: 16,
    type: "dyk",
    firmStyle: "EY",
    topic: "CICS Channels vs COMMAREA",
    difficulty: "9+ YoE Lead",
    didYouKnow: "Classic CICS COMMAREA is hard-capped at 32 KB; Channels & Containers remove that limit, handle EBCDIC/UTF-8 conversion, and reduce storage-overlay risks.",
    question: "Your team wraps legacy CICS COMMAREA programs as JSON REST APIs. What breaks at scale and how do you migrate safely?",
    answer: "COMMAREA caps at 32,763 bytes, locks in brittle fixed-length copybooks, and leaks EBCDIC/COMP-3 layouts. Migrate to CICS Channels & Containers (REQ_HDR, REQ_BODY, ERR_LIST) with automatic CCSID conversion. Wrap legacy callees in thin facade adapters, avoid multi-MB blobs in CICS memory, and monitor EDSA / above-the-bar storage.",
    followUp: "Where are CICS Containers stored in memory and why does that matter for region stability?"
  },
  {
    id: 17,
    type: "qa",
    firmStyle: "Deloitte",
    topic: "Consulting & Leadership",
    difficulty: "9+ YoE Lead",
    didYouKnow: "In Big-4 final rounds, ~40% of the score is technical depth and ~60% is structured problem framing, stakeholder communication, risk trade-offs, and executive presence.",
    question: "Describe a production mainframe release failure under business pressure. How did you lead the war room, RCA, and executive comms?",
    answer: "Use STAR+L: 1) Quantify business/regulatory stakes. 2) Lead a fast rollback decision inside 15 min rather than debugging forward on a live clock. 3) Keep jargon-free 30-min VP updates separate from the engineering bridge. 4) Deliver blameless systemic RCA (missing volume test, bind regression, copybook drift). 5) Ship permanent controls and quantify MTTR / Sev-1 reduction.",
    followUp: "A Business MD pressures you to skip a 2-hour regression suite for a Friday release—how do you respond?"
  },
  {
    id: 18,
    type: "qa",
    firmStyle: "EY",
    topic: "IMS & Hybrid State",
    difficulty: "9+ YoE Lead",
    didYouKnow: "IMS Fast Path DEDBs still outperform general RDBMS for predictable hierarchical card/telco lookups—often executing sub-millisecond with single-digit I/Os.",
    question: "When migrating IMS DB + COBOL to DB2 or PostgreSQL, what are the 4 biggest hidden traps senior developers miss?",
    answer: "1) Hierarchical-to-relational impedance (missing surrogate/FK keys causing join explosions). 2) Implicit physical segment order (GU/GN/GNP) disappearing in SQL without explicit ORDER BY keys. 3) Logical relationships & secondary indexes needing explicit association tables. 4) BMP CHKP/XRST & status codes ('GE'/'GB') differing from DB2 isolation/SQLCODE +100.",
    followUp: "How do you prove a flattened SQL query matches an IMS GNP traversal order?"
  }
];

// ---------- Storage, Auto-Sync & State ----------
const localFM = FileManager.local();
const statePath = localFM.joinPath(localFM.documentsDirectory(), STATE_FILE);
const cachePath = localFM.joinPath(localFM.documentsDirectory(), CACHE_FILE);

function mergeDecks(baseDeck, extraDeck) {
  const byId = new Map();
  for (const c of baseDeck) {
    if (c && typeof c.id === "number") byId.set(c.id, c);
  }
  for (const c of extraDeck) {
    if (c && typeof c.id === "number" && c.question && c.answer) byId.set(c.id, c);
  }
  return Array.from(byId.values()).sort((a, b) => a.id - b.id);
}

function loadCachedDeck() {
  try {
    if (localFM.fileExists(cachePath)) {
      const parsed = JSON.parse(localFM.readString(cachePath));
      if (Array.isArray(parsed) && parsed.length > 0) return parsed;
    }
  } catch (_) {}
  try {
    const icloud = FileManager.iCloud();
    const extPath = icloud.joinPath(icloud.documentsDirectory(), EXTERNAL_DECK);
    if (icloud.fileExists(extPath)) {
      const parsed = JSON.parse(icloud.readString(extPath));
      if (Array.isArray(parsed) && parsed.length > 0) return parsed;
    }
  } catch (_) {}
  return [];
}

function saveCachedDeck(cards) {
  localFM.writeString(cachePath, JSON.stringify(cards));
}

function loadState() {
  try {
    if (localFM.fileExists(statePath)) return JSON.parse(localFM.readString(statePath));
  } catch (_) {}
  return { mastered: [], seenIds: [], cursor: 0, lastSync: 0, etag: "" };
}

function saveState(state) {
  localFM.writeString(statePath, JSON.stringify(state));
}

async function syncRemoteDeck(state, force = false) {
  let deck = mergeDecks(BUILTIN_DECK, loadCachedDeck());
  if (!REMOTE_FEED_URL) return { deck, updated: false, status: "local-only" };

  const stale = Date.now() - (state.lastSync || 0) >= SYNC_INTERVAL_MS;
  if (!force && !stale) return { deck, updated: false, status: "fresh-cache" };

  try {
    const req = new Request(REMOTE_FEED_URL);
    req.timeoutInterval = 8;
    req.headers = { Accept: "application/json" };
    if (state.etag && !force) req.headers["If-None-Match"] = state.etag;

    const raw = await req.loadString();
    const resp = req.response || {};
    if (resp.statusCode === 304) {
      state.lastSync = Date.now();
      saveState(state);
      return { deck, updated: false, status: "not-modified" };
    }
    const parsed = JSON.parse(raw);
    if (Array.isArray(parsed) && parsed.length > 0) {
      const prevCount = deck.length;
      deck = mergeDecks(BUILTIN_DECK, parsed);
      saveCachedDeck(deck);
      state.lastSync = Date.now();
      if (resp.headers && (resp.headers.ETag || resp.headers.etag)) {
        state.etag = resp.headers.ETag || resp.headers.etag;
      }
      saveState(state);
      return { deck, updated: deck.length > prevCount, status: `synced (${deck.length})` };
    }
  } catch (err) {
    return { deck, updated: false, status: "offline-fallback" };
  }
  return { deck, updated: false, status: "unchanged" };
}

function isCardNew(card, state) {
  const seen = state.seenIds || [];
  if (!card.addedDate) return false;
  const ageDays = (Date.now() - new Date(card.addedDate + "T00:00:00Z").getTime()) / 86400000;
  return ageDays <= 2 && !seen.includes(card.id);
}

function dayOfYear(d) {
  const start = new Date(d.getFullYear(), 0, 0);
  return Math.floor((d - start) / 86400000);
}

function filterDeck(deck, param) {
  if (!param) return deck;
  const p = param.trim().toUpperCase();
  if (p === "DYK") return deck.filter(c => c.didYouKnow);
  if (p === "QA") return deck.filter(c => c.type === "qa");
  if (["DELOITTE", "KPMG", "EY"].includes(p)) {
    const matches = deck.filter(c => c.firmStyle.toUpperCase() === p);
    return matches.length ? matches : deck;
  }
  if (p === "RANDOM") return deck;
  const topicMatches = deck.filter(c =>
    c.topic.toUpperCase().includes(p) || c.question.toUpperCase().includes(p)
  );
  return topicMatches.length ? topicMatches : deck;
}

function pickCard(deck, param, state) {
  const pool = filterDeck(deck, param);
  const p = (param || "").trim().toUpperCase();
  if (p === "RANDOM") return pool[Math.floor(Math.random() * pool.length)];

  // 1) Always surface newly synced cards from the last 48h that aren't seen/mastered yet
  const fresh = pool
    .filter(c => isCardNew(c, state) && !(state.mastered || []).includes(c.id))
    .sort((a, b) => b.id - a.id);
  if (fresh.length && (state.cursor || 0) === 0) return fresh[0];

  // 2) Otherwise rotate daily through unmastered cards
  const unmastered = pool.filter(c => !(state.mastered || []).includes(c.id));
  const active = unmastered.length ? unmastered : pool;
  const idx = (dayOfYear(new Date()) + (state.cursor || 0)) % active.length;
  return active[idx];
}

// ---------- Palette (Adaptive Dark/Light) ----------
const THEME = {
  bg: Color.dynamic(new Color("#F4F6FB"), new Color("#0C1222")),
  bgAlt: Color.dynamic(new Color("#E8EDF7"), new Color("#152038")),
  text: Color.dynamic(new Color("#0F172A"), new Color("#F1F5F9")),
  muted: Color.dynamic(new Color("#475569"), new Color("#94A3B8")),
  accent: Color.dynamic(new Color("#1D4ED8"), new Color("#60A5FA")),
  pillBg: Color.dynamic(new Color("#DBEAFE"), new Color("#1E3A5F")),
  pillText: Color.dynamic(new Color("#1E40AF"), new Color("#93C5FD")),
  dykBg: Color.dynamic(new Color("#FEF3C7"), new Color("#3B2B08")),
  dykText: Color.dynamic(new Color("#92400E"), new Color("#FCD34D")),
  border: Color.dynamic(new Color("#CBD5E1"), new Color("#1E293B"))
};

function firmAccent(firm) {
  if (firm === "Deloitte") return new Color("#86BC25");
  if (firm === "KPMG") return new Color("#005EB8");
  return new Color("#D4A900"); // EY
}

function makeWidget(card, family, state, totalCount, param) {
  const w = new ListWidget();
  const isDYK = (param || "").trim().toUpperCase() === "DYK";
  const grad = new LinearGradient();
  grad.colors = [THEME.bg, THEME.bgAlt];
  grad.locations = [0, 1];
  grad.startPoint = new Point(0, 0);
  grad.endPoint = new Point(1, 1);
  w.backgroundGradient = grad;

  // Refresh every 6 hours automatically
  w.refreshAfterDate = new Date(Date.now() + 6 * 3600 * 1000);
  const masteredCount = state.mastered.length;

  // --- Lock Screen Inline ---
  if (family === "accessoryInline") {
    const t = w.addText(`MF ${card.firmStyle}: ${card.topic}`);
    t.font = Font.mediumSystemFont(12);
    return w;
  }

  // --- Lock Screen Rectangular ---
  if (family === "accessoryRectangular") {
    const head = w.addText(isDYK ? `DYK · ${card.topic}` : `${card.firmStyle} · ${card.topic}`);
    head.font = Font.boldSystemFont(11);
    head.textOpacity = 0.8;
    w.addSpacer(2);
    const body = w.addText(isDYK ? card.didYouKnow : card.question);
    body.font = Font.systemFont(11);
    body.lineLimit = 3;
    return w;
  }

  // --- Small Home Screen ---
  if (family === "small") {
    w.setPadding(12, 12, 12, 12);
    const top = w.addStack();
    top.centerAlignContent();
    const badge = top.addText(isDYK ? "DID YOU KNOW?" : card.firmStyle.toUpperCase());
    badge.font = Font.boldSystemFont(9);
    badge.textColor = isDYK ? THEME.dykText : firmAccent(card.firmStyle);
    top.addSpacer();
    const num = top.addText(`#${card.id}`);
    num.font = Font.semiboldMonospacedSystemFont(9);
    num.textColor = THEME.muted;

    w.addSpacer(4);
    const topic = w.addText(card.topic);
    topic.font = Font.semiboldSystemFont(11);
    topic.textColor = THEME.accent;
    topic.lineLimit = 1;

    w.addSpacer(4);
    const body = w.addText(isDYK ? card.didYouKnow : card.question);
    body.font = Font.mediumSystemFont(11.5);
    body.textColor = THEME.text;
    body.lineLimit = 5;

    w.addSpacer();
    const foot = w.addText(`Tap for answer · ${masteredCount}/${totalCount}`);
    foot.font = Font.systemFont(9);
    foot.textColor = THEME.muted;
    return w;
  }

  // --- Medium & Large Home Screen ---
  w.setPadding(14, 16, 12, 16);

  // Header row
  const header = w.addStack();
  header.centerAlignContent();

  const tagStack = header.addStack();
  tagStack.backgroundColor = THEME.pillBg;
  tagStack.cornerRadius = 6;
  tagStack.setPadding(2, 6, 2, 6);
  const tagTxt = tagStack.addText(`${card.firmStyle} · ${card.difficulty}`);
  tagTxt.font = Font.boldSystemFont(10);
  tagTxt.textColor = THEME.pillText;

  header.addSpacer(6);
  const topicTxt = header.addText(card.topic);
  topicTxt.font = Font.semiboldSystemFont(11);
  topicTxt.textColor = THEME.muted;
  topicTxt.lineLimit = 1;

  header.addSpacer();
  if (isCardNew(card, state)) {
    const newStack = header.addStack();
    newStack.backgroundColor = new Color("#16A34A");
    newStack.cornerRadius = 5;
    newStack.setPadding(1, 5, 1, 5);
    const newTxt = newStack.addText("NEW");
    newTxt.font = Font.boldSystemFont(9);
    newTxt.textColor = Color.white();
    header.addSpacer(5);
  }
  const progTxt = header.addText(`${masteredCount}/${totalCount} ✓`);
  progTxt.font = Font.semiboldMonospacedSystemFont(10);
  progTxt.textColor = THEME.muted;

  w.addSpacer(7);

  if (isDYK && family === "medium") {
    const dykTitle = w.addText("💡 DID YOU KNOW?");
    dykTitle.font = Font.boldSystemFont(10);
    dykTitle.textColor = THEME.dykText;
    w.addSpacer(3);
    const fact = w.addText(card.didYouKnow);
    fact.font = Font.mediumSystemFont(13);
    fact.textColor = THEME.text;
    fact.lineLimit = 4;
    w.addSpacer();
    const cta = w.addText("Tap to open matching Big-4 interview question →");
    cta.font = Font.systemFont(10);
    cta.textColor = THEME.accent;
    return w;
  }

  // Question
  const qLabel = w.addText(family === "large" ? "INTERVIEW QUESTION" : "DAILY Q&A");
  qLabel.font = Font.boldSystemFont(9);
  qLabel.textColor = firmAccent(card.firmStyle);
  w.addSpacer(2);

  const qText = w.addText(card.question);
  qText.font = Font.semiboldSystemFont(family === "large" ? 14 : 12.5);
  qText.textColor = THEME.text;
  qText.lineLimit = family === "large" ? 4 : 3;

  if (family === "large") {
    w.addSpacer(8);
    const ansLabel = w.addText("SENIOR / ARCHITECT ANSWER");
    ansLabel.font = Font.boldSystemFont(9);
    ansLabel.textColor = THEME.accent;
    w.addSpacer(2);
    const ansText = w.addText(card.answer);
    ansText.font = Font.systemFont(11.5);
    ansText.textColor = THEME.text;
    ansText.lineLimit = 7;

    w.addSpacer(8);
    const dykBox = w.addStack();
    dykBox.backgroundColor = THEME.dykBg;
    dykBox.cornerRadius = 8;
    dykBox.setPadding(6, 8, 6, 8);
    const dykTxt = dykBox.addText(`💡 ${card.didYouKnow}`);
    dykTxt.font = Font.mediumSystemFont(10);
    dykTxt.textColor = THEME.dykText;
    dykTxt.lineLimit = 3;
  }

  w.addSpacer();
  const footer = w.addStack();
  footer.centerAlignContent();
  const hint = footer.addText(
    family === "large"
      ? `Follow-up: ${card.followUp}`
      : `💡 ${card.didYouKnow}`
  );
  hint.font = Font.systemFont(family === "large" ? 10 : 10);
  hint.textColor = THEME.muted;
  hint.lineLimit = family === "large" ? 2 : 1;

  return w;
}

// ---------- In-App Interactive Sheet (on Widget Tap) ----------
async function showInteractiveModal(card, deck, state, syncStatus = "") {
  state.seenIds = Array.from(new Set([...(state.seenIds || []), card.id]));
  saveState(state);

  const table = new UITable();
  table.showSeparators = false;

  const lastSyncStr = state.lastSync
    ? new Date(state.lastSync).toLocaleDateString()
    : "local deck";
  const header = new UITableRow();
  header.backgroundColor = new Color("#0F172A");
  header.height = 58;
  const hCell = header.addText(
    `${card.firmStyle} · ${card.topic}`,
    `Card #${card.id}  |  ${state.mastered.length}/${deck.length} mastered  |  Sync: ${syncStatus || lastSyncStr}`
  );
  hCell.titleColor = Color.white();
  hCell.subtitleColor = new Color("#93C5FD");
  hCell.titleFont = Font.boldSystemFont(17);
  table.addRow(header);

  const addSection = (label, body, bgHex, labelHex, bodyHex, height) => {
    const r = new UITableRow();
    r.backgroundColor = new Color(bgHex);
    r.height = height;
    const c = r.addText(label, body);
    c.titleFont = Font.boldSystemFont(11);
    c.subtitleFont = Font.systemFont(14);
    c.titleColor = new Color(labelHex);
    c.subtitleColor = new Color(bodyHex);
    table.addRow(r);
  };

  addSection("💡 DID YOU KNOW?", card.didYouKnow, "#FFFBEB", "#92400E", "#1E293B", 92);
  addSection("❓ INTERVIEW QUESTION", card.question, "#FFFFFF", "#1D4ED8", "#0F172A", 110);
  addSection("✅ 9-YoE ARCHITECT ANSWER", card.answer, "#F0FDF4", "#166534", "#0F172A", 190);
  addSection("🎯 LIKELY FOLLOW-UP PROBE", card.followUp, "#EEF2FF", "#3730A3", "#1E293B", 88);

  const isMastered = (state.mastered || []).includes(card.id);
  const actRow = new UITableRow();
  actRow.height = 52;
  const toggleBtn = actRow.addButton(isMastered ? "↩ Unmark" : "✓ Mastered");
  toggleBtn.onTap = async () => {
    if (isMastered) {
      state.mastered = state.mastered.filter(id => id !== card.id);
    } else {
      state.mastered.push(card.id);
    }
    saveState(state);
    await showInteractiveModal(card, deck, state, syncStatus);
  };
  const syncBtn = actRow.addButton("↻ Sync Now");
  syncBtn.onTap = async () => {
    const res = await syncRemoteDeck(state, true);
    state.cursor = 0;
    saveState(state);
    const refreshedCard = pickCard(res.deck, args.widgetParameter, state);
    await showInteractiveModal(refreshedCard, res.deck, state, res.status);
  };
  const nextBtn = actRow.addButton("Next →");
  nextBtn.onTap = async () => {
    state.cursor = (state.cursor || 0) + 1;
    saveState(state);
    const nextCard = pickCard(deck, args.widgetParameter, state);
    await showInteractiveModal(nextCard, deck, state, syncStatus);
  };
  table.addRow(actRow);

  await table.present(true);
}

// ---------- Entrypoint ----------
const state = loadState();
const syncResult = await syncRemoteDeck(state, false);
const deck = syncResult.deck;
const param = args.widgetParameter || "";
const card = pickCard(deck, param, state);

if (config.runsInWidget) {
  const family = config.widgetFamily || "medium";
  const widget = makeWidget(card, family, state, deck.length, param);
  Script.setWidget(widget);
} else {
  await showInteractiveModal(card, deck, state, syncResult.status);
}
Script.complete();
