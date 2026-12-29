import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import StorageStateLinks from "@/components/sections/StorageStateLinks";
import CityStorageResults, { type CityStorageFacility } from "@/components/sections/CityStorageResults";
import StorageLocationSearch from "@/components/sections/StorageLocationSearch";
import { CITY_COORDINATES } from "@/lib/cityCoordinates";
import { CITY_STATES, CITY_NAME_OVERRIDES, cityNameFromSlug, isCityPublished } from "@/lib/cityStates";
import { US_STATE_NAMES } from "@/lib/usStates";
import { STATE_PAGE_SLUGS } from "@/lib/storageSearchLookup";
import { getCitySeoContent, fillPricePlaceholder, type CitySeoBlock } from "@/lib/citySeoContent";
import { getStorageRows, priceNumber } from "@/lib/liveStorageData";
import { findOwnerListing } from "@/lib/ownerListings";
import { breadcrumbListSchema } from "@/lib/schema";
import { CITY_IMAGES } from "@/lib/cityImages";
import type React from "react";
import StateZipSearch from "@/components/sections/StateZipSearch";
import CityQuoteForm from "@/components/sections/CityQuoteForm";
import CityContentSections from "@/components/sections/CityContentSections";
import { CITY_PAGE_CONTENT, buildCityPageContent } from "@/lib/cityPageContent";

// Turns [label](/path) markup in hand-written copy into internal links.
function renderInline(text: string, keyPrefix: string): React.ReactNode[] {
  const parts: React.ReactNode[] = [];
  const pattern = /\[([^\]]+)\]\((\/[^)]*)\)/g;
  let last = 0;
  let match: RegExpExecArray | null;
  while ((match = pattern.exec(text))) {
    if (match.index > last) parts.push(text.slice(last, match.index));
    parts.push(<Link key={`${keyPrefix}-${match.index}`} href={match[2]}>{match[1]}</Link>);
    last = match.index + match[0].length;
  }
  if (last < text.length) parts.push(text.slice(last));
  return parts;
}

function stripLinks(text: string): string {
  return text.replace(/\[([^\]]+)\]\([^)]*\)/g, "$1");
}

function slugToName(slug: string): string {
  return cityNameFromSlug(slug);
}

// Next.js requires a literal number here for its static route-segment-config
// analysis — it cannot be an imported constant. Keep in sync with
// STORAGE_DATA_REVALIDATE in lib/liveStorageData.ts.
export const revalidate = 604800;

function renderBlocks(blocks: CitySeoBlock[], fillPrice: (text: string) => string, keyPrefix: string) {
  return blocks.map((block, index) => {
    const key = `${keyPrefix}-${index}`;
    if (block.type === "p") return <p key={key}>{fillPrice(block.text)}</p>;
    const items = block.items.map((item, itemIndex) => <li key={`${key}-${itemIndex}`}>{fillPrice(item)}</li>);
    return block.type === "ul" ? <ul key={key}>{items}</ul> : <ol key={key}>{items}</ol>;
  });
}

function blocksToPlainText(blocks: CitySeoBlock[], fillPrice: (text: string) => string): string {
  return blocks
    .map((block) => (block.type === "p" ? fillPrice(block.text) : block.items.map(fillPrice).join(" ")))
    .join(" ");
}

type FacilityUnit = {
  size: string;
  price: string;
  regularPrice: string;
  quantity: string;
  features: string[];
};

type Facility = {
  name: string;
  address: string;
  units: FacilityUnit[];
  href: string;
  city: string;
  state: string;
  distanceMiles: number;
  isNearby: boolean;
  latitude: number;
  longitude: number;
  streetAddress: string;
  postalCode: string;
  facilityUrl: string;
  website?: string;
  phone?: string;
  accessHours?: string;
};

// Maps the sheet's free-text amenities to the filter keys used on the page.
function unitFeatures(size: string, amenities: string, vehicle: string): string[] {
  const list = amenities.toLowerCase();
  const features: string[] = [];
  if (list.includes("climate controlled") || list.includes("heated") || list.includes("air cooled")) features.push("climate");
  if (list.includes("drive up") || list.includes("outdoor access")) features.push("drive-up");
  if (list.includes("interior")) features.push("indoor");
  if (list.includes("1st floor") || list.includes("drive up")) features.push("ground-floor");
  const [width, length] = (size.match(/\d+(\.\d+)?/g) ?? []).map(Number);
  if (vehicle || list.includes("vehicle") || list.includes("pull-through") || (width >= 10 && length >= 20)) features.push("vehicle");
  return features;
}

