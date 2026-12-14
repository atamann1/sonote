/**
 * Verification suite specification for /notes/{noteId} Firestore rules.
 * Tests all 12 Dirty Dozen adversarial payloads defined in security_spec.md.
 */

export interface DirtyDozenCase {
  id: number;
  name: string;
  operation: 'get' | 'list' | 'create' | 'update' | 'delete';
  expected: 'PERMISSION_DENIED';
  auth: { uid: string; email_verified: boolean } | null;
  path: string;
  payload?: Record<string, unknown>;
}

export const DIRTY_DOZEN_CASES: DirtyDozenCase[] = [
  {
    id: 1,
    name: 'Unauthenticated create',
    operation: 'create',
    expected: 'PERMISSION_DENIED',
    auth: null,
    path: '/notes/note-1',
    payload: { ownerId: 'user-a', title: 'Test' },
  },
  {
    id: 2,
    name: 'Unverified email create',
    operation: 'create',
    expected: 'PERMISSION_DENIED',
    auth: { uid: 'user-a', email_verified: false },
    path: '/notes/note-1',
    payload: { ownerId: 'user-a', title: 'Test' },
  },
  {
    id: 3,
    name: 'Identity spoofing on create',
    operation: 'create',
    expected: 'PERMISSION_DENIED',
    auth: { uid: 'user-a', email_verified: true },
    path: '/notes/note-1',
    payload: { ownerId: 'user-b', title: 'Spoofed' },
  },
  {
    id: 4,
    name: 'Shadow field injection on create',
    operation: 'create',
    expected: 'PERMISSION_DENIED',
    auth: { uid: 'user-a', email_verified: true },
    path: '/notes/note-1',
    payload: { ownerId: 'user-a', title: 'Test', isAdmin: true },
  },
  {
    id: 5,
    name: 'Client-forged timestamp on create',
    operation: 'create',
    expected: 'PERMISSION_DENIED',
    auth: { uid: 'user-a', email_verified: true },
    path: '/notes/note-1',
    payload: { ownerId: 'user-a', createdAt: '2020-01-01T00:00:00Z' },
  },
  {
    id: 6,
    name: 'Path ID poisoning',
    operation: 'create',
    expected: 'PERMISSION_DENIED',
    auth: { uid: 'user-a', email_verified: true },
    path: '/notes/invalid..id!@#',
    payload: { ownerId: 'user-a', title: 'Test' },
  },
  {
    id: 7,
    name: 'Cross-user get',
    operation: 'get',
    expected: 'PERMISSION_DENIED',
    auth: { uid: 'user-b', email_verified: true },
    path: '/notes/note-owned-by-a',
  },
  {
    id: 8,
    name: 'Unscoped list query scraping',
    operation: 'list',
    expected: 'PERMISSION_DENIED',
    auth: { uid: 'user-b', email_verified: true },
    path: '/notes',
  },
  {
    id: 9,
    name: 'Owner hijack on update',
    operation: 'update',
    expected: 'PERMISSION_DENIED',
    auth: { uid: 'user-a', email_verified: true },
    path: '/notes/note-owned-by-a',
    payload: { ownerId: 'user-b' },
  },
  {
    id: 10,
    name: 'Immutable createdAt mutation on update',
    operation: 'update',
    expected: 'PERMISSION_DENIED',
    auth: { uid: 'user-a', email_verified: true },
    path: '/notes/note-owned-by-a',
    payload: { createdAt: '2021-01-01T00:00:00Z' },
  },
  {
    id: 11,
    name: 'Value poisoning oversized title',
    operation: 'update',
    expected: 'PERMISSION_DENIED',
    auth: { uid: 'user-a', email_verified: true },
    path: '/notes/note-owned-by-a',
    payload: { title: 'x'.repeat(200) },
  },
  {
    id: 12,
    name: 'Cross-user delete',
    operation: 'delete',
    expected: 'PERMISSION_DENIED',
    auth: { uid: 'user-b', email_verified: true },
    path: '/notes/note-owned-by-a',
  },
];
