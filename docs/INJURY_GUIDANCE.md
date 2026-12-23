# Injury-aware training: guidance, sources and limits

The app lets a user record injuries or pain (by body region, phase and pain level) at first start and edit them any time.
It then marks each exercise as **ok**, **modify** (use an easier option), **avoid**, or **medical first**, and gives a cautious dose.
Code: `src/training/` (pure TypeScript, offline, no network). Tests: `tests/training-injury.test.ts`.

**It is not medical advice and it never diagnoses.** It must show this in the UI, and a qualified clinician (physiotherapist or sports medicine doctor) must review the rules, load levels and exercise list before any public release.

## What comes from published guidance
| Rule in the code | Source |
|---|---|
| Staying active and doing gentle exercise is generally helpful for back pain; stop if pain gets worse and see a GP | NHS back pain: https://www.nhs.uk/conditions/back-pain/ |
| Discomfort can be fine but exercise should not be painful; muscle work about 2 to 3 times a week; up to 3 sets of about 10 reps for back exercises | South Tees NHS BACKTracks: https://www.southtees.nhs.uk/services/back-pain/backtracks/standing-exercises/ ; Wrightington (WWL) NHS Low Back Pain Exercises Level 1 leaflet |
| Mild lower back discomfort is normal but do not push through pain; 5 to 15 repetitions for mobility exercises | East Lancashire NHS back pain general mobility leaflet: https://elht.nhs.uk/services/integrated-msk-pain-and-rheumatology-service/back-pain-general-mobility-exercises |
| Breathe continuously; contact your doctor if exercises make pain worse | British Heart Foundation, lower back pain exercises: https://www.bhf.org.uk/informationsupport/heart-matters-magazine/activity/exercises-for-lower-back-pain |
| Knee (patellofemoral) pain: combine hip- and knee-targeted exercise; higher volume such as 3 sets of 30 or more reps, 3 times a week as tolerated | JOSPT 2019 clinical practice guideline https://www.pubmed.gov/31475628/ ; AAFP summary https://www.aafp.org/afp/2020/1001/p442 |
| Shoulder (rotator cuff related) pain: active, progressive exercise and education first; trials used 2 to 7 sessions a week, 1 to 3 sets, 4 to 30 reps, for 4 to 16 weeks | JOSPT 2025 rotator cuff CPG https://www.apta.org/patient-care/evidence-based-practice-resources/cpgs/CPG_Rotator_Cuff_Tendinopathy_Diagnosis_Non-surgical_Medical_Care_Rehabilitation ; FITT scoping review https://pubmed.ncbi.nlm.nih.gov/38832666/ |
| Red flags needing medical advice first: loss of bladder or bowel control, numbness around the groin or saddle area, leg weakness, fever or feeling unwell, unexplained weight loss, pain after a fall or accident, cancer or osteoporosis history with new pain | NHS Northamptonshire cauda equina page https://www.nhft.nhs.uk/pscback ; SA Health https://www.sahealth.sa.gov.au/wps/wcm/connect/Public+Content/SA+Health+Internet/Conditions/Pain/Low+back+pain/When+to+seek+help+for+low+back+pain ; Bupa https://www.bupa.co.uk/newsroom/ourviews/back-pain |

## What is a project design assumption (needs clinician review)
- Allowed load level from phase and pain (acute or pain 7+: gentle movement only; pain 4 to 6: low loads; recovering: moderate; managed: normal).
- The 0 to 3 load levels given to each exercise for each region, and which exercises are easier options of which.
- "Max pain during exercise 3/10", and the progress, hold, regress and stop rules in `painCheck`.
- Any region without specific guidance (neck, elbow, wrist, upper back, hip, ankle) uses the generic cautious rules only.
- Blocking all exercise when any red flag is ticked (deliberately cautious).

## Limits
- Self-reported, no examination. Many conditions share symptoms.
- The exercise list is a starter set (31 exercises).
- Rules are not tailored to age, pregnancy, medication, heart or other conditions.
- Pain and injury notes are sensitive health data: keep them in the encrypted local database, never in logs, never sent anywhere.

## Before release
1. Clinician review of `src/training/exercises.ts` and `injury.ts` rules, with written sign-off.
2. User-facing disclaimer and "seek advice" screens reviewed.
3. Add more regions and exercises with sources for each.
