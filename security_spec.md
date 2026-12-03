# MediRef AR — Firestore Security Specification (Phase 0 TDD)

## 1. Data Invariants
1. **Default-Deny Catch-All**: Any unmatched Firestore path is denied (`allow read, write: if false;`).
2. **PII Isolation**: Doctor profile data in `/users/{userId}` (containing `phone` and `doctorName`) is strictly readable and writable only by `request.auth.uid == userId`. No patient names or images are ever written to `/exams`.
3. **Exam Ownership & Daily 5-File Limit**: Every document in `/exams/{examId}` must have `doctorUid == request.auth.uid`, an anonymized `patientRef` (`^[a-zA-Z0-9_\-]+$`), `filesCount` between `1` and `5`, `thinkingLevelUsed` in `['MEDIUM', 'HIGH']`, bounded `localImageIds.size() <= 5`, and `createdAt == request.time`.
4. **Weekly Updates Integrity**: Every document in `/weekly_updates/{updateId}` must include a valid approved source (`WHO`, `FDA`, `EMA`, `AHA`, `ACC`, `ADA`, `KDIGO`, `GINA`, `GOLD`, `ESC`, `ACR`, `MAYO`, `CLEVELAND`), `createdBy == request.auth.uid`, bounded lengths, and `createdAt == request.time`.
5. **No Blanket List Reads**: Every `allow list` rule enforces `resource.data.doctorUid == request.auth.uid` or `resource.data.createdBy == request.auth.uid`.

## 2. "Dirty Dozen" Rejection Payloads
1. Unauthenticated read on `/exams/exam1` -> PERMISSION_DENIED
2. Unverified email user writing `/exams/exam1` -> PERMISSION_DENIED
3. Spoofed `doctorUid` (`doctorUid != request.auth.uid`) on create `/exams/exam1` -> PERMISSION_DENIED
4. Exceeding `filesCount: 6` (above 5 images/pages limit) on `/exams/exam1` -> PERMISSION_DENIED
5. Exceeding `localImageIds` array size (`6` IDs) on `/exams/exam1` -> PERMISSION_DENIED
6. Injecting ghost field (`isVerified: true`) on create `/exams/exam1` -> PERMISSION_DENIED
7. Injecting patient name or oversized `patientRef` (`>64` chars or spaces) on `/exams/exam1` -> PERMISSION_DENIED
8. Changing immutable `doctorUid`, `patientRef`, `examDate`, or `createdAt` on update `/exams/exam1` -> PERMISSION_DENIED
9. Spoofed client timestamp (`createdAt != request.time`) -> PERMISSION_DENIED
10. Cross-user `get` on `/users/otherUid` (PII read attempt) -> PERMISSION_DENIED
11. Blanket list query on `/exams` without owner match -> PERMISSION_DENIED
12. Creating `/weekly_updates/u1` with an unapproved/empty source or mismatched `createdBy` -> PERMISSION_DENIED