const LOCAL_RADIUS_MILES = 15;
// Scrapes can include nearby facilities that selfstorage.com bundles into a
// city search. Widen only those cities so the scraped listings appear
// alongside the local ones: Lake City -> High Springs / Alachua,
// Junction City -> Manhattan, Midwest City -> far north Edmond.
const CITY_RADIUS_MILES: Record<string, number> = { "lake-city": 40, "junction-city": 20, "midwest-city": 16 };
const FALLBACK_RESULT_COUNT = 12;

function milesBetween(center: { latitude: number; longitude: number }, latitude: number, longitude: number) {
  const latitudeDelta = ((latitude - center.latitude) * Math.PI) / 180;
  const longitudeDelta = ((longitude - center.longitude) * Math.PI) / 180;
  const latitudeRadians = (center.latitude * Math.PI) / 180;
  const targetLatitudeRadians = (latitude * Math.PI) / 180;
  const haversine = Math.sin(latitudeDelta / 2) ** 2
    + Math.cos(latitudeRadians) * Math.cos(targetLatitudeRadians) * Math.sin(longitudeDelta / 2) ** 2;
  return 3959 * 2 * Math.atan2(Math.sqrt(haversine), Math.sqrt(1 - haversine));
}

type FacilitiesResult = {
  facilities: Facility[];
  /** False when the city has no rows of its own and results are the closest
   *  matches found nationwide instead of genuinely nearby ones. */
  hasLocalData: boolean;
};

async function getFacilities(citySlug: string, city: string, state: string): Promise<FacilitiesResult> {
  const rows = await getStorageRows();
  const cityRows = rows.filter((row) => row.city === city && row.state === state);
  const cityCoordinates = cityRows.reduce(
    (center, row) => {
      const latitude = Number(row.latitude);
      const longitude = Number(row.longitude);
      if (!Number.isFinite(latitude) || !Number.isFinite(longitude)) return center;
      center.latitude += latitude;
      center.longitude += longitude;
      center.count += 1;
      return center;
    },
    { latitude: 0, longitude: 0, count: 0 },
  );

  const hasLocalData = cityRows.length > 0 && cityCoordinates.count > 0;
  const center = hasLocalData
    ? { latitude: cityCoordinates.latitude / cityCoordinates.count, longitude: cityCoordinates.longitude / cityCoordinates.count }
    : CITY_COORDINATES[citySlug]
      ? { latitude: CITY_COORDINATES[citySlug][0], longitude: CITY_COORDINATES[citySlug][1] }
      : null;

  if (!center) return { facilities: [], hasLocalData: false };

  let candidateRows = rows;
  if (hasLocalData) {
    const radiusMiles = CITY_RADIUS_MILES[citySlug] ?? LOCAL_RADIUS_MILES;
    // Cheap bounding-box pre-check before the trig-heavy haversine call, since the
    // vast majority of rows in the shared, nationwide sheet are nowhere near this city.
    const milesPerDegreeLat = 69;
    const latDeltaLimit = radiusMiles / milesPerDegreeLat;
    const lonDeltaLimit = radiusMiles / (milesPerDegreeLat * Math.cos((center.latitude * Math.PI) / 180) || 1);

    candidateRows = rows.filter((row) => {
      const latitude = Number(row.latitude);
      const longitude = Number(row.longitude);
      if (!Number.isFinite(latitude) || !Number.isFinite(longitude)) return false;
      if (Math.abs(latitude - center.latitude) > latDeltaLimit) return false;
      if (Math.abs(longitude - center.longitude) > lonDeltaLimit) return false;
      return milesBetween(center, latitude, longitude) <= radiusMiles;
    });
  }

  const grouped = new Map<string, Facility>();
  for (const row of candidateRows) {
    const latitude = Number(row.latitude);
    const longitude = Number(row.longitude);
    if (!Number.isFinite(latitude) || !Number.isFinite(longitude)) continue;

    let facility = grouped.get(row.facility_id);
    if (!facility) {
      facility = {
        name: row.facility_name,
        address: [row.street_address, row.city, row.state, row.zip].filter(Boolean).join(", "),
        units: [],
        href: `/storage-search?location=${encodeURIComponent(`${row.city}, ${row.state}`)}`,
        city: row.city,
        state: row.state,
        distanceMiles: milesBetween(center, latitude, longitude),
        isNearby: row.city !== city || row.state !== state,
        latitude,
        longitude,
        streetAddress: row.street_address ?? "",
        postalCode: row.zip ?? "",
        facilityUrl: row.facility_url ?? "",
      };
      grouped.set(row.facility_id, facility);
    }
    facility.units.push({
      size: row.size,
      price: `$${row.price}`,
      regularPrice: row.regular_price ? `$${row.regular_price}` : "",
      quantity: row.quantity_available,
      features: unitFeatures(row.size, row.amenities ?? "", row.vehicle_accommodation ?? ""),
    });
  }
  for (const facility of grouped.values()) {
    const ownerListing = findOwnerListing(facility.name, facility.postalCode);
    if (ownerListing?.website) {
      facility.units = ownerListing.units.map((unit) => ({ ...unit, features: unit.features ?? [] }));
      facility.website = ownerListing.website;
      facility.facilityUrl = ownerListing.website;
      facility.phone = ownerListing.phone;
      facility.accessHours = ownerListing.accessHours;
      continue;
    }
    facility.units.sort((first, second) => priceNumber(first.price) - priceNumber(second.price));
  }

  const sorted = [...grouped.values()].sort((first, second) => {
    if (first.isNearby !== second.isNearby) return first.isNearby ? 1 : -1;
    return first.distanceMiles - second.distanceMiles;
  });

  // Without local data we searched the entire nationwide sheet, so cap the
  // list to the genuinely closest handful rather than showing everything.
  const facilities = hasLocalData ? sorted : sorted.slice(0, FALLBACK_RESULT_COUNT);

  return { facilities, hasLocalData };
}

