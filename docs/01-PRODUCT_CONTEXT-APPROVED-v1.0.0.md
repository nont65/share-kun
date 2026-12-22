# Share กัน — Product Context

| Field | Value |
| --- | --- |
| Document | PC-001 |
| Version | 1.0.0 |
| Date | 2026-12-22 (Asia/Bangkok) |
| Status | Approved — Owner approval on 2026-12-22 (Asia/Bangkok) |
| Related documents | RB-001, SD-001, UX-001 (v1.0.0) |

## 1. Product purpose

Share กัน is a small, personal, mobile-first subscription cost-sharing tracker. The first use case is YouTube Family: six people, including the person managing the subscription, share the monthly cost. The owner records actual member payments and checks outstanding amounts without maintaining a spreadsheet or repeatedly calculating balances by hand.

The product is a record-keeping tool, not a subscription provider, payment processor, accounting system, or way to manage provider accounts or membership eligibility. Use only subscriptions and sharing arrangements permitted by their providers.

## 2. Target user and operating model

- One operator: the subscription owner/administrator.
- Other members are local records, not users with login credentials.
- A phone is the primary device; desktop browsers are supported responsively.
- Data stays in IndexedDB on the current browser/origin. The app can operate offline after installation/caching.
- GitHub Pages hosts static application files, not personal payment records or backups.
- Multiple subscriptions and configurable group sizes are supported by the approved scope to avoid hardcoding YouTube or six people.

## 3. Outcomes

The operator can quickly answer:
1. What is the expected share per member for a given month?
2. Who has paid, how much, and for which month(s)?
3. Who still owes money from earlier months?
4. How much has actually been received, and how much is still outstanding?
5. How has the price or group membership changed over time?
6. Can the data be recovered after switching devices or clearing browser storage?

Success targets: record an ordinary single-month payment in 3–4 taps from the subscription detail with sensible defaults; avoid duplicate obligations/payments; preserve previous periods when settings change; recover records from a validated backup. Verify these through UAT rather than treating them as measured outcomes.

## 4. Approved v1.0 release scope

| Priority | Scope |
| --- | --- |
| P0 — essentials | Monthly dashboard, subscription and member management, monthly bills and snapshots, full payment recording, controlled correction of never-paid snapshots, payment and monthly history, historical prices, backup and restore, offline operation, light/dark/system theme |
| P1 — included in v1.0 | Multi-month advance payments, copyable reminder message |
| P2 — deferred | CSV export, richer reports, charts |

Both P0 and P1 are required in v1.0. Implement the core workflow first; defer P2. Any change to this release scope requires owner approval.

Not in scope: login, multi-user access, server/API, cloud sync, attachments/slip upload, OCR, bank integration, LINE API/bot, partial/excess payment, wallet/credit ledger, opening balance ledger, actual provider expense ledger, roles, push notification server, full accounting, annual subscription billing, marketplace or paid service accounts.

## 5. Decision record

| ID | Status | Decision |
| --- | --- | --- |
| AD-01 | Approved 2026-12-22 | Nuxt 4 client-side SPA, TypeScript, Nuxt UI v4 only, Tailwind CSS 4, Lucide/Iconify, Noto Sans Thai |
| AD-02 | Approved 2026-12-22 | IndexedDB with Dexie.js, Zod, @vite-pwa/nuxt, Vitest, GitHub Actions and GitHub Pages; local-first/offline-first; no backend, auth or cloud sync |
| AD-03 | Approved 2026-12-22 | Modern Minimal Finance, Emerald, mobile-first, responsive cards, bottom navigation (Dashboard, รายการ, ประวัติ, ตั้งค่า), payment drawer, confirmation modal, toast, Thai UI, THB, light/dark/system, defer chart library |
| AD-04 | Approved 2026-12-22 | Keep it simple; domain-specific custom components only; minimize dependencies; prioritize data integrity and backup |
| AD-05 | Approved 2026-12-22 | OI-01–OI-10 accepted (all A); all release requirements and business rules in RB-001 v1.0.0, including isolated correction of a billing snapshot only if no receipt ever referenced that period |
| AD-06 | Approved 2026-12-22 | System design and UI/UX baseline in SD-001 and UX-001 v1.0.0, aligned with RB-001 |

The owner approved the Final Requirement Review Summary, including the additional OI-04 safeguards. This baseline supersedes v0.1.0. Approval is for documentation only, not application implementation, repository changes or deployment. Technical compatibility and test results remain to be verified during authorized implementation.

## 6. Lightweight delivery plan

1. Baseline review complete; OI-01–OI-10 resolved and approved.
2. On explicit instruction, prepare the Codex implementation prompt for M01. No extra enterprise-style approval gates or standalone POC package are required.
3. Deliver M01 Project Foundation (Nuxt, layout, theme, PWA and local storage); M02 Subscription & Member Management (configuration, splits and periods); M03 Billing & Payment (snapshot correction, receipt recording/reversal, advance payments and dashboard); M04 History & Backup (history, reminder copy, JSON restore/export); M05 Testing, UAT & Release.
4. Test each milestone during implementation; validate the complete workflow, calculations, history, restore, offline reload and actual GitHub Pages deployment; perform owner UAT.
5. Release v1.0.0 after acceptance. No implementation has started or been authorized.

No repository name, URL, actual YouTube price, member names, or real payment records have been supplied. All numerical examples in this kit are illustrative.
