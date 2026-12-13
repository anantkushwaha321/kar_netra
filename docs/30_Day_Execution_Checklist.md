# KarNetra — First 30 Days Action Plan (Section 14 Checklist)

## Week 1: ULB Discovery & Validation
- [ ] Shortlist 5 small/mid-size ULBs (Nagar Palika / mid-size Nagar Nigam in nearby districts).
- [ ] Meet Tax Superintendent & Revenue Officer at each ULB. Ask:
  - Where is the current property tax register stored (Excel, legacy ERP, or paper)?
  - When was the last GIS or door-to-door survey done?
  - What is their biggest bottleneck (commercial conversion, new outer colonies, or missing floors)?
  - Confirm their exact tax formula (`rate/sq.ft`, zone factor, age factor, residential vs commercial multiplier).

## Week 2: Open Footprints + Competitor Benchmark
- [ ] Download Google Open Buildings / Microsoft Building Footprints / OSM polygons for 1 target ward.
- [ ] Load into KarNetra via `/api/pipeline/ingest-footprints` + register sample via `/api/pipeline/import-register`.
- [ ] Benchmark 3–5 existing GIS vendors on GeM, LinkedIn, and Google (note their pricing, survey cycle time, and gaps).

## Week 3: Live Prototype Demo & Legal Prep
- [ ] Demo the KarNetra dashboard (showing ₹ yearly gap, Teal/Amber/Crimson map, and Inspector offline PWA) to the shortlisted ULB officer.
- [ ] Capture officer feedback on Hindi/English labels, tax formula accuracy, and report format.
- [ ] Share [MoU_and_Data_Sharing_Agreement_DPDP2023.md](MoU_and_Data_Sharing_Agreement_DPDP2023.md) for data handover clearance.

## Week 4: Registrations, Drone Partner & Pilot Launch
- [ ] Apply for **Startup India (DPIIT)** recognition (gives turnover & prior-experience exemption in govt tenders).
- [ ] Register as a Seller on **GeM (Government e-Marketplace)** + GST registration.
- [ ] Tie up with 1 local DGCA-licensed drone operator for per-sq-km pilot survey pricing.
- [ ] Submit [ULB_1Page_Pilot_Proposal.md](ULB_1Page_Pilot_Proposal.md) + [ULB_Pitch_Deck.md](ULB_Pitch_Deck.md) to lock in Pilot #1.
