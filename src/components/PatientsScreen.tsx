import React, { useMemo, useState } from 'react';
import {
  Search,
  UserPlus,
  ArrowRight,
  BrainCircuit,
  Trash2,
  AlertTriangle,
  Loader2,
  X,
} from 'lucide-react';
import { MedicalAIService, PatientService } from '../services/storage';
import type { Patient } from '../types/medical';

const PATIENT_FILTERS = [
  'الكل',
  'سكري',
  'ضغط',
  'قلب',
  'كلى',
  'ربو',
  'عظام',
  'أسنان',
] as const;

interface PatientsScreenProps {
  offlineLocked: boolean;
}

export const PatientsScreen: React.FC<PatientsScreenProps> = ({
  offlineLocked,
}) => {
  const [patients, setPatients] = useState<Patient[]>(() =>
    PatientService.getAll()
  );
  const [search, setSearch] = useState('');
  const [filter, setFilter] = useState<string>('الكل');
  const [selectedPatientId, setSelectedPatientId] = useState<string | null>(null);
  const [showAddForm, setShowAddForm] = useState(false);

  // Add patient form state
  const [newName, setNewName] = useState('');
  const [newPhone, setNewPhone] = useState('');
  const [newAge, setNewAge] = useState('');
  const [newSex, setNewSex] = useState('ذكر');
  const [newBlood, setNewBlood] = useState('');
  const [newChronic, setNewChronic] = useState('');
  const [newAllergy, setNewAllergy] = useState('');
  const [newNotes, setNewNotes] = useState('');

  // Visit form state
  const [symptoms, setSymptoms] = useState('');
  const [bp, setBp] = useState('');
  const [pulse, setPulse] = useState('');
  const [labs, setLabs] = useState('');
  const [imaging, setImaging] = useState('');
  const [diagnosis, setDiagnosis] = useState('');
  const [plan, setPlan] = useState('');
  const [visitSavedMsg, setVisitSavedMsg] = useState('');

  // AI dialog state
  const [aiResult, setAiResult] = useState<string>('');
  const [aiError, setAiError] = useState<string>('');
  const [aiLoading, setAiLoading] = useState<boolean>(false);
  const [showAiModal, setShowAiModal] = useState<boolean>(false);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);

  const filteredPatients = useMemo(() => {
    return patients.filter((p) => {
      const matchesSearch =
        !search.trim() ||
        p.name.includes(search.trim()) ||
        p.phone.includes(search.trim());
      const matchesFilter =
        filter === 'الكل' || p.chronicDiseases.includes(filter);
      return matchesSearch && matchesFilter;
    });
  }, [patients, search, filter]);

  const selectedPatient = useMemo(
    () => patients.find((p) => p.id === selectedPatientId) || null,
    [patients, selectedPatientId]
  );

  const handleAddPatient = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newName.trim()) return;
    const created = PatientService.addPatient({
      name: newName.trim(),
      phone: newPhone.trim(),
      age: Number(newAge) || 0,
      sex: newSex,
      bloodType: newBlood.trim(),
      chronicDiseases: newChronic.trim(),
      allergies: newAllergy.trim(),
      notes: newNotes.trim(),
    });
    setPatients(PatientService.getAll());
    setNewName('');
    setNewPhone('');
    setNewAge('');
    setNewSex('ذكر');
    setNewBlood('');
    setNewChronic('');
    setNewAllergy('');
    setNewNotes('');
    setShowAddForm(false);
    setSelectedPatientId(created.id);
  };

  const handleSaveVisit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedPatient) return;
    const updated = PatientService.addVisit(selectedPatient.id, {
      date: new Date().toISOString().split('T')[0],
      symptoms,
      bp,
      pulse,
      labs,
      imaging,
      diagnosis,
      plan,
    });
    setPatients(updated);
    setSymptoms('');
    setBp('');
    setPulse('');
    setLabs('');
    setImaging('');
    setDiagnosis('');
    setPlan('');
    setVisitSavedMsg('تم حفظ الزيارة - أوفلاين');
    setTimeout(() => setVisitSavedMsg(''), 3000);
  };

  const handleAnalyzeVisitAI = async () => {
    if (!selectedPatient) return;
    setShowAiModal(true);
    setAiLoading(true);
    setAiError('');
    setAiResult('');
    const res = await MedicalAIService.analyzeCase({
      age: String(selectedPatient.age),
      sex: selectedPatient.sex,
      symptoms,
      labs,
      bp,
    });
    setAiLoading(false);
    if (res.error) setAiError(res.error);
    if (res.text) setAiResult(res.text);
  };

  const handleDeletePatient = (id: string) => {
    const updated = PatientService.deletePatient(id);
    setPatients(updated);
    setConfirmDeleteId(null);
    if (selectedPatientId === id) {
      setSelectedPatientId(null);
    }
  };

  if (showAddForm) {
    return (
      <div className="max-w-2xl mx-auto bg-white border border-slate-200/80 rounded-2xl shadow-sm p-6 space-y-5">
        <div className="flex items-center justify-between">
          <h2 className="text-lg font-bold text-slate-900">إضافة مريض جديد</h2>
          <button
            type="button"
            onClick={() => setShowAddForm(false)}
            className="text-sm text-slate-600 hover:text-slate-900"
          >
            إلغاء
          </button>
        </div>

        <form onSubmit={handleAddPatient} className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                اسم المريض *
              </label>
              <input
                type="text"
                required
                value={newName}
                onChange={(e) => setNewName(e.target.value)}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-600"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                رقم الهاتف
              </label>
              <input
                type="tel"
                dir="ltr"
                value={newPhone}
                onChange={(e) => setNewPhone(e.target.value)}
                className="w-full px-3 py-2 text-sm text-right font-mono border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-600"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                العمر
              </label>
              <input
                type="number"
                min={0}
                max={120}
                value={newAge}
                onChange={(e) => setNewAge(e.target.value)}
                className="w-full px-3 py-2 text-sm tabular-nums border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-600"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                الجنس
              </label>
              <select
                value={newSex}
                onChange={(e) => setNewSex(e.target.value)}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-600"
              >
                <option value="ذكر">ذكر</option>
                <option value="أنثى">أنثى</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                فصيلة الدم - مثال: O+
              </label>
              <input
                type="text"
                value={newBlood}
                onChange={(e) => setNewBlood(e.target.value)}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-600"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                أمراض مزمنة - مثال: سكري، ضغط، قلب
              </label>
              <input
                type="text"
                value={newChronic}
                onChange={(e) => setNewChronic(e.target.value)}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-600"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-semibold text-red-800 mb-1">
              حساسية - مثال: بنسلين - مهم جدا قبل أي دواء
            </label>
            <input
              type="text"
              value={newAllergy}
              onChange={(e) => setNewAllergy(e.target.value)}
              className="w-full px-3 py-2 text-sm border border-red-200 bg-red-50/30 rounded-lg focus:outline-none focus:ring-2 focus:ring-red-500"
            />
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">
              ملاحظات
            </label>
            <textarea
              rows={2}
              value={newNotes}
              onChange={(e) => setNewNotes(e.target.value)}
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-600"
            />
          </div>

          <button
            type="submit"
            className="w-full py-3 px-5 text-sm font-bold text-white bg-gradient-to-l from-[#00695C] to-[#00897B] rounded-2xl shadow-sm hover:opacity-95 transition-opacity"
          >
            حفظ المريض
          </button>

          <p className="text-xs text-slate-500 text-center">
            البيانات محفوظة في جهازك فقط، ولا ترسل للإنترنت. تعمل أوفلاين 100%.
          </p>
        </form>
      </div>
    );
  }

  if (selectedPatient) {
    return (
      <div className="space-y-6">
        <div className="flex items-center justify-between gap-4">
          <button
            type="button"
            onClick={() => setSelectedPatientId(null)}
            className="inline-flex items-center gap-1.5 text-sm font-semibold text-slate-700 hover:text-slate-900"
          >
            <ArrowRight className="w-4 h-4" />
            <span>العودة لقائمة المرضى</span>
          </button>

          {confirmDeleteId === selectedPatient.id ? (
            <div className="flex items-center gap-2">
              <span className="text-xs text-red-700 font-semibold">تأكيد حذف الملف؟</span>
              <button
                type="button"
                onClick={() => handleDeletePatient(selectedPatient.id)}
                className="px-3 py-1 text-xs font-bold text-white bg-red-600 rounded-md"
              >
                نعم، احذف
              </button>
              <button
                type="button"
                onClick={() => setConfirmDeleteId(null)}
                className="px-3 py-1 text-xs font-medium text-slate-700 bg-slate-100 rounded-md"
              >
                إلغاء
              </button>
            </div>
          ) : (
            <button
              type="button"
              onClick={() => setConfirmDeleteId(selectedPatient.id)}
              className="inline-flex items-center gap-1.5 text-xs font-medium text-red-700 hover:text-red-800"
            >
              <Trash2 className="w-3.5 h-3.5" />
              <span>حذف الملف</span>
            </button>
          )}
        </div>

        <div className="bg-teal-50/70 border border-teal-200 rounded-xl p-5 space-y-2">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-xl font-bold text-slate-900">
              {selectedPatient.name}
            </h2>
            <span className="text-xs font-mono tabular-nums text-teal-900">
              عدد الزيارات: {selectedPatient.visits.length}
            </span>
          </div>
          <p className="text-sm text-slate-700">
            العمر: <span className="font-mono tabular-nums">{selectedPatient.age}</span> · الجنس: {selectedPatient.sex}
            {selectedPatient.bloodType && ` · فصيلة الدم: ${selectedPatient.bloodType}`}
            {selectedPatient.phone && ` · هاتف: ${selectedPatient.phone}`}
          </p>
          {selectedPatient.chronicDiseases && (
            <p className="text-sm text-slate-800">
              أمراض مزمنة: {selectedPatient.chronicDiseases}
            </p>
          )}
          {(selectedPatient.allergies || selectedPatient.notes) && (
            <p className="text-sm text-red-800 font-semibold flex items-center gap-1.5">
              <AlertTriangle className="w-4 h-4 shrink-0" />
              <span>
                حساسية: {selectedPatient.allergies || 'لا توجد'}
                {selectedPatient.notes ? ` · ملاحظات: ${selectedPatient.notes}` : ''}
              </span>
            </p>
          )}
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          <form
            onSubmit={handleSaveVisit}
            className="lg:col-span-6 bg-white border border-slate-200 rounded-xl p-5 space-y-3.5"
          >
            <h3 className="text-base font-bold text-slate-900">
              زيارة جديدة - مرجعي فقط - القرار للطبيب
            </h3>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                الأعراض
              </label>
              <input
                type="text"
                value={symptoms}
                onChange={(e) => setSymptoms(e.target.value)}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-600"
              />
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  الضغط
                </label>
                <input
                  type="text"
                  dir="ltr"
                  value={bp}
                  onChange={(e) => setBp(e.target.value)}
                  placeholder="120/80"
                  className="w-full px-3 py-2 text-sm text-right font-mono tabular-nums border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-600"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  النبض
                </label>
                <input
                  type="text"
                  dir="ltr"
                  value={pulse}
                  onChange={(e) => setPulse(e.target.value)}
                  placeholder="78"
                  className="w-full px-3 py-2 text-sm text-right font-mono tabular-nums border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-600"
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                التحاليل
              </label>
              <textarea
                rows={2}
                value={labs}
                onChange={(e) => setLabs(e.target.value)}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-600"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                الأشعة / الرنين / أسنان / عظام
              </label>
              <input
                type="text"
                value={imaging}
                onChange={(e) => setImaging(e.target.value)}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-600"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                التشخيص المبدئي - احتمال، وليس تشخيصا نهائيا
              </label>
              <input
                type="text"
                value={diagnosis}
                onChange={(e) => setDiagnosis(e.target.value)}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-600"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                الخطة / المتابعة
              </label>
              <textarea
                rows={2}
                value={plan}
                onChange={(e) => setPlan(e.target.value)}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-600"
              />
            </div>

            {visitSavedMsg && (
              <p className="text-xs font-semibold text-emerald-700">
                ✅ {visitSavedMsg}
              </p>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
              <button
                type="submit"
                className="py-2.5 px-4 text-sm font-bold text-white bg-teal-600 rounded-lg hover:bg-teal-700 transition-colors"
              >
                حفظ الزيارة - أوفلاين
              </button>
              <button
                type="button"
                disabled={offlineLocked}
                onClick={handleAnalyzeVisitAI}
                className="py-2.5 px-4 text-sm font-semibold text-slate-800 bg-slate-100 hover:bg-slate-200 disabled:opacity-50 disabled:cursor-not-allowed rounded-lg flex items-center justify-center gap-1.5 transition-colors"
              >
                <BrainCircuit className="w-4 h-4 text-teal-700" />
                <span>تحليل بالذكاء</span>
              </button>
            </div>
          </form>

          <div className="lg:col-span-6 space-y-3">
            <h3 className="text-base font-bold text-slate-900">
              سجل الزيارات السابقة
            </h3>
            {selectedPatient.visits.length === 0 ? (
              <div className="bg-white border border-slate-200 rounded-xl p-8 text-center text-sm text-slate-500">
                لا توجد زيارات مسجلة لهذا المريض بعد.
              </div>
            ) : (
              <div className="space-y-3">
                {[...selectedPatient.visits].reverse().map((visit, idx) => (
                  <div
                    key={`${visit.date}-${idx}`}
                    className="bg-white border border-slate-200 rounded-xl p-4 space-y-1.5 text-sm"
                  >
                    <p className="font-bold text-slate-900 font-mono tabular-nums">
                      التاريخ: {visit.date}
                    </p>
                    {visit.symptoms && (
                      <p className="text-slate-700">الأعراض: {visit.symptoms}</p>
                    )}
                    {(visit.bp || visit.pulse) && (
                      <p className="text-slate-700 font-mono tabular-nums">
                        الضغط: {visit.bp || '-'} · النبض: {visit.pulse || '-'}
                      </p>
                    )}
                    {visit.labs && (
                      <p className="text-slate-700">التحاليل: {visit.labs}</p>
                    )}
                    {visit.imaging && (
                      <p className="text-slate-700">الأشعة: {visit.imaging}</p>
                    )}
                    {visit.diagnosis && (
                      <p className="text-slate-900 font-medium">
                        التشخيص المبدئي: {visit.diagnosis}
                      </p>
                    )}
                    {visit.plan && (
                      <p className="text-slate-700">الخطة: {visit.plan}</p>
                    )}
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>

        {showAiModal && (
          <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4">
            <div className="bg-white border border-slate-200 rounded-xl max-w-2xl w-full max-h-[80vh] flex flex-col">
              <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between">
                <h4 className="text-sm font-bold text-slate-900">
                  تحليل الذكاء - مرجعي - أونلاين
                </h4>
                <button
                  type="button"
                  onClick={() => setShowAiModal(false)}
                  className="p-1 text-slate-500 hover:text-slate-900"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>
              <div className="p-5 overflow-y-auto flex-1">
                {aiLoading ? (
                  <div className="flex flex-col items-center justify-center py-10 gap-3 text-slate-500">
                    <Loader2 className="w-6 h-6 animate-spin text-teal-600" />
                    <span className="text-sm">جاري التحليل...</span>
                  </div>
                ) : aiError ? (
                  <p className="text-sm text-red-700">{aiError}</p>
                ) : (
                  <div className="text-sm text-slate-800 whitespace-pre-wrap leading-7">
                    {aiResult}
                  </div>
                )}
              </div>
            </div>
          </div>
        )}
      </div>
    );
  }

  return (
    <div className="space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h2 className="text-xl font-bold text-slate-900">
            ملفات المرضى - أوفلاين
          </h2>
          <p className="text-xs text-slate-500 mt-0.5">
            محفوظة محليا في جهازك فقط 100% · لا ترسل للإنترنت
          </p>
        </div>

        <button
          type="button"
          onClick={() => setShowAddForm(true)}
          className="inline-flex items-center justify-center gap-2 px-4 py-2.5 text-sm font-bold text-white bg-teal-600 rounded-lg hover:bg-teal-700 transition-colors whitespace-nowrap shrink-0"
        >
          <UserPlus className="w-4 h-4" />
          <span>إضافة مريض جديد</span>
        </button>
      </div>

      <div className="bg-white border border-slate-200 rounded-xl p-4 space-y-3">
        <div className="relative">
          <Search className="w-4 h-4 text-slate-400 absolute right-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="ابحث بالاسم أو رقم الهاتف..."
            className="w-full pr-10 pl-4 py-2.5 text-sm bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:bg-white focus:ring-2 focus:ring-teal-600"
          />
        </div>

        <div className="flex items-center gap-1.5 overflow-x-auto pb-1">
          {PATIENT_FILTERS.map((chip) => (
            <button
              key={chip}
              type="button"
              onClick={() => setFilter(chip)}
              className={`px-3 py-1.5 text-xs font-semibold rounded-lg whitespace-nowrap shrink-0 transition-colors ${
                filter === chip
                  ? 'bg-teal-600 text-white'
                  : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
              }`}
            >
              {chip}
            </button>
          ))}
        </div>
      </div>

      {filteredPatients.length === 0 ? (
        <div className="bg-white border border-slate-200 rounded-xl p-10 text-center space-y-3">
          <p className="text-sm text-slate-600">
            {patients.length === 0
              ? 'لا يوجد مرضى مسجلون بعد.'
              : 'لا توجد ملفات مطابقة للبحث.'}
          </p>
          {patients.length === 0 && (
            <button
              type="button"
              onClick={() => setShowAddForm(true)}
              className="px-4 py-2 text-xs font-bold text-teal-700 bg-teal-50 border border-teal-200 rounded-lg hover:bg-teal-100 transition-colors"
            >
              إضافة أول مريض
            </button>
          )}
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {filteredPatients.map((patient) => (
            <button
              key={patient.id}
              type="button"
              onClick={() => setSelectedPatientId(patient.id)}
              className="text-right bg-white border border-slate-200/80 rounded-2xl shadow-sm p-5 hover:border-[#00897B] hover:shadow-md transition-all flex items-center justify-between gap-4"
            >
              <div className="flex items-center gap-3.5 min-w-0">
                <div className="w-11 h-11 rounded-lg bg-teal-50 border border-teal-200 text-teal-800 font-bold flex items-center justify-center shrink-0">
                  {patient.name.slice(0, 1) || '؟'}
                </div>
                <div className="min-w-0 space-y-1">
                  <h3 className="text-sm font-bold text-slate-900 truncate">
                    {patient.name}
                  </h3>
                  <p className="text-xs text-slate-600 truncate">
                    <span className="font-mono tabular-nums">{patient.age}</span> سنة · {patient.sex}
                    {patient.chronicDiseases ? ` · ${patient.chronicDiseases}` : ''}
                  </p>
                  <p className="text-xs text-slate-500 font-mono tabular-nums">
                    آخر زيارة:{' '}
                    {patient.visits.length > 0
                      ? patient.visits[patient.visits.length - 1].date
                      : 'لا توجد'}{' '}
                    · الزيارات: {patient.visits.length}
                  </p>
                </div>
              </div>
              <ArrowRight className="w-4 h-4 text-slate-400 rotate-180 shrink-0" />
            </button>
          ))}
        </div>
      )}
    </div>
  );
};
