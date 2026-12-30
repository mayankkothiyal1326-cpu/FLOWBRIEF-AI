import test from 'node:test';
import assert from 'node:assert/strict';
import {
  dedupeAndSortByUpdatedAt,
  isValidDocumentId,
  isValidOtpCode,
  mapFirebaseAuthError,
  normalizePhoneNumber,
  selectLegacyDataForUser,
  shouldOverwriteWithLocal,
  sortByUpdatedAtDesc,
  stripUndefined,
} from './firebaseHelpers';

test('normalizePhoneNumber accepts valid E.164 numbers and rejects invalid ones', () => {
  assert.equal(normalizePhoneNumber('+91 98765 43210'), '+919876543210');
  assert.equal(normalizePhoneNumber('1 (415) 555-0199'), '+14155550199');
  assert.equal(normalizePhoneNumber('12345'), null);
  assert.equal(normalizePhoneNumber('+0123456789'), null);
  assert.equal(normalizePhoneNumber(''), null);
});

test('isValidOtpCode enforces exact 6-digit numeric format', () => {
  assert.equal(isValidOtpCode('123456'), true);
  assert.equal(isValidOtpCode(' 004219 '), true);
  assert.equal(isValidOtpCode('12345'), false);
  assert.equal(isValidOtpCode('12ab56'), false);
});

test('isValidDocumentId blocks path traversal and invalid Firestore IDs', () => {
  assert.equal(isValidDocumentId('prj_m1abc_1234'), true);
  assert.equal(isValidDocumentId(''), false);
  assert.equal(isValidDocumentId('../secret'), false);
  assert.equal(isValidDocumentId('a/b'), false);
  assert.equal(isValidDocumentId('a'.repeat(129)), false);
});

test('stripUndefined removes nested undefined properties without mutating valid values', () => {
  const input = {
    id: 'b1',
    note: undefined,
    nested: { a: 1, b: undefined, c: null },
    items: [{ id: '1', extra: undefined }],
  };
  assert.deepEqual(stripUndefined(input), {
    id: 'b1',
    nested: { a: 1, c: null },
    items: [{ id: '1' }],
  });
});

test('mapFirebaseAuthError returns clear messages for Firebase Auth error codes', () => {
  assert.match(
    mapFirebaseAuthError({ code: 'auth/invalid-credential' }),
    /Incorrect email or password/i
  );
  assert.match(
    mapFirebaseAuthError({ code: 'auth/unauthorized-domain' }),
    /Authorized domains/i
  );
  assert.match(
    mapFirebaseAuthError({ code: 'auth/invalid-verification-code' }),
    /6-digit OTP/i
  );
  assert.match(
    mapFirebaseAuthError({ code: 'auth/operation-not-allowed' }),
    /Sign-in method/i
  );
});

test('shouldOverwriteWithLocal never overwrites newer or equal remote Firestore records', () => {
  assert.equal(shouldOverwriteWithLocal('2026-12-29T10:00:00Z', undefined), true);
  assert.equal(
    shouldOverwriteWithLocal('2026-12-29T12:00:00Z', '2026-12-29T10:00:00Z'),
    true
  );
  assert.equal(
    shouldOverwriteWithLocal('2026-12-29T10:00:00Z', '2026-12-29T10:00:00Z'),
    false
  );
  assert.equal(
    shouldOverwriteWithLocal('2026-12-29T08:00:00Z', '2026-12-29T10:00:00Z'),
    false
  );
});

