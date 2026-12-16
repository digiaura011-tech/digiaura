# DG AURA

Digital-products store for `digiaura.digital` — Next.js + Supabase, manual bank-transfer
checkout with admin review and email delivery.

## Status

Documentation is complete; application code has not started. Hosting infrastructure
verification (M0) is in progress, and the foundation phase (M1) is gated on the
Hostinger deployment spike (T0.9).

## Documentation

| File | Purpose |
|---|---|
| [`specs.md`](specs.md) | Approved specification — requirements, FRs, data model, risks, acceptance criteria |
| [`plan.md`](plan.md) | Implementation plan — phases M0–M8, technical decisions, environments |
| [`task.md`](task.md) | Task breakdown — T0.1–T8.9 with per-phase DoD |
| [`AGENTS.md`](AGENTS.md) | Project rules and the spec-driven development workflow |

## Before running anything

Copy `.env.example` to `.env.local` and fill in real values. Never commit secrets.
Setup steps arrive with M1; no dependencies are installed yet.
