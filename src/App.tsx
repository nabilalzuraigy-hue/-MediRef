import React, { useEffect, useState } from 'react';
import {
  BookOpen,
  BrainCircuit,
  Calculator,
  FileScan,
  FlaskConical,
  Home,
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
import { HomeScreen } from './components/HomeScreen';
import { AnalyzeScreen } from './components/AnalyzeScreen';
import { LibraryScreen } from './components/LibraryScreen';
import { DrugsScreen } from './components/DrugsScreen';
import { ImageUploadScreen } from './components/ImageUploadScreen';
import { PatientsScreen } from './components/PatientsScreen';
import { CalculatorScreen } from './components/CalculatorScreen';
import { MedicalNewsScreen } from './components/MedicalNewsScreen';
import { MediRefIcon } from './components/MediRefIcon';
import { onAuthStateChanged, type User } from 'firebase/auth';
import { auth, isFirebaseConfigured, signInWithGoogle, signOutFirebase } from './firebase';
import { GuidelineUpdateService, TrialService } from './services/storage';
import type { ActiveTab, GuidelineUpdate } from './types/medical';

const NAV_ITEMS: {
  id: ActiveTab;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
  iconColor: string;
}[] = [
  { id: 'home', label: 'الرئيسية', icon: Home, iconColor: 'text-[#00897B]' },
  { id: 'analyze', label: 'تحليل حالة', icon: BrainCircuit, iconColor: 'text-teal-600' },
  { id: 'library', label: 'المكتبة', icon: FlaskConical, iconColor: 'text-sky-600' },
  { id: 'drugs', label: 'الأدوية', icon: Pill, iconColor: 'text-orange-600' },
  { id: 'imaging', label: 'الأشعة والفحوصات', icon: FileScan, iconColor: 'text-purple-600' },
  { id: 'patients', label: 'مرضاي', icon: Users, iconColor: 'text-emerald-600' },
  { id: 'calculators', label: 'حاسبات', icon: Calculator, iconColor: 'text-indigo-600' },
  { id: 'news', label: 'التحديثات الأسبوعية', icon: Newspaper, iconColor: 'text-amber-600' },
];

export function App() {
  const [showSplash, setShowSplash] = useState(true);
  const [registered, setRegistered] = useState<boolean>(() =>
    TrialService.isRegistered()
  );
  const [showGuide, setShowGuide] = useState<boolean>(false);
  const [showSubscription, setShowSubscription] = useState<boolean>(
    () =>
      TrialService.isRegistered() &&
      !TrialService.isTrialActive() &&
      !TrialService.isOfflineLimited()
  );
  const [activeTab, setActiveTab] = useState<ActiveTab>('home');
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  const [doctorName, setDoctorName] = useState(() =>
    TrialService.getDoctorName()
  );
  const [daysLeft, setDaysLeft] = useState(() => TrialService.daysLeft());
  const [isSubscribed, setIsSubscribed] = useState(() =>
    TrialService.isSubscribed()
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
  const [firebaseUser, setFirebaseUser] = useState<User | null>(
    () => auth?.currentUser ?? null
  );

  useEffect(() => {
    const timer = setTimeout(() => setShowSplash(false), 1100);
    return () => clearTimeout(timer);
  }, []);

  useEffect(() => {
    if (!auth) return;
    const unsub = onAuthStateChanged(auth, (user) => {
      setFirebaseUser(user);
      if (user) {
        void GuidelineUpdateService.syncFromFirestore().then(() => {
          syncUpdatesState();
        });
      }
    });
    return () => unsub();
  }, []);

  const syncAccountState = () => {
    setRegistered(TrialService.isRegistered());
    setDoctorName(TrialService.getDoctorName());
    setDaysLeft(TrialService.daysLeft());
    setIsSubscribed(TrialService.isSubscribed());
    setOfflineLimited(TrialService.isOfflineLimited());
  };

  const syncUpdatesState = () => {
    setUnreadUpdates(GuidelineUpdateService.getUnreadCount());
    setLatestUpdates(GuidelineUpdateService.getSavedUpdates().slice(0, 2));
  };

  useEffect(() => {
    if (
      registered &&
      !offlineLimited &&
      TrialService.isTrialActive() &&
      GuidelineUpdateService.shouldAutoCheck()
    ) {
      GuidelineUpdateService.fetchWeeklyUpdates().then(() => {
        syncUpdatesState();
      });
    }
  }, [registered, offlineLimited]);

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

  if (!registered) {
    return (
      <AuthScreen
        onSuccess={() => {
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
      <ContentGuideScreen
        onComplete={() => {
          TrialService.markGuideSeen();
          setShowGuide(false);
        }}
      />
    );
  }

  if (showSubscription) {
    return (
      <SubscriptionScreen
        trialExpired={!TrialService.isTrialActive()}
        isSubscribed={isSubscribed}
        onSubscribed={() => {
          syncAccountState();
          setShowSubscription(false);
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
    );
  }

  const offlineLocked = !TrialService.isTrialActive() && offlineLimited;

  return (
    <div className="min-h-screen bg-white text-slate-900 flex flex-col">
      {/* Header: 48x48 Icon + MediRef AR + مرجع سريري بالعربي on the right */}
      <header className="sticky top-0 z-30 h-20 bg-[#00695C] text-white shadow-sm px-4 md:px-8 flex items-center justify-between gap-4">
        <div className="flex items-center gap-3.5 shrink-0">
          <MediRefIcon size={48} />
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
              <p className="font-bold text-slate-900 truncate">أهلا بك {doctorName}</p>
              <p className="font-mono tabular-nums text-slate-500">
                {isSubscribed
                  ? 'حساب مفعل'
                  : offlineLocked
                  ? 'الوضع الأوفلاين المجاني'
                  : `تجربة مجانية · باقي ${daysLeft} يوم`}
              </p>
            </div>
            {isFirebaseConfigured && (
              firebaseUser ? (
                <div className="flex items-center justify-between gap-2 pt-1 border-t border-slate-100">
                  <span className="text-[11px] text-[#00695C] font-semibold truncate">
                    Firestore متصل
                  </span>
                  <button
                    type="button"
                    onClick={() => void signOutFirebase()}
                    className="text-[11px] text-slate-500 hover:text-red-700"
                  >
                    خروج
                  </button>
                </div>
              ) : (
                <button
                  type="button"
                  onClick={() => void signInWithGoogle()}
                  className="w-full py-1.5 px-2.5 text-[11px] font-bold text-[#00695C] bg-teal-50 border border-teal-200 rounded-lg hover:bg-teal-100 transition-colors"
                >
                  ربط Google لمزامنة Firestore
                </button>
              )
            )}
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
                  <MediRefIcon size={40} />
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
              <div className="p-4 border-t border-slate-100 text-xs text-slate-600 space-y-1">
                <p className="font-bold text-slate-900 truncate">أهلا بك {doctorName}</p>
                <p className="font-mono tabular-nums text-slate-500">
                  {isSubscribed
                    ? 'حساب مفعل'
                    : offlineLocked
                    ? 'الوضع الأوفلاين المجاني'
                    : `تجربة مجانية · باقي ${daysLeft} يوم`}
                </p>
              </div>
            </div>
          </div>
        )}

        {/* Active Workspace */}
        <main className="flex-1 p-4 md:p-6 lg:p-8 max-w-6xl w-full mx-auto">
          {activeTab === 'home' && (
            <HomeScreen
              unreadUpdates={unreadUpdates}
              latestUpdates={latestUpdates}
              onNavigate={handleTabChange}
            />
          )}
          {activeTab === 'analyze' && (
            <AnalyzeScreen
              offlineLocked={offlineLocked}
              onOpenSubscription={() => setShowSubscription(true)}
            />
          )}
          {activeTab === 'library' && <LibraryScreen />}
          {activeTab === 'drugs' && <DrugsScreen />}
          {activeTab === 'imaging' && (
            <ImageUploadScreen
              offlineLocked={offlineLocked}
              onOpenSubscription={() => setShowSubscription(true)}
            />
          )}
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
    </div>
  );
}

export default App;
