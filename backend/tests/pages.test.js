import { startTestApp, stopTestApp, clearCollections, createAdmin, signIn } from './helpers/app.js';
import { Page } from '../src/models/Page.js';
import { PAGE_DEFINITIONS, sectionKeysFor } from '../src/config/pages.js';

/*
 * The page CMS.
 *
 * The behaviour worth protecting is the fallback contract, because it is the
 * one thing the whole design rests on and the one thing that is invisible when
 * it breaks: an unedited field must come back as null so the frontend uses the
 * copy compiled into its bundle. A regression that returned '' instead would
 * not throw anywhere — it would quietly blank a heading on the live site.
 *
 * The other is that hidden sections are omitted rather than flagged. A client
 * that forgets to check a flag renders a band somebody deliberately took down,
 * and that failure looks completely normal in review.
 */
let app;

beforeAll(async () => {
  app = await startTestApp();
});

afterAll(async () => {
  await stopTestApp(app);
});

beforeEach(async () => {
  await clearCollections();
  await createAdmin();
});

async function makePage(overrides = {}) {
  return Page.create({
    slug: 'home',
    title: 'Home',
    path: '/',
    status: 'published',
    sections: [
      { key: 'hero', label: 'Hero', visible: true },
      { key: 'whyUs', label: 'Why us', visible: true },
    ],
    ...overrides,
  });
}

describe('the section map', () => {
  it('leaves out a section the editor switched off', async () => {
    const page = await makePage({
      sections: [
        { key: 'hero', label: 'Hero', visible: true },
        { key: 'whyUs', label: 'Why us', visible: false },
      ],
    });

    const map = page.sectionMap();
    expect(map.hero).toBeDefined();
    /* Absent, not `{ visible: false }`. A client cannot forget a check it
     * never has to make. */
    expect(map.whyUs).toBeUndefined();
  });

  it('keeps an unedited section with null copy rather than empty strings', async () => {
    const page = await makePage();
    const map = page.sectionMap();

    /* The fallback contract: null means "no override". An empty string would
     * be an override to nothing, which renders a band with no heading. */
    expect(map.hero.heading).toBeNull();
    expect(map.hero.eyebrow).toBeNull();
    expect(map.hero.subheading).toBeNull();
  });
});

describe('the public page-content endpoint', () => {
  it('returns hero, sections and nav position keyed by slug', async () => {
    await makePage({
      navLabel: null,
      hero: { headline: 'Beyond the', headlineAccent: 'EXTRAORDINARY' },
    });
    await Page.create({
      slug: 'about',
      title: 'About',
      path: '/about',
      navLabel: 'About',
      navOrder: 6,
      status: 'published',
      sections: [{ key: 'hero', label: 'Hero', visible: true }],
    });

    const response = await app.inject({ method: 'GET', url: '/api/v1/page-content' });
    expect(response.statusCode).toBe(200);

    const { data } = response.json();
    expect(data.home.hero.headline).toBe('Beyond the');
    expect(data.home.hero.headlineAccent).toBe('EXTRAORDINARY');
    /* Untouched hero fields come back null, for the frontend to fall back on. */
    expect(data.home.hero.subheadline).toBeNull();
    expect(data.about.navLabel).toBe('About');
    expect(data.about.navOrder).toBe(6);
  });

  it('leaves out an unpublished page entirely', async () => {
    await makePage({ status: 'draft' });

    const response = await app.inject({ method: 'GET', url: '/api/v1/page-content' });
    /* Unpublishing a page must stop it overriding the site's own copy, not
     * merely hide it from the admin list. */
    expect(response.json().data.home).toBeUndefined();
  });
});

describe('editing a page from the admin', () => {
  it('saves hero copy and a hidden section', async () => {
    const session = await signIn(app);
    const page = await makePage();

    const response = await app.inject({
      method: 'PUT',
      url: `/api/v1/admin/content/pages/${page._id}`,
      headers: { authorization: `Bearer ${session.accessToken}` },
      payload: {
        title: 'Home',
        hero: { headline: 'A new headline' },
        sections: [
          { key: 'hero', label: 'Hero', visible: true },
          { key: 'whyUs', label: 'Why us', heading: 'Why travel with us', visible: false },
        ],
      },
    });

    expect(response.statusCode).toBe(200);

    const saved = await Page.findById(page._id);
    expect(saved.hero.headline).toBe('A new headline');

    const whyUs = saved.sections.find((section) => section.key === 'whyUs');
    expect(whyUs.visible).toBe(false);
    expect(whyUs.heading).toBe('Why travel with us');

    /* Switched off, so it is gone from what the site reads — even though the
     * copy is still stored and will come back when it is switched on. */
    expect(saved.sectionMap().whyUs).toBeUndefined();
  });

  it('accepts null to clear a headline back to the built-in copy', async () => {
    const session = await signIn(app);
    const page = await makePage({ hero: { headline: 'Something the desk typed' } });

    const response = await app.inject({
      method: 'PUT',
      url: `/api/v1/admin/content/pages/${page._id}`,
      headers: { authorization: `Bearer ${session.accessToken}` },
      payload: { title: 'Home', hero: { headline: null } },
    });

    expect(response.statusCode).toBe(200);

    /* Clearing a field is the only undo an editor has. If null were rejected
     * or ignored, the save would appear to succeed and change nothing. */
    const saved = await Page.findById(page._id);
    expect(saved.hero.headline).toBeNull();
  });
});

describe('the page definitions', () => {
  it('gives every navbar page a path and a unique slug', () => {
    const slugs = PAGE_DEFINITIONS.map((page) => page.slug);
    expect(new Set(slugs).size).toBe(slugs.length);

    for (const page of PAGE_DEFINITIONS) {
      expect(page.path).toMatch(/^\//);
      /* A nav entry with no route is a link to nowhere. */
      if (page.navLabel) expect(page.path.length).toBeGreaterThan(1);
    }
  });

  it('gives every page a hero section', () => {
    /* Every page in the navbar renders a hero, and the hero is the main thing
     * this feature exists to let the desk edit. A page seeded without one
     * would silently have an uneditable headline. */
    for (const page of PAGE_DEFINITIONS) {
      expect(sectionKeysFor(page.slug)).toContain('hero');
    }
  });

  it('has no duplicate section keys within a page', () => {
    /* A duplicate key makes `sectionMap` drop one silently — last write wins —
     * so an editor's change to the first copy of the band would do nothing. */
    for (const page of PAGE_DEFINITIONS) {
      const keys = sectionKeysFor(page.slug);
      expect(new Set(keys).size).toBe(keys.length);
    }
  });
});
