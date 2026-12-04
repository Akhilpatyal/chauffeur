/*
 * THE SHAPE OF THE WEBSITE: one entry per route, listing the bands it renders.
 *
 * This is the structural half of the page CMS and the only place that knows
 * the site has seven pages and which sections sit on each. The seed reads it
 * to create the records, the admin reads nothing from it (the records carry
 * their own labels), and the frontend matches on `key`.
 *
 * WHY THE KEYS MATTER MORE THAN ANYTHING ELSE HERE
 *
 * A key is a contract with a React component: `WhyUsStorytelling` asks for
 * `whyUs` and renders its own compiled-in copy when there is no answer.
 * Renaming a key does not move a section's copy, it abandons it — the old
 * record keeps copy nothing reads and the component silently falls back. So
 * keys are append-only. Changing what a band is called is a change to `label`,
 * which is free.
 *
 * WHY THERE IS NO COPY IN HERE
 *
 * Almost every field is left out, which means the records are seeded empty and
 * every section renders exactly what it renders today. That is deliberate:
 * duplicating the live copy into this file would create two sources for the
 * same sentence and guarantee they diverge the first time somebody edits the
 * JSX. The record is an override. Empty means "no override", not "blank page".
 *
 * The two exceptions are the newsletter and testimonial bands, whose copy
 * already lives in props rather than in markup. Those are seeded with their
 * real text so an editor opening the page sees something to edit instead of a
 * column of empty inputs with no clue what they control.
 */

/* Shorthand, so the tables below stay readable. */
const s = (key, label, extra = {}) => ({ key, label, visible: true, ...extra });

export const PAGE_DEFINITIONS = [
  {
    slug: 'home',
    legacyId: 'page-home',
    title: 'Home',
    path: '/',
    /* No nav entry: the logo is the link home, as on every site. */
    navLabel: null,
    navOrder: 0,
    /*
     * `travelByFeeling` and `communityStories` are deliberately absent.
     *
     * Both components exist under components/sections, but App.jsx does not
     * render either of them on the homepage, so listing them here would offer
     * the desk two bands whose edits could never appear anywhere. If they are
     * ever put back on the page, add the keys back with exactly these spellings
     * — the components already read them.
     */
    sections: [
      s('hero', 'Hero'),
      s('categoryRail', 'Category rail'),
      s('handpicked', 'Handpicked journeys'),
      s('campaign', 'Campaign banner'),
      s('whereToDisappear', 'Where to disappear'),
      s('groupTours', 'Group tours'),
      s('whyUs', 'Why us'),
      s('trustStats', 'Pillars'),
      s('testimonials', 'Testimonials', {
        eyebrow: 'VOICES OF CHAUFER',
        subheading: 'Real experiences. Honest reflections. Memories made along the way.',
      }),
      s('journal', 'Travel journal'),
      s('newsletter', 'Newsletter', {
        eyebrow: 'THE CHAUFER LETTER',
        heading: 'A little more world, in your inbox.',
        subheading:
          'Travel inspiration, remarkable places and stories worth discovering. Delivered once a month.',
      }),
      s('planYourEscape', 'Plan your escape'),
    ],
  },
  {
    slug: 'journeys',
    legacyId: 'page-journeys',
    title: 'Journeys',
    path: '/journeys',
    navLabel: 'Journeys',
    navOrder: 1,
    sections: [s('hero', 'Hero'), s('filters', 'Filter bar'), s('grid', 'Journey grid')],
  },
  {
    slug: 'weekend-escapes',
    legacyId: 'page-weekend-escapes',
    title: 'Weekend Escapes',
    path: '/weekend-escapes',
    navLabel: 'Weekend Escapes',
    navOrder: 2,
    sections: [s('hero', 'Hero'), s('grid', 'Escapes grid'), s('planYourEscape', 'Plan your escape')],
  },
  {
    slug: 'group-tours',
    legacyId: 'page-group-tours',
    title: 'Group Tours',
    path: '/group-tours',
    navLabel: 'Group Tours',
    navOrder: 3,
    sections: [s('hero', 'Hero'), s('filters', 'Filter bar'), s('grid', 'Tour grid')],
  },
  {
    slug: 'hotels',
    legacyId: 'page-hotels',
    title: 'Hotels',
    path: '/hotels',
    navLabel: 'Hotels',
    navOrder: 4,
    sections: [s('hero', 'Hero'), s('filters', 'Filter bar'), s('grid', 'Stays grid')],
  },
  {
    slug: 'stories',
    legacyId: 'page-stories',
    title: 'Stories',
    path: '/stories',
    navLabel: 'Stories',
    navOrder: 5,
    sections: [s('hero', 'Hero'), s('grid', 'Story grid'), s('newsletter', 'Newsletter')],
  },
  {
    slug: 'about',
    legacyId: 'page-about',
    title: 'About',
    path: '/about',
    navLabel: 'About',
    navOrder: 6,
    sections: [
      s('hero', 'Hero'),
      s('story', 'Our story'),
      s('whyUs', 'Why us'),
      s('team', 'Team'),
      s('planYourEscape', 'Plan your escape'),
    ],
  },
];

export const PAGE_SLUGS = PAGE_DEFINITIONS.map((page) => page.slug);

/*
 * The section keys a given page is allowed to have.
 *
 * Used by the seed to add bands introduced after a page was first created, and
 * worth exporting so a test can assert that the frontend asks for keys that
 * exist. A component looking up a key no page defines is not a crash — it
 * falls back — which is exactly why it needs a test: the failure is a section
 * that quietly stops being editable, and nobody notices until an editor
 * reports that their change did nothing.
 */
export function sectionKeysFor(slug) {
  const page = PAGE_DEFINITIONS.find((entry) => entry.slug === slug);
  return page ? page.sections.map((section) => section.key) : [];
}
