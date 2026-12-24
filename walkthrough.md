# Sohag Pulse — Final Walkthrough & Verification Report

# Security Summary

A full security review was completed across the Express advisory AI proxy (`server.ts`), Firestore security rules (`firestore.rules`), Firebase Storage security rules (`storage.rules`), data schemas (`firebase-blueprint.json`), client source code (`src/`), and installed dependencies.

### Summary of Findings & Applied Hardening

1. **Missing Schema & Rules for Super Admin Catalog Collections (`firestore.rules`, `firebase-blueprint.json`)**
   - **Risk:** Adding Department and Category CRUD inside the Super Admin Console required dedicated collection rules and field validation; without them, default-deny would block legitimate admin actions or leave shapes unvalidated.
   - **Fix:** Added `Department` and `Category` entities to `firebase-blueprint.json`, added `isValidDepartment` and `isValidCategoryRecord` validators (enforcing ID regex, bilingual name bounds, SLA range `1..720`, severity weight `1..5`, and `updatedAt == request.time`), and added `/departments/{deptId}` and `/categories/{catId}` rules granting public read and `isAdmin()`-only writes.

2. **Private Chat Read-Receipt Erasure (`firestore.rules`)**
   - **Risk:** In `/reports/{reportId}/chat_messages/{messageId}`, `allow update` restricted changes to the `readBy` key but did not prevent a participant from overwriting the array to remove another participant's existing read receipt.
   - **Fix:** Enforced append-only read receipts with `incoming().readBy.hasAll(existing().readBy)`.

3. **Audit Log Action Enumeration Gap (`firestore.rules`, `firebase-blueprint.json`)**
   - **Risk:** Admin catalog CRUD and user status operations write audit entries using actions `department_updated`, `category_updated`, `geographic_area_updated`, and `user_status_updated`, which were missing from the rules allowlist.
   - **Fix:** Expanded `isValidAuditLog.action` and `firebase-blueprint.json` enum to include these four actions while keeping `audit_logs` strictly immutable (`allow update, delete: if false`).

4. **Optional Routing Rule Timestamps Unchecked (`firestore.rules`)**
   - **Risk:** `isValidRoutingRule` permitted `createdAt` and `updatedAt` keys without checking that their values are Firestore `timestamp` types.
   - **Fix:** Added `(!('createdAt' in data) || data.createdAt is timestamp)` and `(!('updatedAt' in data) || data.updatedAt is timestamp)`.

5. **Unbounded Officer Notification `targetRoute` (`firestore.rules`)**
   - **Risk:** Active department officers creating notifications could pass arbitrary strings up to 40 characters for `targetRoute`.
   - **Fix:** Restricted optional `targetRoute` to the known application route allowlist: `['citizen', 'department', 'admin', 'analytics-map', 'landing']`.

### Additional Verified Safeguards
- **Dependency Health:** `bun audit` checked 360 installed packages and reported **0 vulnerabilities**.
- **No Client-Side Secrets or Admin Logic:** Static code search across `src/` confirms zero references to `firebase-admin`, `GEMINI_API_KEY`, `@google/genai`, `dangerouslySetInnerHTML`, or hardcoded Super Admin emails.
- **Server-Side AI Proxy (`server.ts`):** `x-powered-by` is disabled, JSON request bodies are capped at `128kb`, inputs and category IDs are strictly validated, `GEMINI_API_KEY` stays strictly in `process.env`, and missing/failed API calls return honest HTTP error statuses (`400`, `429`, `502`, `503`) with zero fabricated fallback data.
- **Storage Rules Isolation (`storage.rules`):** Default-deny safety net; official supporting documents (`official_attachments/{uid}`), report photos (`reports/{uid}/{reportId}`), resolution proofs (`resolution_proofs/{deptId}/{entityId}`), and private chat attachments (`chat_attachments/{reportId}`) enforce verified auth, ownership/department matching, allowed MIME types (PDF/JPEG/PNG/WEBP or images only), and a 5 MB size cap. *(Note: `storage.rules` requires manual deployment via `firebase deploy --only storage`.)*
- **Immutable History:** Both `audit_logs` and `status_history` disallow updates and deletes (`allow update, delete: if false`).

