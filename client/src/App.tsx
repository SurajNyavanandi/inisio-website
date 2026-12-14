import React, { useState, useEffect, lazy, Suspense } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { AuthUser } from './types';
import { Navbar } from './components/layout/Navbar';
import { Footer } from './components/layout/Footer';
import { FloatingContactButtons } from './components/common/FloatingContactButtons';
import { SEOHead } from './components/common/SEOHead';
import { ErrorBoundary } from './components/common/ErrorBoundary';
import { AppRoutes } from './routes/AppRoutes';
import {
  FULL_SCREEN_TABS,
  HOME_ANCHOR_MAP,
  TAB_PATHS,
  getTabFromLocation,
} from './constants/routes';
import {
  canUserStartAssessment,
  fetchServerAssessmentQuota,
  syncPlansFromServerConfig,
} from './utils/membershipStore';
import { getStoredLeads } from './utils/leadStore';
import { recordPageView } from './utils/visitorStore';
import { recordUserLogin } from './utils/userStore';
import api from './api/apiClient';

const AuthModal = lazy(() =>
  import('./components/common/AuthModal').then((m) => ({ default: m.AuthModal }))
);
const MembershipPlansModal = lazy(() =>
  import('./components/common/MembershipPlansModal').then((m) => ({ default: m.MembershipPlansModal }))
);
const ConsultationModal = lazy(() =>
  import('./components/common/ConsultationModal').then((m) => ({ default: m.ConsultationModal }))
);
const CaActivationModal = lazy(() =>
  import('./components/common/CaActivationModal').then((m) => ({ default: m.CaActivationModal }))
);
const AdminPanel = lazy(() =>
  import('./components/common/AdminPanel').then((m) => ({ default: m.AdminPanel }))
);

const scrollToAnchor = (anchorId: string) => {
  const el = document.getElementById(anchorId);
  if (el) {
    const targetTop = Math.max(0, el.getBoundingClientRect().top + window.scrollY - 72);
    window.scrollTo({ top: targetTop, behavior: 'smooth' });
  }
};

