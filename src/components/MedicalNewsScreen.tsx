import React, { useEffect, useState } from 'react';
import {
  RefreshCw,
  ExternalLink,
  CheckCircle2,
  Cloud,
  Lock,
  Loader2,
} from 'lucide-react';
import { GuidelineUpdateService } from '../services/storage';
import { auth, isFirebaseConfigured, signInWithGoogle } from '../firebase';
import type { GuidelineUpdate } from '../types/medical';

interface MedicalNewsScreenProps {
  offlineLocked: boolean;
  onOpenSubscription: () => void;
  onUnreadChange: () => void;
}

export const MedicalNewsScreen: React.FC<MedicalNewsScreenProps> = ({
  offlineLocked,
  onOpenSubscription,
  onUnreadChange,
}) => {
  const [updates, setUpdates] = useState<GuidelineUpdate[]>(() =>
    GuidelineUpdateService.getSavedUpdates()
  );
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [syncMessage, setSyncMessage] = useState('');

  useEffect(() => {
    GuidelineUpdateService.markAllRead();
    onUnreadChange();

    void GuidelineUpdateService.syncFromFirestore().then((merged) => {
      setUpdates(merged);
    });

    if (!offlineLocked && GuidelineUpdateService.shouldAutoCheck()) {
      void handleRefresh();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const handleRefresh = async () => {
    setLoading(true);
    setError('');
    setSyncMessage('');
    const res = await GuidelineUpdateService.fetchWeeklyUpdates();
    setLoading(false);
    if (res.error) {
      setError(res.error);
    } else if (res.syncedCount && res.syncedCount > 0) {
      setSyncMessage(`✅ تم حفظ ${res.syncedCount} تحديث جديد في Firestore (weekly_updates).`);
    }
    setUpdates(GuidelineUpdateService.getSavedUpdates());
    GuidelineUpdateService.markAllRead();
    onUnreadChange();
  };

  const handleGoogleSync = async () => {
    const res = await signInWithGoogle();
    if (res.error) {
      setError(res.error);
      return;
    }
    const merged = await GuidelineUpdateService.syncFromFirestore();
    setUpdates(merged);
    setSyncMessage('✅ تم ربط حساب Google للمزامنة مع مجموعة weekly_updates.');
  };

  if (offlineLocked) {
    return (
      <div className="bg-white border border-slate-200 rounded-2xl p-8 text-center max-w-lg mx-auto space-y-4">
        <div className="w-12 h-12 rounded-2xl bg-amber-50 border border-amber-200 text-amber-700 flex items-center justify-center mx-auto">
          <Lock className="w-6 h-6" />
        </div>
        <h2 className="text-lg font-bold text-slate-900">
          التحديثات الأسبوعية متاحة في الاشتراك الكامل
        </h2>
        <p className="text-sm text-slate-600">
          فعّل الاشتراك السنوي لجلب آخر التحديثات الطبية الأسبوعية من العالم وتحديث المكتبة الأوفلاين تلقائيا.
        </p>
        <button
          type="button"
          onClick={onOpenSubscription}
          className="px-5 py-2.5 text-sm font-bold text-white bg-[#00695C] rounded-xl hover:bg-[#00897B] transition-colors"
        >
          عرض الاشتراك السنوي
        </button>
      </div>
    );
  }

  return (
    <div className="space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h2 className="text-xl font-bold text-slate-900">
            التحديثات الأسبوعية
          </h2>
          <p className="text-xs text-slate-500 mt-0.5">
            أدوية جديدة · بروتوكولات علاج جديدة · تحذيرات منظمة الصحة العالمية (ملخصة بالعربي في 3 أسطر · مجموعة weekly_updates)
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          {isFirebaseConfigured && !auth?.currentUser && (
            <button
              type="button"
              onClick={() => void handleGoogleSync()}
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-bold text-[#00695C] bg-teal-50 border border-teal-200 rounded-xl hover:bg-teal-100 transition-colors"
            >
              <Cloud className="w-4 h-4" />
              <span>مزامنة Firestore</span>
            </button>
          )}
          <button
            type="button"
            disabled={loading}
            onClick={() => void handleRefresh()}
            className="inline-flex items-center justify-center gap-2 px-4 py-2 text-sm font-bold text-white bg-[#00695C] rounded-xl hover:bg-[#00897B] disabled:bg-slate-300 transition-colors whitespace-nowrap"
          >
            {loading ? (
              <Loader2 className="w-4 h-4 animate-spin" />
            ) : (
              <RefreshCw className="w-4 h-4" />
            )}
            <span>تحديث الآن</span>
          </button>
        </div>
      </div>

      {syncMessage && (
        <div className="bg-teal-50 border border-teal-200 rounded-xl px-4 py-2.5 text-xs font-semibold text-[#00695C]">
          {syncMessage}
        </div>
      )}

      {error && (
        <div className="bg-red-50 border border-red-200 rounded-xl p-4 text-sm text-red-800">
          {error}
        </div>
      )}

      {loading && updates.length === 0 ? (
        <div className="bg-white border border-slate-200 rounded-2xl p-12 flex flex-col items-center justify-center gap-3 text-slate-500">
          <Loader2 className="w-7 h-7 animate-spin text-[#00897B]" />
          <p className="text-sm">جاري البحث في المصادر الطبية المعتمدة من العالم...</p>
        </div>
      ) : updates.length === 0 ? (
        <div className="bg-white border border-slate-200 rounded-2xl p-10 text-center space-y-2">
          <CheckCircle2 className="w-8 h-8 text-emerald-600 mx-auto" />
          <p className="text-sm font-bold text-slate-900">
            لا يوجد تحديث جديد هذا الأسبوع. المراجع محدثة حتى اليوم.
          </p>
          <p className="text-xs text-slate-600 max-w-xl mx-auto">
            المصادر المعتمدة فقط: WHO · FDA · EMA · AHA · ACC · ADA · KDIGO · Mayo · Cleveland · GINA · GOLD · ACR · ESC
          </p>
        </div>
      ) : (
        <div className="space-y-4">
          {updates.map((u, idx) => (
            <article
              key={`${u.title}-${idx}`}
              className="bg-amber-50/60 border border-amber-200 rounded-2xl shadow-sm p-5 space-y-3"
            >
              <div className="flex flex-wrap items-center gap-2 text-xs text-slate-600">
                {u.category && (
                  <span className="font-bold text-amber-900 bg-amber-100 px-2 py-0.5 rounded-lg">
                    {u.category}
                  </span>
                )}
                <span>{u.source}</span>
                <span aria-hidden="true">·</span>
                <span className="font-mono tabular-nums">{u.date}</span>
              </div>

              <h3 className="text-base font-bold text-slate-900">
                جديد: {u.title}
              </h3>

              <p className="text-sm text-slate-800 leading-relaxed whitespace-pre-line">
                {u.summary || u.whatChanged}
              </p>

              {(u.oldValue || u.newValue) && (
                <div className="bg-white border border-amber-200/80 rounded-xl p-3 space-y-1 text-sm">
                  {u.oldValue && (
                    <p className="text-slate-500 line-through">
                      قبل: {u.oldValue}
                    </p>
                  )}
                  {u.newValue && (
                    <p className="text-red-700 font-bold">
                      الآن: {u.newValue}
                    </p>
                  )}
                </div>
              )}

              {u.labName && (
                <p className="text-xs font-bold text-emerald-700">
                  ✅ تم تحديث المكتبة الأوفلاين تلقائيا: {u.labName}
                </p>
              )}

              <div className="pt-2 border-t border-amber-200/80 flex flex-wrap items-center justify-between gap-2 text-xs text-slate-600">
                <span>
                  تم التحقق من مصدر رسمي معتمد. تحديث مرجعي، وليس تشخيصا نهائيا.
                </span>
                {u.sourceUrl && (
                  <a
                    href={u.sourceUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1 text-teal-700 font-semibold hover:underline"
                  >
                    <span>رابط المصدر الرسمي</span>
                    <ExternalLink className="w-3.5 h-3.5" />
                  </a>
                )}
              </div>
            </article>
          ))}
        </div>
      )}
    </div>
  );
};
