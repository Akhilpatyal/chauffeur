import React, { useState, useEffect } from 'react';
import { Search, Phone, ArrowRight, Menu, X } from 'lucide-react';
import Logo from '../common/Logo';
import MobileMenu from './MobileMenu';
import { cn } from '../../utils/helpers';
import { navigateTo } from '../../router';
import { navFromCms } from '../../data/pageContent';

export default function Navbar({ onPlanTripClick, onSearchClick, activePage = 'home' }) {
  const [isScrolled, setIsScrolled] = useState(false);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  useEffect(() => {
    const handleScroll = () => {
      if (window.scrollY > 40) {
        setIsScrolled(true);
      } else {
        setIsScrolled(false);
      }
    };

    window.addEventListener('scroll', handleScroll, { passive: true });
    return () => window.removeEventListener('scroll', handleScroll);
  }, []);

  /*
   * `path` links are their own page; `anchor` links are homepage sections.
   *
   * Journeys, Weekend Escapes and Stories were anchors pointing at homepage
   * sections — Weekend Escapes went to the destinations grid, which was not
   * even the right content. All three now have real pages.
   */
  /*
   * The CMS answer wins, and this array is the fallback.
   *
   * Written this way round on purpose. The navigation is on every screen, so
   * making it depend on a network call would mean a failed fetch produces a
   * site with no way to get anywhere — by far the worst failure this feature
   * could introduce. `navFromCms` returns null until the fetch lands and null
   * forever if it never does, and the list below is what renders in both
   * cases.
   *
   * The consequence to be aware of: this component does not re-render when
   * the fetch arrives, so a desk change to the nav shows up on the next
   * navigation rather than mid-paint. That is the right trade for copy — see
   * the note in data/pageContent.js — and it is why the nav is also kept in
   * code rather than only in the CMS.
   */
  const navLinks = navFromCms() ?? [
    { name: 'Journeys', path: '/journeys' },
    { name: 'Weekend Escapes', path: '/weekend-escapes' },
    { name: 'Group Tours', path: '/group-tours' },
    { name: 'Hotels', path: '/hotels' },
    { name: 'Stories', path: '/stories' },
    { name: 'About', path: '/about' },
  ];

  /*
   * Which nav item to highlight for a given route key.
   *
   * The old check compared `link.path` to `/${activePage}`, which silently
   * failed for hyphenated routes (`weekendEscapes` is served at
   * `/weekend-escapes`) and never highlighted a detail page. Detail routes map
   * to their parent so the trail stays visible while reading one journey.
   */
  const ACTIVE_PATH_FOR_PAGE = {
    journeys: '/journeys',
    journey: '/journeys',
    weekendEscapes: '/weekend-escapes',
    weekendEscape: '/weekend-escapes',
    stories: '/stories',
    story: '/stories',
    'group-tours': '/group-tours',
    hotels: '/hotels',
    about: '/about',
  };
  const activePath = ACTIVE_PATH_FOR_PAGE[activePage] ?? null;

  const handleLinkClick = (e, link) => {
    if (e.metaKey || e.ctrlKey || e.shiftKey) return;
    e.preventDefault();
    setMobileMenuOpen(false);

    if (link.path) {
      navigateTo(link.path);
      return;
    }

    const target = document.getElementById(link.anchor);
    if (target) {
      target.scrollIntoView({ behavior: 'smooth' });
      return;
    }

    /* Section lives on the home page - go there first, then scroll */
    navigateTo('/');
    window.setTimeout(() => {
      document.getElementById(link.anchor)?.scrollIntoView({ behavior: 'smooth' });
    }, 180);
  };

  return (
    <>
      <header
        className={cn(
          'fixed top-0 left-0 right-0 z-40 transition-all duration-300',
          isScrolled
            ? 'bg-[#F4F1E8]/95 backdrop-blur-xl border-b border-[#DDD4C1] py-3 shadow-md text-[#003B24]'
            : 'bg-gradient-to-b from-black/70 via-black/30 to-transparent py-5 sm:py-6 text-white'
        )}
      >
        <div className="max-w-[1400px] mx-auto px-4 sm:px-6 lg:px-8 flex items-center justify-between">
          
          {/* Logo */}
          <a
            href="#"
            className="inline-flex min-h-[44px] items-center gap-3 rounded-md focus:outline-none focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-[#B89A5A]"
            onClick={(e) => {
              e.preventDefault();
              if (activePage !== 'home') {
                navigateTo('/');
                return;
              }
              window.scrollTo({ top: 0, behavior: 'smooth' });
            }}
          >
            <Logo
              variant={isScrolled ? 'dark' : 'light'}
              size="md"
              showTagline={false}
            />
          </a>

          {/* Nav Links */}
          <nav className="hidden lg:flex items-center gap-8 xl:gap-9">
            {navLinks.map((link) => (
              <a
                key={link.name}
                href={link.path || `/#${link.anchor}`}
                onClick={(e) => handleLinkClick(e, link)}
                className={cn(
                  'relative inline-flex min-h-[40px] items-center text-[14px] font-sans font-medium tracking-wide transition-all duration-300 hover:-translate-y-px hover:text-[#B89A5A]',
                  /* The box is 40px tall for the thumb, but the underline
                     belongs under the text, not at the bottom of the hit
                     area — hence the offset rather than bottom-0. */
                  'after:absolute after:bottom-[9px] after:left-0 after:h-px after:w-full after:bg-[#B89A5A] after:origin-left after:transition-transform after:duration-300 hover:after:scale-x-100',
                  link.path === activePath
                    ? 'after:scale-x-100 text-[#B89A5A]'
                    : 'after:scale-x-0',
                  isScrolled ? 'text-[#003B24]' : 'text-[#F4F1E8]'
                )}
                aria-current={link.path === activePath ? 'page' : undefined}
              >
                {link.name}
              </a>
            ))}
          </nav>

          {/* Right Action Bar */}
          <div className="hidden sm:flex items-center gap-5 xl:gap-6">
            {/* Search */}
            <button
              onClick={onSearchClick}
              className={cn(
                'inline-flex min-h-[40px] cursor-pointer items-center gap-1.5 text-[13px] font-sans font-medium transition-colors',
                isScrolled ? 'text-[#003B24] hover:text-[#075333]' : 'text-white/90 hover:text-white'
              )}
            >
              <Search className="w-3.5 h-3.5" />
              <span>Search</span>
            </button>

            {/* Contact */}
            <a
              href="/contact"
              onClick={(e) => handleLinkClick(e, { path: '/contact' })}
              className={cn(
                'inline-flex min-h-[40px] items-center gap-1.5 text-[13px] font-sans font-medium transition-colors',
                activePage === 'contact' ? 'text-[#B89A5A]' : '',
                isScrolled ? 'text-[#003B24] hover:text-[#075333]' : 'text-white/90 hover:text-white'
              )}
            >
              <Phone className="w-3.5 h-3.5" />
              <span>Contact</span>
            </a>

            {/* Plan a Journey button */}
            <button
              onClick={onPlanTripClick}
              className="inline-flex min-h-[42px] cursor-pointer items-center gap-1.5 rounded-lg bg-[#B89A5A] px-5 text-[12.5px] font-sans font-bold uppercase tracking-wide text-[#003B24] shadow-sm transition-colors hover:bg-[#A88849] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#B89A5A]"
            >
              <span>Plan a Journey</span>
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
          </div>

          {/* Mobile Menu Toggle */}
          <div className="flex sm:hidden items-center gap-2">
            {/* The primary call to action on a phone, and it was 28px tall.
                Now 40, which is also what the menu toggle beside it measures,
                so the two line up. */}
            <button
              onClick={onPlanTripClick}
              className="inline-flex min-h-[40px] items-center rounded-md bg-[#B89A5A] px-4 text-[13px] font-bold text-[#003B24] transition-colors hover:bg-[#A88849] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#B89A5A]"
            >
              Plan
            </button>
            <button
              onClick={() => setMobileMenuOpen(!mobileMenuOpen)}
              className={cn(
                'p-2 rounded-lg',
                isScrolled ? 'text-[#003B24]' : 'text-white'
              )}
            >
              {mobileMenuOpen ? <X className="w-6 h-6" /> : <Menu className="w-6 h-6" />}
            </button>
          </div>

        </div>
      </header>

      {/* Mobile Drawer */}
      <MobileMenu
        isOpen={mobileMenuOpen}
        onClose={() => setMobileMenuOpen(false)}
        navLinks={navLinks}
        onLinkClick={handleLinkClick}
        onPlanTripClick={onPlanTripClick}
      />
    </>
  );
}