// Pre-render every known city at build time (and refresh in the background
// every `revalidate` seconds) instead of fetching and parsing the shared
// nationwide sheet on every single visitor request.
export function generateStaticParams() {
  return Object.entries(CITY_STATES)
    .filter(([city]) => isCityPublished(city))
    .map(([city, state]) => {
      const statePageSlug = STATE_PAGE_SLUGS[state];
      return statePageSlug ? { state: statePageSlug, city } : null;
    })
    .filter((entry): entry is { state: string; city: string } => entry !== null);
}

export async function generateMetadata({ params }: { params: Promise<{ state: string; city: string }> }): Promise<Metadata> {
  const { state: stateSlug, city: citySlug } = await params;
  const city = cityNameFromSlug(citySlug);
  const state = CITY_STATES[citySlug];
  if (!state || STATE_PAGE_SLUGS[state] !== stateSlug) {
    return { title: `${city} Self Storage | Find Storage Units Near You`, description: `Compare live self storage unit sizes and prices in ${city}.` };
  }
  const canonical = `https://www.selfstorage.help/storage-search/${stateSlug}/${citySlug}`;
  const seoContent = await getCitySeoContent(citySlug, state);
  if (seoContent?.metaTitle && seoContent?.metaDescription) {
    return { title: seoContent.metaTitle, description: seoContent.metaDescription, alternates: { canonical } };
  }
  return { title: `${city} Self Storage | Find Storage Units Near You`, description: `Compare live self storage unit sizes and prices in ${city}.`, alternates: { canonical } };
}

