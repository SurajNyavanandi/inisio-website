import React, { Suspense, lazy } from 'react';
import { AuthUser } from '../types';
import { LoadingSpinner } from '../components/common/common';
import { Hero } from '../components/sections/Hero';

const HowItWorks = lazy(() =>
  import('../components/sections/HowItWorks').then((m) => ({ default: m.HowItWorks }))
);
const WhyChooseInisio = lazy(() =>
  import('../components/sections/WhyChooseInisio').then((m) => ({ default: m.WhyChooseInisio }))
);
const ProjectActionCards = lazy(() =>
  import('../components/sections/ProjectActionCards').then((m) => ({ default: m.ProjectActionCards }))
);
const MembershipSection = lazy(() =>
  import('../components/sections/MembershipSection').then((m) => ({ default: m.MembershipSection }))
);
const IndustriesSection = lazy(() =>
  import('../components/sections/IndustriesSection').then((m) => ({ default: m.IndustriesSection }))
);
const Testimonials = lazy(() =>
  import('../components/sections/Testimonials').then((m) => ({ default: m.Testimonials }))
);
const FAQSection = lazy(() =>
  import('../components/sections/FAQSection').then((m) => ({ default: m.FAQSection }))
);
const LatestBlogs = lazy(() =>
  import('../components/sections/LatestBlogs').then((m) => ({ default: m.LatestBlogs }))
);
const ContactSection = lazy(() =>
  import('../components/sections/ContactSection').then((m) => ({ default: m.ContactSection }))
);
const FinalCTA = lazy(() =>
  import('../components/sections/FinalCTA').then((m) => ({ default: m.FinalCTA }))
);

interface HomePageProps {
  currentUser: AuthUser | null;
  selectedIndustry: string;
  onSelectTab: (tab: string, blogSlug?: string) => void;
  onOpenAssessment: (industryName?: string) => void;
  onOpenConsultation: () => void;
  onOpenMembership: (planId: 'promoter_boost' | 'promoter_plus') => void;
}

export const HomePage: React.FC<HomePageProps> = ({
  currentUser,
  selectedIndustry,
  onSelectTab,
  onOpenAssessment,
  onOpenConsultation,
  onOpenMembership,
}) => {
  const sectionLoader = (
    <div className="py-16 flex justify-center">
      <LoadingSpinner size="lg" />
    </div>
  );

  return (
    <div className="animate-in fade-in duration-300 pt-0 font-sans space-y-0">
      <div id="hero">
        <Hero
          onOpenAssessment={() => onOpenAssessment()}
          onOpenConsultation={onOpenConsultation}
          onExploreIndustries={() => onSelectTab('industries')}
        />
      </div>

      <div id="solutions" className="scroll-mt-20">
        <Suspense fallback={sectionLoader}>
          <HowItWorks
            onOpenConsultation={onOpenConsultation}
            onOpenAssessment={() => onOpenAssessment()}
            onNavigateToContact={() => onSelectTab('contact')}
          />
          <WhyChooseInisio
            onOpenAssessment={() => onOpenAssessment()}
            onOpenConsultation={onOpenConsultation}
          />
          <ProjectActionCards
            onNavigateToAbout={() => onSelectTab('about')}
            onNavigateToContact={() => onSelectTab('contact')}
          />
        </Suspense>
      </div>

      <Suspense fallback={sectionLoader}>
        <MembershipSection
          currentUser={currentUser}
          onStartFreeAssessment={() => onOpenAssessment()}
          onUpgradePlan={onOpenMembership}
          onViewAllBenefits={() => onSelectTab('pricing')}
        />
      </Suspense>

      <div id="industries" className="scroll-mt-20">
        <Suspense fallback={sectionLoader}>
          <IndustriesSection
            onSelectIndustryForAssessment={(indName) => onOpenAssessment(indName)}
            onOpenAssessment={() => onOpenAssessment()}
            onOpenConsultation={onOpenConsultation}
            selectedIndustryName={selectedIndustry}
          />
        </Suspense>
      </div>

      <Suspense fallback={sectionLoader}>
        <Testimonials />
      </Suspense>

      <div id="faqs" className="scroll-mt-20">
        <Suspense fallback={sectionLoader}>
          <FAQSection onOpenConsultation={onOpenConsultation} />
          <LatestBlogs
            onOpenAssessment={() => onOpenAssessment()}
            onOpenConsultation={onOpenConsultation}
            onNavigateToBlogs={(slug) => onSelectTab('blogs', slug)}
          />
        </Suspense>
      </div>

      <div id="contact" className="scroll-mt-20">
        <Suspense fallback={sectionLoader}>
          <ContactSection />
        </Suspense>
      </div>

      <Suspense fallback={<div className="py-12 flex justify-center"><LoadingSpinner size="lg" /></div>}>
        <FinalCTA
          onOpenAssessment={() => onOpenAssessment()}
          onOpenConsultation={onOpenConsultation}
        />
      </Suspense>
    </div>
  );
};
