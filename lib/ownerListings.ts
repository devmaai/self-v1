import type { CityStorageFacility } from "@/components/sections/CityStorageResults";

/**
 * Free basic listings requested by facility owners. They sit alongside the
 * facilities from the shared sheet in ZIP searches, and take the place of the
 * sheet's own record when it already holds the same facility. Rates are left
 * out: renters are sent to the owner's website for current prices.
 */
export type OwnerListing = CityStorageFacility & { zip: string };

function ownerUnits(sizes: string[], label: string, features: string[]) {
  return sizes.map((size) => ({
    size: label ? `${size} ${label}` : size,
    price: "",
    regularPrice: "",
    quantity: "",
    features,
  }));
}

export const OWNER_LISTINGS: OwnerListing[] = [
  {
    name: "Isaacs Mini Storage",
    address: "1737 East Isaacs Avenue, Walla Walla, WA, 99362",
    city: "Walla Walla",
    state: "WA",
    zip: "99362",
    latitude: 46.07539,
    longitude: -118.31063,
    href: "https://www.wwministorage.com/",
    website: "https://www.wwministorage.com/",
    phone: "(509) 540-4583",
    accessHours: "Gate access daily, 6 AM to 10 PM Pacific",
    units: ownerUnits(["6' x 4'", "5' x 6'", "10' x 14'", "10' x 20'"], "", ["drive-up"]),
    distanceMiles: 0,
    isNearby: false,
  },
  {
    name: "700 Block Storage",
    address: "681 South 600 West, Salt Lake City, UT, 84101",
    city: "Salt Lake City",
    state: "UT",
    zip: "84101",
    latitude: 40.75454,
    longitude: -111.90776,
    href: "https://700blockstorage.com/",
    website: "https://700blockstorage.com/",
    phone: "(385) 455-7006",
    accessHours: "Gate access daily, 6 AM to 9 PM Mountain",
    units: [
      ...ownerUnits(
        ["5' x 5'", "7.5' x 10'", "10' x 10'", "10' x 15'", "10' x 20'", "10' x 25'"],
        "climate controlled",
        ["climate", "indoor"],
      ),
      ...ownerUnits(
        ["10' x 10'", "10' x 15'", "10' x 20'", "10' x 25'"],
        "drive-up",
        ["drive-up", "ground-floor"],
      ),
    ],
    distanceMiles: 0,
    isNearby: false,
  },
];

/** The owner's listing for a facility the shared sheet already holds, if any. */
export function findOwnerListing(name: string, zip: string): OwnerListing | undefined {
  const wanted = name.trim().toLowerCase();
  return OWNER_LISTINGS.find((listing) => listing.zip === zip.trim().slice(0, 5) && listing.name.toLowerCase() === wanted);
}

/** Swaps in owner listings for their sheet records, then adds the rest. */
export function withOwnerListings(facilities: CityStorageFacility[]): CityStorageFacility[] {
  const used = new Set<OwnerListing>();
  const merged: CityStorageFacility[] = [];
  for (const facility of facilities) {
    const zip = facility.address.match(/(\d{5})(?:-\d{4})?\s*$/)?.[1] ?? "";
    const listing = findOwnerListing(facility.name, zip);
    if (!listing) merged.push(facility);
    else if (!used.has(listing)) {
      used.add(listing);
      merged.push(listing);
    }
  }
  return [...merged, ...OWNER_LISTINGS.filter((listing) => !used.has(listing))];
}
