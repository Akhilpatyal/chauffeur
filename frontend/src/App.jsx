import React, { Suspense, lazy, useCallback, useEffect, useState } from 'react';
import Lenis from 'lenis';
import gsap from 'gsap';
import { ScrollTrigger } from 'gsap/ScrollTrigger';

// Common Components
import Navbar from './components/navigation/Navbar';
import RouteFallback from './components/common/RouteFallback';

// Hero Components
import HeroSection from './components/hero/HeroSection';
import CategoryRail from './components/hero/CategoryRail';

// Sections (Structured strictly with intentional Ivory & Dark alternating rhythm)
import HandpickedJourneys from './components/sections/HandpickedJourneys';
import CampaignBanner from './components/sections/CampaignBanner';
import WhereToDisappear from './components/sections/WhereToDisappear';
import GroupTours from './components/sections/GroupTours';
import WhyUsStorytelling from './components/sections/WhyUsStorytelling';
import TravelJournal from './components/sections/TravelJournal';
import PlanYourEscape from './components/sections/PlanYourEscape';
import Testimonials from './components/sections/Testimonials';
import TrustStats from './components/sections/TrustStats';
import Newsletter from './components/sections/Newsletter';
import Footer from './components/footer/Footer';
import { isSectionVisible } from './data/pageContent';
/*
 * Every route below its own chunk.
 *
 * The site shipped as one 762 KB bundle, so a visitor landing on the homepage
 * downloaded the hotel filter engine, the journey timeline, all seven data
 * files and every legal page before anything rendered. Each inner page now
 * loads on navigation, and the data file it imports travels with it.
 *
 * The homepage sections stay eager: they are the first paint for most
 * visitors, and deferring them would trade a smaller bundle for a slower
 * landing experience, which is the wrong way round.
 */
const HotelsPage = lazy(() => import('./components/hotels/HotelsPage'));
const AboutPage = lazy(() => import('./components/about/AboutPage'));
const JourneyPage = lazy(() => import('./components/journey/JourneyPage'));
const GroupToursPage = lazy(() => import('./components/groupTours/GroupToursPage'));
const ContactPage = lazy(() => import('./components/contact/ContactPage'));
const LegalPage = lazy(() => import('./components/legal/LegalPage'));
const JourneysPage = lazy(() => import('./components/journeys/JourneysPage'));
const WeekendEscapesPage = lazy(() => import('./components/weekendEscapes/WeekendEscapesPage'));
const WeekendEscapeDetail = lazy(() => import('./components/weekendEscapes/WeekendEscapeDetail'));
const StoriesPage = lazy(() => import('./components/stories/StoriesPage'));
const StoryDetail = lazy(() => import('./components/stories/StoryDetail'));

const DestinationPage = lazy(() => import('./components/destinations/DestinationPage'));
const DestinationsIndex = lazy(() =>
  import('./components/destinations/DestinationPage').then((m) => ({ default: m.DestinationsIndex }))
);
const NotFoundPage = lazy(() =>
  import('./components/destinations/DestinationPage').then((m) => ({ default: m.NotFoundPage }))
);

/* The signed-in area. Lazy like the rest — most visitors never sign in, and
 * this pulls in the account client and four screens. */
const AccountPage = lazy(() => import('./components/account/AccountPage'));
const AuthPage = lazy(() => import('./components/account/AuthPage'));

/* Modals are opened by a click, never on load, so they are always deferred. */
const PlanMyTripModal = lazy(() => import('./components/modals/PlanMyTripModal'));
const TravelerStoryModal = lazy(() => import('./components/modals/TravelerStoryModal'));

import { navigateTo, redirectLegacyHash, resolveRoute, usePathname } from './router';
import { useDocumentMeta } from './lib/seo';
import { trackPageView } from './lib/analytics';

gsap.registerPlugin(ScrollTrigger);

redirectLegacyHash();

