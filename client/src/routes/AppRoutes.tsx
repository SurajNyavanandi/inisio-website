import React, { Suspense, lazy } from 'react';
import { Routes, Route, useParams } from 'react-router-dom';
import { Shield } from 'lucide-react';
import { AuthUser } from '../types';
import { DashboardSkeleton } from '../components/common/common';
import { ForbiddenPage } from '../components/common/ForbiddenPage';
import { HomePage } from '../pages/HomePage';
import { InternalPortalLogin as PortalLoginPage } from '../pages/PortalLoginPage';
import { NotFoundPage } from '../pages/NotFoundPage';
import { getDashboardTabForRole, isRoleAuthorizedForDashboard } from '../constants/routes';

function lazyWithRetry<T extends React.ComponentType<any>>(
  importer: () => Promise<{ default: T }>
): React.LazyExoticComponent<T> {
  return lazy(async () => {
    try {
      const mod = await importer();
      if (typeof window !== 'undefined') {
        try {
          sessionStorage.removeItem('inisio_chunk_retry_ts');
        } catch {}
      }
      return mod;
    } catch (error: any) {
      const msg = String(error?.message || error || '');
      const isChunkError =
        /failed to fetch dynamically imported module|importing a module script failed|loading chunk|chunkloaderror/i.test(
          msg
        );
      if (isChunkError && typeof window !== 'undefined') {
        try {
          const lastRetry = Number(sessionStorage.getItem('inisio_chunk_retry_ts') || '0');
          if (!lastRetry || Date.now() - lastRetry > 15000) {
            sessionStorage.setItem('inisio_chunk_retry_ts', String(Date.now()));
            window.location.reload();
            return new Promise<{ default: T }>(() => {});
          }
        } catch {}
      }
      throw error;
    }
  });
}

const UserDashboardPage = lazyWithRetry(() =>
  import('../pages/UserDashboardPage').then((m) => ({ default: m.UserDashboard }))
);
const CaDashboardPage = lazyWithRetry(() =>
  import('../pages/CaDashboardPage').then((m) => ({ default: m.CADashboard }))
);
const AdminDashboardPage = lazyWithRetry(() =>
  import('../pages/AdminDashboardPage').then((m) => ({ default: m.AdminDashboardView }))
);
const ProsyncDashboardPage = lazyWithRetry(() =>
  import('../pages/ProsyncDashboardPage').then((m) => ({ default: m.ProsyncDashboard }))
);
const DprDashboardPage = lazyWithRetry(() =>
  import('../pages/DprDashboardPage').then((m) => ({ default: m.DPRConsultantDashboard }))
);
const CaAdminDashboardPage = lazyWithRetry(() =>
  import('../pages/CaAdminDashboardPage').then((m) => ({ default: m.CAAdminDashboard }))
);
const ProjectAssessmentPage = lazyWithRetry(() =>
  import('../pages/ProjectAssessmentPage').then((m) => ({ default: m.ProjectAssessmentPage }))
);
const BlogsPage = lazyWithRetry(() =>
  import('../pages/BlogsPage').then((m) => ({ default: m.BlogsPage }))
);
const HowItWorks = lazyWithRetry(() =>
  import('../components/sections/HowItWorks').then((m) => ({ default: m.HowItWorks }))
);
const WhyChooseInisio = lazyWithRetry(() =>
  import('../components/sections/WhyChooseInisio').then((m) => ({ default: m.WhyChooseInisio }))
);
const IndustriesSection = lazyWithRetry(() =>
  import('../components/sections/IndustriesSection').then((m) => ({ default: m.IndustriesSection }))
);
const ContactSection = lazyWithRetry(() =>
  import('../components/sections/ContactSection').then((m) => ({ default: m.ContactSection }))
);
const FAQSection = lazyWithRetry(() =>
  import('../components/sections/FAQSection').then((m) => ({ default: m.FAQSection }))
);
const MembershipSection = lazyWithRetry(() =>
  import('../components/sections/MembershipSection').then((m) => ({ default: m.MembershipSection }))
);

