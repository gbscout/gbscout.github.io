/** Record types. `null` always means "unknown", never zero, false or "none". */

export type TableName =
  | 'groupBuys'
  | 'events'
  | 'peptides'
  | 'pricing'
  | 'vendors'
  | 'laboratories'
  | 'testingTypes'
  | 'testingRecords';

export type Verification = 'Documented' | 'Unverified';
export type FeeStructure = 'per_order' | 'per_kit' | 'per_vial' | 'percentage' | 'included' | 'unknown';
/** `per_gram` is raw powder sold by weight, with no vials or kit. */
export type PricingBasis = 'per_vial' | 'per_kit' | 'per_gram';
export type RevisionType = 'initial' | 'price_change' | 'correction';

export interface BaseRecord {
  id: string;
  notes: string | null;
  lastUpdated: string | null;
  /** True on fictional demonstration records. `npm run demo:remove` deletes them. */
  isDemo?: boolean;
}

export interface GroupBuy extends BaseRecord {
  name: string;
  aliases: string[];
  description: string | null;
  /** Public name or handle. */
  organizer: string | null;
  website: string | null;
  telegram: string | null;
  discord: string | null;
  dateAdded: string | null;
  status: 'Active' | 'Inactive' | 'Unknown';
  archived?: boolean;
  sourceReference: string | null;
  verification: Verification;
}

export interface GbEvent extends BaseRecord {
  groupBuyId: string;
  name: string;
  /** Public page for this event. */
  link: string | null;
  scheduledStart: string | null;
  scheduledEnd: string | null;
  actualStart: string | null;
  actualEnd: string | null;
  completionDate: string | null;
  feeCurrency: string;
  shippingFeeStructure: FeeStructure;
  shippingFeeAmount: number | null;
  adminFeeStructure: FeeStructure;
  adminFeeAmount: number | null;
  testingFeeStructure: FeeStructure;
  testingFeeAmount: number | null;
  /** null = unknown, [] = documented as none. */
  laboratoryIds: string[] | null;
  /** null = unknown, [] = documented as none. */
  testingCovered: string[] | null;
  /** Announced variance vials by testing type ID. A missing type, or null, means unknown. */
  announcedVarianceVials: Record<string, number> | null;
  /** Image file names in data/flyers, in display order. */
  flyers: string[];
  status: string;
  sourceReference: string | null;
  verification: Verification;
}

export interface Peptide extends BaseRecord {
  name: string;
  abbreviations: string[];
  alternativeNames: string[];
  measurementUnit: string;
}

export type GuaranteeKey = 'mass' | 'purity' | 'endotoxin' | 'dimer' | 'reship';
/** null = unknown. `not_offered` needs a source that says so. */
export type GuaranteeStatus = 'guaranteed' | 'not_offered' | null;

/** Promised by the vendor for this product. Test results belong in testing records. */
export interface Guarantees extends Record<`${GuaranteeKey}Guarantee`, GuaranteeStatus> {
  /** Percent of the labeled strength. */
  massMinPercent: number | null;
  purityMinPercent: number | null;
  endotoxinLimit: number | null;
  endotoxinUnit: 'EU/vial' | 'EU/mg' | null;
  dimerMaxPercent: number | null;
  guaranteeTerms: string | null;
}

export interface PriceRecord extends BaseRecord, Guarantees {
  eventId: string;
  peptideId: string;
  /** Who supplies this product. One event can list products from several vendors. */
  vendorId: string | null;
  strength: number;
  strengthUnit: string;
  vialsPerKit: number | null;
  /** Whether the source printed the kit size. null = not recorded. */
  kitSizeSource: 'stated' | 'assumed' | null;
  pricingBasis: PricingBasis;
  price: number;
  currency: string;
  recordedDate: string;
  revisionType: RevisionType;
  revisionOf: string | null;
  sourceReference: string | null;
  verification: Verification;
}

export interface Vendor extends BaseRecord {
  name: string;
  aliases: string[];
}

export interface Laboratory extends BaseRecord {
  name: string;
  abbreviations: string[];
  country: string | null;
  website: string | null;
}

export interface TestingType extends BaseRecord {
  name: string;
  abbreviation: string | null;
  description: string | null;
}

export interface TestingRecord extends BaseRecord {
  eventId: string;
  peptideId: string | null;
  strength: number | null;
  strengthUnit: string | null;
  batch: string | null;
  laboratoryId: string | null;
  varianceVials: number | null;
  testingTypeId: string;
  status: string;
  dateSubmitted: string | null;
  dateResultsPublished: string | null;
  reportUrl: string | null;
  sourceReference: string | null;
  verification: Verification;
}

export interface Dataset {
  groupBuys: GroupBuy[];
  events: GbEvent[];
  peptides: Peptide[];
  pricing: PriceRecord[];
  vendors: Vendor[];
  laboratories: Laboratory[];
  testingTypes: TestingType[];
  testingRecords: TestingRecord[];
}

export type AnyRecord = BaseRecord & Record<string, unknown>;
