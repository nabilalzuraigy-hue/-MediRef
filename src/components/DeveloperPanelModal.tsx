import React, { useEffect, useState } from 'react';
import {
  CheckCircle2,
  KeyRound,
  Loader2,
  Phone,
  RefreshCw,
  ShieldAlert,
  UserCheck,
  UserX,
  X,
} from 'lucide-react';
import { FirestoreUserService } from '../services/firestoreSync';
import type { UserSubscriptionRecord } from '../types/medical';

// SHA-256 digest of the developer access password (never store plaintext secret)
const DEV_PASSWORD_SHA256 =
  'f70bac98e825ee6f6e13931b4306ce8f4f33d99fd96851e1649d8bf03f5c9c36';

function pureSha256Hex(ascii: string): string {
  const bytes = new TextEncoder().encode(ascii);
  const rightRotate = (val: number, amount: number) =>
    (val >>> amount) | (val << (32 - amount));

  const mathPow = Math.pow;
  const maxWord = mathPow(2, 32);
  let result = '';

  const words: number[] = [];
  const asciiBitLength = bytes.length * 8;

  const hash: number[] = [];
  const k: number[] = [];
  let primeCounter = 0;

  const isComposite: Record<number, boolean> = {};
  for (let candidate = 2; primeCounter < 64; candidate++) {
    if (!isComposite[candidate]) {
      for (let i = 0; i < 313; i += candidate) {
        isComposite[i] = true;
      }
      hash[primeCounter] = (mathPow(candidate, 0.5) * maxWord) | 0;
      k[primeCounter++] = (mathPow(candidate, 1 / 3) * maxWord) | 0;
    }
  }

  const padded = Array.from(bytes);
  padded.push(0x80);
  while ((padded.length % 64) - 56) padded.push(0);
  for (let i = 0; i < padded.length; i++) {
    words[i >> 2] |= padded[i] << (((3 - i) % 4) * 8);
  }
  words[words.length] = (asciiBitLength / maxWord) | 0;
  words[words.length] = asciiBitLength | 0;

  for (let j = 0; j < words.length; ) {
    const w = words.slice(j, (j += 16));
    const oldHash = hash.slice(0);

    for (let i = 0; i < 64; i++) {
      const w15 = w[i - 15];
      const w2 = w[i - 2];
      const a = hash[0];
      const e = hash[4];
      const temp1 =
        hash[7] +
        (rightRotate(e, 6) ^ rightRotate(e, 11) ^ rightRotate(e, 25)) +
        ((e & hash[5]) ^ (~e & hash[6])) +
        k[i] +
        (w[i] =
          i < 16
            ? w[i]
            : (w[i - 16] +
                (rightRotate(w15, 7) ^ rightRotate(w15, 18) ^ (w15 >>> 3)) +
                w[i - 7] +
                (rightRotate(w2, 17) ^ rightRotate(w2, 19) ^ (w2 >>> 10))) |
              0);
      const temp2 =
        (rightRotate(a, 2) ^ rightRotate(a, 13) ^ rightRotate(a, 22)) +
        ((a & hash[1]) ^ (a & hash[2]) ^ (hash[1] & hash[2]));

      hash.unshift((temp1 + temp2) | 0);
      hash[4] = (hash[4] + temp1) | 0;
      hash.pop();
    }

    for (let i = 0; i < 8; i++) {
      hash[i] = (hash[i] + oldHash[i]) | 0;
    }
  }

  for (let i = 0; i < 8; i++) {
    for (let j = 3; j + 1; j--) {
      const b = (hash[i] >> (j * 8)) & 255;
      result += (b < 16 ? '0' : '') + b.toString(16);
    }
  }
  return result;
}

async function sha256Hex(value: string): Promise<string> {
  if (typeof crypto !== 'undefined' && crypto.subtle) {
    try {
      const buf = await crypto.subtle.digest(
        'SHA-256',
        new TextEncoder().encode(value)
      );
      return Array.from(new Uint8Array(buf))
        .map((b) => b.toString(16).padStart(2, '0'))
        .join('');
    } catch {
      return pureSha256Hex(value);
    }
  }
  return pureSha256Hex(value);
}

