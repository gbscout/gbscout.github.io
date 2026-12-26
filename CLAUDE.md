# GBScout — Peptide Group Buy Market Intelligence Platform

## About this file

This is the standing specification for this repository. Follow it for all work here. The current task decides what to work on; section 17's build order applies when the task is to build the site. If a task conflicts with this specification, point out the conflict instead of silently dropping a requirement.

Rules that are easiest to break by accident:

- Unknown is never zero, false, or confirmed (sections 3B and 14).
- Price per milligram uses the whole kit's milligrams when the price is for a kit (section 4).
- Never convert IU to milligrams without a verified, compound-specific conversion (section 4).
- Promised testing is not completed testing, and a published report is not proof of safety (section 3D).
- Never overwrite historical prices (section 3F) or fabricate missing ones (section 10).
- No secrets or participant data in the repository (sections 2 and 14).

## Reading flyers and announcements

Confirmed conventions. Something the source states itself takes precedence.

- A kit is 10 vials and a half kit is 5 vials. When the source does not print the kit size, set `kitSizeSource` to `assumed` so the site marks it beside the price. When it does, use `stated`.
- Product codes: RT, R and RETA are retatrutide. TR and TIRZ are tirzepatide. ELO is eloralintide. H is human growth hormone, in IU. 5AM is 5-Amino-1MQ. BB is a BPC-157 and TB4 blend when marked TB4, so BB10 (TB4) is 5 mg of each.
- "Wolverine" is BPC-157 with either TB-500 or TB4. Record which one only when the source says so. Otherwise use the Wolverine Blend entry.
- Raw powder sold by weight uses the `per_gram` pricing basis, with a strength of 1 g and no kit size. It is averaged apart from vials.
- A test uses 1 vial by default. A variance vial mentioned without a number adds 1, so "M/P variance vial" is 1 variance vial and 2 M/P vials in total. Record only the variance vials; the total is calculated.
- Add each flyer image to `data/flyers/` without metadata or personal details, and list it on its event.
- Leave dates, fees and laboratories unknown when the source does not state them, and keep the printed product label in the notes.

## 1. Project objective

Build a fully functional, professional, responsive website called GBScout that serves as a centralized informational database for tracking and comparing peptide group buy organizations, individual group buy events, peptide pricing, testing coverage, fees, and event completion timelines.

The website must allow users to search, filter, compare, and visualize historical data across multiple group buy organizations and events.

The platform should be designed as a market research and historical data reference tool, not a storefront.

## 2. Technical architecture

The website must be compatible with GitHub Pages and deployable to a github.io address.

Technical requirements:

- Use HTML, CSS, JavaScript, TypeScript, or an appropriate static frontend framework.
- Store persistent data in structured JSON files within the GitHub repository.
- Separate the application code from the underlying data.
- Do not require a paid hosting service or external database.
- Support both GitHub Pages user sites and project subdirectories.
- Include automated data validation and deployment through GitHub Actions where appropriate.
- Do not expose API keys, GitHub access tokens, administrator credentials, or other secrets.
- Ensure new data can be added without modifying application source code.
- Optimize for potentially hundreds of group buy organizations, thousands of events, and tens of thousands of pricing records.

## 3. Database structure

Use a relational-style data model with unique persistent identifiers and relationships between records. Do not store everything in one large, unnecessarily duplicated table.

### A. Group buy organizations

Each group buy organization should have the following fields:

- Unique Group Buy ID
- Group Buy Name
- Alternative Names or Abbreviations
- Description
- Group Buy Organizer (public name or handle only)
- Website
- Telegram
- Discord
- Date Added
- Status: Active, Inactive, Unknown
- Notes
- Last Updated Date

Each organization must support an unlimited number of group buy events.

### B. Group buy events

Each individual event should include:

| Field | Description |
|---|---|
| Event ID | Unique identifier |
| Group Buy ID | Associated organization |
| Event Name | Name or identifier of individual buy |
| Link | Public page for the event |
| Scheduled Start Date | Originally announced opening date |
| Scheduled End Date | Originally announced closing date |
| Actual Start Date | Date the event actually opened |
| Actual End Date | Date the event actually closed |
| Completion Date | Date fulfillment was completed |
| Shipping Fee | Associated shipping charge |
| Admin Fee | Associated administrative charge |
| Testing Fee | Associated testing charge |
| Testing Laboratories | One or more laboratories associated with the event |
| Testing Covered | Types of testing included |
| Announced Variance Vials | Number of variance vials announced for each type of testing |
| Flyers | Images published for the event, stored in `data/flyers/` and shown on the event page |
| Event Status | Current progress of the event |
| Source Reference | Supporting documentation |
| Notes | Additional relevant information |
| Last Updated | Date of most recent record update |

