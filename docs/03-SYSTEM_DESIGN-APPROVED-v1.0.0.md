# Share กัน — Approved System Design

| Field | Value |
| --- | --- |
| Document | SD-001 |
| Version | 1.0.0 |
| Date | 2026-12-22 |
| Status | Approved — Owner approval on 2026-12-22 (Asia/Bangkok) |
| References | PC-001, RB-001, UX-001 (v1.0.0) |

## 1. Technology direction (approved)

| Concern | Selection |
| --- | --- |
| Framework | Nuxt 4, client-side SPA (ssr: false), TypeScript |
| UI | Nuxt UI v4, Tailwind CSS 4, Lucide/Iconify, Noto Sans Thai |
| DB | IndexedDB with Dexie.js |
| Validation | Zod |
| PWA | @vite-pwa/nuxt |
| Testing | Vitest |
| Build/deploy | GitHub Actions, static GitHub Pages |

Exact package versions, Node version and integration settings are not validated or pinned in this document. Check official docs and lock tested compatible versions at implementation. No extra backend, ORM server, state-management or chart library by default.

## 2. Architecture

```mermaid
flowchart TD
  GH[GitHub Pages: static assets] --> APP[Nuxt SPA]
  APP --> SW[Service worker / offline assets]
  APP --> UI[Nuxt UI / pages]
  UI --> C[Composables / domain commands]
  C --> D[Dexie local transactions]
  D --> IDB[(IndexedDB)]
  C --> B[Validated JSON import / export]
```

- Presentation: page components, domain-specific components, reactive composables.
- Domain: pure functions for integer money, splitting, date/month rules, summary and backup invariants.
- Persistence: one app-specific Dexie database. Keep transaction boundaries explicit for operations that touch multiple stores.
- No server route, secret, external runtime API, microservice or generic repository framework.
- Use reactive local queries (e.g. Dexie live-query integration if appropriate) or refresh affected views after successful commits. A single source of truth is persisted records, not UI state.

## 3. Approved logical data model

The eight-store logical model is approved; field names and compound indexes are implementation guidance, not a deployed Dexie schema. Types use TypeScript conventions. IDs are stable locally generated UUIDs; timestamps ISO UTC; business dates YYYY-MM-DD; months YYYY-MM.

| Store | Key fields | Index / invariant |
| --- | --- | --- |
| subscriptions | id, name, startMonth, endMonthExclusive?, createdAt, updatedAt | id; active if selected month is in range |
| members | id, displayName, archivedAt?, createdAt, updatedAt | id; displayName need not be unique; disambiguate in UI |
| subscriptionMembers | id, subscriptionId, memberId, startMonth, endMonthExclusive?, isOwner | subscriptionId, memberId; no overlapping membership intervals per pair; exact one owner per applicable month |
| billingConfigs | id, subscriptionId, effectiveMonth, feeSatang, billingDay, splitMode, customShares? | unique [subscriptionId+effectiveMonth]; configuration history retained |
| billingPeriods | id, subscriptionId, month, subscriptionNameSnapshot, feeSatang, dueDate, splitMode, configId, createdAt, correctedAt? | unique [subscriptionId+month]; locked except BR-04 correction |
| billingItems | id, periodId, memberId, memberNameSnapshot, isOwner, shareSatang, activePaymentId? | unique [periodId+memberId]; positive non-owner item can have at most one active payment |
| payments | id, subscriptionId, memberId, receivedDate, totalSatang, allocations: [{billingItemId, amountSatang}], note?, createdAt, reversedAt?, reversalReason? | subscriptionId, memberId, receivedDate; original allocations retained when reversed |
| settings | key, value | theme, metadata, backup timestamp and other local preferences |

The billingConfigs store preserves effective-dated price/split history and enables correct catch-up for periods not opened previously. For a corrected period, configId remains provenance of the original generation; correctedAt identifies the deliberate override. Persist the corrected fee, due date, split mode and items as the authoritative snapshot; correction does not rewrite the original configuration revision or effective membership. No separate correction ledger is required.