---

## PoC Verification

Because live multi-account automated browser testing against production Google Sign-In is not executed inside this build container, each hardened safeguard was verified via static rule tracing and schema inspection:

1. **Unauthenticated Write Rejection**
   - **Target:** All collections except explicit public reads (`geographic_areas`, `departments`, `categories`, `public_map_points`, `test/connection`).
   - **Trace:** `isVerifiedUser()` requires `request.auth != null && request.auth.token.email_verified == true`; default-deny `match /{document=**} { allow read, write: if false; }` blocks all other requests.

2. **Role Self-Elevation Blocked**
   - **Target:** `/users/{uid}` create/update and `/official_requests/{uid}` create/update.
   - **Trace:** Citizens creating `/users/{uid}` must set `incoming().role == 'citizen'`, cannot supply `departmentId` or `assignedCenterId`, and cannot alter `role` or `status` on update (only switching `active` → `pending_approval` alongside an existing `official_requests/{uid}` doc). Official approval requires `isAdmin()`.

3. **Cross-Citizen Private Chat Blocked**
   - **Target:** `/reports/{reportId}/chat_messages/{messageId}` and `/storage/chat_attachments/{reportId}/{fileName}`.
   - **Trace:** Read and create verify parent report `ownerId == request.auth.uid`, `isAdmin()`, or `isActiveOfficerForDept(departmentId)`. Updates are restricted solely to append-only `readBy` receipts (`incoming().readBy.hasAll(existing().readBy)`).

4. **Cross-Department Edits Blocked**
   - **Target:** `/reports/{reportId}` update, `/issues/{issueId}` update, and `/resolution_proofs/{deptId}/{entityId}`.
   - **Trace:** `isActiveOfficerForDept(existing().departmentId)` checks the caller's Firestore user profile (`role == 'department_officer'`, `status == 'active'`, `departmentId == deptId`) and blocks officers from changing `departmentId` on update.

5. **Audit Log & Status History Deletion Blocked**
   - **Target:** `/audit_logs/{logId}` and `/status_history/{entryId}`.
   - **Trace:** Both match blocks explicitly specify `allow update, delete: if false;`.

6. **Super Admin Catalog Write Protection**
   - **Target:** `/departments/{deptId}` and `/categories/{catId}`.
   - **Trace:** Only `isAdmin()` can create, update, or delete records; every write validates schema shape, ID match (`incoming().id == deptId`/`catId`), numeric ranges, and server timestamp (`incoming().updatedAt == request.time`).

7. **End-to-End Application Flow Review**
   - Google-only Sign-In → New user Account Type Selection (`citizen` active immediately; `government_official` enters `pending` request queue).
   - Citizen Report submission → Optional advisory AI category suggestion (never overrides citizen's selection) → Sohag bounds Leaflet pin + geohash + multi-photo upload → Auto-routing via `routing_rules` or `under_review` unmatched queue.
   - Super Admin Console (`alihossama2013@gmail.com` / `admins/{uid}`) → Official approvals & suspensions, unmatched report routing, Department/Category/Geographic Area/Routing Rule CRUD, live analytics, and read-only `audit_logs`.
   - Department Dashboard → Shared linked issue grouping (`report_count` preserved), priority calculation, optional advisory AI AR/EN summary, status transitions + proof photos → Immutable `status_history`.
   - Communications & Public Map → Strictly separated Private Report Chat vs. Public Issue Updates (no PII), deep-linked notifications, and public non-PII Interactive Sohag Map & Analytics with optional AI district trend notes (honestly disclosing demo data when fallback is shown).
   - UI & Accessibility → Bilingual Arabic (RTL, Cairo font) and English (LTR, Inter font), persistent Light/Dark themes, empty states, skeletons, and error boundary coverage.

> **Recommendation before public launch:** Run automated rule unit tests against the Firebase Local Emulator Suite (and verify manually in staging with distinct citizen, department officer, and Super Admin Google accounts) after deploying `storage.rules`.
