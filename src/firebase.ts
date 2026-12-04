import { initializeApp, type FirebaseApp } from 'firebase/app';
import {
  doc,
  getDocFromServer,
  initializeFirestore,
  type Firestore,
} from 'firebase/firestore';
import defaultFirebaseConfig from '../firebase-applet-config.json';

export enum OperationType {
  CREATE = 'create',
  UPDATE = 'update',
  DELETE = 'delete',
  LIST = 'list',
  GET = 'get',
  WRITE = 'write',
}

export interface FirestoreErrorInfo {
  error: string;
  operationType: OperationType;
  path: string | null;
}

const firebaseConfig = {
  apiKey: (
    import.meta.env.VITE_FIREBASE_API_KEY ||
    defaultFirebaseConfig.apiKey ||
    ''
  ).trim(),
  authDomain: (
    import.meta.env.VITE_FIREBASE_AUTH_DOMAIN ||
    defaultFirebaseConfig.authDomain ||
    ''
  ).trim(),
  projectId: (
    import.meta.env.VITE_FIREBASE_PROJECT_ID ||
    defaultFirebaseConfig.projectId ||
    ''
  ).trim(),
  storageBucket: (
    import.meta.env.VITE_FIREBASE_STORAGE_BUCKET ||
    defaultFirebaseConfig.storageBucket ||
    ''
  ).trim(),
  messagingSenderId: (
    import.meta.env.VITE_FIREBASE_MESSAGING_SENDER_ID ||
    defaultFirebaseConfig.messagingSenderId ||
    ''
  ).trim(),
  appId: (
    import.meta.env.VITE_FIREBASE_APP_ID ||
    defaultFirebaseConfig.appId ||
    ''
  ).trim(),
};

const firestoreDatabaseId = (
  import.meta.env.VITE_FIREBASE_DATABASE_ID || ''
).trim();

export const isFirebaseConfigured = Boolean(
  firebaseConfig.apiKey && firebaseConfig.projectId && firebaseConfig.appId
);

let app: FirebaseApp | null = null;
let db: Firestore | null = null;

if (isFirebaseConfigured) {
  app = initializeApp(firebaseConfig);
  db = initializeFirestore(
    app,
    { experimentalForceLongPolling: true },
    firestoreDatabaseId || undefined
  );
}

export { app, db };

export function handleFirestoreError(
  error: unknown,
  operationType: OperationType,
  path: string | null
): never {
  const errInfo: FirestoreErrorInfo = {
    error: error instanceof Error ? error.message : String(error),
    operationType,
    path,
  };
  console.error('Firestore Error: ', JSON.stringify(errInfo));
  throw new Error(JSON.stringify(errInfo));
}

export async function checkFirestoreConnection(): Promise<{
  connected: boolean;
  rulesOutdated: boolean;
}> {
  if (!db) return { connected: false, rulesOutdated: false };
  if (typeof navigator !== 'undefined' && navigator.onLine === false) {
    return { connected: false, rulesOutdated: false };
  }
  try {
    await getDocFromServer(doc(db, 'test', 'connection'));
    return { connected: true, rulesOutdated: false };
  } catch (error) {
    const msg = error instanceof Error ? error.message : String(error || '');
    if (
      msg.includes('Missing or insufficient permissions') ||
      msg.includes('permission-denied')
    ) {
      return { connected: false, rulesOutdated: true };
    }
    return { connected: false, rulesOutdated: false };
  }
}

export async function testConnection(): Promise<boolean> {
  const res = await checkFirestoreConnection();
  return res.connected;
}