interface AppRoutesProps {
  currentUser: AuthUser | null;
  selectedIndustry: string;
  editingProject: any;
  onSelectTab: (tab: string, blogSlug?: string) => void;
  onOpenAssessment: (industryName?: string, projectToEdit?: any) => void;
  onOpenConsultation: () => void;
  onOpenAuth: (mode?: 'login' | 'signup' | 'forgot-password' | 'reset-password') => void;
  onOpenMembership: (reason?: string, planId?: 'promoter_boost' | 'promoter_plus' | null) => void;
  onLoginSuccess: (user: AuthUser) => void;
  onLogout: () => void;
  onFinishEditing: () => void;
  onBlogLoaded: (blog: any) => void;
}

const BlogsRouteView: React.FC<{
  onOpenAssessment: (ind?: string) => void;
  onOpenConsultation: () => void;
  onSelectTab: (tab: string, blogSlug?: string) => void;
  onBlogLoaded: (blog: any) => void;
}> = ({ onOpenAssessment, onOpenConsultation, onSelectTab, onBlogLoaded }) => {
  const { slug = '' } = useParams<{ slug?: string }>();
  return (
    <Suspense fallback={<DashboardSkeleton />}>
      <div className="animate-in fade-in duration-300 min-h-[85vh]">
        <BlogsPage
          activeSlug={slug}
          onOpenAssessment={(ind) => onOpenAssessment(ind)}
          onOpenConsultation={onOpenConsultation}
          onSelectBlog={(nextSlug) => onSelectTab('blogs', nextSlug)}
          onBackToBlogs={() => {
            onBlogLoaded(null);
            onSelectTab('blogs');
          }}
          onBlogLoaded={onBlogLoaded}
          onNavigateToPage={(tab) => onSelectTab(tab)}
          onNavigateHome={() => onSelectTab('home')}
        />
      </div>
    </Suspense>
  );
};

