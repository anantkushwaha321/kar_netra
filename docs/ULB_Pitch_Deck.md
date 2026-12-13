# KarNetra — Municipal Property Tax GIS + AI Audit Pitch Deck
*Urban Local Bodies (ULBs) ke liye Revenue Discovery & Audit Support Platform*

---

## Slide 1: Title
**KarNetra**
*Satellite & Drone GIS + AI se Property Tax Leakage Pakadne ka Audit Support Tool*
- **Promise:** "1 Ward ka Free Pilot — Agar measurable extra tax potential na dikhe, to koi kharcha nahi."
- **Target:** Nagar Nigam / Nagar Palika Parishad / Nagar Panchayat

---

## Slide 2: Asli Samasya (The Revenue Leakage Problem)
1. **Purane Registers:** Kai ULBs ka physical / ERP tax register 5–15 saal purana hai.
2. **3 Bade Leakage Sources:**
   - **Unassessed (Register mein nahi):** Naye makaan, colonies, godowns jo tax net se bahar hain.
   - **Extra Floors (Manzil chhupi hui):** 1-floor register mein, par site par 3–4 floors bane hain.
   - **Use Conversion:** Residential dikhakar commercial shops / coaching / clinic / banquet chal raha hai.
3. **Door-to-Door Survey ki Hadd:** Mehnga, slow (mahino lagte hain), aur manual error / local pressure ka risk.

---

## Slide 3: KarNetra Solution (Audit Support, Not Blind Enforcement)
- Hum municipality ka **GIS + AI audit assistant** dete hain:
  1. Drone / High-Res Imagery se har building ka **footprint, floors, aur use** nikalta hai.
  2. ULB ke existing CSV/Excel/ERP property tax register se **Spatial + Hindi/English Fuzzy Address Matching** karta hai.
  3. **Conservative Tax Gap** rupayon mein nikal kar sirf **shak wali (high-confidence)** buildings ki list Inspector ko deta hai.
- **Important:** Notice bhejne ka faisla **hamesha Municipal Officer** ka hota hai. KarNetra sirf verified proof deta hai.

---

## Slide 4: Kaise Kaam Karta Hai (7-Step Pipeline)
1. **Imagery:** Ward ka licensed drone orthomosaic ya Open Building Footprints.
2. **AI Detection:** Pretrained building segmentation + shadow/3D height se floors + rooftop/road cues se use.
3. **Register Clean & Import:** Messy CSV/Excel (Gali/Street, Makan/H.No., sq.m/sq.ft) automatic clean hota hai.
4. **Matching Engine:** Pehle GPS/parcel spatial join, phir Hindi/English fuzzy matching (multi-flat & compound support).
5. **Gap Calculator:** ULB ke apni rate-per-sqft, zone aur age formula se conservative annual gap.
6. **Commissioner Dashboard:** Map-first web UI — Teal (Matched), Amber (Under-assessed), Crimson (Not in Register).
7. **Offline Inspector PWA:** Mobile app par Inspector GPS + photo + naap leke **Confirm / False Positive** mark karta hai.

---

## Slide 5: Live Pilot Metrics & Targets (Malwa Pilot Benchmark)
| Metric | Target |
|---|---|
| Detection Precision (field-verified sahi flags) | **70%+** |
| Register Matching Rate | **80%+** |
| Extra Annual Tax Potential Identified | **Ward tax ka 5% – 15%+** |
| Inspector Field Time Saving | **50%+ bachat** (sirf flagged buildings par visit) |

---

## Slide 6: Commissioner & Inspector ko Kya Milta Hai
- **Commissioner:** Ek screen par *"kitna paisa leak ho raha hai"* (₹), ward-wise summary, aur 1-click PDF/Excel report.
- **Tax Superintendent:** Priority verification queue, confidence score, aur 'Assign for Field Visit' workflow.
- **Field Inspector:** Offline-capable mobile PWA (internet na ho tab bhi kaam kare, wapas aake sync), Hindi/English UI.

---

## Slide 7: Data Security & Legal Compliance (Built for Govt Trust)
- **DPDP Act 2023 Compliant:** Written Data Processing Agreement (DPA); owner data sirf audit ke liye use.
- **Indian Data Localization:** Hosting Indian-region cloud (MeitY-empanelled compatible) with full access audit logs.
- **DGCA Drone Rules:** Licensed drone operator + No-Fly/Green-Zone check.

---

## Slide 8: Commercial Model (Risk-Free Pilot se Scale)
1. **Phase 1 — 1 Ward Free Pilot (30–45 din):** Zero upfront fee. ULB sirf 1 ward ka register export aur ward boundary deta hai.
2. **Phase 2 — Full ULB Deployment (Flexible Options):**
   - **Hybrid (Recommended):** Chhota survey/onboarding fee + recovered extra tax gap ka **5–10% revenue share**; YA
   - **Per-Property Survey Fee:** ₹10–30 per property; YA
   - **Annual SaaS Licence:** ₹5–15 Lakh/year (ULB size ke hisaab se).

---

## Slide 9: ULB se Sirf Ye 3 Cheezein Chahiye (Pilot Start karne ke liye)
1. 1 selected ward ka **Property Tax Register export** (CSV/Excel).
2. Ward boundary shapefile / map (na ho to hum digitize karenge).
3. 1–2 Field Inspectors aur 1 nodal officer (verification & feedback ke liye).

---

## Slide 10: Next Steps
- Signed **Data-Sharing & Pilot Letter** (1 page).
- **Week 1–2:** Data cleaning + footprint matching + dashboard demo.
- **Week 3–4:** Field verification of top 100 flagged buildings + Commissioner ROI report.
