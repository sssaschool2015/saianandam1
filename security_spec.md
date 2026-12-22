# Firestore Security Specification

## Data Invariants
1. **Default Deny**: No path outside explicitly matched collections may be read or written.
2. **PII Isolation**: `/registrations/{passId}` contains parent names, phone numbers, emails, and residential addresses. It is strictly restricted to verified organizer admins (`isAdmin()`). No parent or anonymous caller can `get`, `list`, `create`, `update`, or `delete` any registration document.
3. **Private Organizer Config**: `/organizerConfig/{configId}` holds the linked Google Sheet ID and URL. Only verified organizer admins may read or write it.
4. **Verified Identity**: Email-based admin access mandates `request.auth.token.email_verified == true` so spoofed/unverified accounts are rejected.
5. **Immutable Timestamps & Keys**: `createdAt` and `passId` cannot be changed after creation; `updatedAt` must equal `request.time`.
6. **Strict Schema Enforcement**: Every `create` and `update` calls a standalone `isValid*` helper enforcing exact keys (`hasAll` + `hasOnly`), types, regex patterns, and string length bounds.

## Dirty Dozen Adversarial Payloads (all MUST be denied)
1. Unauthenticated `get` on `/registrations/SSSAH-2026-001`.
2. Signed-in non-organizer `list` on `/registrations`.
3. Signed-in user with matching organizer email but `email_verified: false` reading `/registrations`.
4. Unauthenticated `get` on `/organizerConfig/googleSheet`.
5. Non-admin `create` on `/events/food-competition`.
6. Admin `create` on `/registrations/SSSAH-2026-001` with an extra shadow field `isVerified: true`.
7. Admin `create` on `/registrations/bad id with spaces` (fails `isValidId`).
8. Admin `create` on `/registrations/SSSAH-2026-001` with `phoneNumber: "987-INVALID"` (fails regex).
9. Admin `create` on `/registrations/SSSAH-2026-001` with `syncedBy` set to another UID.
10. Admin `update` on `/registrations/SSSAH-2026-001` modifying `createdAt` or `passId`.
11. Admin `update` on `/registrations/SSSAH-2026-001` with client-forged `updatedAt` (not `request.time`).
12. Any client `write` on `/admins/{userId}` attempting privilege escalation.
