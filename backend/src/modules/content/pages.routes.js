import { Page } from '../../models/Page.js';
import { perAddressKey } from '../../lib/rateLimitKeys.js';

/*
 * EVERY PAGE'S COPY, AS ONE MAP.
 *
 * The generic `/pages` endpoint the registry generates returns a paginated
 * list of the projection in LIST_FIELDS — slug, title, path, nav position. It
 * is the right shape for the admin sidebar and the wrong shape for the site,
 * which needs the hero and the section copy for the page it is rendering,
 * before it renders it.
 *
 * WHY ALL SEVEN PAGES RATHER THAN THE ONE BEING VIEWED
 *
 * Because the alternative is a round trip on every navigation, to save
 * kilobytes. The whole payload is seven heroes and about sixty short strings —
 * smaller than one of the photographs on the page it describes. Fetching it
 * once at boot means an internal navigation renders edited copy immediately
 * instead of flashing the bundled wording and then correcting itself, which is
 * the one artefact that would make this feature look broken.
 *
 * It also makes the navbar possible: the nav is rendered on every route and
 * assembled from all the pages at once, so a per-page endpoint could not feed
 * it without fetching all of them anyway.
 *
 * WHAT HIDDEN SECTIONS LOOK LIKE HERE
 *
 * They are absent. A section the desk switched off is not sent with a flag for
 * the client to check, because a client that forgets the check renders a band
 * somebody deliberately took down, and that failure is invisible in review —
 * the band looks fine. Omitting it makes the mistake impossible rather than
 * merely discouraged.
 */
export default async function pageContentRoutes(fastify) {
  fastify.get(
    '/page-content',
    {
      config: {
        rateLimit: {
          max: 240,
          timeWindow: '1 minute',
          keyGenerator: (request) => perAddressKey('page-content', request),
        },
      },
      schema: {
        tags: ['public'],
        summary: 'Editable copy for every page, keyed by slug',
        description:
          'Hero, intro, SEO and per-section copy for each published page, plus its navbar ' +
          'label and position. Sections the editor has switched off are omitted rather than ' +
          'flagged. Every field may be null, meaning the site should use the wording compiled ' +
          'into its own bundle — this endpoint is an override layer, not a source of truth.',
        response: { 200: { description: 'Page copy by slug', type: 'object' } },
      },
    },
    async (_request, reply) => {
      /* Documents rather than `.lean()`: `sectionMap()` is a method, and the
       * seven records here make hydration irrelevant next to the clarity of
       * having one definition of "which sections are visible" instead of the
       * same rule written out twice. (availability.routes.js makes the
       * opposite trade, and says so, because it reads every journey, stay and
       * tour on a hot path.) */
      const records = await Page.find(Page.publicFilter()).sort({ navOrder: 1 });

      const data = {};
      for (const page of records) {
        const hero = page.hero ?? {};

        data[page.slug] = {
          title: page.title ?? null,
          path: page.path ?? null,
          navLabel: page.navLabel ?? null,
          navOrder: page.navOrder ?? 100,
          hero: {
            eyebrow: hero.eyebrow ?? null,
            headline: hero.headline ?? null,
            headlineAccent: hero.headlineAccent ?? null,
            subheadline: hero.subheadline ?? null,
            ctaLabel: hero.ctaLabel ?? null,
            ctaHref: hero.ctaHref ?? null,
            image: hero.image ?? null,
            imageAlt: hero.imageAlt ?? null,
          },
          intro: page.intro ?? null,
          sections: page.sectionMap(),
          seo: {
            title: page.seo?.title ?? null,
            description: page.seo?.description ?? null,
            ogImage: page.seo?.ogImage ?? null,
          },
        };
      }

      /* Same minute as availability: an editor who changes a headline expects
       * to see it on the site, not after the next deploy. */
      reply.header('cache-control', 'public, max-age=60, stale-while-revalidate=300');
      return { data };
    },
  );
}