Allow dates and fees to remain unknown when information is unavailable. Unknown values must not automatically be interpreted as zero.

Support the following event statuses:

- Announced
- Open
- Closed
- Awaiting Shipment
- Testing in Progress
- Awaiting Distribution
- Completed
- Cancelled
- Unknown

Preserve scheduled dates separately from actual dates so historical delays can be calculated accurately.

### C. Testing laboratories

Create a separate, expandable testing laboratory directory.

Each laboratory should include:

- Laboratory ID
- Laboratory Name
- Abbreviations
- Country
- Public Website
- Notes

Allow multiple laboratories to be assigned to a single event. Laboratory choices should populate dynamically from the directory rather than being hardcoded.

### D. Testing coverage

Support these testing categories initially:

- M/P — Mass and Purity
- Endotoxins
- Sterility
- Fentanyl
- Heavy Metals

Allow additional testing categories to be added later.

Testing coverage must support multiple selections per event.

Where available, associate testing with an individual peptide, strength, batch, and laboratory rather than implying all products received identical testing.

Each testing record should support:

- Associated Event
- Associated Peptide, if applicable
- Testing Laboratory
- Testing Type
- Testing Status
- Number of Variance Vials
- Date Submitted
- Date Results Published
- COA or Supporting Report URL
- Notes

Testing statuses should include:

- Not Included
- Announced
- Submitted
- Results Published
- Cancelled
- Unknown

Clearly distinguish promised testing from documented completed testing. Do not treat the publication of a report as proof that every product in an event was tested or that it is safe.

### E. Peptide directory

Create a standardized peptide directory containing:

- Peptide ID
- Full Peptide Name
- Abbreviations
- Alternative Names
- Measurement Unit
- Notes

Searching for an abbreviation should return results associated with the full peptide name.

Prevent duplicate peptide entries caused by differences in capitalization, spelling, or abbreviations.

### F. Peptide pricing records

Each group buy event must support an unlimited number of peptide pricing records.

Store the following:

| Field | Description |
|---|---|
| Pricing Record ID | Unique identifier |
| Event ID | Associated group buy event |
| Peptide ID | Associated peptide |
| Peptide Name | Retrieved from peptide directory |
| Vendor ID | Vendor supplying this product, from the vendor directory |
| Peptide Strength | Nominal quantity per vial |
| Strength Unit | mg, mcg, IU, or another supported unit |
| Vials Per Kit | Number of vials included |
| Kit Size Source | Whether the source states the kit size or it is assumed. Assumed sizes are marked beside the price |
| Pricing Basis | Per vial or per kit |
| Peptide Price | Listed price |
| Currency | USD by default |
| Total Milligrams | Calculated where applicable |
| Price Per Vial | Calculated |
| Price Per Milligram | Calculated where applicable |
| Vendor Guarantees | Mass, purity, endotoxins, HGH dimer and reship if seized, each guaranteed, not offered or unknown |
| Guarantee Limits | Minimum mass (% of label), minimum purity (%), maximum endotoxins (EU per vial or per mg), maximum dimer (%) |
| Guarantee Terms | Conditions attached to the guarantees |
| Price Recorded Date | Date the price was observed |
| Source Reference | Supporting pricing documentation |
| Notes | Additional pricing details |

Support multiple strengths of the same peptide within a single event.

Support a different vendor for each product in an event. The same product from two vendors is two listings, not a price change.

Vendor guarantees are promises. Keep them apart from testing records, never present one as a test result, and leave a guarantee or its limit unknown when the source does not state it.

Preserve historical pricing revisions rather than overwriting previous observations. Distinguish corrected data-entry errors from actual changes in announced pricing.

### G. Vendor directory

Each vendor should include:

- Vendor ID
- Vendor Name
- Alternative Names or Abbreviations
- Notes

Leave the vendor of a product unknown when the source does not state it.

## 4. Automated calculations

Automatically calculate the following metrics when sufficient information is available.

### Pricing calculations