test('selectLegacyDataForUser isolates strictly matching user records and preserves IDs', () => {
  const storage: Record<string, string> = {
    flowbrief_projects_v1_usr_alice: JSON.stringify([
      {
        id: 'prj_alice_1',
        title: 'Alice Cloud Kitchen',
        status: 'Clarification Pending',
        briefId: 'brf_alice_1',
        createdAt: '2026-12-01T00:00:00Z',
        updatedAt: '2026-12-02T00:00:00Z',
      },
    ]),
    flowbrief_briefs_v1_usr_alice: JSON.stringify([
      {
        id: 'brf_alice_1',
        projectId: 'prj_alice_1',
        title: 'Alice Cloud Kitchen',
        updatedAt: '2026-12-02T00:00:00Z',
      },
    ]),
    flowbrief_conversations_v1_usr_alice: JSON.stringify([
      {
        id: 'cnv_alice_1',
        projectId: 'prj_alice_1',
        briefId: 'brf_alice_1',
        title: 'Alice Cloud Kitchen',
        messages: [],
        createdAt: '2026-12-01T00:00:00Z',
        updatedAt: '2026-12-02T00:00:00Z',
      },
    ]),
    flowbrief_projects_v1_usr_bob: JSON.stringify([
      {
        id: 'prj_bob_1',
        title: 'Bob Private Project',
        status: 'Initial Analysis',
        briefId: 'brf_bob_1',
        createdAt: '2026-12-01T00:00:00Z',
        updatedAt: '2026-12-02T00:00:00Z',
      },
    ]),
  };

  const result = selectLegacyDataForUser({
    firebaseUid: 'fb_uid_alice',
    firebaseEmail: 'Alice@Example.com',
    legacyUsers: [
      { user: { id: 'usr_alice', email: 'alice@example.com' } },
      { user: { id: 'usr_bob', email: 'bob@example.com' } },
    ],
    readItem: (key) => storage[key] ?? null,
    keys: {
      projects: 'flowbrief_projects_v1',
      briefs: 'flowbrief_briefs_v1',
      conversations: 'flowbrief_conversations_v1',
    },
  });

  assert.deepEqual(
    result.projects.map((p) => p.id),
    ['prj_alice_1']
  );
  assert.deepEqual(
    result.briefs.map((b) => b.id),
    ['brf_alice_1']
  );
  assert.deepEqual(
    result.conversations.map((c) => c.id),
    ['cnv_alice_1']
  );
});

test('sortByUpdatedAtDesc sorts newest-first without mutating input and handles invalid dates', () => {
  const input = [
    { id: 'old', updatedAt: '2026-12-01T10:00:00Z' },
    { id: 'missing' },
    { id: 'newest', updatedAt: '2026-12-29T18:30:00Z' },
    { id: 'invalid', updatedAt: 'not-a-date' },
    { id: 'mid', updatedAt: '2026-12-15T12:00:00Z' },
  ];
  const snapshot = [...input];
  const sorted = sortByUpdatedAtDesc(input);

  assert.deepEqual(
    sorted.map((item) => item.id),
    ['newest', 'mid', 'old', 'invalid', 'missing']
  );
  assert.deepEqual(input, snapshot);
});

test('sortByUpdatedAtDesc breaks equal-timestamp ties deterministically by id', () => {
  const sorted = sortByUpdatedAtDesc([
    { id: 'b', updatedAt: '2026-12-20T00:00:00Z' },
    { id: 'a', updatedAt: '2026-12-20T00:00:00Z' },
  ]);
  assert.deepEqual(
    sorted.map((item) => item.id),
    ['a', 'b']
  );
});

test('dedupeAndSortByUpdatedAt keeps the newest record per id and drops empty ids', () => {
  const result = dedupeAndSortByUpdatedAt([
    { id: 'p1', title: 'Old', updatedAt: '2026-12-01T00:00:00Z' },
    { id: 'p2', title: 'Second', updatedAt: '2026-12-10T00:00:00Z' },
    { id: 'p1', title: 'New', updatedAt: '2026-12-20T00:00:00Z' },
    { id: '', title: 'Invalid', updatedAt: '2026-12-25T00:00:00Z' },
  ]);
  assert.deepEqual(result, [
    { id: 'p1', title: 'New', updatedAt: '2026-12-20T00:00:00Z' },
    { id: 'p2', title: 'Second', updatedAt: '2026-12-10T00:00:00Z' },
  ]);
});

