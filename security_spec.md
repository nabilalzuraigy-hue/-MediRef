# MediRef AR — Firestore Security Specification (No Google Auth Mode)

## 1. Data Invariants
1. **Default-Deny Catch-All**: Any unmatched Firestore path is denied (`allow read, write: if false;`).
2. **Strict Collection Scope**: Firestore stores `/users`, `/exams`, and `/weekly_updates`. Patient PII and compressed medical images remain strictly on the device.
3. **Strict Schema & Size Blueprints**:
   - `/users/{userId}` enforces exact 11-field schema, valid ID format (`^[a-zA-Z0-9_\-]+$`), initial `isPaid == false`, `paidUntil == null`, `paymentRequested == false`, `requestedAt == null`, `trialStartedAt == request.time`, immutable `uid`/`trialStartedAt`/`createdAt`, and action-based `affectedKeys().hasOnly(...)` update branches.
   - `/exams/{examId}` enforces exact 13-field schema, anonymized `patientRef`, `filesCount` between 1 and 5, `thinkingLevelUsed` in `['MEDIUM', 'HIGH']`, `localImageIds.size() <= 5`, and `createdAt == request.time`.
   - `/weekly_updates/{updateId}` enforces exact 11-field schema, approved source allowlist (`WHO`, `FDA`, `EMA`, `AHA`, `ACC`, `ADA`, `KDIGO`, `GINA`, `GOLD`, `ESC`, `ACR`, `MAYO`, `CLEVELAND`), bounded lengths, and `createdAt == request.time`.
4. **No Delete**: User subscription records in `/users/{userId}` cannot be deleted (`allow delete: if false;`).
