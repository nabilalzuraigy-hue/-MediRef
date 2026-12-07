import React, { useEffect, useState } from 'react';
import {
  BrainCircuit,
  ChevronDown,
  ChevronUp,
  Download,
  FileScan,
  FolderHeart,
  ShieldAlert,
  Stethoscope,
  Trophy,
} from 'lucide-react';
import {
  FirestoreCaseAnalysisService,
  FirestoreExamService,
  FirestoreSimulationService,
  restoreAllUserCases,
} from '../services/firestoreSync';
import { GamificationService, TrialService } from '../services/storage';
import type {
  GamificationProfile,
  MedicalExamRecord,
  SavedCaseAnalysis,
  SavedSimulationRecord,
} from '../types/medical';

type CasesSectionTab = 'sim' | 'case' | 'exam';
const PAGE_SIZE = 10;
const MAX_SECTION_ITEMS = 50;

export const MyCasesScreen: React.FC = () => {
  const doctorUid = TrialService.getDoctorUid();
  const [section, setSection] = useState<CasesSectionTab>('sim');
  const [analyses, setAnalyses] = useState<SavedCaseAnalysis[]>(() =>
    FirestoreCaseAnalysisService.getLocalAnalyses(doctorUid)
  );
  const [exams, setExams] = useState<MedicalExamRecord[]>(() =>
    FirestoreExamService.getLocalExams()
  );
  const [simulations, setSimulations] = useState<SavedSimulationRecord[]>(() =>
    FirestoreSimulationService.getLocalSimulations(doctorUid)
  );
  const [profile, setProfile] = useState<GamificationProfile>(() =>
    GamificationService.getProfile(doctorUid)
  );

  const [visibleSim, setVisibleSim] = useState(PAGE_SIZE);
  const [visibleCase, setVisibleCase] = useState(PAGE_SIZE);
  const [visibleExam, setVisibleExam] = useState(PAGE_SIZE);
  const [expandedId, setExpandedId] = useState<string | null>(null);
  const [backupNotice, setBackupNotice] = useState('');

  useEffect(() => {
    let active = true;
    void restoreAllUserCases(doctorUid).then((restored) => {
      if (!active) return;
      const boundedAnalyses = restored.analyses.slice(0, MAX_SECTION_ITEMS);
      const boundedExams = restored.exams.slice(0, MAX_SECTION_ITEMS);
      const boundedSims = restored.simulations.slice(0, MAX_SECTION_ITEMS);

      setAnalyses(boundedAnalyses);
      setExams(boundedExams);
      setSimulations(boundedSims);

      const simPointsSum = boundedSims.reduce(
        (sum, s) => sum + (Number(s.pointsEarned) || 50),
        0
      );
      const updated = GamificationService.reconcileFromCounts(
        {
          analysesCount: boundedAnalyses.length,
          examsCount: boundedExams.length,
          simulationsCount: boundedSims.length,
          simPointsSum,
        },
        doctorUid
      );
      setProfile(updated);
    });
    return () => {
      active = false;
    };
  }, [doctorUid]);

  const handleDownloadBackup = () => {
    const payload = {
      exportedAt: new Date().toISOString(),
      doctorName: TrialService.getDoctorName(),
      doctorPhone: TrialService.getDoctorPhone(),
      level: profile.levelTitle,
      points: profile.points,
      simulations: simulations.slice(0, MAX_SECTION_ITEMS),
      caseAnalyses: analyses.slice(0, MAX_SECTION_ITEMS),
      exams: exams.slice(0, MAX_SECTION_ITEMS),
    };
    const blob = new Blob([JSON.stringify(payload, null, 2)], {
      type: 'application/json;charset=utf-8',
    });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `mediref-cases-backup-${new Date().toISOString().split('T')[0]}.json`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
    setBackupNotice('تم تحميل النسخة الاحتياطية بنجاح.');
    window.setTimeout(() => setBackupNotice(''), 3500);
  };

  const renderSimList = () => {
    const capped = simulations.slice(0, MAX_SECTION_ITEMS);
    const shown = capped.slice(0, visibleSim);

    if (capped.length === 0) {
      return (
        <div className="bg-white border border-slate-200 rounded-2xl p-10 text-center text-sm text-slate-500">
          لا توجد جلسات محاكاة محفوظة حتى الآن. ابدأ من تبويب &quot;مختبر الحالة السريرية&quot;.
        </div>
      );
    }

    return (
      <div className="space-y-3">
        {shown.map((sim) => {
          const isOpen = expandedId === sim.id;
          return (
            <div
              key={sim.id}
              className="bg-white border border-slate-200/80 rounded-2xl shadow-sm overflow-hidden"
            >
              <button
                type="button"
                onClick={() => setExpandedId(isOpen ? null : sim.id)}
                className="w-full p-4 text-right flex items-center justify-between gap-3 hover:bg-slate-50 transition-colors"
              >
                <div className="space-y-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-sm font-bold text-slate-900">
                      {sim.caseTitle}
                    </span>
                    <span className="text-[11px] font-bold px-2 py-0.5 rounded-lg bg-teal-50 text-[#00695C] border border-teal-200">
                      {sim.specialty} · {sim.format}
                    </span>
                  </div>
                  <p className="text-xs text-slate-500 font-mono">
                    {sim.simDate} · {sim.level} · {sim.mode} · تم الحفظ
                  </p>
                </div>

                <div className="flex items-center gap-3 shrink-0">
                  <span className="px-3 py-1 rounded-xl bg-teal-50 border border-teal-200 text-xs font-bold font-mono tabular-nums text-[#00695C]">
                    {sim.score}/100
                  </span>
                  {isOpen ? (
                    <ChevronUp className="w-4 h-4 text-slate-500" />
                  ) : (
                    <ChevronDown className="w-4 h-4 text-slate-500" />
                  )}
                </div>
              </button>

              {isOpen && (
                <div className="px-4 pb-4 pt-3 border-t border-slate-100 space-y-3 bg-slate-50/50 text-sm">
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                    <div className="bg-white border border-slate-200 rounded-xl p-3">
                      <p className="text-xs font-bold text-[#00695C]">تشخيصك:</p>
                      <p className="text-slate-800 mt-1">{sim.studentDiagnosis || '—'}</p>
                    </div>
                    <div className="bg-white border border-slate-200 rounded-xl p-3">
                      <p className="text-xs font-bold text-[#00695C]">التشخيص المرجعي:</p>
                      <p className="text-slate-900 font-semibold mt-1">
                        {sim.correctDiagnosis}
                      </p>
                    </div>
                  </div>

                  {sim.recommendedManagement && (
                    <div className="bg-white border border-slate-200 rounded-xl p-3">
                      <p className="text-xs font-bold text-slate-700 mb-1">
                        البروتوكول المعتمد:
                      </p>
                      <p className="text-xs md:text-sm text-slate-800 whitespace-pre-line leading-relaxed">
                        {sim.recommendedManagement}
                      </p>
                    </div>
                  )}

                  {sim.redFlags.length > 0 && (
                    <div className="bg-red-50 border border-red-200 rounded-xl p-3 space-y-1">
                      <p className="text-xs font-bold text-red-900">
                        نقاط الانتباه و Red Flags:
                      </p>
                      <ul className="list-disc list-inside text-xs text-red-900 space-y-0.5">
                        {sim.redFlags.map((r, i) => (
                          <li key={i}>{r}</li>
                        ))}
                      </ul>
                    </div>
                  )}

                  {sim.references.length > 0 && (
                    <div className="bg-white border border-slate-200 rounded-xl p-3 space-y-1">
                      <p className="text-xs font-bold text-slate-700">المراجع العلمية:</p>
                      {sim.references.map((ref, i) => (
                        <p key={i} className="text-xs text-slate-700">
                          • {ref.point} —{' '}
                          <span className="font-bold text-[#00695C]">{ref.source}</span>
                        </p>
                      ))}
                    </div>
                  )}
                </div>
              )}
            </div>
          );
        })}

        {visibleSim < capped.length && (
          <button
            type="button"
            onClick={() => setVisibleSim((v) => Math.min(capped.length, v + PAGE_SIZE))}
            className="w-full py-3 text-xs font-bold text-[#00695C] bg-teal-50 hover:bg-teal-100 border border-teal-200 rounded-2xl transition-colors"
          >
            عرض 10 حالات إضافية ({shown.length} من أصل {capped.length})
          </button>
        )}
      </div>
    );
  };

  const renderCaseList = () => {
    const capped = analyses.slice(0, MAX_SECTION_ITEMS);
    const shown = capped.slice(0, visibleCase);

    if (capped.length === 0) {
      return (
        <div className="bg-white border border-slate-200 rounded-2xl p-10 text-center text-sm text-slate-500">
          لا توجد تحليلات حالات محفوظة حتى الآن.
        </div>
      );
    }

    return (
      <div className="space-y-3">
        {shown.map((item) => {
          const isOpen = expandedId === item.id;
          return (
            <div
              key={item.id}
              className="bg-white border border-slate-200/80 rounded-2xl shadow-sm overflow-hidden"
            >
              <button
                type="button"
                onClick={() => setExpandedId(isOpen ? null : item.id)}
                className="w-full p-4 text-right flex items-center justify-between gap-3 hover:bg-slate-50 transition-colors"
              >
                <div className="space-y-1 min-w-0">
                  <p className="text-sm font-bold text-slate-900 truncate">
                    {item.symptoms || item.labs || 'تحليل حالة سريرية'}
                  </p>
                  <p className="text-xs text-slate-500 font-mono">
                    {item.createdDate} · {item.age ? `${item.age} سنة · ` : ''}
                    {item.sex} · تم الحفظ
                  </p>
                </div>

                <div className="flex items-center gap-2 shrink-0">
                  {item.criticalFlag && (
                    <span className="px-2 py-0.5 text-xs font-bold text-red-700 bg-red-50 border border-red-200 rounded-lg">
                      تنبيه حرج
                    </span>
                  )}
                  {isOpen ? (
                    <ChevronUp className="w-4 h-4 text-slate-500" />
                  ) : (
                    <ChevronDown className="w-4 h-4 text-slate-500" />
                  )}
                </div>
              </button>

              {isOpen && (
                <div className="px-4 pb-4 pt-3 border-t border-slate-100 bg-slate-50/50 space-y-3">
                  {item.criticalAlert && (
                    <div className="bg-red-600 text-white rounded-xl p-3 flex items-start gap-2 text-xs font-bold">
                      <ShieldAlert className="w-4 h-4 shrink-0 mt-0.5" />
                      <span>{item.criticalAlert}</span>
                    </div>
                  )}
                  <div className="bg-white border border-slate-200 rounded-xl p-4 text-sm text-slate-800 whitespace-pre-wrap leading-7">
                    {item.resultText}
                  </div>
                </div>
              )}
            </div>
          );
        })}

        {visibleCase < capped.length && (
          <button
            type="button"
            onClick={() => setVisibleCase((v) => Math.min(capped.length, v + PAGE_SIZE))}
            className="w-full py-3 text-xs font-bold text-[#00695C] bg-teal-50 hover:bg-teal-100 border border-teal-200 rounded-2xl transition-colors"
          >
            عرض 10 حالات إضافية ({shown.length} من أصل {capped.length})
          </button>
        )}
      </div>
    );
  };

  const renderExamList = () => {
    const capped = exams.slice(0, MAX_SECTION_ITEMS);
    const shown = capped.slice(0, visibleExam);

    if (capped.length === 0) {
      return (
        <div className="bg-white border border-slate-200 rounded-2xl p-10 text-center text-sm text-slate-500">
          لا توجد فحوصات مقروءة محفوظة حتى الآن.
        </div>
      );
    }

    return (
      <div className="space-y-3">
        {shown.map((ex) => {
          const isOpen = expandedId === ex.id;
          return (
            <div
              key={ex.id}
              className="bg-white border border-slate-200/80 rounded-2xl shadow-sm overflow-hidden"
            >
              <button
                type="button"
                onClick={() => setExpandedId(isOpen ? null : ex.id)}
                className="w-full p-4 text-right flex items-center justify-between gap-3 hover:bg-slate-50 transition-colors"
              >
                <div className="space-y-1">
                  <p className="text-sm font-bold text-slate-900">
                    {ex.examType} {ex.patientLabel ? `· ${ex.patientLabel}` : ''}
                  </p>
                  <p className="text-xs text-slate-500 font-mono">
                    {ex.examDate} · {ex.filesCount} ملف · تم الحفظ
                  </p>
                </div>

                <div className="flex items-center gap-2 shrink-0">
                  {ex.criticalFlag && (
                    <span className="px-2 py-0.5 text-xs font-bold text-red-700 bg-red-50 border border-red-200 rounded-lg">
                      قيمة حرجة
                    </span>
                  )}
                  {isOpen ? (
                    <ChevronUp className="w-4 h-4 text-slate-500" />
                  ) : (
                    <ChevronDown className="w-4 h-4 text-slate-500" />
                  )}
                </div>
              </button>

              {isOpen && (
                <div className="px-4 pb-4 pt-3 border-t border-slate-100 bg-slate-50/50 space-y-3">
                  {ex.criticalAlert && (
                    <div className="bg-red-600 text-white rounded-xl p-3 flex items-start gap-2 text-xs font-bold">
                      <ShieldAlert className="w-4 h-4 shrink-0 mt-0.5" />
                      <span>{ex.criticalAlert}</span>
                    </div>
                  )}
                  {ex.items.length > 0 && (
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
                      {ex.items.map((it, idx) => (
                        <div
                          key={idx}
                          className="bg-white border border-slate-200 rounded-xl p-3 text-xs space-y-1"
                        >
                          <div className="flex items-center justify-between gap-2">
                            <span className="font-bold text-slate-900">
                              {it.nameAr}
                            </span>
                            <span className="font-bold text-[#00695C]">
                              {it.status}
                            </span>
                          </div>
                          <p className="font-mono text-slate-700" dir="ltr">
                            {it.resultValue} ({it.normalRange})
                          </p>
                          <p className="text-slate-600">{it.explanation}</p>
                        </div>
                      ))}
                    </div>
                  )}
                  <div className="bg-white border border-slate-200 rounded-xl p-4 text-sm text-slate-800 whitespace-pre-wrap leading-7">
                    {ex.summaryText}
                  </div>
                </div>
              )}
            </div>
          );
        })}

        {visibleExam < capped.length && (
          <button
            type="button"
            onClick={() => setVisibleExam((v) => Math.min(capped.length, v + PAGE_SIZE))}
            className="w-full py-3 text-xs font-bold text-[#00695C] bg-teal-50 hover:bg-teal-100 border border-teal-200 rounded-2xl transition-colors"
          >
            عرض 10 حالات إضافية ({shown.length} من أصل {capped.length})
          </button>
        )}
      </div>
    );
  };

  return (
    <div className="space-y-6">
      {/* Header + Backup Button */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <div className="w-11 h-11 rounded-2xl bg-teal-50 text-[#00695C] flex items-center justify-center shrink-0">
            <FolderHeart className="w-6 h-6" />
          </div>
          <div>
            <h2 className="text-xl font-bold text-slate-900">حالاتي</h2>
            <p className="text-xs text-slate-500 mt-0.5">
              تُحفظ آخر 50 حالة لكل قسم وتُستعاد تلقائياً عند تسجيل الدخول من أي جهاز
            </p>
          </div>
        </div>

        <button
          type="button"
          onClick={handleDownloadBackup}
          className="px-4 py-2.5 text-xs font-bold text-white bg-[#00695C] hover:bg-[#00897B] rounded-xl inline-flex items-center gap-2 transition-colors shadow-xs"
        >
          <Download className="w-4 h-4" />
          <span>تحميل نسخة احتياطية</span>
        </button>
      </div>

      {backupNotice && (
        <div className="bg-teal-50 border border-teal-200 rounded-xl px-4 py-2.5 text-xs font-bold text-[#00695C]">
          {backupNotice}
        </div>
      )}

      {/* Gamification Summary */}
      <div className="bg-white border border-slate-200/80 rounded-2xl shadow-sm p-4 grid grid-cols-2 sm:grid-cols-4 gap-4">
        <div className="flex items-center gap-2.5">
          <Trophy className="w-5 h-5 text-[#00695C] shrink-0" />
          <div>
            <p className="text-[11px] text-slate-500">المستوى</p>
            <p className="text-xs sm:text-sm font-bold text-slate-900">
              {profile.levelTitle}
            </p>
          </div>
        </div>
        <div>
          <p className="text-[11px] text-slate-500">إجمالي النقاط</p>
          <p className="text-sm font-bold font-mono tabular-nums text-[#00695C]">
            {profile.points} نقطة
          </p>
        </div>
        <div>
          <p className="text-[11px] text-slate-500">جلسات المحاكاة</p>
          <p className="text-sm font-bold font-mono tabular-nums text-slate-900">
            {simulations.length} / {MAX_SECTION_ITEMS}
          </p>
        </div>
        <div>
          <p className="text-[11px] text-slate-500">التحاليل والحالات</p>
          <p className="text-sm font-bold font-mono tabular-nums text-slate-900">
            {analyses.length + exams.length}
          </p>
        </div>
      </div>

      {/* 3 Section Switcher Tabs */}
      <div className="grid grid-cols-3 gap-2 bg-slate-100 p-1.5 rounded-2xl">
        <button
          type="button"
          onClick={() => {
            setSection('sim');
            setExpandedId(null);
          }}
          className={`py-2.5 px-3 rounded-xl text-xs font-bold flex items-center justify-center gap-1.5 transition-all ${
            section === 'sim'
              ? 'bg-white text-[#00695C] shadow-xs'
              : 'text-slate-600 hover:text-slate-900'
          }`}
        >
          <Stethoscope className="w-4 h-4 shrink-0" />
          <span>محاكاة ({Math.min(MAX_SECTION_ITEMS, simulations.length)})</span>
        </button>

        <button
          type="button"
          onClick={() => {
            setSection('case');
            setExpandedId(null);
          }}
          className={`py-2.5 px-3 rounded-xl text-xs font-bold flex items-center justify-center gap-1.5 transition-all ${
            section === 'case'
              ? 'bg-white text-[#00695C] shadow-xs'
              : 'text-slate-600 hover:text-slate-900'
          }`}
        >
          <BrainCircuit className="w-4 h-4 shrink-0" />
          <span>تحليل حالة ({Math.min(MAX_SECTION_ITEMS, analyses.length)})</span>
        </button>

        <button
          type="button"
          onClick={() => {
            setSection('exam');
            setExpandedId(null);
          }}
          className={`py-2.5 px-3 rounded-xl text-xs font-bold flex items-center justify-center gap-1.5 transition-all ${
            section === 'exam'
              ? 'bg-white text-[#00695C] shadow-xs'
              : 'text-slate-600 hover:text-slate-900'
          }`}
        >
          <FileScan className="w-4 h-4 shrink-0" />
          <span>فحوصات ({Math.min(MAX_SECTION_ITEMS, exams.length)})</span>
        </button>
      </div>

      {section === 'sim' && renderSimList()}
      {section === 'case' && renderCaseList()}
      {section === 'exam' && renderExamList()}
    </div>
  );
};
