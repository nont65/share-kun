# Share กัน — Approved Requirement Baseline

| Field | Value |
| --- | --- |
| Document | RB-001 |
| Version | 1.0.0 |
| Date | 2026-12-22 |
| Status | Approved — Owner approval on 2026-12-22 (Asia/Bangkok) |
| References | PC-001, SD-001, UX-001 (v1.0.0) |

## 1. Functional requirements

P0 = essential; P1 = included in v1.0 after the core workflow; P2 = deferred. P0 and P1 are approved release requirements.

| ID | Priority | Requirement and acceptance intent |
| --- | --- | --- |
| FR-01 | P0 | Create/edit/archive a subscription with name, monthly cost, billing day, tracking start month and split configuration. Archived services retain history and stop creating new obligations after their effective end. |
| FR-02 | P0 | Maintain members by display name and assign them to subscriptions, with exactly one owner included in the split. Add/remove members effective by month; keep historical references. |
| FR-03 | P0 | Calculate equal shares and support explicit custom shares, with exact totals in THB. Preview the result before saving. |
| FR-04 | P0 | Create one monthly billing period per subscription/month, snapshot price, due date, split mode, member names/IDs, owner and allocated shares. Opening a month repeatedly must not duplicate records. Permit deliberate single-period correction only under BR-04. |
| FR-05 | P0 | Record full payment for a non-owner member and unpaid monthly obligation(s), with received date and optional note; show the amount before confirming. Prevent duplicates. |
| FR-06 | P0 | Dashboard for selected month: total expected subscription fees, amount to collect (non-owner), amount settled against that month, remaining amount, prior-month arrears, and owner share. Show per-subscription progress and quick payment action. |
| FR-07 | P0 | Monthly and payment history, filtered by month, subscription or member; show payment date, covered months, amount and corrections. Expose the latest recorded price and historical monthly prices. |
| FR-08 | P0 | Correct erroneous receipt by confirming a reversal; reopen affected obligations without deleting the historical receipt. |
| FR-09 | P0 | Export a versioned JSON backup of all domain data and settings; validate and preview before restoring; replace all data only after confirmation. Failed restore leaves current data intact. Remind the operator to back up after 30 days. |
| FR-10 | P1 | Record multiple whole-month obligations for one member in a single receipt, including future months per BR-07. Select precise covered months, not simply a count. |
| FR-11 | P1 | Copy Thai notification/reminder text for the selected subscription/month (individual or group), with accurate unpaid amounts. Do not send messages automatically. |
| FR-12 | P0 | Thai UI; THB; light/dark/system preferences, persistent locally. Offline navigation, installation guidance where supported, backup status, and clear errors. |
| FR-13 | P2 | CSV export, advanced reporting and charts are deferred. |

## 2. Approved business rules

### BR-01 — Participants and ownership

- A subscription has one owner and at least one member total (a group of one is possible after others leave; zero is invalid).
- For the first use case, six participants includes the owner; five people are expected to reimburse the owner.
- The owner has a share but no receivable/payment status. Do not mark the owner as a collected payment.
- One active membership for each member in each subscription. Members can belong to multiple subscriptions.
- Archive rather than delete when referenced by history. An inactive member's unpaid historical obligations remain collectible.

### BR-02 — Currency and split

- THB only. Store money in integer satang; input/display to two decimal places. Reject negative amounts, invalid precision and values beyond safe integer arithmetic. Monthly fee must be positive.
- Equal split: base = floor(feeSatang / participantCount). Assign base to every participant; assign remainder to owner.
- Example: THB 299 / 6 → five non-owner shares THB 49.83; owner THB 49.85; total THB 299.00; collectible THB 249.15.
- Custom split: all participants including owner have explicit non-negative shares; sum must equal total fee. Zero share needs no payment. A fee change or membership change in custom mode requires a valid new split.
- No floats in calculations or persistence. UI may accept decimal strings and convert directly.

### BR-03 — Calendar and billing