- Total milligrams per kit = Strength per vial × Number of vials
- Price per vial = Kit price ÷ Number of vials
- Price per milligram = Kit price ÷ Total milligrams
- Percentage price change between comparable observations
- Historical average price per milligram
- Historical median price per milligram
- Historical minimum and maximum prices

For example, a 10-vial kit containing 30 mg per vial has a total nominal quantity of 300 mg. If the listed kit price is $150, the nominal price per milligram is $0.50.

Do not incorrectly calculate the price per milligram using only the strength of a single vial when the price represents an entire kit.

Normalize compatible mass units where appropriate, but do not automatically convert IU to milligrams without a verified conversion applicable to the specific compound.

### Fee calculations

Support the following fee structures:

- Per order
- Per kit
- Per vial
- Percentage based
- Included in listed price
- Unknown

Display base product pricing separately from shipping, administration, and testing fees.

Where fees can be allocated accurately, calculate the total cost and fee-inclusive price per milligram. Clearly identify any assumptions used.

### Event timeline calculations

- Scheduled event duration
- Actual event duration
- Opening delay
- Closing delay
- Time from event closure to completion
- Total time from actual opening to completion
- Historical average and median completion times by organization

Use calendar days and clearly display when a calculation cannot be performed because dates are missing.

## 5. Website navigation

Create the following primary sections:

1. Dashboard
2. Group Buys
3. Events
4. Peptides
5. Price History
6. Testing
7. Compare
8. Data Management
9. Methodology

## 6. Homepage dashboard

Create a professional dashboard providing an overview of the entire database.

Include:

- Total group buy organizations tracked
- Total events recorded
- Total peptide pricing records
- Total unique peptides
- Number of completed events
- Recently updated events
- Historical price trends
- Group buy event activity over time
- Testing coverage distribution
- Recently published testing results

All statistics and charts must be dynamically calculated from the underlying data.

## 7. Global search and filtering

Implement a prominent global search feature that searches across:

- Group buy names and abbreviations
- Event names
- Peptide names and abbreviations
- Testing laboratories
- Testing categories

Allow users to combine multiple filters, including:

- Group buy organization
- Individual event
- Peptide
- Peptide strength
- Vendor
- Vendor guarantees
- Date range
- Price range
- Price per milligram range
- Testing laboratory
- Testing type
- Testing status
- Event status
- Shipping fee
- Admin fee
- Testing fee

Allow users to filter by whether an event includes all selected testing categories or any selected category.

Filters must work together, update results dynamically, and be reset easily.

Where practical, preserve filter selections in the URL so filtered results can be bookmarked and shared.

## 8. Group buy organization profiles

Each organization should have a dedicated profile displaying:

- Organization information
- Complete historical event list
- Historical event timeline
- Peptides listed across previous events
- Historical pricing trends
- Average and median event completion times
- Scheduled versus actual event dates
- Historical shipping, administration, and testing fees
- Testing laboratories used
- Historical testing coverage
- Announced versus documented testing

Allow users to select any previous event to view its complete details.

## 9. Group buy event detail pages

Each event should have a dedicated detail page containing:

- Event name and associated organization
- Scheduled and actual start and end dates
- Completion date
- Current event status
- Visual chronological event timeline
- Itemized fees
- All associated peptide pricing records
- Testing coverage and laboratories
- Testing status and supporting report references
- Notes and data sources

Display peptide pricing in a sortable table containing peptide name, strength, kit size, listed price, price per vial, and price per milligram.

## 10. Peptide profiles and historical pricing

Each peptide should have a dedicated profile displaying:

- All historical group buy events containing that peptide
- Available strengths
- Historical listed prices
- Historical price per milligram
- Historical pricing by organization
- Average, median, minimum, and maximum prices
- Associated testing coverage
- Interactive historical pricing charts

Provide the ability to compare specific peptide strengths or normalize pricing across different strengths using price per milligram.

Users should be able to toggle between listed price, price per vial, price per milligram, and fee-inclusive pricing where available.

Historical charts must allow filtering by date range, strength, group buy organization, and testing coverage.

Distinguish actual recorded values from statistical trends. Do not fabricate or interpolate missing pricing observations without clearly identifying them.

## 11. Comparison functionality

Create a side-by-side comparison tool allowing users to select multiple organizations or events.

Compare the following attributes:

- Event dates
- Event completion times
- Comparable peptide strengths
- Historical listed pricing
- Price per milligram
- Shipping fees
- Administration fees
- Testing fees
- Testing laboratories
- Included testing types
- Documented testing status

