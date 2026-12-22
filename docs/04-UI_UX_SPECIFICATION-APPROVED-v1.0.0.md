# Share กัน — UI/UX Specification

| Field | Value |
| --- | --- |
| Document | UX-001 |
| Version | 1.0.0 |
| Date | 2026-12-22 |
| Status | Approved — Owner approval on 2026-12-22 (Asia/Bangkok) |
| References | PC-001, RB-001, SD-001 (v1.0.0) |

## 1. Approved visual direction

Modern Minimal Finance, not an admin dashboard. Mobile-first responsive cards, Thai interface, THB with readable money figures, Nuxt UI v4 as the sole component library, Lucide/Iconify icons, Noto Sans Thai, light/dark/system. No chart dependency in MVP.

| Token | Reference color | Use |
| --- | --- | --- |
| Primary / Emerald | #10B981 | Brand and primary action family |
| Success | #22C55E | Paid |
| Warning | #F59E0B | Pending |
| Danger | #EF4444 | Overdue/error/destructive |
| Neutral | #64748B | Secondary information |
| Light background | #F8FAFC | Light theme reference |
| Dark background | #0F172A | Dark theme reference |

Use accessible semantic Nuxt UI shades rather than assuming raw hex colors are suitable for every foreground/background pair. Combine color with labels/icons. Use tabular numerals for money; show amounts to two decimals where precision matters. Touch targets ~44px minimum, responsive spacing, safe-area padding, no horizontal overflow. Keep fonts/icons available offline. Use initials instead of photo uploads.

## 2. Information architecture

| Main navigation | Path | Purpose |
| --- | --- | --- |
| หน้าหลัก | / | Selected-month summary and subscription cards |
| รายการ | /subscriptions | Manage subscriptions/members and open details |
| ประวัติ | /history | Billing and receipt history |
| ตั้งค่า | /settings | Theme, local data, backup and restore |

Subscription detail: /subscriptions/:id. Payment uses a bottom drawer, rather than a separate navigation tab. On wide screens, use the same responsive navigation/content structure with comfortable max widths; adapt drawer/modal sizing without adding a second navigation system. Preserve navigation selection, selected month and back context where practical.

## 3. Screens

### S01 — Dashboard / หน้าหลัก

- Header: Share กัน; month selector with previous/next and current month shortcut.
- Monthly summary: ค่าบริการตามรอบ, ยอดเรียกเก็บ, รับชำระสำหรับเดือนนี้, ค้างชำระเดือนนี้; separately display ยอดค้างเดือนก่อน and ส่วนของฉัน (owner share).
- Subscription card: name, fee, group count including owner, collected vs expected reimbursement, progress among collectible members, outstanding, link to detail.
- Do not label expected costs as actual cash paid.
- Empty state: ยังไม่มีรายการแชร์ค่าใช้จ่าย and เพิ่มรายการ button.
- Offline indication only when useful; data remains locally available after caching.

Illustrative month (THB 300, six participants, three of five reimbursements received):
```text
Share กัน                         ธ.ค. 2569  < >
ค่าบริการตามรอบ       ยอดเรียกเก็บ
฿300.00                ฿250.00
รับชำระสำหรับเดือนนี้  ค้างชำระเดือนนี้
฿150.00                ฿100.00
ยอดค้างเดือนก่อน ฿0.00

YouTube Family                     ฿300 / เดือน
6 คน · ชำระแล้ว 3/5 คน
[██████░░░░]  ฿150 / ฿250
                            ดูรายละเอียด >
------------------------------------------------
หน้าหลัก          รายการ          ประวัติ        ตั้งค่า
```

### S02 — Subscriptions / รายการ

- Active subscription cards, add button; separate archived filter.
- Form: ชื่อบริการ, ค่าบริการต่อเดือน, วันครบกำหนด, เดือนเริ่มต้น (may be historical at initial setup), members/owner, split method, calculated breakdown; display validation and exact total. Explain that earlier payments must be recorded manually.
- Edit flow shows the earliest ungenerated effective month after the latest generated period and warns about locked/generated periods. Archive confirmation includes effective end and impact on future obligations; block archive when it would invalidate generated periods. No destructive deletion of referenced data.
- Member form needs only display name (no email, phone or account). Select existing member or add; assign owner; remove effective by month.
- Empty, validation and storage failure states include actionable feedback.

### S03 — Subscription detail

- Selected month, fee snapshot, owner share, collecting total, settled and outstanding.
- Owner row labeled ส่วนของฉัน; not a paid member.
- Member rows show snapshotted name, share, status and action รับเงิน for eligible unpaid items. Paid rows open receipt detail (not a second receipt action).
- Prior arrears shown separately; allow switching months. A month without an eligible period displays a clear reason, never a fake zero payment.
- Actions: edit subscription, correct selected billing snapshot when eligible, copy reminder, view history, archive.
- Status labels: ชำระแล้ว, ยังไม่ชำระ, เกินกำหนด, ส่วนของฉัน, ไม่ต้องชำระ. Overdue logic follows BR-03.

#### S03a — Correct billing snapshot / แก้ไขรอบบิล

- Make แก้ไขรอบบิล a distinct action for the selected generated period, not a side effect of editing the subscription. It is available only if the period has never had any receipt, including reversed receipts. Otherwise explain that payment history prevents correction.
- Reuse the subscription form controls for fee, due date, member/owner and split adjustments where applicable; show old versus new snapshots including the exact member totals and the selected month.
- Confirmation modal explains that only the selected month changes; configuration for later months is unchanged. Validate, recheck receipt history and preview, then save atomically. If a receipt was added or the preview changed, reject and refresh for review. On success refresh relevant views and show a toast; on failure retain input and show an error.
- Do not offer correction of historical paid/reversed snapshots, or a bulk regeneration action.

