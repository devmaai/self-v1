import type { CityStorageFacility } from "@/components/sections/CityStorageResults";

/**
 * Free basic listings requested by facility owners. They sit alongside the
 * facilities from the shared sheet in ZIP searches. Rates are left out:
 * renters are sent to the owner's website for current prices.
 */
export type OwnerListing = CityStorageFacility & { zip: string };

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
    units: ["6' x 4'", "5' x 6'", "10' x 14'", "10' x 20'"].map((size) => ({
      size,
      price: "",
      regularPrice: "",
      quantity: "",
      features: ["drive-up"],
    })),
    distanceMiles: 0,
    isNearby: false,
  },
];
