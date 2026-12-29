// The GA4 property behind the site's Google Tag Manager container.
const GA_MEASUREMENT_ID = "G-PXX2TK6L5E";

/**
 * Counts a visitor leaving for a listed facility's own website. Shows in
 * Google Analytics as the event "facility_website_click", with the
 * facility's address in the standard "Link URL" dimension.
 */
export function trackFacilityWebsiteClick(facilityName: string, linkUrl: string) {
  const analyticsWindow = window as unknown as { dataLayer?: unknown[] };
  const dataLayer = (analyticsWindow.dataLayer = analyticsWindow.dataLayer ?? []);
  // Google's tag only reads commands pushed as an arguments object, not an array.
  function gtag(..._command: unknown[]) {
    // eslint-disable-next-line prefer-rest-params
    dataLayer.push(arguments);
  }
  gtag("event", "facility_website_click", {
    send_to: GA_MEASUREMENT_ID,
    facility_name: facilityName,
    link_url: linkUrl,
  });
}