function formatArabicDate(iso: string | null): string {
  if (!iso) return '—';
  const ts = Date.parse(iso);
  if (Number.isNaN(ts)) return '—';
  return new Date(ts).toLocaleDateString('ar-YE', {
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  });
}

interface DeveloperPanelModalProps {
  open: boolean;
  onClose: () => void;
  onUsersUpdated?: () => void;
}

export const DeveloperPanelModal: React.FC<DeveloperPanelModalProps> = ({
  open,
  onClose,
  onUsersUpdated,
}) => {
  const [unlocked, setUnlocked] = useState(false);
  const [password, setPassword] = useState('');
  const [authError, setAuthError] = useState('');
  const [verifying, setVerifying] = useState(false);

  const [users, setUsers] = useState<UserSubscriptionRecord[]>([]);
  const [loadingUsers, setLoadingUsers] = useState(false);
  const [loadError, setLoadError] = useState('');
  const [actionUid, setActionUid] = useState<string | null>(null);
  const [filterMode, setFilterMode] = useState<'all' | 'requested'>('all');
  const [searchQuery, setSearchQuery] = useState('');

  const fetchUsers = async () => {
    setLoadingUsers(true);
    setLoadError('');
    const res = await FirestoreUserService.listAllUsers();
    setLoadingUsers(false);
    if (res.error) {
      if (
        res.error.includes('permission-denied') ||
        res.error.includes('Missing or insufficient permissions')
      ) {
        setLoadError(
          'حساب Google الحالي غير مخول في قواعد Firestore لقراءة قائمة جميع المستخدمين. سجّل الدخول بحساب المطور المعتمد (nabilalzuraigy@gmail.com) ثم أعد المحاولة.'
        );
      } else {
        setLoadError(res.error);
      }
      return;
    }
    setUsers(res.users);
  };

  useEffect(() => {
    if (!open) {
      setPassword('');
      setAuthError('');
      setUnlocked(false);
      setLoadError('');
      setSearchQuery('');
    }
  }, [open]);

  if (!open) return null;

  const handleVerifyPassword = async (e: React.FormEvent) => {
    e.preventDefault();
    setAuthError('');
    setVerifying(true);
    const digest = await sha256Hex(password.trim());
    setVerifying(false);
    if (digest !== DEV_PASSWORD_SHA256) {
      setAuthError('كلمة المرور غير صحيحة');
      return;
    }
    setUnlocked(true);
    await fetchUsers();
  };

  const handleActivateYear = async (uid: string) => {
    setActionUid(uid);
    setLoadError('');
    const res = await FirestoreUserService.activateUserYear(uid);
    setActionUid(null);
    if (!res.ok) {
      setLoadError(res.error || 'تعذر تفعيل الاشتراك');
      return;
    }
    const paidUntilIso = new Date(
      Date.now() + 365 * 24 * 60 * 60 * 1000
    ).toISOString();
    setUsers((prev) =>
      prev.map((u) =>
        u.uid === uid
          ? { ...u, isPaid: true, paidUntilIso, paymentRequested: false }
          : u
      )
    );
    onUsersUpdated?.();
  };

  const handleDeactivate = async (uid: string) => {
    setActionUid(uid);
    setLoadError('');
    const res = await FirestoreUserService.deactivateUser(uid);
    setActionUid(null);
    if (!res.ok) {
      setLoadError(res.error || 'تعذر إيقاف الاشتراك');
      return;
    }
    setUsers((prev) =>
      prev.map((u) => (u.uid === uid ? { ...u, isPaid: false } : u))
    );
    onUsersUpdated?.();
  };

  const pendingCount = users.filter((u) => u.paymentRequested).length;
  const paidCount = users.filter((u) => u.isPaid).length;

  const filteredUsers = users.filter((u) => {
    if (filterMode === 'requested' && !u.paymentRequested) return false;
    const q = searchQuery.trim().toLowerCase();
    if (!q) return true;
    return (
      u.name.toLowerCase().includes(q) ||
      u.phone.toLowerCase().includes(q) ||
      u.email.toLowerCase().includes(q)
    );
  });

  return (
    <div
      className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-4"
      dir="rtl"
    >
      <div className="w-full max-w-4xl max-h-[90vh] bg-white border border-slate-200 rounded-2xl shadow-xl flex flex-col overflow-hidden">
        <div className="px-5 py-4 bg-[#00695C] text-white flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <KeyRound className="w-5 h-5" />
            <h2 className="text-base md:text-lg font-bold">لوحة المطور السرية</h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="إغلاق لوحة المطور"
            className="p-1.5 rounded-xl hover:bg-white/15 transition-colors"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {!unlocked ? (
          <form onSubmit={(e) => void handleVerifyPassword(e)} className="p-6 space-y-4 max-w-md mx-auto w-full">
            <div className="space-y-1 text-center">
              <p className="text-sm font-bold text-slate-900">
                أدخل كلمة مرور المطور للمتابعة
              </p>
              <p className="text-xs text-slate-500">
                هذه اللوحة مخفية لإدارة تفعيل الاشتراكات السنوية فقط
              </p>
            </div>

            {authError && (
              <div className="bg-red-50 border border-red-200 rounded-xl p-3 text-xs font-semibold text-red-800 text-center">
                {authError}
              </div>
            )}

            <input
              type="password"
              dir="ltr"
              autoFocus
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="Password"
              className="w-full px-4 py-3 text-sm border border-slate-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-[#00695C]"
              required
            />

            <button
              type="submit"
              disabled={verifying || !password.trim()}
              className="w-full py-3 px-4 text-sm font-bold text-white bg-[#00695C] hover:bg-[#00897B] disabled:bg-slate-300 rounded-xl transition-colors flex items-center justify-center gap-2"
            >
              {verifying && <Loader2 className="w-4 h-4 animate-spin" />}
              <span>دخول</span>
            </button>
          </form>
        ) : (
          <div className="flex-1 overflow-y-auto p-5 space-y-4">
            {/* Summary & Controls */}
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex flex-wrap items-center gap-2 text-xs font-semibold">
                <span className="px-3 py-1.5 rounded-xl bg-slate-100 text-slate-800 tabular-nums">
                  إجمالي المستخدمين: {users.length}
                </span>
                <span className="px-3 py-1.5 rounded-xl bg-amber-50 border border-amber-200 text-amber-900 tabular-nums">
                  طلبات تفعيل: {pendingCount}
                </span>
                <span className="px-3 py-1.5 rounded-xl bg-teal-50 border border-teal-200 text-[#00695C] tabular-nums">
                  مدفوع: {paidCount}
                </span>
              </div>

              <button
                type="button"
                onClick={() => void fetchUsers()}
                disabled={loadingUsers}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-bold text-[#00695C] bg-teal-50 hover:bg-teal-100 rounded-xl transition-colors"
              >
                <RefreshCw
                  className={`w-3.5 h-3.5 ${loadingUsers ? 'animate-spin' : ''}`}
                />
                <span>تحديث القائمة</span>
              </button>
            </div>

            <div className="flex flex-wrap items-center gap-3">
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="بحث بالاسم أو رقم التلفون..."
                className="flex-1 min-w-[200px] px-3.5 py-2 text-sm border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-[#00695C]"
              />
              <div className="flex items-center gap-1.5 bg-slate-100 p-1 rounded-xl text-xs font-semibold">
                <button
                  type="button"
                  onClick={() => setFilterMode('all')}
                  className={`px-3 py-1.5 rounded-lg transition-colors ${
                    filterMode === 'all'
                      ? 'bg-white text-slate-900 shadow-xs'
                      : 'text-slate-600'
                  }`}
                >
                  الكل
                </button>
                <button
                  type="button"
                  onClick={() => setFilterMode('requested')}
                  className={`px-3 py-1.5 rounded-lg transition-colors ${
                    filterMode === 'requested'
                      ? 'bg-white text-amber-800 shadow-xs'
                      : 'text-slate-600'
                  }`}
                >
                  طلبات التفعيل ({pendingCount})
                </button>
              </div>
            </div>

            {loadError && (
              <div className="bg-red-50 border border-red-200 rounded-xl p-4 flex items-start gap-2.5 text-xs text-red-900 leading-relaxed">
                <ShieldAlert className="w-4 h-4 text-red-700 shrink-0 mt-0.5" />
                <span>{loadError}</span>
              </div>
            )}

            {loadingUsers ? (
              <div className="py-12 flex items-center justify-center gap-2 text-sm text-slate-600">
                <Loader2 className="w-5 h-5 animate-spin text-[#00695C]" />
                <span>جاري تحميل قائمة المستخدمين من Firestore...</span>
              </div>
            ) : filteredUsers.length === 0 ? (
              <div className="py-10 text-center text-sm text-slate-500 border border-dashed border-slate-200 rounded-2xl">
                لا يوجد مستخدمون مطابقون للعرض حاليا.
              </div>
            ) : (
              <div className="overflow-x-auto border border-slate-200 rounded-2xl">
                <table className="w-full text-right text-sm">
                  <thead className="bg-slate-50 border-b border-slate-200 text-xs font-bold text-slate-700">
                    <tr>
                      <th className="px-4 py-3">الاسم</th>
                      <th className="px-4 py-3">رقم التلفون</th>
                      <th className="px-4 py-3">هل طلب التفعيل؟</th>
                      <th className="px-4 py-3">هل هو مدفوع؟</th>
                      <th className="px-4 py-3">الإجراء</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {filteredUsers.map((u) => {
                      const busy = actionUid === u.uid;
                      return (
                        <tr key={u.uid} className="hover:bg-slate-50/70">
                          <td className="px-4 py-3 align-top">
                            <p className="font-bold text-slate-900">{u.name}</p>
                            {u.email && (
                              <p
                                className="text-[11px] text-slate-500 mt-0.5"
                                dir="ltr"
                              >
                                {u.email}
                              </p>
                            )}
                          </td>
                          <td className="px-4 py-3 align-top whitespace-nowrap">
                            <span
                              className="inline-flex items-center gap-1 font-mono text-xs text-slate-800"
                              dir="ltr"
                            >
                              <Phone className="w-3.5 h-3.5 text-slate-400" />
                              {u.phone || 'غير مسجل'}
                            </span>
                          </td>
                          <td className="px-4 py-3 align-top">
                            {u.paymentRequested ? (
                              <div>
                                <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-amber-100 text-amber-900 text-xs font-bold">
                                  نعم
                                </span>
                                <p className="text-[11px] text-slate-500 mt-1 tabular-nums">
                                  {formatArabicDate(u.requestedAtIso)}
                                </p>
                              </div>
                            ) : (
                              <span className="inline-flex px-2.5 py-1 rounded-lg bg-slate-100 text-slate-600 text-xs font-medium">
                                لا
                              </span>
                            )}
                          </td>
                          <td className="px-4 py-3 align-top">
                            {u.isPaid ? (
                              <div>
                                <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-teal-100 text-[#00695C] text-xs font-bold">
                                  <CheckCircle2 className="w-3.5 h-3.5" />
                                  مدفوع
                                </span>
                                <p className="text-[11px] text-slate-500 mt-1 tabular-nums">
                                  حتى {formatArabicDate(u.paidUntilIso)}
                                </p>
                              </div>
                            ) : (
                              <span className="inline-flex px-2.5 py-1 rounded-lg bg-red-50 text-red-700 text-xs font-semibold">
                                غير مدفوع
                              </span>
                            )}
                          </td>
                          <td className="px-4 py-3 align-top whitespace-nowrap">
                            <div className="flex items-center gap-2">
                              <button
                                type="button"
                                disabled={busy}
                                onClick={() => void handleActivateYear(u.uid)}
                                className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-bold text-white bg-[#00695C] hover:bg-[#00897B] disabled:opacity-50 rounded-xl transition-colors"
                              >
                                <UserCheck className="w-3.5 h-3.5" />
                                <span>تفعيل سنة</span>
                              </button>
                              <button
                                type="button"
                                disabled={busy || !u.isPaid}
                                onClick={() => void handleDeactivate(u.uid)}
                                className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-bold text-red-700 bg-red-50 hover:bg-red-100 disabled:opacity-40 rounded-xl transition-colors"
                              >
                                <UserX className="w-3.5 h-3.5" />
                                <span>إيقاف</span>
                              </button>
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
};
