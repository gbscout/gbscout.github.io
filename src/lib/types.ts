/** Record types. `null` always means "unknown", never zero, false or "none". */

export type TableName =
  | 'groupBuys'
  | 'events'
  | 'peptides'
  | 'pricing'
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
  dateAdded: string | null;
  status: 'Active' | 'Inactive' | 'Unknown';
  archived?: boolean;
  sourceReference: string | null;
  verification: Verification;
}

export interface GbEvent extends BaseRecord {
  groupBuyId: string;
  name: string;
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

export interface PriceRecord extends BaseRecord {
  eventId: string;
  peptideId: string;
  strength: number;
  strengthUnit: string;
  vialsPerKit: number | null;
  pricingBasis: PricingBasis;
  price: number;
  currency: string;
  recordedDate: string;
  revisionType: RevisionType;
  revisionOf: string | null;
  sourceReference: string | null;
  verification: Verification;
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
  laboratories: Laboratory[];
  testingTypes: TestingType[];
  testingRecords: TestingRecord[];
}

export type AnyRecord = BaseRecord & Record<string, unknown>;
