# SmartOMR Pro — Security Specification (Phase 0 TDD)

## 1. Data Invariants
1. Every document inside `/workspaces/{userId}` and its subcollections (`students`, `teachers`, `exams`, `scanResults`, `sheetLinks`) MUST have `ownerUid == request.auth.uid`, matching the parent workspace document (`get(/databases/$(database)/documents/workspaces/$(userId)).data.ownerUid == request.auth.uid`).
2. Only verified Firebase users (`request.auth != null && request.auth.token.email_verified == true`) may read or write workspace documents.
3. Document IDs (`userId`, `studentId`, `teacherId`, `examId`, `resultId`, `linkId`) MUST match `^[a-zA-Z0-9_\-]+$` and stay `<= 128` characters.
4. `createdAt` is immutable after creation (`incoming().createdAt == existing().createdAt`) and `createdAt`/`updatedAt` MUST match `request.time`.
5. `ownerUid` is immutable after creation (`incoming().ownerUid == existing().ownerUid`).
6. Every string is bounded with `.size() <= MAX` and every array (`subjects`, `classes`, `targetClasses`, `bonusQuestions`, `answers`) is strictly bounded in size with element type checks.
7. `admins/{adminUid}` cannot be self-created by non-admin users. Only `yahyatamtowi8@gmail.com` (verified) or existing `/admins/{uid}` documents qualify for `isAdmin()`.
8. Google Workspace OAuth access tokens are NEVER stored in Firestore or browser storage (`localStorage`/`sessionStorage`).

## 2. Dirty Dozen Adversarial Payloads (Expected: PERMISSION_DENIED)
1. **Unauthenticated Workspace Read**: `get /workspaces/uid1` with `auth == null`.
2. **Unverified Email Write**: `create /workspaces/uid1` where `email_verified == false`.
3. **Cross-User Workspace Spoof**: `uid2` attempts `create /workspaces/uid1/students/s1` with `ownerUid: "uid1"`.
4. **Shadow Ghost Field Injection**: `uid1` creates `/workspaces/uid1/students/s1` adding `"isVerified": true` (rejected by `hasOnly`).
5. **Immutable `createdAt` Tampering**: `uid1` updates `/workspaces/uid1/exams/ex1` changing `createdAt`.
6. **Future Client Timestamp Forgery**: `uid1` creates `/workspaces/uid1/students/s1` with `updatedAt: Timestamp.fromMillis(9999999999999)` instead of `request.time`.
7. **Oversized ID Poisoning**: `uid1` creates `/workspaces/uid1/students/<200-char-id>` (rejected by `isValidId`).
8. **Invalid NISN Format**: `uid1` writes student with `nisn: "ABC123"` (rejected by `matches('^[0-9]{10}$')`).
9. **Array Bombing**: `uid1` creates exam with 500 `targetClasses` (rejected by `size() <= 40`).
10. **Self-Assigned Admin Escalation**: non-admin `uid2` attempts `create /admins/uid2`.
11. **Email Spoof Without Verification**: token has `email: "yahyatamtowi8@gmail.com"` but `email_verified: false` -> `isAdmin()` returns false.
12. **Blanket List Scraping**: `uid2` attempts `list /workspaces/uid1/students` -> rejected by `resource.data.ownerUid == request.auth.uid`.
