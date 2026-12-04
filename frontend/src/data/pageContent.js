/*
 * THE WORDS AROUND THE CATALOGUE, WHEN THE DESK HAS CHANGED THEM.
 *
 * Every section on this site ships with its copy compiled into the bundle, and
 * that stays true. This module is the override layer: if the CMS has a page
 * record with a headline, that headline wins; if it does not, the component
 * renders what it has always rendered.
 *
 * WHY EVERY HELPER RETURNS null RATHER THAN A STRING
 *
 * So the caller can write `heading ?? 'Handpicked journeys'` and keep its
 * default where the default already lives — next to the markup that uses it.
 * The alternative is this file holding a copy of every headline on the site,
 * which means two sources for every sentence and a guarantee that the next
 * person to edit the JSX creates a contradiction nobody notices.
 *
 * The rule that falls out of that: an empty string is never an override. The
 * admin converts a cleared input to null for exactly this reason, so clearing
 * a field is how an editor reverts to the shipped wording.
 *
 * WHY A MODULE-LEVEL STORE AND NOT CONTEXT
 *
 * Same reason as availability.js, which this deliberately mirrors: the answer
 * is read by components at every depth, it changes at most once per session,
 * and threading a provider through would mean touching every section to add a
 * hook that almost never fires. A section calls `sectionFor` and gets an
 * answer or null.
 *
 * The cost of that choice is honest: nothing re-renders when the fetch lands
 * mid-paint. That is acceptable here because this is copy, not availability —
 * a headline arriving a beat late is invisible, whereas a booking button
 * appearing late is not, which is why availability is fetched eagerly and this
 * is not.
 */

const STORE_KEY = 'chaufer_page_content';

/*
 * WHY THIS IS READ FROM localStorage BEFORE THE FETCH LANDS
 *
 * Copy can arrive late without anyone noticing — a headline that changes a
 * beat after paint is invisible. A *section* cannot: switching one off after
 * the page has drawn means a band vanishing under the reader, which is the
 * layout shift lib/content.js exists to avoid (it measured 0.272 on /journeys,
 * where 0.25 is already "poor").
 *
 * So the last answer the API gave this browser is read back synchronously at
 * module load, before React renders anything, and the fetch only refreshes it
 * for next time. A band switched off in the CMS therefore disappears from the
 * visitor's next page load, not mid-view.
 *
 * The honest limit: on a browser that has never loaded this site, there is
 * nothing to read back, so a band hidden in the CMS still renders once. Fixing
 * that properly needs the HTML rendered on the server, which this site is not.
 */
function restore() {
  try {
    const raw = window.localStorage.getItem(STORE_KEY);
    const parsed = raw ? JSON.parse(raw) : null;
    return parsed && typeof parsed === 'object' ? parsed : {};
  } catch {
    /* Private mode, a full quota, or a half-written value from an interrupted
     * load. All of them mean the same thing: no override, ship the bundle. */
    return {};
  }
}

let pages = typeof window === 'undefined' ? {} : restore();

/*
 * Hand the API's answer over. Called once from the content bootstrap.
 *
 * Replaces rather than merges: a page the desk has deleted or unpublished
 * should stop overriding, and merging would leave its copy in place forever
 * with nothing in the CMS to explain where the words were coming from.
 */
export function applyPages(fromApi) {
  if (!fromApi || typeof fromApi !== 'object') return;
  pages = fromApi;

  try {
    window.localStorage.setItem(STORE_KEY, JSON.stringify(fromApi));
  } catch {
    /* Storage being unavailable costs us the pre-paint read on the next load,
     * nothing more. It must never break the fetch that just succeeded. */
  }
}

const EMPTY = Object.freeze({});

/* Treats "" and whitespace as absent, which is what makes a cleared admin
 * field revert instead of blanking a heading. */
const clean = (value) => {
  if (typeof value !== 'string') return null;
  const trimmed = value.trim();
  return trimmed.length > 0 ? trimmed : null;
};

/*
 * The hero overrides for a page, as a flat object of nullable strings.
 *
 * Always an object, never null, so a caller can destructure it without
 * guarding — `const { headline } = heroFor('about')` is the usage, and making
 * that line crash on a page nobody has edited would be a poor trade for
 * saving an object allocation.
 */
export function heroFor(slug) {
  const hero = pages[slug]?.hero;
  if (!hero) return EMPTY;

  return {
    eyebrow: clean(hero.eyebrow),
    headline: clean(hero.headline),
    headlineAccent: clean(hero.headlineAccent),
    subheadline: clean(hero.subheadline),
    ctaLabel: clean(hero.ctaLabel),
    ctaHref: clean(hero.ctaHref),
    image: clean(hero.image),
    imageAlt: clean(hero.imageAlt),
  };
}

/*
 * The copy overrides for one band of one page.
 *
 * Returns an empty object both when the desk has not edited the band and when
 * the page itself is not in the CMS, because to a component those are the same
 * situation: there is no override, render the default.
 */
export function sectionFor(slug, key) {
  const section = pages[slug]?.sections?.[key];
  if (!section) return EMPTY;

  return {
    eyebrow: clean(section.eyebrow),
    heading: clean(section.heading),
    subheading: clean(section.subheading),
    ctaLabel: clean(section.ctaLabel),
  };
}

/*
 * Whether a band should render at all.
 *
 * DEFAULTS TO TRUE, AND THAT DIRECTION IS DELIBERATE.
 *
 * Unlike availability — where an unknown trip must fail closed, because
 * advertising a trip nobody meant to sell costs a refund and an apology — an
 * unknown section must fail open. The failure modes are not symmetrical: a
 * missing page record here would otherwise blank the entire homepage the first
 * time the API was unreachable, and a site that renders its shipped copy is
 * strictly better than a site that renders nothing.
 *
 * Hiding a section is therefore only ever something the desk did on purpose.
 */
export function isSectionVisible(slug, key) {
  const page = pages[slug];
  if (!page?.sections) return true;

  const section = page.sections[key];
  /* The API omits hidden sections from the map entirely — see Page's
   * `sectionMap`. So a key that is present on a page we know about, with a
   * sections map we have, and is missing from that map, was switched off. */
  if (section) return true;

  /* Only trust that reasoning for pages whose section list we actually
   * received. An empty map means the record has no sections seeded yet, which
   * is not the same as every section being hidden. */
  return Object.keys(page.sections).length === 0;
}

/*
 * The navbar, when the desk has changed it.
 *
 * Returns null rather than a default list, so Navbar keeps its own array as
 * the fallback and the site's navigation does not depend on a network call.
 */
export function navFromCms() {
  const entries = Object.values(pages)
    .filter((page) => clean(page.navLabel) && clean(page.path))
    .sort((a, b) => (a.navOrder ?? 100) - (b.navOrder ?? 100))
    .map((page) => ({ name: page.navLabel.trim(), path: page.path.trim() }));

  return entries.length > 0 ? entries : null;
}

/* The SEO block for a page, for lib/seo.js to prefer over its own table. */
export function seoFor(slug) {
  const seo = pages[slug]?.seo;
  if (!seo) return EMPTY;
  return {
    title: clean(seo.title),
    description: clean(seo.description),
    ogImage: clean(seo.ogImage),
  };
}