export default function App() {
  const pathname = usePathname();
  const { page, param, extra } = resolveRoute(pathname);
  const journeyId = page === 'journey' ? param : null;

  /*
   * One page view per route change. With client-side routing the server only
   * ever sees the first request of a visit, so without this the dashboard
   * would report every visit as a single page and the browse — which is what
   * actually indicates interest — would be invisible.
   */
  useEffect(() => {
    trackPageView(pathname);
  }, [pathname]);

  /*
   * Only the homepage sets its own metadata here; every other page owns its
   * title and description through useDocumentMeta in its own component.
   */
  useDocumentMeta({
    skip: page !== 'home',
    title: null,
    description:
      'CHAUFER curates small-group Himalayan journeys, weekend escapes, group tours and handpicked stays across Manali, Spiti, Ladakh, Kashmir and Meghalaya.',
    canonicalPath: '/',
  });

  /* Start each page at the top and re-measure pinned scroll triggers */
  useEffect(() => {
    window.scrollTo({ top: 0, left: 0, behavior: 'auto' });
    ScrollTrigger.refresh();
  }, [pathname]);
  /*
   * One enquiry modal for the whole site, carrying what the visitor was
   * looking at when they opened it. `null` means a generic "plan a trip".
   */
  const [enquiry, setEnquiry] = useState(null);
  const [storyModalOpen, setStoryModalOpen] = useState(false);

  // Initialize Lenis Smooth Scroll integrated with GSAP ScrollTrigger
  useEffect(() => {
    const prefersReducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (prefersReducedMotion) return;

    const lenis = new Lenis({
      duration: 1.15,
      easing: (t) => Math.min(1, 1.001 - Math.pow(2, -10 * t)),
      orientation: 'vertical',
      smoothWheel: true,
      wheelMultiplier: 1.0,
      touchMultiplier: 1.8,
    });

    lenis.on('scroll', ScrollTrigger.update);

    const updateTicker = (time) => {
      lenis.raf(time * 1000);
    };

    gsap.ticker.add(updateTicker);
    gsap.ticker.lagSmoothing(0);

    return () => {
      gsap.ticker.remove(updateTicker);
      lenis.destroy();
    };
  }, []);

  // Modal handlers
  /*
   * `context` is { kind, slug, title, source } describing the trip the button
   * belonged to. Passing it through is what makes the dashboard's "Interested
   * in" column and the most-enquired report useful instead of a wall of
   * identical rows.
   */
  const openEnquiry = useCallback((context = null) => {
    /*
     * Several older CTAs are wired as `onClick={onPlanTrip}`, which hands this
     * a MouseEvent. Rather than depend on every call site being updated
     * forever, anything that is not a plain context object is treated as a
     * generic enquiry — a stray event can never become a malformed lead.
     */
    const isContext =
      context !== null &&
      typeof context === 'object' &&
      !(typeof Event !== 'undefined' && context instanceof Event) &&
      (typeof context.kind === 'string' || typeof context.source === 'string');

    setEnquiry(isContext ? context : { source: 'plan_my_trip' });
  }, []);

  const handleOpenPlanTrip = useCallback(() => openEnquiry(null), [openEnquiry]);
  const handleClosePlanTrip = useCallback(() => setEnquiry(null), []);

  /* Opens the full journey detail page - '#journey/<id>' */
  const handleSelectJourney = (journey) => {
    navigateTo(journey?.id ? `/journeys/${journey.id}` : '/journeys');
  };

  /* Destination cards open their own page - real URLs Google can index */
  const handleSelectDestination = (destination) => {
    navigateTo(`/destinations/${destination.id}`);
  };

  /* "View all journeys" now has a listing page to go to */
  const handleExploreJourneys = () => navigateTo('/journeys');

  const handleWatchStories = () => setStoryModalOpen(true);
  const handleCloseStoryModal = () => setStoryModalOpen(false);

  const handleSearchSubmit = () => navigateTo('/journeys');

  return (
    <div className="min-h-screen bg-[#F4F1E8] text-[#003B24] relative selection:bg-[#075333] selection:text-[#F4F1E8] overflow-x-hidden font-sans">

      {/* Transparent-to-Glass Navbar with Official Logo */}
      <Navbar
        activePage={page}
        onPlanTripClick={handleOpenPlanTrip}
        onSearchClick={() => {
          const el = document.getElementById('journeys');
          if (el) el.scrollIntoView({ behavior: 'smooth' });
        }}
      />

      {/* Main Expedition Flow with Intentional Visual Rhythm */}
      <Suspense fallback={<RouteFallback />}>
      {page === 'hotels' && <HotelsPage onEnquire={openEnquiry} />}

      {page === 'group-tours' && <GroupToursPage onPlanTrip={openEnquiry} />}

      {page === 'contact' && <ContactPage onPlanTrip={handleOpenPlanTrip} />}

      {page === 'journeys' && <JourneysPage onPlanTrip={handleOpenPlanTrip} />}

      {page === 'weekendEscapes' && <WeekendEscapesPage onPlanTrip={handleOpenPlanTrip} />}

      {page === 'weekendEscape' && <WeekendEscapeDetail slug={param} onPlanTrip={openEnquiry} />}

      {page === 'stories' && <StoriesPage />}

      {page === 'story' && <StoryDetail slug={param} onPlanTrip={handleOpenPlanTrip} />}

      {page === 'destinations' && <DestinationsIndex />}

      {page === 'destination' && <DestinationPage slug={param} onPlanTrip={openEnquiry} />}

      {page === 'legal' && (
        <LegalPage slug={param} onNavigate={(slug) => navigateTo(`/${slug}`)} />
      )}

      {page === 'notFound' && <NotFoundPage />}

      {/* The account area renders its own shell, header and session guard —
          it is a different context from the marketing site and deliberately
          does not carry the public nav. */}
      {page === 'account' && <AccountPage section={param} reference={extra} />}
      {page === 'auth' && <AuthPage mode={param} />}

      {page === 'journey' && (
        <JourneyPage journeyId={journeyId} onCheckAvailability={openEnquiry} />
      )}

      {page === 'about' && (
        <AboutPage
          onPlanTrip={handleOpenPlanTrip}
          onExploreJourneys={handleExploreJourneys}
          onWatchStory={handleWatchStories}
        />
      )}

      {/*
        * `band` asks the CMS whether a homepage section is switched on.
        *
        * Defaults to true for anything it does not recognise, so an API
        * outage, an unseeded database or a key nobody has added yet all
        * render the site exactly as it ships. Only a deliberate switch-off in
        * the CMS removes a band. See data/pageContent.js for why the answer
        * has to be available before first paint.
        */}
      {page === 'home' && <main>
        {/* 1. CINEMATIC HERO (85-95vh) */}
        {isSectionVisible('home', 'hero') && (
          <HeroSection
            activePage={page}
          onPlanTripClick={handleOpenPlanTrip}
            onSearchSubmit={handleSearchSubmit}
          />
        )}

        {/* 2. IVORY: the kinds of travel we do. Labels, not links — see the
            note in CategoryRail. */}
        {isSectionVisible('home', 'categoryRail') && (
          <CategoryRail />
        )}

        {/* 3. IVORY EDITORIAL: Handpicked Journeys (Interactive Hover Crossfade Index) */}
        {/* Routes to its own cards now — the "view all journeys" link the
            scroll handler served has been removed from the section. */}
        {isSectionVisible('home', 'handpicked') && (
          <HandpickedJourneys />
        )}

        {/* 4. FULL-WIDTH COVER: Journey of the Season (Spiti Valley) */}
        {/* "View the Journey" goes to the trip, not to an anchor further up
            the same page. */}
        {isSectionVisible('home', 'campaign') && (
          <CampaignBanner onExploreDeals={() => navigateTo('/journeys/bir-billing-trek')} />
        )}

        {/* 5. IVORY DESTINATIONS: Terrain Atlas Asymmetric Mosaic */}
        {isSectionVisible('home', 'whereToDisappear') && (
          <WhereToDisappear
            onSelectDestination={handleSelectDestination}
          />
        )}

        {/* 7. IVORY TRIBES: Group Expeditions Directory */}
        {isSectionVisible('home', 'groupTours') && (
          <GroupTours
            onJoinTour={(tour) => {
              handleSelectJourney({
                ...tour,
                location: tour.destination,
                elevation: '14,500 ft'
              });
            }}
            /* Was handleOpenPlanTrip: a "see all tours" button that opened an
               enquiry form instead of the group tours page. */
            onExploreAllGroups={() => navigateTo('/group-tours')}
          />
        )}

        {/* 8. DARK: the Chaufer difference, pinned 4-pillar ethos (50/50 split) */}
        {isSectionVisible('home', 'whyUs') && (
          <WhyUsStorytelling />
        )}

        {/* 10. IVORY JOURNAL: From the Trail Journal */}
        {isSectionVisible('home', 'journal') && (
          <TravelJournal />
        )}

        {/* 11. DARK CTA: Plan Your Journey Concierge */}
        {isSectionVisible('home', 'planYourEscape') && (
          <PlanYourEscape
            onOpenTripBuilder={handleOpenPlanTrip}
          />
        )}

        {/* 12. IVORY HUMAN STORY: Voices From The Trail */}
        {isSectionVisible('home', 'testimonials') && (
          <Testimonials />
        )}

        {/* 13. DARK STATS: Expedition Data Strip */}
        {isSectionVisible('home', 'trustStats') && (
          <TrustStats />
        )}

        {/* 14. IVORY NEWSLETTER: Monthly Trail Notes */}
        {isSectionVisible('home', 'newsletter') && (
          <Newsletter pageSlug="home" />
        )}
      </main>}

      {page === 'home' && <Footer />}
      </Suspense>

      {/* Interactive Modals */}
      <Suspense fallback={null}>
        <PlanMyTripModal
        isOpen={enquiry !== null}
        onClose={handleClosePlanTrip}
        interest={enquiry?.kind ? enquiry : null}
        source={enquiry?.source ?? 'plan_my_trip'}
      />

        <TravelerStoryModal isOpen={storyModalOpen} onClose={handleCloseStoryModal} />
      </Suspense>
    </div>
  );
}