export default function App() {
  const location = useLocation();
  const navigate = useNavigate();

  const { tab: activeTab, blogSlug: activeBlogSlug } = getTabFromLocation(location.pathname);
  const [activeBlogData, setActiveBlogData] = useState<any>(null);
  const [activeHomeSection, setActiveHomeSection] = useState<string>('');
  const [consultationModalOpen, setConsultationModalOpen] = useState(false);
  const [isAdminPanelOpen, setIsAdminPanelOpen] = useState(() => {
    if (typeof window === 'undefined') return false;
    return window.location.pathname === '/admin' || window.location.pathname === '/admin-panel';
  });
  const [authModalOpen, setAuthModalOpen] = useState(false);
  const [membershipModalOpen, setMembershipModalOpen] = useState(false);
  const [membershipModalReason, setMembershipModalReason] = useState('');
  const [membershipInitialPlanId, setMembershipInitialPlanId] = useState<'promoter_boost' | 'promoter_plus' | null>(null);
  const [authInitialMode, setAuthInitialMode] = useState<'login' | 'signup' | 'forgot-password' | 'reset-password'>('login');

  const [currentUser, setCurrentUser] = useState<AuthUser | null>(() => {
    if (typeof window === 'undefined') return null;
    const saved = localStorage.getItem('inisio_active_user');
    if (saved) {
      try {
        return JSON.parse(saved);
      } catch {
        return null;
      }
    }
    return null;
  });

  const [selectedIndustryForAssessment, setSelectedIndustryForAssessment] = useState<string>(() => {
    if (typeof window === 'undefined') return '';
    try {
      return new URLSearchParams(window.location.search).get('industry') || '';
    } catch {
      return '';
    }
  });
  const [editingProjectForAssessment, setEditingProjectForAssessment] = useState<any>(null);
  const [authPrefill, setAuthPrefill] = useState<{ email?: string; name?: string; phone?: string; otp?: string }>({});
  const [activationToken, setActivationToken] = useState<string>('');
  const [activationModalOpen, setActivationModalOpen] = useState(false);

  // Verify active token on startup
  useEffect(() => {
    let isMounted = true;
    const token = localStorage.getItem('inisio_auth_token');
    if (token) {
      api.auth
        .getMe()
        .then((profile) => {
          if (!isMounted) return;
          if (profile) {
            const user: AuthUser = {
              email: profile.email,
              role: profile.role,
              name: profile.name,
              company: profile.company,
              phone: profile.phone,
              token,
              membershipPlanId: profile.membershipPlanId,
              membershipTier: profile.membershipTier,
              membershipStatus: profile.membershipStatus,
              membershipActivatedAt: profile.membershipActivatedAt,
              membershipExpiresAt: profile.membershipExpiresAt,
            };
            setCurrentUser(user);
            localStorage.setItem('inisio_active_user', JSON.stringify(user));
          } else {
            localStorage.removeItem('inisio_auth_token');
            localStorage.removeItem('inisio_active_user');
            setCurrentUser(null);
          }
        })
        .catch((err: any) => {
          if (!isMounted) return;
          if (err?.status === 401 || err?.status === 403) {
            localStorage.removeItem('inisio_auth_token');
            localStorage.removeItem('inisio_active_user');
            setCurrentUser(null);
          }
        });
    }
    return () => {
      isMounted = false;
    };
  }, []);

  useEffect(() => {
    syncPlansFromServerConfig();
  }, []);

  // Keep currentUser synced immediately whenever membership is activated in any modal/page
  useEffect(() => {
    const handleMembershipUpdated = (e: Event) => {
      const detail = (e as CustomEvent)?.detail;
      if (!detail) return;
      setCurrentUser((prev) => {
        if (!prev) return prev;
        const updated: AuthUser = {
          ...prev,
          membershipPlanId: detail.planId || prev.membershipPlanId,
          membershipTier: detail.planName || prev.membershipTier,
          membershipPlan: detail.planName || prev.membershipPlan,
          membershipStatus: 'Active',
          membershipActivatedAt: detail.activatedAt || prev.membershipActivatedAt,
          membershipExpiresAt: detail.expiresAt || prev.membershipExpiresAt,
        };
        localStorage.setItem('inisio_active_user', JSON.stringify(updated));
        return updated;
      });
    };
    window.addEventListener('inisio_membership_updated', handleMembershipUpdated);
    return () => window.removeEventListener('inisio_membership_updated', handleMembershipUpdated);
  }, []);

  // Handle #admin / #ca-login / ?admin / URL password-reset or CA-claim links and anchor scrolling
  useEffect(() => {
    const path = location.pathname;
    if (location.hash === '#ca-login') {
      navigate('/ca-dashboard', { replace: true });
      return;
    }
    if (location.hash === '#admin' || location.search.includes('admin') || path === '/admin' || path === '/admin-panel') {
      setIsAdminPanelOpen(true);
    }

    const hashAnchor = location.hash.replace('#', '');
    const normalizedAnchor =
      hashAnchor === 'how-it-works' ? 'solutions' : hashAnchor === 'faq' ? 'faqs' : hashAnchor;
    if ((path === '/' || path === '') && ['solutions', 'industries', 'faqs', 'contact'].includes(normalizedAnchor)) {
      setActiveHomeSection(normalizedAnchor);
      setTimeout(() => scrollToAnchor(normalizedAnchor), 120);
    } else if (path !== '/') {
      setActiveHomeSection('');
    }
  }, [location.pathname, location.hash, location.search, navigate]);

  useEffect(() => {
    try {
      const searchParams = new URLSearchParams(window.location.search);
      const action = searchParams.get('action');
      const mode = searchParams.get('mode');
      const email = searchParams.get('email') || searchParams.get('to');
      const otp = searchParams.get('token') || searchParams.get('otp') || searchParams.get('code');

      if (action === 'activate-ca' || mode === 'activate-ca' || searchParams.has('activateCa')) {
        const claimToken = searchParams.get('token') || searchParams.get('claimToken') || '';
        if (claimToken) {
          setActivationToken(claimToken);
          setActivationModalOpen(true);
          navigate(location.pathname, { replace: true });
          return;
        }
      }

      if (
        mode === 'reset-password' ||
        action === 'reset-password' ||
        searchParams.has('resetPassword') ||
        searchParams.has('resetToken')
      ) {
        setAuthInitialMode('reset-password');
        setAuthPrefill({ email: email || '', otp: otp || '' });
        setAuthModalOpen(true);
        navigate(location.pathname, { replace: true });
      }
    } catch (err) {
      console.warn('Error reading URL search params:', err);
    }
  }, [location.pathname, navigate]);

  // Keyboard shortcuts: Ctrl+Shift+S (Admin Panel) & Ctrl+Shift+C (CA Admin)
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      const isModifierActive = e.ctrlKey || e.metaKey;
      const key = e.key ? e.key.toLowerCase() : '';
      const code = e.code || '';

      if (isModifierActive && e.shiftKey && (key === 's' || code === 'KeyS')) {
        e.preventDefault();
        setIsAdminPanelOpen((prev) => !prev);
      }
      if (isModifierActive && e.shiftKey && (key === 'c' || code === 'KeyC')) {
        e.preventDefault();
        navigate('/ca-admin');
        window.scrollTo({ top: 0, behavior: 'smooth' });
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [navigate]);

  // Scroll-spy for home page sections
  useEffect(() => {
    if (activeTab !== 'home') return;
    const sectionIds = ['solutions', 'industries', 'faqs', 'contact'] as const;
    const handleScrollSpy = () => {
      const scrollPos = window.scrollY + 130;
      let currentSection = '';
      for (const id of sectionIds) {
        const el = document.getElementById(id);
        if (el && scrollPos >= el.getBoundingClientRect().top + window.scrollY) {
          currentSection = id;
        }
      }
      setActiveHomeSection(currentSection);
    };
    window.addEventListener('scroll', handleScrollSpy, { passive: true });
    return () => window.removeEventListener('scroll', handleScrollSpy);
  }, [activeTab]);

  // Record visitor page view on route changes
  useEffect(() => {
    const tabLabels: Record<string, string> = {
      home: 'Home / Greenfield Landing',
      blogs: 'Advisory Blogs & Research Hub',
      assessment: 'Greenfield Project Assessment',
      'user-dashboard': 'Promoter Project Dashboard',
      about: 'Why Choose Inisio',
      industries: 'Sector Directory',
      contact: 'Contact Advisory',
      'how-it-works': 'How It Works Process',
      faq: 'Frequently Asked Questions',
    };
    recordPageView(tabLabels[activeTab] || activeTab, currentUser?.email);
  }, [activeTab, currentUser?.email]);

  const handleOpenAuth = (
    mode: 'login' | 'signup' | 'forgot-password' | 'reset-password' = 'login',
    prefill?: { email?: string; name?: string; phone?: string; otp?: string }
  ) => {
    setAuthInitialMode(mode);
    setAuthPrefill(prefill || {});
    setAuthModalOpen(true);
  };

  const handleLoginSuccess = (user: AuthUser) => {
    setCurrentUser(user);
    localStorage.setItem('inisio_active_user', JSON.stringify(user));
    recordUserLogin(user);

    if (activeTab === 'assessment') return;

    const role = user.role;
    let targetPath = '/dashboard';
    if (['superadmin', 'admin', 'admin1', 'admin2', 'admin3'].includes(role || '')) {
      targetPath = '/admin';
      localStorage.setItem('inisio_active_admin_session', 'true');
    } else if (role === 'ca_admin') {
      targetPath = '/ca-admin';
      localStorage.setItem('inisio_ca_admin_session', JSON.stringify({ email: user.email, token: user.token }));
    } else if (role === 'ca') {
      targetPath = '/ca-dashboard';
    } else if (role === 'dpr_consultant' || role === 'dpr') {
      targetPath = '/dpr-dashboard';
    } else if (role === 'prosync_admin' || role === 'prosync') {
      targetPath = '/prosync-dashboard';
    }

    navigate(targetPath);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleLogout = () => {
    api.auth.logout().catch(() => {});
    setCurrentUser(null);
    localStorage.removeItem('inisio_active_user');
    localStorage.removeItem('inisio_auth_token');
    localStorage.removeItem('inisio_active_admin_session');
    localStorage.removeItem('inisio_ca_admin_session');
    navigate('/');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleOpenAssessment = async (industryName?: string, projectToEdit?: any) => {
    if (projectToEdit) {
      setSelectedIndustryForAssessment(industryName || '');
      setEditingProjectForAssessment(projectToEdit);
      navigate('/assessment');
      window.scrollTo({ top: 0, behavior: 'smooth' });
      return;
    }

    if (currentUser?.email) {
      const storedLeads = getStoredLeads(currentUser.email);
      const submittedAssessmentCount = storedLeads.filter(
        (lead) => lead.assessmentCompleted === true || lead.downloadedPDF === true
      ).length;
      const localEligibility = canUserStartAssessment(currentUser, submittedAssessmentCount);
      if (!localEligibility.allowed) {
        setMembershipModalReason(
          localEligibility.reason ||
            "You've already used your 1 free project assessment! You can view, edit, or re-download your existing project from your Dashboard, or upgrade to assess additional projects."
        );
        setMembershipModalOpen(true);
        return;
      }

      const serverQuota = await fetchServerAssessmentQuota({
        user: currentUser,
        email: currentUser.email,
        mobile: currentUser.phone,
        localCompletedCount: submittedAssessmentCount,
      });
      if (!serverQuota.allowed) {
        setMembershipModalReason(
          serverQuota.reason ||
            "You've already used your 1 free project assessment! You can view, edit, or re-download your existing project from your Dashboard, or upgrade to assess additional projects."
        );
        setMembershipModalOpen(true);
        return;
      }
    }

    setSelectedIndustryForAssessment(industryName || '');
    setEditingProjectForAssessment(null);
    navigate('/assessment');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleSelectTab = (tab: string, blogSlug?: string) => {
    if (tab === 'assessment') {
      handleOpenAssessment();
      return;
    }

    const anchorTarget = HOME_ANCHOR_MAP[tab];
    if (anchorTarget) {
      setEditingProjectForAssessment(null);
      setActiveBlogData(null);
      setActiveHomeSection(anchorTarget);
      if (activeTab !== 'home') {
        navigate(`/#${anchorTarget}`);
        requestAnimationFrame(() => setTimeout(() => scrollToAnchor(anchorTarget), 90));
      } else {
        navigate(`/#${anchorTarget}`);
        scrollToAnchor(anchorTarget);
      }
      return;
    }

    if (tab === 'home') {
      setActiveBlogData(null);
      setEditingProjectForAssessment(null);
      setActiveHomeSection('');
      navigate('/');
      window.scrollTo({ top: 0, behavior: 'smooth' });
      return;
    }

    setEditingProjectForAssessment(null);
    setActiveHomeSection('');
    if (tab === 'blogs') {
      if (!blogSlug) setActiveBlogData(null);
      navigate(blogSlug ? `/blogs/${blogSlug}` : '/blogs');
    } else {
      setActiveBlogData(null);
      navigate(TAB_PATHS[tab] || `/${tab}`);
    }
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleSelectIndustryFromNav = (industryName: string) => {
    setSelectedIndustryForAssessment(industryName);
    handleSelectTab('industries');
  };

  const isFullScreenMode = FULL_SCREEN_TABS.has(activeTab) && !(activeTab === 'admin-dashboard' && isAdminPanelOpen);

  return (
    <ErrorBoundary>
      <div
        className={`min-h-screen w-full bg-white text-slate-900 font-sans antialiased selection:bg-blue-100 selection:text-blue-800 flex flex-col ${
          isFullScreenMode ? 'h-screen overflow-hidden' : 'justify-between overflow-x-clip'
        }`}
      >
        <SEOHead activeTab={activeTab} activeBlogSlug={activeBlogSlug} activeBlog={activeBlogData} />

        <div className={`w-full min-w-0 ${isFullScreenMode ? 'h-full flex flex-col' : ''}`}>
          {!isFullScreenMode && (
            <Navbar
              activeTab={activeTab}
              activeSection={activeHomeSection}
              onSelectTab={handleSelectTab}
              onOpenAssessment={() => handleOpenAssessment()}
              onOpenConsultation={() => setConsultationModalOpen(true)}
              selectedIndustryName={selectedIndustryForAssessment}
              onSelectIndustry={handleSelectIndustryFromNav}
              currentUser={currentUser}
              onOpenAuth={handleOpenAuth}
              onLogout={handleLogout}
            />
          )}

          <main className={isFullScreenMode ? 'w-full h-full overflow-y-auto p-0 m-0' : 'transition-all duration-300 pt-16'}>
            <AppRoutes
              currentUser={currentUser}
              selectedIndustry={selectedIndustryForAssessment}
              editingProject={editingProjectForAssessment}
              onSelectTab={handleSelectTab}
              onOpenAssessment={handleOpenAssessment}
              onOpenConsultation={() => setConsultationModalOpen(true)}
              onOpenAuth={handleOpenAuth}
              onOpenMembership={(reason = '', planId = null) => {
                setMembershipModalReason(reason);
                setMembershipInitialPlanId(planId);
                setMembershipModalOpen(true);
              }}
              onLoginSuccess={handleLoginSuccess}
              onLogout={handleLogout}
              onFinishEditing={() => {
                setEditingProjectForAssessment(null);
                navigate('/dashboard');
                window.scrollTo({ top: 0, behavior: 'smooth' });
              }}
              onBlogLoaded={setActiveBlogData}
            />
          </main>
        </div>

        {!isFullScreenMode && (
          <Footer
            onSelectTab={handleSelectTab}
            onOpenAssessment={() => handleOpenAssessment()}
            onOpenConsultation={() => setConsultationModalOpen(true)}
          />
        )}

        {authModalOpen && (
          <Suspense fallback={null}>
            <AuthModal
              isOpen={authModalOpen}
              onClose={() => setAuthModalOpen(false)}
              onLoginSuccess={handleLoginSuccess}
              initialMode={authInitialMode}
              prefilledEmail={authPrefill.email}
              prefilledName={authPrefill.name}
              prefilledPhone={authPrefill.phone}
              initialOtp={authPrefill.otp}
            />
          </Suspense>
        )}

        {consultationModalOpen && (
          <Suspense fallback={null}>
            <ConsultationModal
              isOpen={consultationModalOpen}
              onClose={() => setConsultationModalOpen(false)}
            />
          </Suspense>
        )}

        {membershipModalOpen && (
          <Suspense fallback={null}>
            <MembershipPlansModal
              isOpen={membershipModalOpen}
              onClose={() => {
                setMembershipModalOpen(false);
                setMembershipInitialPlanId(null);
              }}
              currentUser={currentUser}
              onOpenAuth={handleOpenAuth}
              onOpenConsultation={() => setConsultationModalOpen(true)}
              onViewFullPricingPage={() => handleSelectTab('pricing')}
              onMembershipActivated={(result) => {
                if (currentUser) {
                  const updated: AuthUser = {
                    ...currentUser,
                    membershipPlanId: result.planId,
                    membershipTier: result.planName,
                    membershipPlan: result.planName,
                    membershipStatus: 'Active',
                    membershipActivatedAt: result.activatedAt,
                    membershipExpiresAt: result.expiresAt,
                  };
                  setCurrentUser(updated);
                  localStorage.setItem('inisio_active_user', JSON.stringify(updated));
                }
              }}
              initialReason={membershipModalReason}
              initialPlanId={membershipInitialPlanId}
            />
          </Suspense>
        )}

        {activationModalOpen && (
          <Suspense fallback={null}>
            <CaActivationModal
              token={activationToken}
              isOpen={activationModalOpen}
              onClose={() => setActivationModalOpen(false)}
              onActivationSuccess={(activatedUser) => {
                handleLoginSuccess(activatedUser);
                navigate('/ca-dashboard');
              }}
            />
          </Suspense>
        )}

        {isAdminPanelOpen && (
          <Suspense fallback={null}>
            <AdminPanel
              isOpen={isAdminPanelOpen}
              onClose={() => {
                setIsAdminPanelOpen(false);
                if (location.pathname === '/admin' || location.pathname === '/admin-panel') {
                  navigate('/');
                }
              }}
            />
          </Suspense>
        )}

        {!isFullScreenMode && <FloatingContactButtons />}
      </div>
    </ErrorBoundary>
  );
}
