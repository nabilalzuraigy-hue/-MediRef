import React, { useEffect, useRef, useState } from 'react';
import {
  BookOpen,
  BrainCircuit,
  Calculator,
  FlaskConical,
  Home,
  LogOut,
  Menu,
  Newspaper,
  Pill,
  Users,
  X,
} from 'lucide-react';
import { SplashScreen } from './components/SplashScreen';
import { AuthScreen } from './components/AuthScreen';
import { ContentGuideScreen } from './components/ContentGuideScreen';
import { SubscriptionScreen } from './components/SubscriptionScreen';
import { DeveloperPanelModal } from './components/DeveloperPanelModal';
import { HomeScreen } from './components/HomeScreen';
import { ClinicalLabScreen } from './components/ClinicalLabScreen';
import { LibraryScreen } from './components/LibraryScreen';
import { DrugsScreen } from './components/DrugsScreen';
import { PatientsScreen } from './components/PatientsScreen';
import { CalculatorScreen } from './components/CalculatorScreen';
import { MedicalNewsScreen } from './components/MedicalNewsScreen';
import { MediRefIcon } from './components/MediRefIcon';
import { PWAInstallBanner } from './components/PWAInstallBanner';
import { checkFirestoreConnection } from './firebase';
import {
  FirestoreUserService,
  restoreAllUserCases,
  syncAllPendingCases,
} from './services/firestoreSync';
import {
  GamificationService,
  GuidelineUpdateService,
  TrialService,
} from './services/storage';
import type { ActiveTab, GuidelineUpdate } from './types/medical';

const NAV_ITEMS: {
  id: ActiveTab;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
  iconColor: string;
}[] = [
  { id: 'home', label: 'الرئيسية', icon: Home, iconColor: 'text-[#00897B]' },
  { id: 'clinical_lab', label: 'مختبر الحالة السريرية', icon: BrainCircuit, iconColor: 'text-teal-600' },
  { id: 'library', label: 'المكتبة', icon: FlaskConical, iconColor: 'text-sky-600' },
  { id: 'drugs', label: 'الأدوية', icon: Pill, iconColor: 'text-orange-600' },
  { id: 'patients', label: 'مرضاي', icon: Users, iconColor: 'text-emerald-600' },
  { id: 'calculators', label: 'حاسبات', icon: Calculator, iconColor: 'text-indigo-600' },
  { id: 'news', label: 'التحديثات الأسبوعية', icon: Newspaper, iconColor: 'text-amber-600' },
];