- Monthly cycles only. Asia/Bangkok calendar and Gregorian ISO data (YYYY-MM, YYYY-MM-DD); Thai Buddhist year display.
- Month is the service/billing month, not the receipt month.
- Billing day is 1–31; if it exceeds month length, use last day. Pending becomes overdue after due date when unpaid. The billing day is user-entered.
- At initial setup, tracking may start in a past month; the operator records earlier receipts manually against generated periods. No inferred past payments, pre-start obligations or opening balance ledger. Start month is inclusive. Archive effective end is exclusive (e.g., archived effective March = no March or later periods).
- No scheduler or background billing required. When the application opens, ensure all eligible periods from start through current month exist, including missed months; generate atomically and idempotently. A past/future preview must not accidentally create unrequested future bills.

### BR-04 — Monthly snapshot and changes

- Price, split, membership, owner and due day changes use an effective month. Store only the configuration revisions necessary to reconstruct periods, including missed months.
- Generated historical periods do not silently change after edits. Member or subscription renames must not rewrite snapshot labels.
- Normal configuration changes start at an ungenerated month. To keep changes forward-only, the earliest effective month is after the latest generated period (and no earlier than tracking start). If future periods exist, show them and the earliest allowed effective month; do not silently reprice or refund them. Any ungenerated gap before that boundary uses its previously applicable configuration.
- A deliberate correction of one generated period is permitted only if no receipt has ever referenced any of its items, including reversed receipts. A currently unpaid period with reversed payment history is therefore locked.
- The correction can replace that period's erroneous billing snapshot (fee, due date, member/owner roster and shares as applicable). Validate the same positive fee, exactly one owner, unique existing member references, exact integer-satang split and month/date rules as normal generation (due date must be within the selected billing month). Preview old and new values; require explicit confirmation. Recheck all receipt history and the preview in the same transaction that replaces the period items and snapshot; abort without changes on conflict or invalid data.
- A correction is isolated to the selected period: do not alter configuration history, effective membership or any other month's snapshot automatically. A separate normal configuration edit is needed to change subsequent ungenerated months. Use the saved period items as the authority for payments and summaries of generated months.
- Archive with generated future obligations: block if the requested end would invalidate them; advise the operator rather than delete or silently change periods. Existing historical obligations remain collectible.

### BR-05 — Receipt recording

- A payment covers one subscription, one non-owner member, and one or more whole unpaid monthly items. Receipt amount equals the sum of selected obligations; no partial payment or excess/unallocated amount in MVP.
- Default received date today; allow earlier dates, but not dates after today. Optional note, no attachments.
- For ordinary payment, preselect the chosen unpaid month; show the actual amount, not necessarily the latest subscription price.
- Store one receipt with allocations in a single transaction; only one active allocation per billing item. Re-read statuses before writing; duplicate taps must not duplicate receipts.
- Distinguish unpaid, paid, overdue, owner share, and zero/no-payment-required. Paid status is derived from active allocation, overdue from date; don't store contradictory independent flags.

### BR-06 — Corrections

- Reversal, not destructive deletion: mark the entire receipt reversed with date and optional reason, release all allocations, keep original amount/date/note for history.
- Confirm a reversal explicitly and show affected months. Re-enter a corrected receipt using the normal workflow.
- No money is actually transferred by reversal; the user is correcting the record. Refund tracking and partial reversal are deferred.

### BR-07 — Advance payment (P1)

- Select specific months (e.g., Jan–Mar), including unpaid past/current months and allowed future months.
- Future horizon: through the twelfth calendar month after the current month (inclusive); create eligible missing periods and items using the effective configuration in the same transaction as the receipt.
- Show exact amount for each month, including differing prices. Preview does not commit. Reject months before tracking begins, after archive, without an eligible positive non-owner item (or applicable roster for not-yet-generated periods), or already paid.
- No wallet or credit balance. Unknown future price changes are not reconciled automatically; BR-04 governs future snapshots.

### BR-08 — Summary and history

