# COMP-232 CCP Presentation Outline & Viva Guide

**Project:** Transport Layer Protocol Simulator and Network Communication Analyzer (`NetProto Lab`)  
**Course:** COMP-232 Computer Networks — Complex Computing Problem (PAF-IAST, BSE24F / BAI24F, 5th Semester)  
**Instructor:** Syed Adil Ibrar Kazmi  
**Live Demo:** [https://cn-ccp.vercel.app/](https://cn-ccp.vercel.app/)  
**Target Duration:** 10–12 minutes (7 min slides + 4 min live demo) + Viva Q&A

---

## Speaker Allocation Summary

| Speaker | Roll Number | Slides | Live Demo Ownership |
| :--- | :--- | :--- | :--- |
| **Muhammad Huzaifa** | `B24F0456SE099` | Slides 1, 3, 5, 7 | TCP Handshake, Flow/Congestion Control (`rwnd` / `cwnd`), Neon Cloud Persistence |
| **Ahsan Shah** | `B24F1827SE089` | Slides 4, 6 | Segmentation & Multi-Socket Demux, UDP Checksum Inspector, GBN vs. SR Ladder |
| **Husnain Sajid** | `B24F0467SE116` | Slides 2, 8, 9, 10 | Preset Benchmark Execution (`seed=42`), Recharts Comparison, CSV/JSON Export |

---

## Slide-by-Slide Script (10 Slides)

### Slide 1 — Title & Project Overview *(Speaker: Muhammad Huzaifa — 45s)*
- **Visuals:** Clean title slide with NetProto Lab screenshot, PAF-IAST / COMP-232 badge, team table, and QR/link to `https://cn-ccp.vercel.app/`.
- **Key Points:**
  - Introduce all 3 team members and their distinct ownership areas.
  - One-line pitch: *"A deterministic, browser-based discrete-event simulator that visualizes and quantitatively compares 9 transport-layer protocols from UDP and RDT 1.0–3.0 to Go-Back-N, Selective Repeat, and TCP."*
- **CCP Rubric Link:** Problem framing, live deployable artifact.

### Slide 2 — Problem Statement & UN SDG Alignment *(Speaker: Husnain Sajid — 45s)*
- **Visuals:** Comparison graphic (static textbook diagrams vs. interactive packet ladder + live telemetry), SDG 4 & SDG 9 icons.
- **Key Points:**
  - **Problem:** Transport-layer concepts (checksum wrap-around, feedback corruption, sliding window movement, `min(cwnd, rwnd)` throttling) are dynamic and difficult to grasp from static textbook figures.
  - **SDG 4 (Quality Education):** Free, browser-accessible interactive learning lab requiring zero installation—supports classroom demonstrations and step-by-step viva explanations.
  - **SDG 9 (Industry, Innovation & Infrastructure):** Demonstrates reliable, resilient protocol engineering principles underlying modern internet infrastructure.
- **CCP Rubric Link:** Contextual relevance, SDG mapping, engineering motivation.

### Slide 3 — 3-Tier Architecture & 6-Stage Execution Pipeline *(Speaker: Muhammad Huzaifa — 60s)*
- **Visuals:** Architecture diagram (React/TS UI → Pure TS Engine → Neon Serverless PostgreSQL + `localStorage` fallback) + 6-stage horizontal pipeline.
- **Key Points:**
  - **Strict Separation of Concerns (NFR-05):** `src/engine/` contains zero React or DOM imports, enabling 20 automated Vitest unit tests directly in Node.
  - **Deterministic Seeded PRNG (NFR-03):** Mulberry32 generator ensures identical channel drops, corruptions, and jitter for identical inputs + `seed=42`.
  - **6-Stage Pipeline:** (1) FR-05 Validation → (2) Segmentation & Port Multiplexing → (3) Seeded Channel Faults → (4) Discrete-Event Protocol Execution → (5) KPI & Window Telemetry → (6) Interactive Visualization & Neon Persistence.
  - **Cloud Persistence:** `@neon/neon-js` connects to Neon Lakebase Postgres (`simulation_runs` + `packet_events`) using Neon Auth anonymous JWTs and Row-Level Security, with seamless `localStorage` fallback.
- **CCP Rubric Link:** Architectural design, modularity, reproducibility, database integration.

### Slide 4 — Segmentation, Multiplexing/Demultiplexing & UDP Checksum *(Speaker: Ahsan Shah — 60s)*
- **Visuals:** Screenshot of the **Segmentation & Sockets** tab (`:8080 Web Handler`, `:9090 File Writer`, `:53 DNS Resolver`) + 16-bit 1's-complement checksum table.
- **Key Points:**
  - Application payloads (text or 64 B–10 KB files) are sliced into configurable MSS segments (8 B–512 B) with Source and Destination ports.
  - Receiver demultiplexes arriving segments into target sockets before reassembling ordered bytes.
  - **UDP (`udp.ts`):** Connectionless, single-pass transfer; no ACKs or retransmissions.
  - **RFC 1071 Checksum:** 16-bit big-endian words summed with end-around carry wrap and inverted (`~sum & 0xFFFF`). Any flipped bit triggers `sent ≠ computed` and a silent `DROP_CORRUPT`.
- **CCP Rubric Link:** Core protocol mechanics, header inspection, authentic checksum math.

### Slide 5 — RDT 1.0 → 3.0 Evolution & Fatal Flaw Demonstration *(Speaker: Muhammad Huzaifa — 60s)*
- **Visuals:** 5-step evolution table (`RDT 1.0` → `2.0` → `2.1` → `2.2` → `3.0`) highlighting the amber `RDT 2.0 FLAW` warning banner.
- **Key Points:**
  - **RDT 1.0:** Ideal channel—silently accepts corrupted bytes when faults occur.
  - **RDT 2.0:** Adds checksum + `ACK`/`NAK`—**fatal flaw:** garbled feedback forces blind retransmission, and without sequence numbers the receiver accepts **duplicate data**.
  - **RDT 2.1:** Adds 1-bit alternating sequence numbers (`0`/`1`) and checksums on control frames to safely discard duplicates.
  - **RDT 2.2:** Eliminates `NAK`; uses duplicate numbered ACKs (`ACK 0`/`ACK 1`)—the foundation of TCP duplicate-ACK signaling.
  - **RDT 3.0:** Adds countdown retransmission timer to recover from both packet loss and ACK loss (**100% delivered under Scenario 2**).
- **CCP Rubric Link:** Conceptual depth, iterative engineering justification.

### Slide 6 — Pipelined Sliding Window: Go-Back-N vs. Selective Repeat *(Speaker: Ahsan Shah — 60s)*
- **Visuals:** Side-by-side **Telemetry Strip** & **Packet Ladder** screenshots contrasting GBN (`base..nextseqnum`) and SR (`BUF` out-of-order violet cells + `rcv_base`).
- **Key Points:**
  - Stop-and-Wait (`RDT 3.0`) keeps only 1 packet in flight, wasting link capacity.
  - **Go-Back-N (GBN):** Cumulative ACKs, single timer for `base`, discards out-of-order packets, retransmits the **entire in-flight window `[base..next-1]`** on timeout.
  - **Selective Repeat (SR):** Individual ACKs, per-packet logical timers, receiver buffers out-of-order packets in `[rcv_base, rcv_base + N - 1]`, retransmits **only timed-out packets**.
  - Visually rendered sliding window brackets update dynamically on every discrete event.
- **CCP Rubric Link:** Pipelining trade-offs, clarity of visualization.

### Slide 7 — TCP Full Stack: Handshake, Flow & Congestion Control *(Speaker: Muhammad Huzaifa — 60s)*
- **Visuals:** TCP ladder showing indigo `SYN → SYN-ACK → ACK` and `FIN-ACK` teardown + Recharts `cwnd` / `ssthresh` / `rwnd` curve from Scenario 3.
- **Key Points:**
  - **Connection Lifecycle:** 3-way handshake establishes byte-oriented ISNs (`Client ISN = 1000`, `Server ISN = 5000`); `FIN-ACK`/`ACK` closes cleanly.
  - **Flow Control (`rwnd`):** Protects the receiver buffer via `rwnd = RcvBuffer - (LastByteRcvd - LastByteRead)` and `WINDOW_UPDATE` frames; drops excess packets (`DROP_BUFFER_FULL`).
  - **Congestion Control (`cwnd`, `ssthresh`):** Slow Start doubles `cwnd` per RTT (`1 → 2 → 4...`), switches to Congestion Avoidance (`+1 MSS/RTT`) at `ssthresh`, and on timeout halves `ssthresh` and resets `cwnd = 1 MSS`.
  - **Effective Window:** Sender always obeys `min(cwnd, rwnd)`. In Scenario 3, `rwnd` drops from `2` to `0 MSS`, visibly throttling transmission.
- **CCP Rubric Link:** Advanced transport-layer modeling, real-time telemetry.

### Slide 8 — Deterministic Benchmark Results (`seed=42`, Scenarios 1–3) *(Speaker: Husnain Sajid — 75s)*
- **Visuals:** Recharts bar charts & summary table copied from `submission/test_results_seed42.csv`.
- **Key Numbers to Present:**
  - **Scenario 1 — Normal Transfer (167 B, MSS 24 B, 0% fault):**
    - `RDT 3.0`: 753 ms (`221.78 B/s`, 0 RTX) vs. `GBN`/`SR`: **220 ms (`759.09 B/s`, 0 RTX — 3.42× faster)** vs. `TCP`: 604 ms (`276.49 B/s`, includes handshake/teardown overhead, peak `cwnd = 8.13 MSS`).
  - **Scenario 2 — Unreliable Channel (20% loss, 15% corrupt, 10% ACK loss):**
    - `UDP`: 6/7 (85.71%) | `RDT 2.0/2.1/2.2`: **stalled at 4/7 (57.14%)**
    - `RDT 3.0`: 1,697 ms (`98.41 B/s`, 6 RTX) | `GBN`: 1,218 ms (`137.11 B/s`, **14 RTX**)
    - **`SR`: 528 ms (`316.29 B/s`, 3 RTX — 4.67× fewer retransmits & 2.31× faster than GBN!)**
    - `TCP`: 2,150 ms (`77.67 B/s`, 8 RTX, `ssthresh → 2`, `cwnd → 1`).
  - **Scenario 3 — Constrained Capacity (384 B, MSS 32 B, `rwnd = 2`, slow drain, 5% loss):**
    - **`SR`: 443 ms (`866.82 B/s`, 1 RTX)** vs. `GBN`: 1,087 ms (`353.27 B/s`, 15 RTX) vs. `RDT 3.0`: 1,518 ms (`252.96 B/s`, 0 RTX) vs. `TCP`: 2,236 ms (`171.74 B/s`, 3 RTX, `rwnd` hit `0 MSS`).
- **Takeaway:** Under zero loss GBN and SR tie; under loss/corruption SR clearly dominates bandwidth efficiency and latency; TCP prioritizes conservative congestion avoidance and receiver safety over raw small-transfer speed.
- **CCP Rubric Link:** Quantitative evaluation, reproducibility, analytical reasoning.

### Slide 9 — Verification (`TC-01`–`TC-08`), Limitations & Future Work *(Speaker: Husnain Sajid — 45s)*
- **Visuals:** Green checklist badge (`20/20 Vitest Tests Passed`, `0 TypeScript Errors`, `Live Neon Round-Trip Verified`) + concise 2-column Limitations / Future Work box.
- **Key Points:**
  - **Test Coverage:** Verified determinism across all 9 protocols, RFC 1071 checksum corruption, multi-socket demultiplexing, FR-05 validation, RDT 2.0 flaw, RDT 3.0 loss recovery, GBN vs. SR retransmission delta, and TCP handshake/`cwnd`/`rwnd`/teardown (`TC-01`–`TC-08`).
  - **Limitations:** Single-hop point-to-point channel model (no multi-router queueing); TCP omits Fast Retransmit / Fast Recovery (Reno 3-Dup-ACK) and SACK; open anonymous RLS policies are tailored for academic demo rather than multi-tenant production auth.
  - **Future Work:** Add TCP Reno/CUBIC toggle, 3-duplicate-ACK Fast Recovery, Nagle's algorithm, and per-user Neon Auth login scoping.
- **CCP Rubric Link:** Critical self-evaluation, verification rigor.

### Slide 10 — Live Demonstration & Speaker Handoff *(All 3 Members — 4 min total)*
Execute this exact live flow at `https://cn-ccp.vercel.app/` (or `http://localhost:5173`):

1. **Ahsan Shah (~1.5 min):**
   - Select **UDP** + **Scenario 1** → toggle **Multi-Socket Demux Demo** ON → open **Segmentation & Sockets** tab to show ports `:8080`, `:9090`, `:53` and click a segment to show RFC 1071 checksum math.
   - Switch to **Live Simulator** → click **Scenario 2: Unreliable Channel** → click an orange `[CORRUPT]` arrow to prove checksum mismatch & silent drop.
2. **Muhammad Huzaifa (~1.5 min):**
   - Select **RDT 2.0** (0% loss, 0% ACK loss, 35% corruption, seed `12`) → point out the amber **fatal flaw banner**.
   - Switch to **RDT 3.0** + **Scenario 2** → press **Reset → Step Forward** 4× while narrating the dark **Step Note** bar.
   - Switch to **GBN** then **SR** (same seed) → show `BUF` out-of-order buffering vs. window-wide GBN retransmit.
   - Switch to **TCP** + **Scenario 3: Constrained Capacity** → highlight `SYN`/`SYN-ACK`/`ACK`, `rwnd = 0` throttling, and `FIN-ACK` teardown.
3. **Husnain Sajid (~1 min):**
   - Open **Metrics & Comparison** tab → show the TCP `cwnd`/`ssthresh`/`rwnd` line chart.
   - Click **Scenario 2: Unreliable Channel** → click **"Compare RDT 3.0 vs GBN vs SR vs TCP (Current Channel & Seed)"**.
   - Point out the `Neon` cloud badge, live saved matrix row, Recharts bar charts, and **Export CSV / Export JSON** buttons.

---

## Rapid Viva Q&A Prep

| Likely Question | Crisp Answer |
| :--- | :--- |
| **Why seeded PRNG instead of `Math.random()`?** | Fair comparisons require identical fault injection across protocols. Mulberry32 with `seed=42` guarantees 100% reproducible loss/corruption patterns (NFR-03). |
| **Why is the simulation engine outside React?** | Decoupling `src/engine/` from React (NFR-05) allows Node/Vitest unit testing across all 9 protocols and instant playback scrubbing via precomputed timeline snapshots. |
| **How does your checksum catch errors?** | 16-bit big-endian words from pseudo-header + payload are summed with end-around carry wrap and 1's-complemented. Flipping any bit causes `sent ≠ computed`, triggering `DROP_CORRUPT`. |
| **Difference between `rwnd` and `cwnd`?** | `rwnd` (Flow Control) protects the **receiver's buffer**; `cwnd` (Congestion Control) protects the **network**. TCP caps in-flight bytes at `min(cwnd, rwnd)`. |
| **Why did TCP take longer than SR in Scenario 2 & 3?** | TCP includes 3-way handshake + 4-way teardown overhead and conservatively resets `cwnd = 1 MSS` on timeout (without Fast Retransmit), prioritizing network stability over raw short-transfer latency. |
| **Why is `VITE_NEON_AUTH_URL` used instead of a static DB API key?** | Embedding a privileged key in browser code exposes the database. Neon Auth issues short-lived anonymous JWTs enforced by Postgres `GRANT`s and Row-Level Security (`neon/schema.sql`). |
