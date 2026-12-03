# MediRef AR — Firestore Security Specification (Phase 0 TDD)

## 1. Data Invariants
1. **Default-Deny Catch-All**: Any unmatched Firestore path is denied (`allow read, write: if false;`).
2. **Strict Collection Scope**: Firestore stores only `/exams` and `/weekly_updates`. Patient PII and compressed images remain strictly on the device.
3. **Exam Ownership & Daily 5-File Limit**: Every document in `/exams/{examId}` must have `doctorUid == request.auth.uid`, an anonymized `patientRef` (`^[a-zA-Z0-9_\-]+$`), `filesCount` between `1` and `5`, `thinkingLevelUsed` in `['MEDIUM', 'HIGH']`, bounded `localImageIds.size() <= 5`, and `createdAt == request.time`.
4. **Weekly Updates Integrity**: Every document in `/weekly_updates/{updateId}` must include a valid approved source (`WHO`, `FDA`, `EMA`, `AHA`, `ACC`, `ADA`, `KDIGO`, `GINA`, `GOLD`, `ESC`, `ACR`, `MAYO`, `CLEVELAND`), `createdBy == request.auth.uid`, bounded lengths, and `createdAt == request.time`.
5. **No Blanket List Reads**: Every `allow list` rule enforces `resource.data.doctorUid == request.auth.uid` or `resource.data.createdBy == request.auth.uid`.