For a selected billing month and service filter:
- Expected fee = sum of period fee snapshots.
- Expected member reimbursement = sum of non-owner shares.
- Settled against this billing month = sum of active allocations for its items, regardless of receipt month.
- Outstanding for this billing month = expected reimbursement minus settled amount.
- Owner share = sum of owner items; expected fee = owner share + expected reimbursement.
- Prior arrears = unpaid non-owner items in earlier billing months, separately labeled to avoid double-counting.
- Cash receipts for a calendar month = active receipts whose received date falls within that month, regardless of covered months.
- Receipt reversal updates the current view of corrected history; it is not a bank reconciliation.
- If showing owner net burden, show expected net burden (= expected fee minus settled against period), not an assertion of cash actually paid to YouTube. An actual provider expense ledger is out of scope.
- Progress = settled positive-value non-owner item count / collectible positive-value item count. Zero collectible items show no collection required, not divide-by-zero.

Example: THB 300 monthly fee, six people at 50 each. Three non-owner members paid → expected reimbursement 250, settled 150, outstanding 100, owner share 50, expected net burden 150. A THB 150 Jan–Mar receipt received in January counts as THB 50 settled per period and THB 150 cash received in January.

### BR-09 — Backup and restore

- Versioned JSON: all stores, export timestamp and schema/format version; no screenshots/files or secrets.
- Validate JSON, supported version, field types, integer money, IDs, references, uniqueness, totals and allocation invariants before any write.
- Show count/date summary and explicit replace-all confirmation; advise saving a fresh backup first. Restore transaction must roll back on failure.
- A local timestamp can indicate last generated backup, not proof that the user retained the downloaded file. Remind after 30 days. Never put backups in Git.
- Restore is manual migration between devices, not sync; storage can be lost even if persistence is requested.

## 3. Non-functional requirements

| ID | Acceptance intent |
| --- | --- |
| NFR-01 | No server requests that transmit domain data; static assets cached locally; core workflow works offline after first successful load/cache. |
| NFR-02 | Responsive mobile-first layout, clear Thai labels, color plus text/icon statuses, usable touch targets, focus and keyboard support, no required horizontal scrolling on mobile. |
| NFR-03 | Payment, bill generation, snapshot correction and restore are transactional. Schema upgrade must preserve existing records or fail safely; never silently reset. |
| NFR-04 | No authentication/encryption promise; minimize PII (display names only by default), no analytics or external payment APIs. Shared device access can expose data. |
| NFR-05 | Straightforward maintainable SPA; approved dependencies only, additional libraries require justification. |

## 4. Owner decisions — resolved and approved

Decision source: Final Requirement Review (all A), followed by explicit owner approval of the Review Summary including the OI-04 safeguards, 2026-12-22 (Asia/Bangkok).

| ID | Decision | Approved outcome |
| --- | --- | --- |
| OI-01 | A | Multiple subscriptions and adjustable reusable members; one owner included. |
| OI-02 | A | Equal and custom shares; owner absorbs equal-split remainder. |
| OI-03 | A | Monthly generation on open, catch-up, due day clamped, Asia/Bangkok, Buddhist year display. |
| OI-04 | A | Lock generated periods except explicitly confirmed isolated correction when no receipt ever referenced the period; normal edits only for ungenerated periods; no destructive archive. |
| OI-05 | A | Whole obligations, past/current and up to 12 future calendar months; no partial/excess or wallet. |
| OI-06 | A | Reverse entire receipt, keep history, then re-record; optional reason. |
| OI-07 | A | Expected provider fees only; separate billing settlements and cash receipts. |
| OI-08 | A | Validated replace-all JSON restore with confirmation; 30-day backup reminder. |
| OI-09 | A | Advance payment, copy reminder and three theme modes included in v1.0. |
| OI-10 | A | Choose tracking start in the past and manually record historic receipts; no opening balances. |

All ten requirement decisions are resolved. Technical implementation details (package versions, repository/deployment settings) remain to be verified; they do not reopen business discovery. All examples are hypothetical. Baseline approval does not authorize implementation.