export default async function LiveCityStoragePage({ params }: { params: Promise<{ state: string; city: string }> }) {
  const { state: stateSlug, city: citySlug } = await params;
  const state = CITY_STATES[citySlug];
  if (!state || STATE_PAGE_SLUGS[state] !== stateSlug) notFound();
  // Drafted cities are not live until added to PUBLISHED_CITY_SLUGS.
  if (!isCityPublished(citySlug)) notFound();

  const city = cityNameFromSlug(citySlug);
  const queryCity = CITY_NAME_OVERRIDES[citySlug] ?? city;
  const stateName = US_STATE_NAMES[state] ?? state;
  const statePageSlug = STATE_PAGE_SLUGS[state];
  const [{ facilities, hasLocalData }, seoContent] = await Promise.all([
    getFacilities(citySlug, queryCity, state),
    getCitySeoContent(citySlug, state),
  ]);
  if (!facilities.length) notFound();
  const handContent = CITY_PAGE_CONTENT[citySlug] ?? buildCityPageContent({ citySlug, city, stateCode: state, stateName, stateSlug, seo: seoContent });

  const lowestPrice = facilities
    .flatMap((facility) => facility.units.map((unit) => priceNumber(unit.price)))
    .filter((value) => Number.isFinite(value) && value > 0)
    .reduce((lowest, value) => Math.min(lowest, value), Number.POSITIVE_INFINITY);
  const closest = facilities[0];
  const fromPrice = Number.isFinite(lowestPrice) ? `$${lowestPrice}` : "our listed rates";
  const fillPrice = (text: string) => fillPricePlaceholder(text, fromPrice);
  const formCities = Object.entries(CITY_STATES)
    .filter(([slug, code]) => code === state && isCityPublished(slug))
    .map(([slug]) => slugToName(slug))
    .sort((a, b) => a.localeCompare(b));

  const selfStorageSchema = {
    "@context": "https://schema.org",
    "@graph": facilities.map((facility) => {
      const prices = facility.units
        .map((unit) => priceNumber(unit.price))
        .filter((value) => Number.isFinite(value) && value > 0);
      const minPrice = prices.length ? Math.min(...prices) : undefined;
      const maxPrice = prices.length ? Math.max(...prices) : undefined;
      const priceRange =
        minPrice !== undefined && maxPrice !== undefined
          ? minPrice === maxPrice
            ? `$${minPrice}/mo`
            : `$${minPrice}–$${maxPrice}/mo`
          : undefined;
      return {
        "@type": "SelfStorage",
        name: facility.name,
        address: {
          "@type": "PostalAddress",
          streetAddress: facility.streetAddress || undefined,
          addressLocality: facility.city,
          addressRegion: facility.state,
          postalCode: facility.postalCode || undefined,
        },
        geo: {
          "@type": "GeoCoordinates",
          latitude: facility.latitude,
          longitude: facility.longitude,
        },
        url: facility.facilityUrl
          ? facility.facilityUrl.startsWith("http")
            ? facility.facilityUrl
            : `https://www.selfstorage.help${facility.facilityUrl}`
          : `https://www.selfstorage.help${facility.href}`,
        priceRange,
      };
    }),
  };

  const breadcrumbSchema = breadcrumbListSchema([
    { name: "Home", path: "/" },
    { name: "Storage by state", path: "/storage-state-usa" },
    ...(statePageSlug ? [{ name: stateName, path: `/storage-search/${statePageSlug}` }] : []),
    { name: `${city}, ${state}`, path: `/storage-search/${stateSlug}/${citySlug}` },
  ]);

  return (
    <main className="city-storage-page">
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(selfStorageSchema) }}
      />
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(breadcrumbSchema) }}
      />
      <section className={CITY_IMAGES[citySlug] ? "city-storage-hero hero-photo" : "city-storage-hero"} style={CITY_IMAGES[citySlug] ? ({ "--hero-image": `url('${CITY_IMAGES[citySlug]}?auto=format&fit=crop&w=1800&q=70')` } as React.CSSProperties) : undefined}>
        <div className="city-storage-hero-inner">
          <div className="city-storage-breadcrumb">
            <Link href="/storage-state-usa">Storage by state</Link><span>/</span>
            {statePageSlug ? <Link href={`/storage-search/${statePageSlug}`}>{stateName}</Link> : <span>{stateName}</span>}<span>/</span>
            {city}
          </div>
          <div className="city-storage-eyebrow"><span /> {hasLocalData ? "Live local availability" : "Nearest available listings"}</div>
          {seoContent?.h1 ? <h1>{seoContent.h1}</h1> : <h1>Cheap self storage<br /><em>in {city}, {state}.</em></h1>}
          {hasLocalData ? (
            <p>Compare storage units, sizes, and move-in prices from facilities in {city} and nearby communities.</p>
          ) : (
            <p>We don&apos;t have facilities listed in {city} yet. Here are the closest listed options we could find, starting {closest.distanceMiles.toFixed(0)} miles away in {closest.city}, {closest.state}.</p>
          )}
          <div className="city-storage-hero-facts"><span><strong>{facilities.length}</strong> {hasLocalData ? "live listings" : "nearest listings"}</span><span><strong>From ${lowestPrice}</strong> available</span><span><strong>{state}</strong> local market</span></div>
          <StateZipSearch id="city-hero-zip" />
        </div>
      </section>
      <CityStorageResults city={`${city}, ${state}`} facilities={facilities as CityStorageFacility[]} />
      <CityQuoteForm city={city} state={state} stateName={stateName} cities={formCities} />
      {handContent && <CityContentSections content={handContent} city={city} fill={fillPrice} />}
      {!handContent && seoContent && (
        <section className="city-storage-seo">
          <div className="city-storage-seo-inner">
            {seoContent.intro.length > 0 && <div className="city-storage-seo-intro">{renderBlocks(seoContent.intro, fillPrice, "intro")}</div>}
            {seoContent.sections.map((section) => (
              <div className="city-storage-seo-section" key={section.heading}>
                <h2>{section.heading}</h2>
                {renderBlocks(section.blocks, fillPrice, section.heading)}
              </div>
            ))}
          </div>
        </section>
      )}
      {handContent && (
        <section className="city-storage-faq">
          <div className="city-storage-faq-inner">
            <h2>{handContent.faqHeading}</h2>
            <div className="city-storage-faq-list">
              {handContent.faqs.map((faq, index) => (
                <div className={faq.bullets ? "city-storage-faq-item city-faq-wide" : "city-storage-faq-item"} key={`${faq.question}-${index}`}>
                  <h3>{faq.question}</h3>
                  <p>{renderInline(fillPrice(faq.answer), faq.question)}</p>
                  {faq.bullets && (
                    <ul className="city-faq-checklist">
                      {faq.bullets.map((bullet) => {
                        const colon = bullet.indexOf(": ");
                        const title = colon === -1 ? bullet : bullet.slice(0, colon);
                        const body = colon === -1 ? "" : bullet.slice(colon + 2);
                        return <li key={bullet}><strong>{title}</strong>{body && <span>{body.charAt(0).toUpperCase() + body.slice(1)}</span>}</li>;
                      })}
                    </ul>
                  )}
                </div>
              ))}
            </div>
          </div>
          <script
            type="application/ld+json"
            dangerouslySetInnerHTML={{
              __html: JSON.stringify({
                "@context": "https://schema.org",
                "@type": "FAQPage",
                mainEntity: handContent.faqs.map((faq) => ({
                  "@type": "Question",
                  name: faq.question,
                  acceptedAnswer: { "@type": "Answer", text: stripLinks(fillPrice([faq.answer, ...(faq.bullets ?? [])].join(" "))) },
                })),
              }),
            }}
          />
        </section>
      )}
      {!handContent && seoContent && seoContent.faqs.length > 0 && (
        <section className="city-storage-faq">
          <div className="city-storage-faq-inner">
            <h2>{seoContent.faqHeading}</h2>
            <div className="city-storage-faq-list">
              {seoContent.faqs.map((faq, index) => (
                <div className="city-storage-faq-item" key={`${faq.question}-${index}`}>
                  <h3>{faq.question}</h3>
                  {renderBlocks(faq.answerBlocks, fillPrice, faq.question)}
                </div>
              ))}
            </div>
          </div>
          <script
            type="application/ld+json"
            dangerouslySetInnerHTML={{
              __html: JSON.stringify({
                "@context": "https://schema.org",
                "@type": "FAQPage",
                mainEntity: seoContent.faqs.map((faq) => ({
                  "@type": "Question",
                  name: faq.question,
                  acceptedAnswer: { "@type": "Answer", text: blocksToPlainText(faq.answerBlocks, fillPrice) },
                })),
              }),
            }}
          />
        </section>
      )}
      <StorageLocationSearch /><StorageStateLinks /><nav className="storage-search-breadcrumb city-storage-bottom-breadcrumb" aria-label="Breadcrumb"><Link href="/">Home</Link><span>/</span><Link href="/storage-state-usa">Storage by state</Link><span>/</span><span aria-current="page">{city}, {state}</span></nav>
    </main>
  );
}