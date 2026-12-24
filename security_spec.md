# Sohag Pulse — Firestore Security Specification (Phase 0 TDD)

## 1. Data Invariants
1. **Strict Identity**: A `users/{uid}` document can only be created by the authenticated, email-verified user whose `request.auth.uid == uid` and `request.auth.token.email == incoming().email`.
2. **No Self-Elevation**: Non-admin clients can NEVER create or update `role` to `department_officer` or `super_admin`. On creation, `role` MUST equal `'citizen'`.
3. **Official Onboarding Isolation**: Selecting "Government Official" creates `official_requests/{uid}` with `status: 'pending'` and atomically sets `users/{uid}.status = 'pending_approval'` while keeping `users/{uid}.role = 'citizen'`.
4. **PII Privacy**: `users/{uid}` and `official_requests/{uid}` contain email and phone PII; `get` is strictly restricted to the owning user or a verified Super Admin. Blanket `isSignedIn()` reads are forbidden.
5. **Temporal & Immutability Integrity**: `createdAt` and `updatedAt` must equal `request.time`. `uid`, `email`, and `createdAt` are immutable after creation.
6. **Terminal Lock**: Once an `official_requests/{uid}` document reaches `'approved'` or `'rejected'`, non-admin users cannot update it.
7. **Admin Registry Lockdown**: `/admins/{uid}` is immutable from all client SDKs (`allow write: if false`).

## 2. Adversarial Test Payloads ("Dirty Dozen")
1. **Role Self-Elevation on Create**: `users/{uid}` create with `role: "super_admin"` -> DENIED.
2. **Officer Role Spoofing on Create**: `users/{uid}` create with `role: "department_officer"` -> DENIED.
3. **Role Self-Elevation on Update**: Citizen updates `users/{uid}` with `{ role: "super_admin" }` -> DENIED.
4. **Shadow / Ghost Field Injection**: `users/{uid}` create with extra `{ isVerified: true }` -> DENIED.
5. **Identity Spoofing**: User A creates `users/{userB}` with `uid: userB` -> DENIED.
6. **Email Spoofing**: `users/{uid}` create with `email: "alihossama2013@gmail.com"` when `email_verified: false` -> DENIED.
7. **Cross-User PII Read**: User A reads `users/{userB}` or `official_requests/{userB}` -> DENIED.
8. **Unscoped List Query**: Citizen runs `list` on `/users` or `/official_requests` -> DENIED.
9. **Pre-Approved Official Request**: Applicant creates `official_requests/{uid}` with `status: "approved"` -> DENIED.
10. **Orphaned Pending Status**: User sets `users/{uid}.status = "pending_approval"` without creating `official_requests/{uid}` in the same atomic batch -> DENIED.
11. **Malformed Phone / Oversized String**: Applicant submits `workPhone: "123"` or 5000-char `justification` -> DENIED.
12. **Client-Forged Timestamp**: Client sends `createdAt: new Date("2020-01-01")` instead of `serverTimestamp()` -> DENIED.