Membership and configuration updates must be validated together across affected effective months; custom-share members must match that month's roster and exactly one owner. Prefer storing allocations inside each receipt to avoid a separate allocation store; billingItems.activePaymentId is a transactional reference, not an independent payment status. Backup validation reconciles both directions. Zero shares and owner items have no active receipt. Computed totals/statuses are not persisted redundantly.

## 4. Core operations

| Operation | Inputs / behavior | Atomic scope |
| --- | --- | --- |
| saveSubscription | Validate configuration, roster, one owner, shares, effective date; enforce forward-only normal configuration changes after the latest generated period; block archive that would invalidate generated periods | subscriptions, members when created, subscriptionMembers, billingConfigs, read billingPeriods |
| ensurePeriodsThrough | Determine eligible months from start to target; use config and roster effective for each period; insert missing period and items; handle uniqueness safely | read subscription/config/roster; billingPeriods, billingItems |
| previewPeriodCorrection | Read target period, current items and all receipt allocations (including reversed); validate proposed snapshot and show before/after without writes | read-only |
| correctPeriodSnapshot | Re-read preview and all receipt history; reject if any receipt ever references any target item; validate and replace only the target snapshot/items, set correctedAt; leave config and membership history unchanged | read members, subscriptions, billingConfigs and payments; billingPeriods, billingItems |
| previewPayment | Read chosen member and month candidates; calculate exact expected amount and warnings; no writes | read-only |
| recordPayment | Validate member against the saved period items for generated months (effective roster for missing periods), dates, amounts and status; optionally generate allowed future periods; commit one receipt and link all items | read configs/roster/subscription; billingPeriods, billingItems, payments |
| reversePayment | Ensure receipt is active and links match; preserve receipt and mark reversed, clear only its item references | payments, billingItems |
| computeSummary | Calculate period-based amounts and separate calendar-month cash receipts | consistent reads, pure calculation |
| exportBackup | Read consistent snapshot of all stores; serialize versioned JSON; download locally | read-only; metadata update after file generation |
| restoreBackup | Parse/validate all data before write, then recheck and replace stores in one transaction; no destructive fallback | all stores |

Correction checks all receipts, not merely activePaymentId. A simple scan of payment allocations (including reversed receipts) is acceptable at this scale; no new index or store is required by default. Correction and payment operations share the relevant transactional stores to prevent a race. On successful correction, only the target period and its previously unreferenced items change; its period ID/month remain stable.

If another tab or stale UI attempts to record the same obligation, transactional re-validation rejects it without partial success. Disable pending actions and refresh state after commit. If a preview became stale, ask for reconfirmation. Business rules and edge cases remain governed by RB-001.

## 5. Project structure (suggested)

```text
app/
  pages/
    index.vue
    subscriptions/index.vue
    subscriptions/[id].vue
    history.vue
    settings.vue
  components/
    layout/AppHeader.vue
    layout/AppBottomNav.vue
    dashboard/MonthlySummary.vue
    dashboard/MonthSelector.vue
    subscription/SubscriptionCard.vue
    subscription/SubscriptionForm.vue
    member/MemberPaymentRow.vue
    member/MemberForm.vue
    payment/PaymentDrawer.vue
    payment/PaymentStatusBadge.vue
    payment/PaymentHistoryList.vue
    shared/MoneyDisplay.vue
  composables/
  domain/           # pure typed business functions
  data/             # Dexie schema, queries and commands
  assets/css/
public/             # app icons and other local static assets
tests/              # calculation, date, transaction/backup tests
.github/workflows/  # static deployment
nuxt.config.ts
```

This is a starting layout; do not split into unnecessary classes/modules. Member assignment and configuration can share a subscription form. A direct detail route needs a tested static hosting reload strategy.

## 6. PWA and GitHub Pages

