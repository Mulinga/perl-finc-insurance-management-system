# Perl Finc quotation and servicing demo – implementation baseline

## Confirmed operating rules
- Policy activation requires full client premium payment, recorded and verified by an administrator. Insurer policy issuance/confirmation remains a separate prerequisite.
- Instalment arrangements support both standard schedules and custom schedules. Staff can record receipts; administrators verify payments.
- Comprehensive motor pricing: insurer net premium plus percentage commission plus separately calculated statutory charges.
- Third-party motor pricing: insurer net premium is retained internally; a fixed client selling price is configured by vehicle class/period; broker margin is selling price less insurer net premium; statutory charges are separate. Third-party documents use an editable client-facing template before PDF generation.
- Final endorsements are issued by insurers. Perl Finc records the request, tracks status and uploads/verifies the insurer-issued final document. The application must not fabricate insurer-issued endorsements.
- Perl Finc processes and records refunds following cancellation, subject to approval and confirmed refund terms.
- Preserve source and effective date. Historical rates remain reference/demo rates until approved.

## Source matrix coverage
Motor workbook contains comprehensive rates, third-party rates, add-on benefits, vehicle classes, source notes and dropdowns. Named insurers: Definite Assurance, Kenya Orient Insurance, Monarch Insurance, Pioneer Insurance and Directline Assurance. Directline is identified as third-party-only and net of commission; do not compare its net rates directly with gross rates from other insurers. Preserve referral-only rates, missing attached third-party premium for certain Definite PSV comprehensive cases, PLL assumptions, Directline motorcycle period ambiguity, and conflicting EP/PVT inclusion notes.
Health workbook contains APA Jamii Plus, Jubilee J-Care, Jubilee J-Senior and Old Mutual Afya Imara variants, with member/age-band lookups and inpatient, outpatient, maternity, dental and optical benefits. Source dates include APA Nov 2025, Jubilee Nov 2023 and Old Mutual Oct 2022. Preserve source caveats, exclusions, omitted add-ons and calculator inconsistencies.

## Pricing logic
Comprehensive: commission = net premium × commission percentage / 100; client total = net premium + commission + statutory charges.
Third party: broker margin = fixed client selling price − insurer net premium; client total = fixed selling price + statutory charges.
Third-party client template is editable before PDF generation. Internal net premium and margin are not exposed in client-facing output by default. Price overrides require an authorised user, reason and audit entry.

## Modules
Motor quotations and comparison; health quotations and comparison; editable third-party quotation template and PDF; payment plans and instalments; payment recording and administrator verification; policy activation controls; insurer-issued endorsement tracking and final document storage; cancellations and refunds; insurer remittances; documents, renewals, reports and administrator configuration.

## Demo safety
Historical matrix rates are reference/demo until approved. Sample clients, quotations, payments and policies must be labelled fictional. Do not activate policies from partial or unverified payments. Do not generate insurer-issued endorsements. Do not represent payment gateways or insurer APIs as connected without credentials, provider approval and sandbox tests.
