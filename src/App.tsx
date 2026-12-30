import React, { useState } from 'react';
import { Menu, Plus, Loader2 } from 'lucide-react';
import { AppProvider, useApp } from './context/AppContext';
import { AuthScreen } from './components/AuthScreen';
import { Sidebar } from './components/Sidebar';
import { CreateBriefView } from './components/CreateBriefView';
import { BriefWorkspace } from './components/BriefWorkspace';
import { ProjectsPage } from './components/ProjectsPage';
import { SettingsPage } from './components/SettingsPage';
import { OnboardingTour } from './components/OnboardingTour';
import { ToastContainer } from './components/Toast';
import { Logo } from './components/Logo';
import { AmbientBackdrop } from './components/AmbientBackdrop';

const AppShell: React.FC = () => {
  const {
    user,
    authReady,
    activeView,
    showOnboarding,
    completeOnboarding,
    startNewBrief,
    toasts,
    dismissToast,
  } = useApp();

  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
  const [mobileOpen, setMobileOpen] = useState(false);

  if (!authReady) {
    return (
      <div className="min-h-screen bg-[#080B16] flex items-center justify-center">
        <Loader2 className="w-6 h-6 text-[#8B5CF6] animate-spin" aria-label="Loading FLOWBRIEF AI" />
      </div>
    );
  }

  if (!user) {
    return (
      <>
        <AuthScreen />
        <ToastContainer toasts={toasts} onDismiss={dismissToast} />
      </>
    );
  }

  return (
    <div className="relative min-h-screen md:h-screen md:overflow-hidden bg-[#080B16] text-white flex w-full overflow-x-clip">
      <AmbientBackdrop />

      <div className="relative z-10 flex w-full min-h-screen md:h-full md:min-h-0">
        <Sidebar
          collapsed={sidebarCollapsed}
          onToggleCollapse={() => setSidebarCollapsed((prev) => !prev)}
          mobileOpen={mobileOpen}
          onCloseMobile={() => setMobileOpen(false)}
        />

        <div className="flex-1 min-w-0 flex flex-col min-h-screen md:h-full md:min-h-0">
          {/* Compact Mobile Navigation Header (only below md) */}
          <header className="md:hidden sticky top-0 z-30 h-14 px-3.5 bg-[#0D1222]/92 backdrop-blur-md border-b border-[#273149] flex items-center justify-between gap-3">
            <button
              type="button"
              onClick={() => setMobileOpen(true)}
              aria-label="Open navigation menu"
              className="p-2 -ml-1.5 rounded-lg text-[#A1A1AA] hover:text-white hover:bg-[#172033] transition-colors"
            >
              <Menu className="w-5 h-5" />
            </button>

            <Logo compact={false} />

            <button
              type="button"
              onClick={startNewBrief}
              aria-label="Create new brief"
              className="p-2 -mr-1.5 rounded-lg text-[#A1A1AA] hover:text-white hover:bg-[#172033] transition-colors"
            >
              <Plus className="w-5 h-5" />
            </button>
          </header>

          <main className="flex-1 flex flex-col min-w-0 md:min-h-0 md:overflow-y-auto md:overflow-x-hidden">
            {activeView === 'create' && <CreateBriefView />}
            {activeView === 'brief' && <BriefWorkspace />}
            {activeView === 'projects' && <ProjectsPage />}
            {activeView === 'settings' && <SettingsPage />}
          </main>
        </div>
      </div>

      <OnboardingTour open={showOnboarding && activeView === 'create'} onComplete={completeOnboarding} />
      <ToastContainer toasts={toasts} onDismiss={dismissToast} />
    </div>
  );
};

export default function App() {
  return (
    <AppProvider>
      <AppShell />
    </AppProvider>
  );
}
