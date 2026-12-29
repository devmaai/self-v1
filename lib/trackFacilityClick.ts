// The GA4 property behind the site's Google Tag Manager container.
const GA_MEASUREMENT_ID = "G-PXX2TK6L5E";

/** Google Analytics allows letters, digits and underscores, up to 40 characters. */
export function facilityClickEventName(facilityName: string) {
  const slug = facilityName.toLowerCase().replace(/[^a-z0-9]+/g, "_").replace(/^_+|_+$/g, "");
  return `website_click_${slug}`.slice(0, 40);
}

/**
 * Counts a visitor leaving for a listed facility's own website. Google
 * Analytics gets two events per click: "facility_website_click" for every
 * facility together, and one named after the facility, for example
 * "website_click_700_block_storage", so each owner's clicks have their own
 * line in the standard Events report.
 */
export function trackFacilityWebsiteClick(facilityName: string, linkUrl: string) {
  const analyticsWindow = window as unknown as { dataLayer?: unknown[] };
  const dataLayer = (analyticsWindow.dataLayer = analyticsWindow.dataLayer ?? []);
  // Google's tag only reads commands pushed as an arguments object, not an array.
  function gtag(..._command: unknown[]) {
    // eslint-disable-next-line prefer-rest-params
    dataLayer.push(arguments);
  }
  const details = {
    send_to: GA_MEASUREMENT_ID,
    facility_name: facilityName,
    link_url: linkUrl,
  };
  gtag("event", "facility_website_click", details);
  gtag("event", facilityClickEventName(facilityName), details);
}