export function App() {
  const [showSplash, setShowSplash] = useState(true);
  const [isRegistered, setIsRegistered] = useState<boolean>(() =>
    TrialService.isRegistered()
  );
  const [doctorUid, setDoctorUid] = useState<string>(() =>
    TrialService.getDoctorUid()
  );
  const [showGuide, setShowGuide] = useState<boolean>(false);
  const [showSubscription, setShowSubscription] = useState<boolean>(false);
  const [showDeveloperPanel, setShowDeveloperPanel] = useState<boolean>(false);
  const [activeTab, setActiveTab] = useState<ActiveTab>('home');
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  const [doctorName, setDoctorName] = useState(() =>
    TrialService.getDoctorName()
  );
  const [doctorPhone, setDoctorPhone] = useState(() =>
    TrialService.getDoctorPhone()
  );
  const [daysLeft, setDaysLeft] = useState(() => TrialService.daysLeft());
  const [isSubscribed, setIsSubscribed] = useState(() =>
    TrialService.isSubscribed()
  );
  const [paymentRequested, setPaymentRequested] = useState(() =>
    TrialService.isPaymentRequested()
  );
  const [offlineLimited, setOfflineLimited] = useState(() =>
    TrialService.isOfflineLimited()
  );

  const [unreadUpdates, setUnreadUpdates] = useState<number>(() =>
    GuidelineUpdateService.getUnreadCount()
  );
  const [latestUpdates, setLatestUpdates] = useState<GuidelineUpdate[]>(() =>
    GuidelineUpdateService.getSavedUpdates().slice(0, 2)
  );

  const logoTapCountRef = useRef(0);
  const logoTapTimerRef = useRef<number | null>(null);

  const handleSecretLogoTap = () => {
    logoTapCountRef.current += 1;
    if (logoTapTimerRef.current !== null) {
      window.clearTimeout(logoTapTimerRef.current);
    }
    if (logoTapCountRef.current >= 5) {
      logoTapCountRef.current = 0;
      logoTapTimerRef.current = null;
      setShowDeveloperPanel(true);
      return;
    }
    logoTapTimerRef.current = window.setTimeout(() => {
      logoTapCountRef.current = 0;
      logoTapTimerRef.current = null;
    }, 2500);
  };

  const syncAccountState = () => {
    setDoctorUid(TrialService.getDoctorUid());
    setDoctorName(TrialService.getDoctorName());
    setDoctorPhone(TrialService.getDoctorPhone());
    setDaysLeft(TrialService.daysLeft());
    setIsSubscribed(TrialService.isSubscribed());
    setPaymentRequested(TrialService.isPaymentRequested());
    setOfflineLimited(TrialService.isOfflineLimited());
  };

  const syncUpdatesState = () => {
    setUnreadUpdates(GuidelineUpdateService.getUnreadCount());
    setLatestUpdates(GuidelineUpdateService.getSavedUpdates().slice(0, 2));
  };

  useEffect(() => {
    const timer = setTimeout(() => setShowSplash(false), 1100);
    void checkFirestoreConnection();
    return () => clearTimeout(timer);
  }, []);

  useEffect(() => {
    if (!isRegistered) {
      setShowDeveloperPanel(false);
      return;
    }

    const uid = TrialService.getDoctorUid();
    const currentName = TrialService.getDoctorName();
    const currentPhone = TrialService.getDoctorPhone();

    syncAccountState();
    if (!TrialService.hasSeenGuide()) {
      setShowGuide(true);
    }
    setShowSubscription(
      !TrialService.isTrialActive() && !TrialService.isOfflineLimited()
    );

    const syncUser = () => {
      void FirestoreUserService.ensureUserProfile(
        uid,
        currentName,
        currentPhone
      ).then((record) => {
        if (record) {
          TrialService.syncFromFirestoreUser(record);
          syncAccountState();
          setShowSubscription(
            !TrialService.isTrialActive() && !TrialService.isOfflineLimited()
          );
        }
      });
      void restoreAllUserCases(uid).then((restored) => {
        const simPointsSum = restored.simulations.reduce(
          (sum, s) => sum + (Number(s.pointsEarned) || 50),
          0
        );
        GamificationService.reconcileFromCounts(
          {
            analysesCount: restored.analyses.length,
            examsCount: restored.exams.length,
            simulationsCount: restored.simulations.length,
            simPointsSum,
          },
          uid
        );
      });
    };

    syncUser();

    const handleOnline = () => {
      void checkFirestoreConnection().then((res) => {
        if (res.connected) {
          void syncAllPendingCases(uid);
          syncUser();
        }
      });
    };
    window.addEventListener('online', handleOnline);

    const unsubUserDoc = FirestoreUserService.subscribeUserProfile(
      uid,
      (record) => {
        TrialService.syncFromFirestoreUser(record);
        syncAccountState();
        if (TrialService.isSubscribed()) {
          setShowSubscription(false);
        } else if (
          !TrialService.isTrialActive() &&
          !TrialService.isOfflineLimited()
        ) {
          setShowSubscription(true);
        }
      }
    );

    void GuidelineUpdateService.syncFromFirestore().then(() => {
      syncUpdatesState();
    });

    return () => {
      window.removeEventListener('online', handleOnline);
      unsubUserDoc();
    };
  }, [isRegistered]);

  useEffect(() => {
    if (
      isRegistered &&
      !offlineLimited &&
      TrialService.isTrialActive() &&
      GuidelineUpdateService.shouldAutoCheck()
    ) {
      void GuidelineUpdateService.fetchWeeklyUpdates().then(() => {
        syncUpdatesState();
      });
    }
  }, [isRegistered, offlineLimited]);

  const handleSignOut = () => {
    TrialService.signOutLocal();
    setMobileMenuOpen(false);
    setShowDeveloperPanel(false);
    setShowSubscription(false);
    setIsRegistered(false);
  };

  const handleTabChange = (tab: ActiveTab) => {
    setActiveTab(tab);
    setMobileMenuOpen(false);
    if (tab === 'news') {
      GuidelineUpdateService.markAllRead();
      syncUpdatesState();
    }
  };

  if (showSplash) {
    return <SplashScreen />;
  }

  if (!isRegistered) {
    return (
      <AuthScreen
        onSuccess={() => {
          setIsRegistered(true);
          syncAccountState();
          setShowSubscription(false);
          if (!TrialService.hasSeenGuide()) {
            setShowGuide(true);
          }
        }}
      />
    );
  }

  if (showGuide) {
    return (
      <>
        <ContentGuideScreen
          onLogoTap={handleSecretLogoTap}
          onComplete={() => {
            TrialService.markGuideSeen();
            setShowGuide(false);
          }}
        />
        <DeveloperPanelModal
          open={showDeveloperPanel}
          onClose={() => setShowDeveloperPanel(false)}
          onUsersUpdated={syncAccountState}
        />
      </>
    );
  }

  if (showSubscription) {
    return (
      <>
        <SubscriptionScreen
          doctorUid={doctorUid}
          doctorName={doctorName}
          trialExpired={!TrialService.isTrialActive()}
          isSubscribed={isSubscribed}
          paymentRequested={paymentRequested}
          initialPhone={doctorPhone}
          onLogoTap={handleSecretLogoTap}
          onPaymentRequested={() => {
            syncAccountState();
          }}
          onContinueOffline={() => {
            syncAccountState();
            setShowSubscription(false);
          }}
          onBack={
            TrialService.isTrialActive() || offlineLimited
              ? () => setShowSubscription(false)
              : undefined
          }
        />
        <DeveloperPanelModal
          open={showDeveloperPanel}
          onClose={() => setShowDeveloperPanel(false)}
          onUsersUpdated={syncAccountState}
        />
      </>
    );
  }

  const offlineLocked = !TrialService.isTrialActive() && offlineLimited;

  return (
    <div className="min-h-screen bg-white text-slate-900 flex flex-col">
      {/* Header: 48x48 Icon + MediRef AR + مرجع سريري بالعربي on the right */}
      <header className="sticky top-0 z-30 h-20 bg-[#00695C] text-white shadow-sm px-4 md:px-8 flex items-center justify-between gap-4">
        <div className="flex items-center gap-3.5 shrink-0">
          <div onClick={handleSecretLogoTap} className="cursor-pointer select-none">
            <MediRefIcon size={48} />
          </div>
          <div className="text-right">
            <h1 className="text-xl font-bold tracking-tight text-white leading-tight">
              MediRef AR
            </h1>
            <p className="text-xs text-teal-100">مرجع سريري بالعربي</p>
          </div>
        </div>

        <button
          type="button"
          onClick={() => setMobileMenuOpen(true)}
          aria-label="فتح القائمة"
          className="lg:hidden p-2.5 text-white hover:bg-white/15 rounded-xl transition-colors"
        >
          <Menu className="w-6 h-6" />
        </button>
      </header>

      <div className="flex-1 flex bg-slate-50/40">
        {/* Desktop Sidebar */}
        <aside className="hidden lg:flex lg:w-64 lg:flex-col lg:sticky lg:top-20 lg:h-[calc(100vh-5rem)] bg-white border-l border-slate-200/80 z-20 shrink-0">
          <nav className="flex-1 p-3.5 space-y-1.5 overflow-y-auto" aria-label="الأقسام الرئيسية">
            {NAV_ITEMS.map((item) => {
              const Icon = item.icon;
              const isActive = activeTab === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => handleTabChange(item.id)}
                  className={`w-full flex items-center justify-between px-4 py-3 text-sm font-medium rounded-2xl transition-all whitespace-nowrap ${
                    isActive
                      ? 'bg-teal-50 text-[#00695C] font-bold shadow-sm'
                      : 'text-slate-700 hover:bg-slate-50 hover:text-slate-900'
                  }`}
                >
                  <span className="flex items-center gap-3">
                    <Icon
                      className={`w-5 h-5 shrink-0 ${
                        isActive ? 'text-[#00695C]' : item.iconColor
                      }`}
                    />
                    <span>{item.label}</span>
                  </span>
                  {item.id === 'news' && unreadUpdates > 0 && (
                    <span className="text-xs font-bold font-mono tabular-nums text-red-700">
                      {unreadUpdates}
                    </span>
                  )}
                </button>
              );
            })}

            <button
              type="button"
              onClick={() => setShowGuide(true)}
              className="w-full flex items-center gap-3 px-4 py-3 text-sm font-medium text-slate-700 hover:bg-slate-50 hover:text-slate-900 rounded-2xl transition-all whitespace-nowrap"
            >
              <BookOpen className="w-5 h-5 shrink-0 text-[#00695C]" />
              <span>دليل المحتوى</span>
            </button>
          </nav>

          <div className="p-4 border-t border-slate-100 text-xs text-slate-600 space-y-2">
            <div>
              <p className="font-bold text-slate-900 truncate">
                أهلا بك {doctorName}
              </p>
              {doctorPhone && (
                <p className="text-[11px] text-slate-500 font-mono truncate" dir="ltr">
                  {doctorPhone}
                </p>
              )}
              <p className="font-mono tabular-nums text-slate-500 mt-0.5">
                {isSubscribed
                  ? `حساب مفعل · باقي ${daysLeft} يوم`
                  : offlineLocked
                  ? 'الوضع الأوفلاين المجاني'
                  : `تجربة مجانية · باقي ${daysLeft} يوم`}
              </p>
              {!isSubscribed && (
                <button
                  type="button"
                  onClick={() => setShowSubscription(true)}
                  className="mt-1.5 text-[11px] font-bold text-[#00695C] hover:underline"
                >
                  {paymentRequested
                    ? 'طلب التفعيل قيد المراجعة'
                    : 'تفعيل الاشتراك السنوي'}
                </button>
              )}
            </div>
            <div className="flex items-center justify-end gap-2 pt-1.5 border-t border-slate-100">
              <button
                type="button"
                onClick={handleSignOut}
                className="inline-flex items-center gap-1 text-[11px] font-semibold text-slate-600 hover:text-red-700"
              >
                <LogOut className="w-3.5 h-3.5" />
                <span>خروج</span>
              </button>
            </div>
          </div>
        </aside>

        {/* Mobile Drawer */}
        {mobileMenuOpen && (
          <div className="fixed inset-0 z-50 lg:hidden flex">
            <div
              className="fixed inset-0 bg-slate-900/40"
              onClick={() => setMobileMenuOpen(false)}
            />
            <div className="relative w-72 max-w-[80vw] bg-white h-full border-l border-slate-200 flex flex-col z-10">
              <div className="h-20 px-4 bg-[#00695C] text-white flex items-center justify-between">
                <div className="flex items-center gap-3">
                  <div onClick={handleSecretLogoTap} className="cursor-pointer select-none">
                    <MediRefIcon size={40} />
                  </div>
                  <span className="text-lg font-bold">MediRef AR</span>
                </div>
                <button
                  type="button"
                  onClick={() => setMobileMenuOpen(false)}
                  aria-label="إغلاق القائمة"
                  className="p-2 text-white hover:bg-white/15 rounded-xl"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>
              <nav className="flex-1 p-3.5 space-y-1.5 overflow-y-auto">
                {NAV_ITEMS.map((item) => {
                  const Icon = item.icon;
                  const isActive = activeTab === item.id;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => handleTabChange(item.id)}
                      className={`w-full flex items-center justify-between px-4 py-3 text-sm font-medium rounded-2xl whitespace-nowrap ${
                        isActive
                          ? 'bg-teal-50 text-[#00695C] font-bold'
                          : 'text-slate-700 hover:bg-slate-50'
                      }`}
                    >
                      <span className="flex items-center gap-3">
                        <Icon className={`w-5 h-5 shrink-0 ${item.iconColor}`} />
                        <span>{item.label}</span>
                      </span>
                      {item.id === 'news' && unreadUpdates > 0 && (
                        <span className="text-xs font-bold font-mono tabular-nums text-red-700">
                          {unreadUpdates}
                        </span>
                      )}
                    </button>
                  );
                })}
                <button
                  type="button"
                  onClick={() => {
                    setMobileMenuOpen(false);
                    setShowGuide(true);
                  }}
                  className="w-full flex items-center gap-3 px-4 py-3 text-sm font-medium text-slate-700 hover:bg-slate-50 rounded-2xl whitespace-nowrap"
                >
                  <BookOpen className="w-5 h-5 shrink-0 text-[#00695C]" />
                  <span>دليل المحتوى</span>
                </button>
              </nav>
              <div className="p-4 border-t border-slate-100 text-xs text-slate-600 space-y-2">
                <p className="font-bold text-slate-900 truncate">
                  أهلا بك {doctorName}
                </p>
                <div className="flex items-center justify-between gap-2">
                  <span className="font-mono tabular-nums text-slate-500">
                    {isSubscribed
                      ? `حساب مفعل · باقي ${daysLeft} يوم`
                      : offlineLocked
                      ? 'الوضع الأوفلاين المجاني'
                      : `تجربة مجانية · باقي ${daysLeft} يوم`}
                  </span>
                  <button
                    type="button"
                    onClick={handleSignOut}
                    className="inline-flex items-center gap-1 text-xs font-semibold text-red-700"
                  >
                    <LogOut className="w-3.5 h-3.5" />
                    <span>خروج</span>
                  </button>
                </div>
                {!isSubscribed && (
                  <button
                    type="button"
                    onClick={() => {
                      setMobileMenuOpen(false);
                      setShowSubscription(true);
                    }}
                    className="text-[11px] font-bold text-[#00695C] hover:underline"
                  >
                    {paymentRequested
                      ? 'طلب التفعيل قيد المراجعة'
                      : 'تفعيل الاشتراك السنوي'}
                  </button>
                )}
              </div>
            </div>
          </div>
        )}

        {/* Active Workspace */}
        <main className="flex-1 p-4 md:p-6 lg:p-8 max-w-6xl w-full mx-auto">
          <PWAInstallBanner />
          {activeTab === 'home' && (
            <HomeScreen
              unreadUpdates={unreadUpdates}
              latestUpdates={latestUpdates}
              onNavigate={handleTabChange}
            />
          )}
          {activeTab === 'clinical_lab' && (
            <ClinicalLabScreen
              offlineLocked={offlineLocked}
              onOpenSubscription={() => setShowSubscription(true)}
            />
          )}
          {activeTab === 'library' && <LibraryScreen />}
          {activeTab === 'drugs' && <DrugsScreen />}
          {activeTab === 'patients' && (
            <PatientsScreen offlineLocked={offlineLocked} />
          )}
          {activeTab === 'calculators' && <CalculatorScreen />}
          {activeTab === 'news' && (
            <MedicalNewsScreen
              offlineLocked={offlineLocked}
              onOpenSubscription={() => setShowSubscription(true)}
              onUnreadChange={syncUpdatesState}
            />
          )}
        </main>
      </div>

      <DeveloperPanelModal
        open={showDeveloperPanel}
        onClose={() => setShowDeveloperPanel(false)}
        onUsersUpdated={syncAccountState}
      />
    </div>
  );
}

export default App;
