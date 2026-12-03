# MediRef AR — Firestore Security Specification (Phase 0 TDD)

## 1. Data Invariants
1. **Default-Deny Catch-All**: Any unmatched Firestore path is denied (`allow read, write: if false;`).
2. **Strict Collection Scope**: Firestore stores `/users`, `/exams`, and `/weekly_updates`. Patient PII and compressed medical images remain strictly on the device.
3. **User Subscription & PII Isolation (`/users/{userId}`)**:
   - Regular verified users can only `get`/`list`/`create` their own `/users/{uid}` document (`isPaid: false`, `paidUntil: null`, `paymentRequested: false`, `requestedAt: null`, `trialStartedAt == request.time`).
   - Users can only update their `phone`/`name` or submit a payment activation request (`paymentRequested: true`, `requestedAt == request.time`) without ever modifying `isPaid` or `paidUntil`.
   - Only the verified admin (`request.auth.token.email == 'nabilalzuraigy@gmail.com' && request.auth.token.email_verified == true`) can list all `/users` documents and toggle `isPaid`, `paidUntil`, and `paymentRequested`.
4. **Exam Ownership & Daily 5-File Limit**: Every document in `/exams/{examId}` must have `doctorUid == request.auth.uid`, an anonymized `patientRef` (`^[a-zA-Z0-9_\-]+$`), `filesCount` between `1` and `5`, `thinkingLevelUsed` in `['MEDIUM', 'HIGH']`, bounded `localImageIds.size() <= 5`, and `createdAt == request.time`.
5. **Weekly Updates Integrity**: Every document in `/weekly_updates/{updateId}` must include a valid approved source (`WHO`, `FDA`, `EMA`, `AHA`, `ACC`, `ADA`, `KDIGO`, `GINA`, `GOLD`, `ESC`, `ACR`, `MAYO`, `CLEVELAND`), `createdBy == request.auth.uid`, bounded lengths, and `createdAt == request.time`.
6. **No Blanket List Reads**: Every `allow list` rule enforces ownership (`resource.data.uid == request.auth.uid`, `resource.data.doctorUid == request.auth.uid`, `resource.data.createdBy == request.auth.uid`) or `isAdmin()`.
