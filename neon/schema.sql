-- Neon Lakebase Postgres Schema for NetProto Lab
-- Transport Layer Protocol Simulator & Network Communication Analyzer

-- Enable UUID generation
create extension if not exists "pgcrypto";

-- 1. Simulation Runs (Stores scenario inputs & summary KPIs)
create table if not exists public.simulation_runs (
  id uuid primary key default gen_random_uuid(),
  created_at timestamptz not null default now(),
  created_by text not null default 'Huzaifa',
  run_label text not null, -- e.g., 'Scenario 2 - GBN vs SR Test'
  protocol text not null check (
    protocol in ('UDP', 'RDT_1_0', 'RDT_2_0', 'RDT_2_1', 'RDT_2_2', 'RDT_3_0', 'GBN', 'SR', 'TCP')
  ),
  -- Scenario & Port Configuration
  payload_bytes integer not null check (payload_bytes > 0),
  segment_size_bytes integer not null check (segment_size_bytes > 0),
  total_segments integer not null check (total_segments > 0),
  source_port integer not null check (source_port between 1 and 65535),
  destination_port integer not null check (destination_port between 1 and 65535),
  window_size integer default 4,
  receiver_buffer_capacity integer default 8,
  -- Channel Fault Configuration
  packet_loss_rate numeric(5,2) not null default 0.00,
  ack_loss_rate numeric(5,2) not null default 0.00,
  corruption_rate numeric(5,2) not null default 0.00,
  propagation_delay_ms integer not null default 50,
  random_seed integer not null default 42,
  -- Calculated Performance Metrics
  delivery_status text not null check (delivery_status in ('DELIVERED', 'PARTIAL', 'FAILED')),
  delivered_segments integer not null default 0,
  retransmission_count integer not null default 0,
  completion_time_ms numeric(10,2) not null default 0,
  throughput_bps numeric(12,2) not null default 0,
  effective_loss_rate numeric(5,2) not null default 0.00,
  reassembled_output text
);

-- 2. Packet Events (Granular timeline & header inspection records)
create table if not exists public.packet_events (
  id bigint generated always as identity primary key,
  run_id uuid not null references public.simulation_runs(id) on delete cascade,
  sim_time_ms numeric(10,2) not null,
  event_type text not null check (
    event_type in (
      'SEND', 'RECEIVE', 'ACK_SEND', 'ACK_RECEIVE', 'NAK_SEND',
      'DROP_LOSS', 'DROP_CORRUPT', 'DROP_BUFFER_FULL', 'TIMEOUT', 'RETRANSMIT', 'REASSEMBLE'
    )
  ),
  segment_index integer,
  seq_num integer,
  ack_num integer,
  tcp_flags text, -- e.g., 'SYN', 'SYN-ACK', 'ACK', 'PSH-ACK', 'FIN'
  checksum_hex text,
  checksum_valid boolean default true,
  rwnd integer,
  cwnd numeric(6,2),
  ssthresh integer,
  notes text
);

-- Indexes for fast retrieval during live demo
create index if not exists idx_packet_events_run_id on public.packet_events(run_id, sim_time_ms);
create index if not exists idx_simulation_runs_protocol on public.simulation_runs(protocol);

-- Neon Data API Role Privileges (for anonymous & authenticated JWT roles)
grant usage on schema public to anonymous, authenticated;
grant select, insert, update, delete on public.simulation_runs, public.packet_events to anonymous, authenticated;
grant usage, select on all sequences in schema public to anonymous, authenticated;

-- Row Level Security (Open read/insert/delete for academic demo)
alter table public.simulation_runs enable row level security;
alter table public.packet_events enable row level security;

drop policy if exists "Allow public read simulation_runs" on public.simulation_runs;
create policy "Allow public read simulation_runs"
  on public.simulation_runs for select
  to anonymous, authenticated
  using (true);

drop policy if exists "Allow public insert simulation_runs" on public.simulation_runs;
create policy "Allow public insert simulation_runs"
  on public.simulation_runs for insert
  to anonymous, authenticated
  with check (true);

drop policy if exists "Allow public delete simulation_runs" on public.simulation_runs;
create policy "Allow public delete simulation_runs"
  on public.simulation_runs for delete
  to anonymous, authenticated
  using (true);

drop policy if exists "Allow public read packet_events" on public.packet_events;
create policy "Allow public read packet_events"
  on public.packet_events for select
  to anonymous, authenticated
  using (true);

drop policy if exists "Allow public insert packet_events" on public.packet_events;
create policy "Allow public insert packet_events"
  on public.packet_events for insert
  to anonymous, authenticated
  with check (true);
