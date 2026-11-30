import type { Metadata } from "next";
import V2Interactions from "@/components/v2/V2Interactions";
import V2Nav from "@/components/v2/V2Nav";
import V2Footer from "@/components/v2/V2Footer";
import V2StorageForm from "@/components/v2/V2StorageForm";
import V2LeadPage from "@/components/v2/V2LeadPage";

export const metadata: Metadata = {
  title: "Find a Storage Unit Near You | SelfStorage.help",
  description:
    "Tell us where you need storage, the unit size and your budget, and we will match you with storage facilities near you that fit. Free, no obligation.",
};

export default async function FindStoragePage({
  searchParams,
}: {
  searchParams: Promise<{ unitSize?: string; location?: string }>;
}) {
  const { unitSize, location } = await searchParams;
  return (
    <div className="v2-home">
      <V2Interactions />
      <V2Nav variant="inner" />

      <V2LeadPage
        title={<>Find a storage unit near you.</>}
        lead="Tell us where you need space, the unit size and your budget. We will match you with storage facilities in your area that fit your move, your budget and your dates."
        sections={[
          {
            heading: "",
            body: (
              <div className="lead-calc-card">
                <span className="lead-calc-icon" aria-hidden="true">
                  <svg width="28" height="28" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><rect x="5" y="3" width="14" height="18" rx="2" /><path d="M8.5 7.5h7M8.5 12h.01M12 12h.01M15.5 12h.01M8.5 16h.01M12 16h.01M15.5 16h.01" /></svg>
                </span>
                <div className="lead-calc-copy">
                  <span className="lead-calc-tag">Free tool</span>
                  <h2>Not sure what size you need?</h2>
                  <p>Our storage size calculator turns your rooms and items into a recommended unit size in about a minute. Use it first, then request your options with the right size.</p>
                  <ol className="lead-calc-steps">
                    <li>Pick your rooms</li>
                    <li>Add your items</li>
                    <li>Get your size</li>
                  </ol>
                  <div className="lead-calc-actions">
                    <a className="lead-calc-btn" href="/storage-unit-size-calculator">Open the size calculator <span aria-hidden="true">→</span></a>
                    <a className="lead-calc-link" href="/storage-size-guide">or read the size guide</a>
                  </div>
                </div>
              </div>
            ),
          },
          {
            heading: "How it works",
            steps: [
              "Share your city, unit size, budget and dates using the form.",
              "We check storage facilities in your area against what you need.",
              "You receive options to compare, and you choose the one that suits you.",
            ],
          },
          {
            heading: "What you can ask for",
            items: [
              "Indoor, drive-up and climate controlled units",
              "Car, RV and boat storage",
              "Business and commercial storage",
              "Short-term or long-term rentals",
            ],
          },
        ]}
        variant="light"
        markers="arrow"
        image="/images/climate-storage/family-moving.jpg"
        formTitle="Find your storage unit"
        formSub="Tell us what you need and we will match you with facilities near you."
        form={<V2StorageForm initialUnitSize={unitSize} initialLocation={location} />}
        reassurance={["Free, no obligation", "Options matched to your budget", "You choose the facility"]}
      />

      <V2Footer />
    </div>
  );
}