- Set static build, base URL and asset/service-worker/manifest scope for the actual GitHub Pages repository path. Repository and domain are TBD.
- Prefer simple static navigation; ensure deep-link and refresh behavior works on GitHub Pages using an appropriate tested fallback or route strategy. Do not assume an SPA router fallback exists.
- Include local installable icons, appropriate standalone manifest, local font/icon assets where used, and a versioned app-shell cache. No offline reliance on third-party icon or font endpoints.
- Test installation support, reload and full payment workflow without network after successful initial caching. Handle service-worker updates without interrupting an unsaved form or corrupting database migrations.
- GitHub Actions: locked dependency install, type check, tests, static build, deploy generated public output. No environment secret for local data. Avoid committing real JSON backups, sample personal data or DB exports.
- Development and release URLs may be different origins; data will not follow automatically. IndexedDB is shared by origin rather than path; choose a distinctive app database name to avoid collision with other applications under the same GitHub Pages origin.
- No promise of permanent browser storage. Request persistent storage when available; explain browser/device limitations.

## 7. Backup format

```json
{
  "app": "share-kan",
  "formatVersion": 1,
  "dbSchemaVersion": 1,
  "exportedAt": "2026-12-22T10:00:00Z",
  "data": {
    "subscriptions": [],
    "members": [],
    "subscriptionMembers": [],
    "billingConfigs": [],
    "billingPeriods": [],
    "billingItems": [],
    "payments": [],
    "settings": []
  }
}
```

Illustrative empty fixture only. Validate supported version, all records and cross-store integrity before replacement. Validate corrected periods using their saved snapshot and references, not by requiring their values to equal the original generation config/roster. Validate all original receipt allocations, including reversals, and active links. Reject unsupported future formats with a clear message; explicit migration paths only. Preserve previous data if parse, validation, transaction or schema upgrade fails. Backup is plain text and may contain personal payment data; keep private.

## 8. Validation plan (during implementation, not a completed POC)

| Test | Expected evidence |
| --- | --- |
| T01 equal/custom split | 300/6 = 50 each; 299/6 = 49.83 x 5 + 49.85; custom totals exact, invalid amounts rejected |
| T02 month generation | Leap/non-leap end-of-month, missed months, duplicate generation, start/end boundaries |
| T03 snapshots | Price/member change affects only applicable new months; rename does not rewrite history; isolated correction of never-paid period succeeds; active or reversed receipt history blocks correction; stale preview rejects without changes; other periods and config unaffected; archive cannot invalidate generated periods |
| T04 receipt integrity | Whole multi-month payment including past and up to 12 future calendar months; duplicate/stale tab rejection, owner/zero share rejection, date and membership constraints |
| T05 reversal | All original allocations retained for audit, all active links cleared; re-record succeeds |
| T06 summary | Advance receipt spans periods without double-counting; cash received differs from monthly settlement; owner excluded |
| T07 backup | Round trip, malformed/corrupt/unsupported data rejected, failed write rollback, restored totals match |
| T08 PWA & deploy | Tested base path, direct refresh, icon/font assets, offline create/read/record, reload persistence, update behavior |
| T09 UI | Mobile touch flow, Thai display, all themes, keyboard/dialog focus, errors/empty state, confirmation for destructive actions, correction preview, copy reminder with accurate period amounts |

Use Vitest for pure functions and local integration where supported; a test-only IndexedDB adapter may be justified if needed. Validate actual browser behavior on deployed URL (e.g. desktop Chrome and the owner's mobile browser). No test has been executed; no package version is asserted compatible yet. Baseline approval is not implementation or deployment authorization.

## 9. Deliberately deferred

Partial/excess payments, wallet/credit ledger, opening balances, actual provider expense ledger, multi-device synchronization, encrypted backups, login, native wrapper, recurring push notifications, server-side billing jobs, report engine, charts, file uploads, actual bank/provider payment integrations.
