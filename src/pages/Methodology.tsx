import { useDb } from '../store.ts';
import { COVERAGE, CoverageBadge, PageHead, Panel } from '../ui/base.tsx';
import type { Coverage } from '../lib/db.ts';

const Rules = ({ items }: { items: [string, string][] }) => (
  <dl class="rules">
    {items.map(([a, b]) => (
      <div key={a}>
        <dt>{a}</dt>
        <dd>{b}</dd>
      </div>
    ))}
  </dl>
);

export function Methodology() {
  const db = useDb();
  return (
    <>
      <PageHead title="Methodology">How figures are calculated, what the labels mean, and what this database cannot tell you.</PageHead>
      <Panel title="What GBScout is">
        <p>
          GBScout is a reference database of past and current peptide group buys. It does not sell, broker or recommend anything. Being listed is not an endorsement, and there are no quality or safety scores. Nothing here is medical advice.
        </p>
      </Panel>
      <Panel title="Unknown values">
        <p>
          Missing information is shown as "Unknown". It is never treated as zero, as "no", or as confirmed. A fee of $0.00 appears only when a zero fee was recorded. When a calculation needs a missing value, the result is left out and the missing value is named.
        </p>
        <p>In sorted tables, unknown values come last in both directions. In filters, unknown values never match a range or a date.</p>
      </Panel>
      <Panel title="Prices">
        <Rules
          items={[
            ['Total milligrams per kit', 'Strength per vial × number of vials.'],
            ['Price per vial', 'Kit price ÷ number of vials, or the listed price when it is already per vial.'],
            ['Price per milligram', 'Kit price ÷ total milligrams in the kit. A $150 kit of ten 30 mg vials holds 300 mg, so it costs $0.50 per mg.'],
            ['Assumed kit size', 'Many flyers do not print how many vials a kit holds. The usual size, 10 vials, is then used and marked "(assumed)". Prices per vial and per milligram for a kit depend on it.'],
            ['Vendor', 'Recorded for each product, because one event can list products from several vendors. The same product from two vendors is two listings.'],
            ['Vendor guarantees', 'What a vendor promises for one product: minimum mass, minimum purity, an endotoxin limit, an HGH dimer limit, or a reship if a package is seized. A guarantee is not a test result and does not prove that it was met. Mass is a percentage of the labeled strength. Endotoxin limits per vial and per mg are shown as stated and never converted. Anything not listed is unknown.'],
            ['Raw powder', 'Sold per gram, with no vial or kit. Price per milligram is the gram price ÷ 1,000. It is averaged separately from filled vials, because the two are different products.'],
            ['Units', 'mg, mcg and g are converted to each other. IU and mL are never converted to milligrams, because that depends on the compound.'],
            ['Currencies', 'Never converted. Charts and averages use one currency at a time.'],
            ['Nominal strength', 'All figures use the labeled strength, not a measured amount.'],
          ]}
        />
      </Panel>
      <Panel title="Price history">
        <Rules
          items={[
            ['Price change', 'The announced price really changed. Both the old and the new price stay in the history and in the averages.'],
            ['Correction', 'The earlier entry was a mistake. It stays visible in the records, marked as an entry error, and is left out of charts and averages.'],
            ['Percentage change', 'Compares price per vial with the previous observation from the same organization for the same peptide, vendor, strength, kit size and currency.'],
            ['Averages', 'Average, median, lowest and highest use every recorded price that fits the filters. Each observation counts once. They are hidden when different peptides, or different strengths at a per-vial or kit price, would be mixed.'],
            ['Charts', 'Dots are recorded prices. The short lines are monthly medians, a statistic. Months without prices stay empty and nothing is estimated.'],
          ]}
        />
      </Panel>
      <Panel title="Fees">
        <Rules
          items={[
            ['Per kit and per vial', 'Added directly.'],
            ['Per order', 'Divided by the number of kits per order you enter. The default is one kit, which gives the highest per-kit cost.'],
            ['Percentage', 'Applied to the product price only, not to shipping or other fees.'],
            ['Included', 'Already in the listed price, so nothing is added.'],
            ['Unknown', 'The price with fees is not calculated.'],
          ]}
        />
      </Panel>
      <Panel title="Event timing">
        <p>Durations are calendar days between two dates, so an event that opens on the 1st and closes on the 8th lasted 7 days. Scheduled dates keep the original announcement, and actual dates are recorded separately.</p>
        <Rules
          items={[
            ['Opening and closing delay', 'Actual date minus scheduled date. A negative result means early.'],
            ['Closure to completion', 'Actual end to completion of fulfillment.'],
            ['Opening to completion', 'Actual start to completion of fulfillment.'],
            ['Averages by organization', 'Use only events with both dates recorded. The number of events used is shown.'],
          ]}
        />
      </Panel>
      <Panel title="Testing">
        <p>
          Coverage for an event shows the furthest stage recorded for at least one product. It never means every product was tested. A published report describes the sample that was tested, and does not prove that a product is safe.
        </p>
        <dl class="rules">
          {(Object.keys(COVERAGE) as Coverage[]).map((c) => (
            <div key={c}>
              <dt>
                <CoverageBadge state={c} />
              </dt>
              <dd>{COVERAGE[c].about}</dd>
            </div>
          ))}
        </dl>
        <h3>Variance vials</h3>
        <p>
          A test uses one vial by default, and each variance vial adds one. A test with one variance vial therefore covers two vials in total. A variance vial mentioned without a number counts as one. The number is recorded separately for each type of test. An event shows the number that was announced, and each testing record shows the number for that product. A blank is unknown, not zero.
        </p>
        <h3>Testing categories</h3>
        <Rules items={db.ds.testingTypes.map((t) => [t.abbreviation ? `${t.name} (${t.abbreviation})` : t.name, t.description ?? 'No description recorded.'])} />
      </Panel>
      <Panel title="Sources and changes">
        <p>
          Records can carry a source reference and are marked "documented" or "unverified". Unverified entries have not been checked against a source. Every published change to the data is kept in the Git history of the repository.
        </p>
      </Panel>
    </>
  );
}
