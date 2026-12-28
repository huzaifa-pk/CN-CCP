<div align="center" style="background-color:#0F1F3D;padding:24px;border-radius:10px;margin-bottom:20px;">
  <img src="public/netproto-logo-dark.png" alt="NetProto Lab — Transport layer protocol simulator" height="64" />
</div>

# Transport Layer Protocol Simulator and Network Communication Analyzer (`NetProto Lab`)

An interactive, deterministic, educational web application for simulating, visualizing, and benchmarking core **Transport Layer protocols**—from payload segmentation and RFC 1071 16-bit checksum verification through **UDP**, **RDT 1.0–3.0**, **Go-Back-N (GBN)**, **Selective Repeat (SR)**, and **TCP** (3-way handshake, flow control, congestion control, and teardown).

| Course Field | Details |
| :--- | :--- |
| **Course** | COMP-232 — Computer Networks (Complex Computing Problem / CCP) |
| **Institution** | Pak-Austria Fachhochschule: Institute of Applied Sciences and Technology (PAF-IAST) |
| **Program / Semester** | BSE24F / BAI24F — 5th Semester |
| **Instructor** | Syed Adil Ibrar Kazmi |
| **Live Deployment** | [https://cn-ccp.vercel.app/](https://cn-ccp.vercel.app/) |
| **Source Repository** | [https://github.com/huzaifa-pk/CN-CCP](https://github.com/huzaifa-pk/CN-CCP) |

---

## Team Contributions

| Member | Registration ID | Role | Key Contributions |
| :--- | :--- | :--- | :--- |
| **Muhammad Huzaifa** | `B24F0456SE099` | Team Lead & Protocol Engine Developer | Core discrete-event simulation engine (`src/engine/`), seeded Mulberry32 PRNG, UDP 16-bit checksum, RDT 1.0–3.0 progression, Go-Back-N, Selective Repeat, TCP state machine (handshake, flow/congestion control, teardown), Neon PostgreSQL schema/RLS setup, and Vercel deployment. |
| **Husnain Sajid** | `B24F0467SE116` | Testing, Evaluation & Documentation Lead | Test scenarios (`TC-01` to `TC-08`), deterministic `seed=42` benchmarking across Scenarios 1–3, protocol performance comparison analysis, SRS documentation, and CCP report compilation. |
| **Ahsan Shah** | `B24F1827SE089` | Interface & Visualization Developer | Interactive SVG packet ladder / swimlane diagram, live sliding-window telemetry strip, packet header & 16-bit checksum inspector, segmentation/socket demultiplexing view, and Recharts performance graphs. |

---

## Implemented Features

### 1. Deterministic Transport Layer Simulation Engine (`src/engine/`)
Cleanly decoupled from React/UI components (**NFR-05**) and powered by a **Mulberry32 seeded PRNG** (`src/engine/prng.ts`) so identical parameters and `seed=42` always produce 100% reproducible results (**NFR-03**):

- **Segmentation, Multiplexing & Demultiplexing (`segmentation.ts`):** Slices custom text messages or simulated file payloads (64 B–10 KB) by configurable MSS (8 B–512 B), attaches Source/Destination Ports, routes incoming segments to target application sockets (`:8080 Web Handler`, `:9090 File Writer`, `:53 DNS Resolver`), and reassembles original data.
- **RFC 1071 Checksum (`checksum.ts`):** Computes authentic 16-bit 1's-complement Internet checksums in hex with a word-by-word carry-wrap breakdown, and deterministically flips bits to trigger authentic receiver checksum mismatches.
- **UDP (`udp.ts`):** Connectionless, single-pass transfer with 8-byte header inspection (`Src Port`, `Dst Port`, `Length`, `Checksum`). Recalculates checksum at receiver and drops corrupted datagrams with no ACKs or retransmissions.
- **Reliable Data Transfer Progression (`rdt.ts`):**
  - `RDT 1.0` — Ideal channel assumption (no checksums or feedback).
  - `RDT 2.0` — Checksum + `ACK`/`NAK` (explicitly demonstrates the fatal duplicate-delivery flaw when feedback is garbled).
  - `RDT 2.1` — Alternating 1-bit sequence numbers (`0`/`1`) and protected `ACK`/`NAK` checksums.
  - `RDT 2.2` — NAK-free protocol using duplicate numbered ACKs (`ACK 0`, `ACK 1`).
  - `RDT 3.0` — Alternating-bit Stop-and-Wait with countdown retransmission timer for packet and ACK loss recovery.
- **Pipelined Sliding Window (`pipelining.ts`):**
  - **Go-Back-N (`GBN`)** — Configurable window `N`, cumulative ACKs, single timer on `base`, discards out-of-order packets, retransmits `[base .. nextseqnum - 1]` on timeout.
  - **Selective Repeat (`SR`)** — Individual ACKs, per-packet logical timers, receiver out-of-order buffer `[rcv_base, rcv_base + N - 1]`, retransmits only timed-out packets.
- **TCP Full Stack (`tcp.ts`):**
  - 3-Way Handshake (`SYN`, `SYN-ACK`, `ACK`) & 4-Way Teardown (`FIN-ACK`, `ACK`).
  - Byte-oriented `Seq #` / `Ack #`, flags (`SYN`, `ACK`, `FIN`, `PSH`), and header inspector.
  - **Flow Control:** Dynamic `rwnd = RcvBuffer - (LastByteRcvd - LastByteRead)` with slow-receiver drain and `WINDOW_UPDATE` frames.
  - **Congestion Control:** Slow Start (`cwnd` doubles per RTT while `cwnd < ssthresh`), Congestion Avoidance (`+1 MSS` per RTT), timeout recovery (`ssthresh = max(2, floor(cwnd / 2))`, `cwnd = 1 MSS`), effective window `min(cwnd, rwnd)`.

### 2. Interactive Engineering Dashboard (`src/components/`)
- **Live Simulator:** Left configuration panel with FR-05 validation, playback controls (`Play`, `Pause`, `Step Back`, `Step Forward`, `0.25x`–`4x`, scrubber, viva step narration), sliding-window telemetry strip, animated SVG packet ladder, and click-to-inspect packet header panel.
- **Event Log:** Filterable, searchable audit log of every discrete event with click-to-jump timeline navigation and CSV export.
- **Metrics & Comparison:** Live KPIs, Recharts TCP `cwnd`/`ssthresh`/`rwnd` graph, 1-click **RDT 3.0 vs. GBN vs. SR vs. TCP** benchmark runner, side-by-side matrix, Recharts bar charts, and JSON/CSV exports.
- **Segmentation & Sockets:** End-to-end visual pipeline from raw payload → MSS segments → demultiplexed socket panels → reassembled output + interactive 16-bit 1's-complement checksum math table.

---

## Architecture & 6-Stage Execution Pipeline

The application uses a **3-tier architecture**: (1) React + TypeScript Presentation Layer, (2) Pure TypeScript Discrete-Event Simulation Engine, and (3) Neon Serverless PostgreSQL persistence layer with automatic browser `localStorage` fallback.

```text
+-------------------------------------------------------------------------+
| 1. Input & FR-05 Validation (ConfigPanel.tsx / channel.ts)              |
|    Payload, MSS, Ports, Window N, RcvBuffer, Loss/Corrupt/Delay, seed=42|
+------------------------------------+------------------------------------+
                                     v
+-------------------------------------------------------------------------+
| 2. Segmentation & Port Multiplexing (segmentation.ts / checksum.ts)     |
|    Slice payload into MSS chunks, attach ports, compute 16-bit checksum |
+------------------------------------+------------------------------------+
                                     v
+-------------------------------------------------------------------------+
| 3. Seeded PRNG Channel Simulation (prng.ts / channel.ts)                |
|    Mulberry32 deterministic loss, ACK loss, bit corruption & jitter     |
+------------------------------------+------------------------------------+
                                     v
+-------------------------------------------------------------------------+
| 4. Protocol State Machine Execution (udp / rdt / pipelining / tcp.ts)   |
|    Discrete-event priority queue processes sends, ACKs, drops, timers   |
+------------------------------------+------------------------------------+
                                     v
+-------------------------------------------------------------------------+
| 5. Snapshot & KPI Telemetry Computation (helpers.ts / simulator.ts)     |
|    Delivery ratio, retransmissions, time, throughput, cwnd/rwnd series  |
+------------------------------------+------------------------------------+
                                     v
+-------------------------------------------------------------------------+
| 6. Visualization & Persistence (components/ + lib/storage.ts + Neon)    |
|    Ladder SVG, Window Strip, Recharts, CSV/JSON Export, Neon Postgres   |
+-------------------------------------------------------------------------+
```

### Technology Stack
- **Frontend:** React 19, TypeScript, Vite 6, Tailwind CSS v4, Lucide Icons, Recharts
- **Testing:** Vitest (`src/engine/__tests__/engine.test.ts` — 20 deterministic unit tests)
- **Persistence:** `@neon/neon-js` (Neon Serverless PostgreSQL + Data API + Managed Auth) with automatic `localStorage` fallback when offline or unconfigured
- **Schema:** [neon/schema.sql](neon/schema.sql) (`public.simulation_runs` and `public.packet_events` with RLS policies for `anonymous` and `authenticated` roles)
- **Hosting:** Vercel (`https://cn-ccp.vercel.app/`)

---

## How to Run Locally (Step-by-Step User Guide)

### Prerequisites
- **Node.js** `v20+` (`v22+` recommended)
- **npm** `v10+`
- *(Optional)* A **Neon** PostgreSQL project with Data API and Auth enabled (if skipped, the app runs seamlessly using browser `localStorage`).

### 1. Clone & Install Dependencies
```bash
git clone https://github.com/huzaifa-pk/CN-CCP.git
cd CN-CCP
npm install
```

*(Windows PowerShell note: if script execution policy blocks `npm.ps1`, use `npm.cmd` and `npx.cmd`.)*

### 2. Configure Environment Variables (`.env`)
Copy `.env.example` to `.env`:
```bash
cp .env.example .env
```

Fill in your Neon project URLs (and optional server-side Gemini key for the AI Guide):
```env
VITE_NEON_DATA_API_URL=https://<your-endpoint>.apirest.<region>.aws.neon.tech/neondb/rest/v1
VITE_NEON_AUTH_URL=https://<your-endpoint>.neonauth.<region>.aws.neon.tech/neondb/auth

# Server-side only (used by api/gemini.ts — NEVER use VITE_GEMINI_API_KEY)
GEMINI_API_KEY=
```

> **Security Note on API Keys:**
> - **Neon:** This browser app uses **Neon Managed Auth** (`VITE_NEON_AUTH_URL`) to issue short-lived anonymous JWTs for the Data API instead of exposing a static privileged key in client-side bundles. To initialize a fresh Neon database, run [neon/schema.sql](neon/schema.sql) in the Neon SQL Editor.
> - **Gemini AI Guide (`/api/gemini`):** `GEMINI_API_KEY` is read **strictly on the server** inside [api/gemini.ts](api/gemini.ts) (POST-only, fixed model `gemini-3.5-flash-lite`, 32 KB body cap, 512 output-token cap, and basic per-IP in-memory rate limiting — **in-memory limits apply per serverless instance**). No Gemini key is ever bundled into `dist/`. When missing or unavailable, the AI Guide automatically falls back to the offline Interactive Guided Tour.

### 3. Run the Development Server
```bash
npm run dev       # Frontend only (plain Vite does NOT serve /api/gemini; AI Guide uses offline Guided Tour)
vercel dev        # Full stack locally, including the /api/gemini serverless function
```
Open the URL printed by the dev server (default `http://localhost:5173` for Vite, `http://localhost:3000` for `vercel dev`). The header badge displays **`Neon`** (cloud connected) or **`Local`** (`localStorage` fallback).

### 4. Run Tests, Build & Package Submission
```bash
npm test                     # Run all 20 deterministic Vitest engine tests
npx tsc --noEmit             # Strict TypeScript check
npm run build                # Production build into dist/
npm run package:submission   # Create clean submission/CN-CCP_Submission_Package.zip
```

---

## How to Reproduce Report Test Scenarios (`seed=42`)

All report benchmarks can be reproduced identically either via the one-click **SRS Test Plan Presets** in the left sidebar of the app or by running `node` against `src/engine/simulator.ts`.

### Exact Scenario Parameters

| Parameter | Scenario 1: Normal Transfer | Scenario 2: Unreliable Channel | Scenario 3: Limited Capacity |
| :--- | :---: | :---: | :---: |
| **Preset Button** | `Scenario 1: Normal Transfer` | `Scenario 2: Unreliable Channel` | `Scenario 3: Constrained Capacity` |
| **Payload Mode / Size** | Text (`167 B`) | Text (`167 B`) | File (`384 B`) |
| **Segment Size (MSS)** | `24 B` (`7` segments) | `24 B` (`7` segments) | `32 B` (`12` segments) |
| **Src / Dst Port** | `50001 → 8080` | `50001 → 8080` | `50001 → 8080` |
| **Window Size (`N`)** | `4` segments | `4` segments | `6` segments |
| **RcvBuffer (`rwnd`)** | `10` segments | `8` segments | `2` segments (`64 B`) + slow drain |
| **Packet Loss Rate** | `0%` | `20%` | `5%` |
| **ACK Loss Rate** | `0%` | `10%` | `0%` |
| **Bit Corruption Rate** | `0%` | `15%` | `0%` |
| **Propagation Delay** | `50 ms` | `50 ms` | `60 ms` |
| **Random Seed** | `42` | `42` | `42` |

### Step-by-Step Verification in the UI
1. Select one of the three **SRS Test Plan Presets** in the left sidebar (confirm `seed = 42`).
2. Open the **Metrics & Comparison** tab.
3. Click **"Compare RDT 3.0 vs GBN vs SR vs TCP (Current Channel & Seed)"**.
4. Compare the generated matrix and Recharts graphs against the reference values below (full 27-run dataset stored in [submission/test_results_seed42.json](submission/test_results_seed42.json) and [submission/test_results_seed42.csv](submission/test_results_seed42.csv)).

### Verified Reference Results (`seed=42`, Core Reliable Comparison)

| Scenario | Protocol | Delivery | Retransmits | Timeouts | Total Tx | Time (ms) | Throughput (B/s) | Key Observation |
| :--- | :--- | :---: | :---: | :---: | :---: | :---: | :---: | :--- |
| **S1: Normal** | `RDT_3_0` | 7/7 (100%) | 0 | 0 | 14 | 753.0 | 221.78 | Stop-and-Wait baseline (1 pkt/RTT) |
| **S1: Normal** | `GBN` | 7/7 (100%) | 0 | 0 | 14 | 220.0 | 759.09 | 3.42× faster than RDT 3.0 |
| **S1: Normal** | `SR` | 7/7 (100%) | 0 | 0 | 14 | 220.0 | 759.09 | Matches GBN under zero loss |
| **S1: Normal** | `TCP` | 7/7 (100%) | 0 | 0 | 21 | 604.0 | 276.49 | Includes 3-way handshake & FIN teardown (`cwnd`: 1 → 8.13 MSS) |
| **S2: Unreliable** | `RDT_3_0` | 7/7 (100%) | 6 | 6 | 24 | 1697.0 | 98.41 | Fully reliable; high latency |
| **S2: Unreliable** | `GBN` | 7/7 (100%) | 14 | 5 | 35 | 1218.0 | 137.11 | Window-wide retransmission waste |
| **S2: Unreliable** | `SR` | 7/7 (100%) | 3 | 3 | 17 | 528.0 | 316.29 | Best recovery: 4.67× fewer RTX than GBN |
| **S2: Unreliable** | `TCP` | 7/7 (100%) | 8 | 8 | 31 | 2150.0 | 77.67 | Conservative recovery (`ssthresh` → 2, `cwnd` reset to 1) |
| **S3: Constrained** | `RDT_3_0` | 12/12 (100%) | 0 | 0 | 24 | 1518.0 | 252.96 | Low concurrency; single packet avoided loss |
| **S3: Constrained** | `GBN` | 12/12 (100%) | 15 | 3 | 51 | 1087.0 | 353.27 | Heavy retransmission burst on 3 drops |
| **S3: Constrained** | `SR` | 12/12 (100%) | 1 | 1 | 25 | 443.0 | 866.82 | Optimal efficiency (only 1 RTX) |
| **S3: Constrained** | `TCP` | 12/12 (100%) | 3 | 3 | 48 | 2236.0 | 171.74 | `rwnd` throttled from 2 → 0 MSS (`min(cwnd, rwnd)`) |

*(Note: Under Scenario 2 with `seed=42`, `UDP` delivers 6/7 [85.71%], while `RDT 2.0`, `RDT 2.1`, and `RDT 2.2` stall at 4/7 [57.14%] because they lack a retransmission timer.)*

---

## Submission Deliverables
- [submission/PRESENTATION_OUTLINE.md](submission/PRESENTATION_OUTLINE.md) — 10-slide presentation script, viva Q&A, and 3-member speaker handoff guide.
- [submission/test_results_seed42.json](submission/test_results_seed42.json) — Complete 27-run deterministic benchmark export with TCP telemetry.
- [submission/test_results_seed42.csv](submission/test_results_seed42.csv) — Report-ready tabular CSV export.
- [scripts/package-submission.mjs](scripts/package-submission.mjs) — Automated clean archive builder (`npm run package:submission` → `submission/CN-CCP_Submission_Package.zip`, excluding `node_modules/`, `.git/`, `.env`, and `dist/`).