### S04 — Payment drawer / บันทึกรับเงิน

Goal: ordinary payment completed in 3–4 taps from relevant detail, using prefilled member, selected unpaid month and today's date.

```text
บันทึกรับเงิน                         ×
สมาชิก D · YouTube Family
เลือกเดือนที่ชำระ
[x] ธ.ค. 2569                  ฿50.00
[ ] ม.ค. 2570                  ฿50.00
[ ] ก.พ. 2570                  ฿50.00
วันที่รับเงิน               22 ธ.ค. 2569
หมายเหตุ (ไม่บังคับ)
ยอดรับชำระ                   ฿50.00
[           ยืนยันรับเงิน           ]
```

- Preselect the selected unpaid billing item; allow eligible past/current months and up to 12 calendar months after the current month, with individual amounts (not blindly multiply the current price).
- Date picker and optional note. Computed total is read-only; no partial/unallocated amount.
- Whole-month selection and save disabled if invalid. For advance generation, preview exact future months and warn that those months become locked snapshots.
- If stale preview or conflict: display message, reload available months and require reconfirmation. Prevent double-tap while pending.
- On success: close drawer, refresh dashboard/detail/history, toast บันทึกรับเงินแล้ว. On failure: keep entered data, show error; do not show success.
- Close without saving cancels; prompt if meaningful edits would be lost. Focus returns to initiating row.

### S05 — History / ประวัติ

Two simple tabs/segments:
- รายเดือน: subscription/member filters, month snapshot, per-member amount and status, prior arrears if relevant.
- รับเงิน: actual receipt date, member, service, amount, months covered, note, and reversed indicator. For a selected receipt month, display ยอดรับเงินจริงตามวันที่รับเงิน as the total of active receipts dated in that month.
- Distinguish settlement by billing month from cash receipt by actual date. Reversed receipts are visible but excluded from active totals.
- Receipt detail supports ยกเลิกบันทึกรับเงิน with confirmation showing all affected months and optional reason; then show refreshed obligations.
- No charts or complex tables required.

### S06 — Settings / ตั้งค่า

- ธีม: สว่าง / มืด / ตามระบบ.
- ข้อมูลในเครื่อง: concise explanation of IndexedDB, no automatic sync, clearing device/browser data can remove records.
- สำรองข้อมูล JSON: export with filename/date; show last generated backup date and reminder after 30 days, without claiming the file was retained.
- กู้คืนข้อมูล: select local JSON, validate, preview counts and dates, warn that current data will be replaced; recommend exporting first; confirmation modal.
- Display unsupported/corrupt backup error, leave current data intact.
- App version and install help if supported. No login or upload-to-cloud control.

### S07 — Copy reminder

Show editable/copyable preview, no automatic dispatch. Example (hypothetical):

แจ้งค่า YouTube Family เดือนธันวาคม 2569
สมาชิก D — 50 บาท (ยังไม่ชำระ)
สมาชิก E — 50 บาท (ยังไม่ชำระ)
ยอดค้างเดือนนี้ 100 บาท

Include prior arrears only when explicitly selected and label them separately. Use actual snapshot amounts for custom splits. If clipboard fails, provide selectable text.

## 4. Component mapping

| UI need | Nuxt UI / implementation |
| --- | --- |
| Summary, service card | UCard, UProgress, UBadge |
| Member rows | UAvatar, UAvatarGroup, UIcon |
| Actions / confirmation | UButton, UDropdownMenu, UModal |
| Mobile payment form | UDrawer |
| Input & validation | UForm, UFormField, UInput, UInputNumber (or lossless decimal-string input), USelectMenu, UCheckbox, date/calendar controls |
| Tabs / filters | UTabs, USelectMenu |
| Feedback / empty | Toast via Nuxt UI app/toast pattern, UEmpty |
| Theme | Nuxt UI color-mode control |
| Bottom navigation | AppBottomNav.vue with NuxtLink/UIcon, active states and safe-area inset |
| Money | MoneyDisplay.vue formats integer satang consistently |

Exact component APIs and availability must be confirmed against installed Nuxt UI version during implementation. Do not add another component library or wrap every primitive. Use only domain-specific components where they improve maintainability.

## 5. Cross-screen behavior and UAT

- Thai labels are consistent; actual data may use Thai or English member/service names.
- Loading, empty, error, offline and disabled states must be distinguishable; no dummy/demo data in production unless expressly selected.
- Modals and drawers have accessible labels, focus behavior and explicit destructive confirmation. Feedback is announced accessibly and not color-only.
- State refreshes after successful change. A failed operation never silently clears data or reports successful payment.
- Verify on narrow portrait phone and desktop, all themes, keyboard navigation, large text, long names and long sequences of months.
- UAT scenarios: initial setup of six people; one month payment in target tap count; historical arrears; multi-month receipt and 12-month future limit; copy reminder; price change preserving history; isolated never-paid snapshot correction and blocking corrections with active or reversed payment history; erroneous receipt reversal; export, restore, offline reload; actual GitHub Pages deep link.

The interaction specification is approved. Exact component APIs, styling details and route implementation are verified during authorized implementation. No UI implementation or visual test has been performed.