Use a responsive comparison table with visually distinct indicators for available, unavailable, and unknown information.

Do not assign arbitrary organization quality or safety scores.

## 12. Testing explorer

Create a dedicated testing section allowing users to explore:

- Events associated with a particular laboratory
- Events that included a particular testing type
- Peptides with associated testing records
- Historical testing coverage by organization
- Announced versus completed testing
- Available COA references

Include interactive charts showing the frequency of different testing categories over time.

Provide a testing coverage matrix with group buy events as rows and testing categories as columns.

## 13. Data management and administration

Create an intuitive data management interface that does not require programming knowledge.

Include forms for:

- Adding, editing, and archiving group buy organizations
- Adding and editing events
- Adding and editing peptide records
- Adding and editing pricing records
- Adding and editing vendors
- Adding and editing testing laboratories
- Adding and editing testing records
- Updating event status and completion dates

Support bulk entry of peptide pricing through a spreadsheet-style interface.

Include:

- CSV import
- CSV export
- JSON import
- JSON export
- Downloadable CSV templates
- Bulk editing
- Duplicate detection
- Data validation
- Preview before importing
- Clear validation error messages
- Local draft saving

Because GitHub Pages is static, implement this interface as a local data editor that produces validated JSON files for committing to GitHub.

Provide clear documentation for uploading or committing those changes. Do not imply that browser-local changes are automatically published to all website visitors.

Design the architecture so authenticated database management can be added later without replacing the entire frontend.

## 14. Data integrity requirements

Implement strict validation for:

- Duplicate IDs
- Invalid record relationships
- Invalid dates
- Negative pricing or fees
- Invalid strengths
- Missing required fields
- Invalid kit quantities
- Incorrect measurement conversions
- Duplicate records
- Inconsistent event timelines

Never represent missing information as zero, false, or confirmed.

Support record-level source references and timestamps so users can distinguish documented information from unverified entries.

Use Git version history for tracking database changes.

Only publish information intended for public viewing. Do not store participant identities, addresses, payment information, or private credentials.

## 15. Visual design

Create a polished, modern interface inspired by professional financial analytics and market intelligence platforms, while maintaining an original visual identity.

Design priorities:

- Clean, data-focused interface
- Desktop and mobile responsiveness
- Light and dark modes
- Professional typography
- Compact, sortable data tables
- Sticky table headers
- Interactive charts
- Accessible color contrasts
- Consistent status indicators
- Clear navigation
- Minimal unnecessary decorative elements
- Fast loading times

Use a restrained color palette with blue, slate, and neutral tones.

Make information density configurable where practical, particularly on desktop displays.

Charts must provide meaningful tooltips and readable axis labels.

## 16. Suggested repository structure

Organize the repository into logical directories:

- `src/` — Application source code
- `public/` — Public website assets
- `data/group-buys.json`
- `data/events.json`
- `data/flyers/`
- `data/peptides.json`
- `data/pricing.json`
- `data/vendors.json`
- `data/laboratories.json`
- `data/testing-types.json`
- `data/testing-records.json`
- `schemas/` — JSON validation schemas
- `templates/` — CSV import templates
- `scripts/` — Data validation and processing utilities
- `tests/` — Automated tests
- `.github/workflows/` — Validation and deployment workflows
- `README.md` — Installation, administration, and deployment documentation

Adjust this structure if required by the chosen framework while preserving separation between data and application code.

## 17. Deliverables and implementation requirements

Deliver a complete working website, not just a mockup, concept, or static design demonstration.

Include:

1. Complete source code.
2. Fully implemented page navigation.
3. Functional search, filtering, and sorting.
4. Interactive historical charts.
5. Validated relational-style data files.
6. Working data import and export.
7. Functional local data management interface.
8. Automated pricing and timeline calculations.
9. Clearly labeled fictional demonstration data.
10. Automated tests for calculations and data integrity.
11. GitHub Pages deployment configuration.
12. Detailed README documentation.
13. Instructions for adding and updating data.
14. Instructions for removing all demonstration data before launch.

Test the finished website using realistic demo scenarios, including multiple organizations, overlapping events, different peptide strengths, multiple testing laboratories, missing information, revised prices, and delayed event completions.

Prioritize correctness, maintainability, usability, and extensibility.

Begin by defining the technical architecture, data schemas, and relationships. Then implement the complete application, test the functionality, and resolve identified defects before declaring the project complete.
