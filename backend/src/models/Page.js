import mongoose from 'mongoose';
import { contentPlugin } from './contentBase.js';

const { Schema } = mongoose;

/*
 * A PAGE OF THE WEBSITE, AS THE DESK SEES IT.
 *
 * The other content collections are a catalogue: a journey, a stay, a
 * testimonial. None of them is a page. That gap is why the CMS could edit a
 * journey's price but not the headline above the grid it sits in, and why
 * every rebrand so far has been a developer editing JSX.
 *
 * This collection is the other half: one record per route in the navbar, so
 * the sidebar mirrors the site and the desk can rewrite the words around the
 * catalogue without a deploy.
 *
 * WHAT IS EDITABLE HERE, AND WHAT IS DELIBERATELY NOT
 *
 * The hero, the section headings and the SEO block. That is the copy that
 * actually goes stale — the words a visitor reads first and the words Google
 * reads. It is not a page builder: nobody can add a section, reorder the page
 * or change a layout from here, because the sections are React components with
 * their own data requirements and a free-form block list would let the desk
 * build a page the code cannot render.
 *
 * What the desk CAN do per section is retitle it and hide it. Hiding is the
 * valuable one and the reason `visible` exists: when a season ends, the honest
 * move is to take the departures rail off the homepage, and waiting for a
 * developer to do that is how a site ends up advertising a trip it is not
 * running.
 *
 * NOTHING HERE IS LOAD-BEARING
 *
 * Every field is optional and every consumer falls back to the copy compiled
 * into the bundle. A page record that does not exist, or an empty headline, is
 * not a blank hero — it is the hardcoded hero, same as today. This is the same
 * bargain as availability.js: the API is an override, not a dependency, and a
 * site that renders last month's words beats one that renders none.
 */

/*
 * One section of a page.
 *
 * `key` is the contract with the frontend. It matches the lookup the component
 * makes (`sectionFor('home', 'whyUs')`), which is why it is immutable from the
 * admin: renaming it would not move a section, it would silently orphan one.
 */
const sectionSchema = new Schema(
  {
    key: { type: String, required: true, trim: true, maxlength: 60 },
    /* Shown in the admin so an editor knows which band of the page this is,
     * without having to recognise it from the key. */
    label: { type: String, trim: true, maxlength: 120 },
    eyebrow: { type: String, trim: true, maxlength: 120, default: null },
    heading: { type: String, trim: true, maxlength: 240, default: null },
    subheading: { type: String, trim: true, maxlength: 600, default: null },
    ctaLabel: { type: String, trim: true, maxlength: 80, default: null },
    /*
     * Default true, because a section added to this list by a seed or a
     * migration is one the page already renders. Defaulting to false would
     * make deploying the migration blank the homepage — the opposite of the
     * fail-safe direction, since here the safe state is "show what the code
     * has always shown".
     */
    visible: { type: Boolean, default: true },
  },
  { _id: false },
);

const pageSchema = new Schema({
  /* The nav label. Separate from `seo.title` because "Weekend Escapes" in the
   * navbar and "Weekend trips from Delhi & Chandigarh | Chaufer" in the tab
   * are different jobs and sharing one field does both badly. */
  title: { type: String, required: true, trim: true, maxlength: 160 },

  /* The route this page is served at, e.g. /weekend-escapes. Kept alongside
   * the slug so the admin can link straight to the live page for preview, and
   * so a reader of this record does not have to know the slug-to-path rule. */
  path: { type: String, trim: true, maxlength: 160, default: null },

  /* Where it sits in the navbar. Null means it has a page but no nav entry —
   * true of the homepage and of the legal pages. */
  navLabel: { type: String, trim: true, maxlength: 60, default: null },
  navOrder: { type: Number, default: 100 },

  hero: {
    eyebrow: { type: String, trim: true, maxlength: 120, default: null },
    headline: { type: String, trim: true, maxlength: 240, default: null },
    /* The second line of a two-line hero. The homepage sets these separately
     * because it renders them at different weights. */
    headlineAccent: { type: String, trim: true, maxlength: 240, default: null },
    subheadline: { type: String, trim: true, maxlength: 800, default: null },
    ctaLabel: { type: String, trim: true, maxlength: 80, default: null },
    ctaHref: { type: String, trim: true, maxlength: 300, default: null },
    image: { type: String, default: null },
    imageAlt: { type: String, trim: true, maxlength: 300, default: null },
  },

  /* A paragraph under the hero, where a page has one. */
  intro: { type: String, trim: true, maxlength: 2000, default: null },

  sections: { type: [sectionSchema], default: [] },
});

/*
 * `contentPlugin` brings slug, status, seo and timestamps, which is most of
 * what this needs. It also brings `availability`, which is meaningless on a
 * page — a page is not a thing you book. Rather than fork the plugin, the
 * field is left unused and simply not offered in the admin form, which is the
 * smaller lie of the two: an unused subdocument costs nothing, and a second
 * near-identical plugin would be one more place for the shared behaviour
 * (publicFilter, the listing indexes, the toJSON transform) to drift.
 */
contentPlugin(pageSchema, { searchFields: ['title', 'hero.headline', 'intro'] });

pageSchema.index({ status: 1, navOrder: 1 });

/*
 * The sections a page has, as a map, with hidden ones dropped.
 *
 * A map rather than the array because every caller looks a section up by key
 * and none of them iterates: the frontend asks "what should the Why Us band
 * say", not "what is section four". Dropping hidden sections here means no
 * component has to remember to check `visible` — a forgotten check would
 * render a section the desk switched off, and that failure is invisible in
 * review because the section looks fine.
 */
pageSchema.methods.sectionMap = function sectionMap() {
  const out = {};
  for (const section of this.sections ?? []) {
    if (!section.visible) continue;
    out[section.key] = {
      eyebrow: section.eyebrow ?? null,
      heading: section.heading ?? null,
      subheading: section.subheading ?? null,
      ctaLabel: section.ctaLabel ?? null,
    };
  }
  return out;
};

export const Page = mongoose.models.Page ?? mongoose.model('Page', pageSchema);
export default Page;