export const AppRoutes: React.FC<AppRoutesProps> = ({
  currentUser,
  selectedIndustry,
  editingProject,
  onSelectTab,
  onOpenAssessment,
  onOpenConsultation,
  onOpenAuth,
  onOpenMembership,
  onLoginSuccess,
  onLogout,
  onFinishEditing,
  onBlogLoaded,
}) => {
  const homeElement = (
    <HomePage
      currentUser={currentUser}
      selectedIndustry={selectedIndustry}
      onSelectTab={onSelectTab}
      onOpenAssessment={(ind) => onOpenAssessment(ind)}
      onOpenConsultation={onOpenConsultation}
      onOpenMembership={(planId) => onOpenMembership('', planId)}
    />
  );

  const userDashboardElement = !currentUser ? (
    <div className="max-w-xl mx-auto my-16 p-8 bg-white border border-slate-200 rounded-2xl shadow-sm text-center space-y-4">
      <div className="w-12 h-12 bg-blue-50 text-blue-600 rounded-2xl flex items-center justify-center mx-auto">
        <Shield className="w-6 h-6" />
      </div>
      <h1 className="text-xl font-black text-slate-900 font-manrope">Sign In to Promoter Portal</h1>
      <p className="text-sm text-slate-600 font-inter">
        Please log in with your promoter account credentials to access your live project appraisals and financial models.
      </p>
      <div className="pt-2">
        <button
          type="button"
          onClick={() => onOpenAuth('login')}
          className="px-6 py-2.5 bg-blue-600 hover:bg-blue-700 text-white font-bold text-sm rounded-xl shadow-xs transition-colors cursor-pointer"
        >
          Sign In to Continue
        </button>
      </div>
    </div>
  ) : !isRoleAuthorizedForDashboard(currentUser.role, 'user-dashboard') ? (
    <ForbiddenPage
      currentUser={currentUser}
      attemptedDashboard="user-dashboard"
      onNavigateToAuthorizedDashboard={() => onSelectTab(getDashboardTabForRole(currentUser.role))}
      onNavigateHome={() => onSelectTab('home')}
      onSwitchAccount={() => {
        onLogout();
        onOpenAuth('login');
      }}
    />
  ) : (
    <Suspense fallback={<DashboardSkeleton />}>
      <div className="animate-in fade-in duration-300 h-full">
        <UserDashboardPage
          user={currentUser}
          onOpenAssessment={(projectToEdit) => onOpenAssessment('', projectToEdit)}
          onOpenConsultation={onOpenConsultation}
          onOpenMembership={(reason, planId) => onOpenMembership(reason || '', planId || null)}
          onOpenAuth={(mode = 'login') => onOpenAuth(mode)}
          onLogout={onLogout}
          onNavigateHome={() => onSelectTab('home')}
        />
      </div>
    </Suspense>
  );

  const renderProtectedPortal = (
    portalType: 'ca' | 'dpr' | 'prosync' | 'admin',
    dashboardTab: string,
    Component: React.ComponentType<any>,
    extraProps: Record<string, any> = {}
  ) => {
    if (!currentUser) {
      return (
        <PortalLoginPage
          portalType={portalType}
          onLoginSuccess={onLoginSuccess}
          onNavigateHome={() => onSelectTab('home')}
        />
      );
    }
    if (!isRoleAuthorizedForDashboard(currentUser.role, dashboardTab)) {
      return (
        <ForbiddenPage
          currentUser={currentUser}
          attemptedDashboard={dashboardTab}
          onNavigateToAuthorizedDashboard={() => onSelectTab(getDashboardTabForRole(currentUser.role))}
          onNavigateHome={() => onSelectTab('home')}
          onSwitchAccount={() => {
            onLogout();
            onOpenAuth('login');
          }}
        />
      );
    }
    return (
      <Suspense fallback={<DashboardSkeleton />}>
        <div className="animate-in fade-in duration-300 h-full">
          <Component
            user={currentUser}
            currentUser={currentUser}
            onLogout={onLogout}
            onNavigateHome={() => onSelectTab('home')}
            {...extraProps}
          />
        </div>
      </Suspense>
    );
  };

  const caAdminElement =
    currentUser && !isRoleAuthorizedForDashboard(currentUser.role, 'ca-admin-dashboard') ? (
      <ForbiddenPage
        currentUser={currentUser}
        attemptedDashboard="ca-admin-dashboard"
        onNavigateToAuthorizedDashboard={() => onSelectTab(getDashboardTabForRole(currentUser.role))}
        onNavigateHome={() => onSelectTab('home')}
        onSwitchAccount={() => {
          onLogout();
          onOpenAuth('login');
        }}
      />
    ) : (
      <Suspense fallback={<DashboardSkeleton />}>
        <div className="animate-in fade-in duration-300 h-full">
          <CaAdminDashboardPage
            user={currentUser}
            onLogout={onLogout}
            onNavigateHome={() => onSelectTab('home')}
          />
        </div>
      </Suspense>
    );

  return (
    <Routes>
      <Route path="/" element={homeElement} />

      <Route path="/user-dashboard" element={userDashboardElement} />
      <Route path="/dashboard" element={userDashboardElement} />
      <Route path="/promoter-portal" element={userDashboardElement} />

      <Route
        path="/ca-dashboard"
        element={renderProtectedPortal('ca', 'ca-dashboard', CaDashboardPage)}
      />
      <Route
        path="/dpr-dashboard"
        element={renderProtectedPortal('dpr', 'dpr-dashboard', DprDashboardPage)}
      />
      <Route
        path="/prosync-dashboard"
        element={renderProtectedPortal('prosync', 'prosync-dashboard', ProsyncDashboardPage)}
      />
      <Route
        path="/admin-dashboard"
        element={renderProtectedPortal('admin', 'admin-dashboard', AdminDashboardPage)}
      />

      <Route path="/ca-admin-dashboard" element={caAdminElement} />
      <Route path="/ca-admin" element={caAdminElement} />

      <Route
        path="/assessment"
        element={
          <Suspense fallback={<DashboardSkeleton />}>
            <div className="animate-in fade-in duration-300 h-full w-full">
              <ProjectAssessmentPage
                currentUser={currentUser}
                onOpenAuth={onOpenAuth}
                onLoginSuccess={onLoginSuccess}
                onOpenConsultation={onOpenConsultation}
                onOpenMembership={(reason) => onOpenMembership(reason || '', null)}
                onNavigateHome={() => onSelectTab('home')}
                defaultIndustry={selectedIndustry}
                editingProject={editingProject}
                onFinishEditing={onFinishEditing}
                onNavigateToDashboard={onFinishEditing}
              />
            </div>
          </Suspense>
        }
      />

      <Route
        path="/how-it-works"
        element={
          <Suspense fallback={<DashboardSkeleton />}>
            <div className="animate-in fade-in duration-300">
              <HowItWorks
                isStandalone
                onOpenConsultation={onOpenConsultation}
                onOpenAssessment={() => onOpenAssessment()}
                onNavigateToContact={() => onSelectTab('contact')}
                onNavigateToPage={(tab) => onSelectTab(tab)}
              />
            </div>
          </Suspense>
        }
      />
      <Route
        path="/about"
        element={
          <Suspense fallback={<DashboardSkeleton />}>
            <div className="animate-in fade-in duration-300">
              <WhyChooseInisio
                isStandalone
                onOpenAssessment={() => onOpenAssessment()}
                onOpenConsultation={onOpenConsultation}
                onNavigateToPage={(tab) => onSelectTab(tab)}
              />
            </div>
          </Suspense>
        }
      />
      <Route
        path="/industries"
        element={
          <Suspense fallback={<DashboardSkeleton />}>
            <div className="animate-in fade-in duration-300">
              <IndustriesSection
                isStandalone
                onSelectIndustryForAssessment={(indName) => onOpenAssessment(indName)}
                onOpenAssessment={() => onOpenAssessment()}
                onOpenConsultation={onOpenConsultation}
                selectedIndustryName={selectedIndustry}
                onNavigateToPage={(tab) => onSelectTab(tab)}
              />
            </div>
          </Suspense>
        }
      />
      <Route
        path="/blogs"
        element={
          <BlogsRouteView
            onOpenAssessment={onOpenAssessment}
            onOpenConsultation={onOpenConsultation}
            onSelectTab={onSelectTab}
            onBlogLoaded={onBlogLoaded}
          />
        }
      />
      <Route
        path="/blogs/:slug"
        element={
          <BlogsRouteView
            onOpenAssessment={onOpenAssessment}
            onOpenConsultation={onOpenConsultation}
            onSelectTab={onSelectTab}
            onBlogLoaded={onBlogLoaded}
          />
        }
      />
      <Route
        path="/blog"
        element={
          <BlogsRouteView
            onOpenAssessment={onOpenAssessment}
            onOpenConsultation={onOpenConsultation}
            onSelectTab={onSelectTab}
            onBlogLoaded={onBlogLoaded}
          />
        }
      />
      <Route
        path="/blog/:slug"
        element={
          <BlogsRouteView
            onOpenAssessment={onOpenAssessment}
            onOpenConsultation={onOpenConsultation}
            onSelectTab={onSelectTab}
            onBlogLoaded={onBlogLoaded}
          />
        }
      />
      <Route
        path="/contact"
        element={
          <Suspense fallback={<DashboardSkeleton />}>
            <div className="animate-in fade-in duration-300">
              <ContactSection isStandalone onNavigateToPage={(tab) => onSelectTab(tab)} />
            </div>
          </Suspense>
        }
      />
      <Route
        path="/faq"
        element={
          <Suspense fallback={<DashboardSkeleton />}>
            <div className="animate-in fade-in duration-300">
              <FAQSection
                isStandalone
                onOpenConsultation={onOpenConsultation}
                onNavigateToPage={(tab) => onSelectTab(tab)}
              />
            </div>
          </Suspense>
        }
      />
      <Route
        path="/pricing"
        element={
          <Suspense fallback={<DashboardSkeleton />}>
            <div className="animate-in fade-in duration-300">
              <MembershipSection
                isStandalone
                currentUser={currentUser}
                onStartFreeAssessment={() => onOpenAssessment()}
                onUpgradePlan={(planId) => onOpenMembership('', planId)}
                onNavigateToPage={(tab) => onSelectTab(tab)}
              />
            </div>
          </Suspense>
        }
      />
      <Route
        path="/membership"
        element={
          <Suspense fallback={<DashboardSkeleton />}>
            <div className="animate-in fade-in duration-300">
              <MembershipSection
                isStandalone
                currentUser={currentUser}
                onStartFreeAssessment={() => onOpenAssessment()}
                onUpgradePlan={(planId) => onOpenMembership('', planId)}
                onNavigateToPage={(tab) => onSelectTab(tab)}
              />
            </div>
          </Suspense>
        }
      />
      <Route path="/admin" element={homeElement} />
      <Route path="/admin-panel" element={homeElement} />
      <Route
        path="*"
        element={
          <NotFoundPage
            onNavigateHome={() => onSelectTab('home')}
            onOpenAssessment={() => onOpenAssessment()}
          />
        }
      />
    </Routes>
  );
};
