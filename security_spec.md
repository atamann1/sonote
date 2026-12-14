# Security Specification — Sonote (`/notes/{noteId}`)

## 1. Data Invariants
1. **Strict Ownership**: Every document in `/notes/{noteId}` belongs strictly to a single authenticated, email-verified user (`ownerId == request.auth.uid`). No cross-user read, list, create, update, or delete is permitted.
2. **Immutable Provenance**: `ownerId`, `createdAt`, `durationSec`, and `sourceType` cannot be changed after creation.
3. **Temporal Integrity**: `createdAt` on create and `updatedAt` on both create and update must equal `request.time`.
4. **Strict Field Allowlist**: No undocumented/shadow fields may exist on create or update (`keys().hasOnly(...)` and `affectedKeys().hasOnly(...)`).
5. **Bounded Types & Sizes**: Every string, number, and array (`keyPoints <= 20`, `actionItems <= 30`) is strictly typed and length-bounded to prevent denial-of-wallet payloads.
6. **Path ID Hardening**: `noteId` on single-document operations must match `^[a-zA-Z0-9_\-]+$` and be `<= 128` characters.

## 2. The "Dirty Dozen" Adversarial Payloads (Must Return `PERMISSION_DENIED`)
1. **Unauthenticated Create**: Unauthenticated user attempts to create `/notes/note-1`.
2. **Unverified Email Create**: Authenticated user with `email_verified: false` attempts to create a note.
3. **Identity Spoofing on Create**: User A sets `ownerId: "user-b"` when creating a note.
4. **Shadow Field Injection on Create**: User A includes `"isAdmin": true` in a new note payload.
5. **Client-Forged Timestamp on Create**: User A passes a custom `createdAt` timestamp instead of `request.time`.
6. **Path ID Poisoning**: User A tries to create `/notes/invalid..id!@#` or a >128 char document ID.
7. **Cross-User Read (`get`)**: User B attempts `getDoc` on User A's note.
8. **Blanket List Scraping (`list`)**: User B runs an unscoped `getDocs(collection(db, 'notes'))` query without `where('ownerId', '==', uidB)`.
9. **Owner Hijack on Update**: User A attempts to change `ownerId` to `"user-b"` on update.
10. **Immutable Field Mutation on Update**: User A attempts to mutate `createdAt` or `sourceType` on update.
11. **Value Poisoning / Oversized Payload**: User A sends a `title` > 160 chars or `keyPoints` > 20 items or non-boolean `isFavorite`.
12. **Cross-User Delete**: User B attempts to delete User A's note.

## 3. Relationship Mapping
- Top-level private user-owned collection `/notes/{noteId}` keyed by `ownerId`. No shared or admin roles exist in this application; all access is owner-scoped.
