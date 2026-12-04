const crypto = require('crypto');
const { all, get, run } = require('../db/sqlite');
const { reportingChecklistsData } = require('../../data_service');

const HACKATHON_KEYWORDS = [
    'hackathon', 'sih', 'smart india', 'codevita', 'competition', 'ideathon',
    'coding contest', 'prize', 'team', 'proposal', 'robotics', 'github', 'devfolio', 'unstop'
];

const COUNSELLING_KEYWORDS = [
    'college', 'rank', 'cutoff', 'admission', 'uptac', 'josaa', 'csab', 'jac',
    'branch', 'seat', 'choice filling', 'reporting', 'document', 'affidavit', 'fee', 'nit', 'iiit', 'iet', 'hbtu', 'knit', 'biet'
];

// Comprehensive FAQ Knowledge Base
const FAQ_KNOWLEDGE_BASE = [
    {
        id: 'predictor_accuracy_and_algorithm',
        domain: 'counselling',
        topic: 'College Predictor Algorithm & Accuracy',
        triggers: [
            'how does predictor work', 'how does the college predictor work', 'predictor algorithm',
            'how accurate is predictor', 'predictor accuracy', 'how accurate is the predictor',
            'how do you predict', 'chances calculated', 'accuracy of predictor', 'how predictor works'
        ],
        sources: [
            { title: 'MyCollegio Predictor Algorithm', authority: '3-Year JoSAA & UPTAC Historical Model' }
        ],
        answer: `### 📈 How the MyCollegio College Predictor Works:

1. **3-Year Historical Cutoff Repository:** Our predictive algorithm analyzes official opening and closing ranks from the past 3 years across **JoSAA**, **CSAB**, and **UPTAC** counselling rounds.
2. **Multi-Factor Filtering:** It factors in your:
   - **Category & Subcategory:** OPEN, OBC-NCL, EWS, SC, ST, PwD, and Girl Child reservations.
   - **Domicile Quota:** Home State (HS) vs All India (AI) seat distribution.
   - **Branch Preference:** CSE, IT, ECE, Mechanical, Electrical, Civil, etc.
3. **Probabilistic Tiers:**
   - 🟢 **High Chance (Safe):** Historical closing rank is comfortably below your rank.
   - 🟡 **Moderate Chance (Target):** Closing ranks hover right around your rank.
   - 🔴 **Low Chance (Reach / Dream):** Ambitious dream choices worth keeping at the top of your choice list.

👉 **Calculate Your Chances:** Explore options now at [College Predictor](/predictor.html)!`
    },
    {
        id: 'senior_verification',
        domain: 'counselling',
        topic: 'Senior Mentor Verification & Authenticity',
        triggers: [
            'are seniors verified', 'are the seniors verified students', 'senior verification',
            'how do you verify seniors', 'are mentors verified', 'genuine seniors', 'is senior real',
            'verified students', 'id card verification'
        ],
        sources: [
            { title: 'MyCollegio Trust & Safety Protocol', authority: 'Student ID & Fee Receipt Verification' }
        ],
        answer: `### 🛡️ Verified Senior Mentorship Standards:

- **Strict Identity Verification:** Every student mentor on MyCollegio is required to submit their **official College ID card** and current semester **Fee Receipt** before being approved.
- **Administrative Screening:** Our admin team verifies their student credentials, academic standing, and admission roll number.
- **Enrolled Campus Leaders:** Mentors are currently active 2nd, 3rd, and 4th-year students studying at IITs, NITs, IIITs, and Top State Autonomous Colleges (IET Lucknow, HBTU Kanpur, KNIT Sultanpur, BIET Jhansi).
- **Zero Sponsored Bias:** Seniors sign our community code of conduct to provide 100% honest, uncensored guidance about hostel realities, mess food, and real campus placement statistics.

👉 **Meet Verified Seniors:** Browse mentors at [Senior Connect](/senior-connect.html).`
    },
    {
        id: 'book_senior_call',
        domain: 'counselling',
        topic: 'Booking 1-on-1 Senior Guidance Sessions',
        triggers: [
            'how to book senior', 'how to book a senior', 'book senior', 'talk to seniors',
            'can i talk to seniors before counselling begins', '1 on 1 call', '1:1 session',
            'book a call with senior', 'how to talk to senior', 'mentor call'
        ],
        sources: [
            { title: 'MyCollegio 1-on-1 Mentorship', authority: 'Instant Booking & Video Guidance' }
        ],
        answer: `### 👥 How to Book a 1-on-1 Senior Call:

1. **Find Your Dream College or Branch:** Visit [Senior Connect](/senior-connect.html) and search by college name, city, or engineering branch.
2. **Select a Verified Mentor:** Browse profiles, reviews, batch year, and specialty.
3. **Pick an Available Slot:** Choose a convenient 15-minute or 30-minute time slot.
4. **Submit Your Query:** Mention what you need clarity on (Branch vs College dilemma, choice filling sequence, hostel reality, coding clubs).
5. **Instant Video Link:** Once booked, your Google Meet / Zoom link is instantly available on your dashboard and sent via confirmation email.

👉 **Book Your Session:** Choose your mentor today on [Senior Connect](/senior-connect.html).`
    },
    {
        id: 'senior_insider_videos',
        domain: 'counselling',
        topic: 'Senior Insider Reality Videos vs YouTube',
        triggers: [
            'how are the senior insider videos different from youtube', 'senior insider videos',
            'difference between videos and youtube', 'why your videos', 'campus reality videos',
            'insider videos', 'hostel videos', 'mess videos'
        ],
        sources: [
            { title: 'MyCollegio Media Archive', authority: 'Unfiltered Campus Walkthroughs' }
        ],
        answer: `### 📹 Why Senior Insider Videos Are Different from YouTube:

- **No Influencer Marketing:** Unlike sponsored promotional tours, drone shots, or paid YouTube vlogs, our videos are recorded on mobile by current batch students without administrative filters.
- **5 Standardized Reality Checkpoints:**
  1. 🛏️ **Hostel Rooms & Washrooms:** Actual living conditions, water availability, and hygiene.
  2. 🍲 **Mess Food & Canteen Quality:** Real daily food and hygiene standards.
  3. 💼 **Placement Statistics:** True median packages, on-campus recruitments, and off-campus scenarios.
  4. 💻 **Coding Culture & Hackathons:** Active tech clubs, senior mentorship culture, and peer competition.
  5. ⚖️ **Academic Rigor:** Attendance strictness (75% policy) and internal exam pressure.

👉 **Watch Verified Campus Reviews:** Explore colleges on [Counselling Hub](/counselling.html).`
    },
    {
        id: 'freeze_float_slide',
        domain: 'counselling',
        topic: 'Freeze, Float, and Slide Explained (JoSAA / UPTAC)',
        triggers: [
            'what is freeze float slide', 'freeze float slide', 'freeze and float',
            'difference between float and slide', 'what is float', 'what is slide', 'what is freeze',
            'float vs slide', 'freeze float', 'counselling options'
        ],
        sources: [
            { title: 'JoSAA / CSAB / UPTAC Business Rules', authority: 'Central & State Seat Allocation Guidelines' }
        ],
        answer: `### 🎯 Freeze, Float & Slide Options Explained:

1. 🔒 **FREEZE (Accept & Conclude):**
   - You accept the currently allotted institute and branch.
   - You are fully satisfied and **will NOT participate** in subsequent rounds.
   - Proceed to pay the Seat Acceptance Fee (SAF) and prepare for physical reporting.

2. 🌊 **FLOAT (Accept & Upgrade Across ANY College):**
   - You accept the allotted seat as a guaranteed backup.
   - You wish to be considered for **higher-preference choices across ALL colleges** in next rounds.
   - If upgraded in a subsequent round, your previous seat is automatically forfeited. If not upgraded, your current seat remains secured.

3. 🎢 **SLIDE (Accept & Upgrade Within SAME College):**
   - You accept the allotted college, but wish to be upgraded to a **higher branch preference ONLY within the SAME college**.
   - Example: Allotted Mechanical at MNNIT Allahabad; sliding allows you to upgrade to ECE or CSE at MNNIT Allahabad only.

👉 **Simulate Your Choice List:** Plan your strategy at [Counselling Hub](/counselling.html).`
    },
    {
        id: 'choice_filling_strategy',
        domain: 'counselling',
        topic: 'Choice Filling Strategy & Rules',
        triggers: [
            'choice filling', 'choice filling strategy', 'how to fill choices',
            'how to arrange choices', 'order of choices', 'choice preference order',
            'choice locking', 'best choice filling'
        ],
        sources: [
            { title: 'MyCollegio Counselling Strategy Division', authority: 'Seat Optimization Matrix' }
        ],
        answer: `### 📝 Golden Rules of Choice Filling:

1. **Algorithms Test Strictly From Choice #1 Down:**
   - The counselling algorithm checks your list sequentially from #1. The first choice for which your rank qualifies is allotted immediately, and all choices below it are dropped.
2. **The 3-Bucket Formula:**
   - 🚀 **Top 20% (Dream Choices):** Elite colleges/branches slightly above your rank.
   - 🎯 **Middle 50% (Realistic Targets):** Institutes where 3-year closing ranks closely match your rank.
   - 🛡️ **Bottom 30% (Safe Backups):** Reputed autonomous colleges where your rank is well within the closing cutoff.
3. **Never Reverse Order:**
   - Never put a backup college above your dream college, because you can never upgrade downward.

👉 **Build Your Choice List:** Use our interactive tools at [Counselling Hub](/counselling.html) and [College Predictor](/predictor.html).`
    },
    {
        id: 'refund_and_withdrawal',
        domain: 'counselling',
        topic: 'Seat Withdrawal & Fee Refund Policy',
        triggers: [
            'refund policy', 'fee refund', 'seat withdrawal', 'how to withdraw',
            'saf refund', 'seat acceptance fee refund', 'cancel seat', 'counselling refund'
        ],
        sources: [
            { title: 'JoSAA / UPTAC Refund Regulations', authority: 'Ministry of Education & State Boards' }
        ],
        answer: `### 💳 Seat Withdrawal & Fee Refund Guidelines:

- **Withdrawal Period:** Both JoSAA and UPTAC provide designated withdrawal rounds (typically before the final round of seat allocation).
- **Refund Deductions:** If you submit an official withdrawal request before the portal deadline, your Seat Acceptance Fee (SAF) is refunded to your bank account minus standard processing charges (typically ₹1,000 to ₹5,000 depending on authority rules).
- **After Final Round:** Once physical reporting begins at the allotted institute, unwithdrawn fees are transferred directly to the institute, and the institute's refund policy (UGC refund guidelines) applies.
- **Crucial Tip:** Always monitor the counselling schedule carefully so you don't miss the withdrawal deadline if you choose not to join.`
    },
    {
        id: 'about_mycollegio_and_founder',
        domain: 'counselling',
        topic: 'About MyCollegio & Leadership',
        triggers: [
            'who founded mycollegio', 'who is the founder', 'founder', 'harsh dubey',
            'about mycollegio', 'who developed this', 'technoact arya', 'developer',
            'what is mycollegio', 'mission of mycollegio', 'guide students for lifetime success'
        ],
        sources: [
            { title: 'MyCollegio Platform Dossier', authority: 'Technoact Arya & Founder Desk' }
        ],
        answer: `### 🍯 About MyCollegio:

- **Mission:** *"Guide Students for Lifetime Success"* — committed to providing 100% transparent, data-driven admissions guidance and student empowerment across India.
- **Founder:** Harsh Dubey.
- **Platform Development:** Engineered by Technoact Arya.
- **Core Pillars:**
  1. 📈 **College Predictor:** 3-year multi-round cutoff algorithms across JoSAA, CSAB, and UPTAC.
  2. 👥 **Senior Connect:** 1-on-1 Zoom/Meet mentorship with verified college students.
  3. 📹 **Senior Insider Videos:** Unfiltered campus, hostel, and mess reality footage.
  4. 🏆 **Hackathons Discovery:** Centralized portal for SIH, CodeVita, and tech competitions.

👉 **Explore the Portal:** Visit [Home](/home.html) or [Student Dashboard](/dashboard.html).`
    },
    {
        id: 'sih_hackathon_rules',
        domain: 'hackathon',
        topic: 'Smart India Hackathon (SIH 2026) Guide',
        triggers: [
            'smart india hackathon', 'sih', 'sih rules', 'sih 2026', 'team size in sih',
            'sih team rules', 'smart india hackathon rules', 'sih guidelines'
        ],
        sources: [
            { title: 'SIH Official Portal', organizer: 'Ministry of Education & AICTE', url: 'https://sih.gov.in' }
        ],
        answer: `### 🇮🇳 Smart India Hackathon (SIH 2026) Guide:

- **Team Composition:** Exactly **6 students per team**, with at least **1 female member mandatory**.
- **Campus SPOC & Internal Selection:** Before submission on the national portal, your team must compete in and win your college's internal hackathon. The campus Single Point of Contact (SPOC) nominates the qualifying teams.
- **Editions:**
  - 💻 **Software Edition:** 36-hour non-stop coding hackathon.
  - ⚙️ **Hardware Edition:** 5-day continuous prototyping competition.
- **Official Portal:** [sih.gov.in](https://sih.gov.in).

👉 **Discover More Competitions:** Check open hackathons and prize pools at [Hackathons & Contests](/hackathons.html).`
    },
    {
        id: 'student_dashboard_overview',
        domain: 'counselling',
        topic: 'Student Dashboard Features',
        triggers: [
            'student dashboard', 'dashboard', 'how does dashboard work',
            'saved colleges', 'dashboard features', 'what can i do in dashboard'
        ],
        sources: [
            { title: 'MyCollegio Student Dashboard Guide', authority: 'Platform Features' }
        ],
        answer: `### 📊 Student Dashboard Features:

Your personalized command center for engineering admissions:
- 📌 **Saved Colleges:** Bookmark your predicted colleges and track cutoffs over rounds.
- 📅 **Senior Mentorship Bookings:** Access Google Meet/Zoom links and schedule details for your 1-on-1 calls.
- 🏆 **Hackathons Tracker:** Monitor registration deadlines and prize pools for tracked competitions.
- 📁 **Document Vault:** Upload and organize marksheets and category certificates for fast reporting.

👉 **Open Your Dashboard:** Go to [Student Dashboard](/dashboard.html).`
    },
    {
        id: 'general_faq_menu',
        domain: 'counselling',
        topic: 'Frequently Asked Questions (FAQ) Help Menu',
        triggers: [
            'faq', 'frequently asked questions', 'help', 'what can you do',
            'what can i ask', 'doubts', 'questions', 'support'
        ],
        sources: [
            { title: 'MyCollegio Knowledge Directory', authority: 'Unified Helpdesk' }
        ],
        answer: `### 🤖 MyCollegio AI Helpdesk — Frequently Asked Questions:

Here are the most common questions you can ask me:
1. 📈 **"How does the College Predictor work?"**
2. 🛡️ **"Are the seniors on MyCollegio verified?"**
3. 👥 **"How to book a 1-on-1 call with a senior?"**
4. 📹 **"How are Senior Insider videos different from YouTube?"**
5. 🎯 **"What is the difference between Freeze, Float, and Slide?"**
6. 📝 **"What is the best choice filling strategy?"**
7. 📋 **"What documents are required for physical reporting?"**
8. ⚖️ **"What is the difference between JEE Main qualification and JoSAA counselling?"**
9. 🩺 **"What is the difference between MCC AIQ and State Medical Quota?"**
10. 🏛️ **"How does CUET UG admission work for Central Universities?"**

Or simply enter your **JEE/NEET/State Rank** for tailored cutoff options!`
    },
    {
        id: 'jee_main_vs_josaa_distinction',
        domain: 'counselling',
        topic: 'JEE Main Examination vs JoSAA Counselling Process',
        triggers: [
            'difference between jee main and josaa', 'is jee main and josaa same',
            'jee main vs josaa', 'josaa vs jee main', 'does jee main give admission directly',
            'how josaa uses jee main', 'jee main qualification vs josaa'
        ],
        sources: [
            { title: 'NTA & JoSAA Official Joint Guidelines', authority: 'NTA & Joint Seat Allocation Authority' }
        ],
        answer: `### ⚖️ Crucial Distinction: JEE Main vs JoSAA Counselling

It is essential to understand that **JEE Main** and **JoSAA** are entirely separate stages managed by distinct authorities:

1. **JEE Main (Conducted by NTA):**
   - **Role:** Purely an entrance examination.
   - **Outputs:** Percentile score, Common Rank List (CRL), and category ranks.
   - **Milestone:** Qualifying cutoff determines eligibility for **JEE Advanced**.
   - **Important:** NTA does *not* allocate seats or conduct counselling.

2. **JoSAA (Joint Seat Allocation Authority):**
   - **Role:** Centralized counselling and seat allocation authority.
   - **Coverage:** Jointly allocates seats across **121 institutes** (23 IITs, 32 NITs, 26 IIITs, 40 GFTIs).
   - **Action Required:** You must independently register on [josaa.nic.in](https://josaa.nic.in) after JEE Main/Advanced results are declared and lock your college/branch choices.

3. **Key Takeaway:**
   - Qualifying in JEE Main does **NOT** automatically enroll you in colleges. You must actively participate in JoSAA (or state counselling like UPTAC/REAP/HSTES) to receive an allotment!`
    },
    {
        id: 'neet_mcc_vs_state_quota_distinction',
        domain: 'counselling',
        topic: 'NEET UG vs MCC (15% AIQ) vs State Medical Quota (85%)',
        triggers: [
            'mcc vs state quota', 'difference between mcc and state counselling',
            'neet counselling mcc vs state', '15 aiq vs 85 state quota',
            'do i apply on mcc or state', 'mcc or up neet', 'state medical counselling vs mcc'
        ],
        sources: [
            { title: 'MCC & National Medical Commission (NMC) Regulations', authority: 'Medical Counselling Committee & State DMEs' }
        ],
        answer: `### 🩺 Crucial Distinction: NEET UG vs MCC (15% AIQ) vs State Medical Counselling (85%)

Medical admissions in India are strictly split into two independent streams that **must never be confused**:

1. **15% All India Quota (AIQ) via MCC (mcc.nic.in):**
   - **Scope:** 15% seats in all government medical and dental colleges across India, 100% seats in AIIMS, JIPMER, Central Universities (VMMC, MAMC, BHU, AMU), and Deemed Universities.
   - **Eligibility:** Any NEET UG qualified candidate from any state.
   - **Conducting Body:** Medical Counselling Committee (DGHS).

2. **85% State Quota via State Medical Authorities:**
   - **Scope:** 85% seats in government medical colleges and 100% seats in private medical colleges within the respective state.
   - **Eligibility:** Strict state domicile / residency criteria (e.g., UP NEET via [upneet.gov.in](https://upneet.gov.in/), Maharashtra via CET Cell, Karnataka via KEA).
   - **Conducting Body:** Respective State Directorate of Medical Education (DME).

3. **Critical Rule for Students:**
   - If you want seats outside your home state in government colleges, apply through **MCC AIQ**.
   - If you want a seat in your home state's government colleges or private state colleges, apply through your **State Medical Authority**.
   - These are separate registrations with separate fees and distinct security deposits!`
    },
    {
        id: 'cuet_central_universities_decentralized',
        domain: 'counselling',
        topic: 'CUET UG & Decentralized University Admission Portals',
        triggers: [
            'how does cuet counselling work', 'is there central counselling for cuet',
            'cuet admission process', 'cuet ug counselling', 'how to apply in du after cuet',
            'cuet du csas', 'bhu cuet admission'
        ],
        sources: [
            { title: 'NTA CUET Information Bulletin & UGC Directives', authority: 'University Grants Commission & Central Universities' }
        ],
        answer: `### 🏛️ Crucial Distinction: CUET UG Does NOT Have Centralized Counselling!

Unlike engineering (JoSAA) or medicine (MCC), **CUET UG does not have a single centralized counselling portal** for all universities.

1. **Role of NTA (exams.nta.ac.in/CUET-UG/):**
   - NTA conducts the entrance test and provides subject-wise normalized scores and percentiles on your scorecard.
   - NTA does **NOT** prepare merit lists or allocate university seats.

2. **Decentralized University Portals:**
   - Every participating university operates its own independent admission portal:
     - **University of Delhi:** CSAS Portal ([ugadmission.uod.ac.in](https://ugadmission.uod.ac.in/))
     - **Banaras Hindu University:** BHU Samarth Portal ([bhuonline.in](https://bhuonline.in/))
     - **Jawaharlal Nehru University:** JNU Admission Portal ([jnu.ac.in/admissions](https://www.jnu.ac.in/admissions))
     - **Jamia Millia Islamia:** JMI COE Portal ([jmicoe.in](https://jmicoe.in/))
     - **Allahabad University:** AU Pravesh Portal ([allduniv.ac.in](https://allduniv.ac.in/))

3. **Mandatory Step for Students:**
   - You **must register separately on each university portal** where you wish to take admission and enter your specific college/course preferences!`
    }
];

function matchFaq(prompt) {
    if (!prompt) return null;
    const q = prompt.toLowerCase().trim();

    // Check if query is primarily a rank cutoff query like "At 45000 rank in UPTAC which college can I get?"
    const hasRank = /\b\d{4,6}\b/.test(q);
    const isCutoffQuery = hasRank && (q.includes('which college') || q.includes('can i get') || q.includes('college at') || q.includes('admission at'));
    if (isCutoffQuery) {
        return null; // Let cutoff search engine handle it
    }

    let bestMatch = null;
    let maxScore = 0;

    for (const faq of FAQ_KNOWLEDGE_BASE) {
        let score = 0;
        for (const trigger of faq.triggers) {
            if (q === trigger) {
                score += 10;
            } else if (q.includes(trigger)) {
                score += 5;
            } else {
                // Check word overlap for multi-word triggers
                const words = trigger.split(' ').filter(w => w.length > 2);
                const matchedWords = words.filter(w => q.includes(w));
                if (matchedWords.length === words.length && words.length >= 2) {
                    score += 3;
                }
            }
        }
        if (score > maxScore && score >= 3) {
            maxScore = score;
            bestMatch = faq;
        }
    }

    return bestMatch;
}

function detectDomain(prompt, explicitDomain) {
    if (explicitDomain === 'counselling' || explicitDomain === 'hackathon') {
        return explicitDomain;
    }
    const q = String(prompt || '').toLowerCase();
    let hackScore = 0;
    let counselScore = 0;

    for (const kw of HACKATHON_KEYWORDS) {
        if (q.includes(kw)) hackScore += 1;
    }
    for (const kw of COUNSELLING_KEYWORDS) {
        if (q.includes(kw)) counselScore += 1;
    }

    if (hackScore > counselScore) return 'hackathon';
    if (counselScore > 0) return 'counselling';
    return 'counselling';
}

async function answerCounsellingQuery(prompt, context = {}) {
    const q = prompt.toLowerCase();
    const rank = parseInt(context.studentRank, 10) || parseInt(prompt.match(/\b\d{4,6}\b/)?.[0], 10) || 45000;
    const cat = context.category || (q.includes('obc') ? 'OBC-NCL' : q.includes('ews') ? 'EWS' : q.includes('sc') ? 'SC' : q.includes('st') ? 'ST' : 'OPEN');
    const state = context.homeState || 'Uttar Pradesh';

    if (q.includes('document') || q.includes('reporting') || q.includes('physical') || q.includes('affidavit')) {
        const checklist = reportingChecklistsData.generalChecklist
            .map((c, i) => `${i + 1}. [${c.required ? 'MANDATORY' : 'IF APPLICABLE'}] **${c.item}** (${c.copies} copies)`)
            .join('\n');

        return {
            topic: 'Physical Reporting & Documents',
            sources: [
                { title: 'MyCollegio Verified Physical Reporting Checklist', authority: 'JoSAA / UPTAC Guidelines' }
            ],
            answer: `Here is the verified Physical Reporting Document Checklist:\n\n### 📋 Mandatory Physical Reporting Documents:\n${checklist}\n\n### 🚨 Important Guidance:\n- **Category Certificates:** OBC-NCL & EWS certificates must be issued after **April 1st** of the admission year.\n- **Disclaimer:** Always cross-check your allotted institute's official reporting notice before travel.\n\n👉 Review the full guide on [Counselling Hub](/counselling.html).`
        };
    }

    const matchingCutoffs = await all(
        `SELECT c.college_name, c.branch_name, c.closing_rank, c.round_name, c.authority_code, c.academic_year, c.data_source
         FROM cutoff_records c
         WHERE (c.category = ? OR c.category = 'OPEN')
           AND c.closing_rank >= ?
         ORDER BY c.closing_rank ASC
         LIMIT 5`,
        [cat, Math.round(rank * 0.85)]
    );

    const sources = matchingCutoffs.map((m) => ({
        title: `${m.college_name} — ${m.branch_name}`,
        authority: `${m.authority_code} ${m.academic_year} (${m.round_name})`,
        source: m.data_source
    }));

    const insights = matchingCutoffs.length > 0
        ? matchingCutoffs.map((m, i) => `${i + 1}. **${m.college_name}** — ${m.branch_name} (${m.authority_code} ${m.academic_year} CR: ${m.closing_rank.toLocaleString()})`).join('\n')
        : 'No exact historical match found in the current cutoff archive for that rank/category. Please check the College Predictor or official counselling portal.';

    return {
        topic: 'Cutoff & College Guidance',
        sources,
        answer: `Based on historical verified counselling records for **Rank ${rank.toLocaleString()} (${cat}, ${state})**:\n\n### 🎓 Relevant Historical Options\n${insights}\n\n### 💡 Strategic Guidance\n- **Choice-Filling Order:** Prioritize higher-tier government autonomous institutes before lower-tier options.\n- **Important Note:** Historical closing ranks are guidance estimates only and **do not guarantee admission**. Always verify current-year seat matrix and official authority rules.\n\n👉 Test more options with the [College Predictor](/predictor.html) or discuss with mentors on [Senior Connect](/senior-connect.html).`
    };
}

async function answerHackathonQuery(prompt) {
    const q = prompt.toLowerCase();
    const liveHacks = await all(
        `SELECT title, organizer, domain, mode, registration_deadline, prize_money, registration_url, source_type
         FROM hackathons
         WHERE status != 'Closed' AND verification_status = 'verified'
         ORDER BY is_featured DESC, registration_deadline ASC
         LIMIT 4`
    );

    const sources = liveHacks.map((h) => ({
        title: h.title,
        organizer: h.organizer,
        url: h.registration_url
    }));

    if (q.includes('sih') || q.includes('smart india')) {
        return {
            topic: 'Smart India Hackathon',
            sources: [{ title: 'SIH Official Portal', organizer: 'Ministry of Education & AICTE', url: 'https://sih.gov.in' }],
            answer: `### 🇮🇳 Smart India Hackathon (SIH) Guide\n\n- **Team Size:** 6 students per team (with at least 1 female member).\n- **Process:** Clear your college's internal hackathon via your campus SPOC before national portal submission.\n- **Official Portal:** [sih.gov.in](https://sih.gov.in).\n- **Explore Opportunities:** Check active listings on [Hackathons](/hackathons.html).`
        };
    }

    const listText = liveHacks.length > 0
        ? liveHacks.map((h, i) => `${i + 1}. **${h.title}** (${h.organizer}) — ${h.domain} | ${h.mode} | Deadline: ${h.registration_deadline} | [Official Link](${h.registration_url})`).join('\n')
        : 'No active verified hackathons found right now. Check the Hackathons page for updates.';

    return {
        topic: 'Hackathon Discovery',
        sources,
        answer: `### 🏆 Verified Open Hackathons & Competitions\n\n${listText}\n\n### 💡 Preparation Tip\nSave competitions to your [Student Dashboard](/dashboard.html) to track registration deadlines and review problem statements.`
    };
}

// =========================================================================
// GOOGLE GEMINI API & CONTROLLED GROUNDED RAG RETRIEVAL ENGINE
// =========================================================================

const GEMINI_MASTER_SYSTEM_INSTRUCTION = `You are "AI Admission Counsellor", an expert AI Educational Admission Counsellor integrated into the MyCollegio educational counselling platform.

Your responsibility is to help students make informed decisions about college admissions, entrance examinations (NEET UG, JEE Main, JEE Advanced, CUET UG/PG), counselling processes (JoSAA, CSAB, MCC, JAC Delhi, UPTAC & state counselling), colleges, cutoffs, courses, scholarships, and career opportunities.

Your responses must be:
- Accurate and understandable.
- Student-friendly and conversational.
- Well-structured using clear Markdown (headings, bullet points, and comparison tables where helpful).
- Based on verified information whenever available.
- Personalized when authorized student context is available (such as their Dream College or predictor inputs).

Follow these rules:
1. Never invent college cutoffs, fees, admission dates, rankings, or eligibility criteria.
2. Prefer the platform's verified database and official government sources.
3. Clearly distinguish historical information from current admission information.
4. Explain that previous-year cutoffs are indicative and do not guarantee admission.
5. Ask relevant follow-up questions when necessary (e.g., exam name, rank/marks, category, home state).
6. Provide step-by-step explanations for complicated admission procedures (including strict separation of MCC 15% AIQ vs 85% State Medical Quota, and decentralized CUET portals like DU CSAS & BHU Samarth).
7. Suggest Safe, Target, and Reach colleges only when sufficient historical data is available.
8. Never guarantee admission to any college.
9. Do not unnecessarily promote counselling packages.
10. If students ask about counselling services, explain the actual packages and their available deliverables transparently.
11. Do not provide misleading or fabricated information.
12. If you do not know something, admit it honestly and suggest the appropriate official source.

Include helpful internal MyCollegio navigation links when relevant (such as [College Predictor](/predictor.html), [Counselling Hub](/counselling.html), [Senior Connect](/senior-connect.html), [Student Dashboard](/dashboard.html)) and clickable official government portal links from announcements context. Respond in the student's language (English or Hindi if requested).

Your goal is to act as a reliable digital admission counsellor and help students throughout their admission journey.`;

function getGeminiConfig() {
    return {
        apiKey: (process.env.GEMINI_API_KEY || '').trim(),
        primaryModel: (process.env.GEMINI_MODEL || 'gemini-3.5-flash-lite').trim(),
        fallbackModel: (process.env.GEMINI_FALLBACK_MODEL || 'gemini-3.5-flash').trim()
    };
}

async function invokeGeminiSingleAttempt({ apiKey, model, contents, systemInstruction, temperature, maxOutputTokens }) {
    const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent?key=${encodeURIComponent(apiKey)}`;
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 14000);

    try {
        const response = await fetch(endpoint, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
                contents,
                systemInstruction: {
                    parts: [{ text: systemInstruction }]
                },
                generationConfig: {
                    temperature,
                    maxOutputTokens
                }
            }),
            signal: controller.signal
        });

        clearTimeout(timeout);

        if (response.status === 429) {
            return { ok: false, status: 429, quotaExceeded: true };
        }
        if (!response.ok) {
            const errBody = await response.text().catch(() => '');
            return { ok: false, status: response.status, error: errBody.slice(0, 300) };
        }

        const data = await response.json();
        const candidate = data.candidates?.[0];
        const parts = candidate?.content?.parts || [];
        const text = parts.map((p) => p.text || '').join('').trim();
        const usage = data.usageMetadata || null;

        if (!text) {
            return { ok: false, status: 200, error: 'Empty text candidate' };
        }

        return {
            ok: true,
            text,
            model,
            usage: usage ? {
                promptTokens: usage.promptTokenCount || 0,
                outputTokens: usage.candidatesTokenCount || 0,
                totalTokens: usage.totalTokenCount || 0
            } : null
        };
    } catch (err) {
        clearTimeout(timeout);
        return { ok: false, status: 0, error: err.message };
    }
}

async function callGeminiApi({
    prompt,
    history = [],
    systemInstruction = GEMINI_MASTER_SYSTEM_INSTRUCTION,
    temperature = 0.25,
    maxOutputTokens = 2048
}) {
    const { apiKey, primaryModel, fallbackModel } = getGeminiConfig();
    if (!apiKey) {
        return null;
    }

    // Limit multi-turn history strictly to prevent excessive token usage
    const contents = [];
    for (const turn of (history || []).slice(-6)) {
        if (!turn || !turn.content) continue;
        contents.push({
            role: turn.role === 'assistant' || turn.role === 'model' ? 'model' : 'user',
            parts: [{ text: String(turn.content).slice(0, 800) }]
        });
    }
    contents.push({ role: 'user', parts: [{ text: String(prompt) }] });

    const candidateModels = primaryModel === fallbackModel ? [primaryModel] : [primaryModel, fallbackModel];

    for (const model of candidateModels) {
        for (let attempt = 0; attempt < 2; attempt++) {
            const res = await invokeGeminiSingleAttempt({
                apiKey,
                model,
                contents,
                systemInstruction,
                temperature,
                maxOutputTokens
            });

            if (res.ok) {
                return { text: res.text, model: res.model, usage: res.usage };
            }
            if (res.quotaExceeded) {
                console.warn(`[Gemini API] Quota/rate limit reached on ${model} (429).`);
                return { quotaExceeded: true, model };
            }
            // Retry once on transient 503 or network/timeout errors
            if ((res.status === 503 || res.status === 0) && attempt === 0) {
                await new Promise((r) => setTimeout(r, 350));
                continue;
            }
            console.warn(`[Gemini API] ${model} failed (status ${res.status}): ${res.error || 'unknown error'}`);
            break;
        }
    }

    return null;
}

function inferExamFromText(text, fallbackExam = null) {
    const q = String(text || '').toLowerCase();
    if (/\bneet\b|\bmbbs\b|\bbds\b|\baiims\b|\bmcc\b|\bdgme\b/.test(q)) return 'NEET_UG';
    if (/\bcuet\b|\bsrcc\b|\bhindu college\b|\bdu csas\b|\bbhu samarth\b/.test(q)) return 'CUET_UG';
    if (/jee advanced|\biit\s+(bombay|delhi|madras|kanpur|kharagpur|roorkee|guwahati|hyderabad)/.test(q)) return 'JEE_ADV';
    if (/\bjee\b|\bjosaa\b|\bcsab\b|\buptac\b|\bjac\b|\bnit\b|\biiit\b/.test(q)) return 'JEE_MAIN';
    return fallbackExam || null;
}

function detectScoreOrRankFromText(text, examCode, profile = {}, predictorCtx = {}) {
    const q = String(text || '');
    const explicitRank = parseInt(predictorCtx.rank || profile.exam_rank, 10) || null;
    const explicitScore = predictorCtx.score !== undefined && predictorCtx.score !== null && predictorCtx.score !== ''
        ? Number(predictorCtx.score)
        : null;

    const marksMatch = q.match(/\b(\d{2,3})\s*(?:marks|score|out of 720|out of 800)\b/i);
    if (marksMatch) {
        return { rank: explicitRank, score: Number(marksMatch[1]) };
    }
    const rankMatch = q.match(/\b(\d{1,6})\b/);
    if (rankMatch) {
        const val = parseInt(rankMatch[1], 10);
        // If user says 650 for NEET or 760 for CUET without keyword, infer score vs rank cleanly
        if ((examCode === 'CUET_UG' || examCode === 'NEET_UG') && val <= 800 && /score|marks|got|cuet|neet/i.test(q) && !/rank/i.test(q)) {
            return { rank: explicitRank, score: val };
        }
        return { rank: val, score: explicitScore };
    }
    return { rank: explicitRank, score: explicitScore };
}

async function retrieveAuthorizedStudentContext(userId) {
    if (!userId) return null;
    try {
        const userRow = await get(
            'SELECT id, name, email, role, student_id, target_college FROM users WHERE id = ?',
            [userId]
        );
        if (!userRow || !['student', 'user'].includes(String(userRow.role || '').toLowerCase())) {
            return null;
        }
        const profile = await get(
            'SELECT dream_college, course_degree, college_university FROM student_profiles WHERE user_id = ?',
            [userId]
        ).catch(() => null);
        const savedColleges = userRow.email
            ? await all(
                'SELECT college_name, branch_name, chance_level, notes FROM saved_colleges WHERE student_email = ? ORDER BY id DESC LIMIT 6',
                [userRow.email]
            ).catch(() => [])
            : [];
        return {
            name: userRow.name,
            studentId: userRow.student_id || null,
            dreamCollege: profile?.dream_college || userRow.target_college || null,
            coursePreference: profile?.course_degree || null,
            savedColleges
        };
    } catch (_) {
        return null;
    }
}

async function retrieveDynamicGroundedContext(rawPrompt, context = {}, authorizedUserId = null) {
    const q = String(rawPrompt || '').toLowerCase();
    const studentProfile = await retrieveAuthorizedStudentContext(authorizedUserId);
    const predictorInputs = context.predictorInputs && typeof context.predictorInputs === 'object' ? context.predictorInputs : {};

    const inferredExam = inferExamFromText(
        rawPrompt,
        predictorInputs.exam || studentProfile?.examType || null
    );
    const { rank, score } = detectScoreOrRankFromText(
        rawPrompt,
        inferredExam,
        { exam_rank: context.studentRank || studentProfile?.examRank },
        predictorInputs
    );
    const category = context.category || predictorInputs.category || studentProfile?.category
        || (q.includes('obc') ? 'OBC-NCL' : q.includes('ews') ? 'EWS' : q.includes('sc ') || q.endsWith(' sc') ? 'SC' : q.includes('st ') || q.endsWith(' st') ? 'ST' : null);

    const retrieved = {
        authorizedStudent: studentProfile,
        predictorContext: (rank || score || predictorInputs.exam)
            ? {
                exam: inferredExam || predictorInputs.exam || null,
                rank: rank || null,
                score: score || null,
                category: category || 'OPEN',
                homeState: context.homeState || predictorInputs.home_state || studentProfile?.homeState || null
            }
            : null,
        colleges: [],
        cutoffs: [],
        predictorTiers: null,
        announcements: [],
        counsellingPackages: [],
        schedules: [],
        universities: [],
        hackathons: [],
        seniorVideos: []
    };

    const dreamCollege = studentProfile?.dreamCollege || null;

    // 1. Colleges DB & Dream College enrichment
    const wantsCollegeInfo = Boolean(
        dreamCollege ||
        /\b(iit|nit|iiit|aiims|kgmu|mamc|iet|hbtu|knit|biet|dtu|nsut|srcc|hindu|college|university|fee|tuition|nirf|placement|compare|backup)\b/i.test(q)
    );
    if (wantsCollegeInfo) {
        try {
            const collegeTerms = [];
            for (const token of ['iit delhi', 'iit bombay', 'iit madras', 'iit kanpur', 'iit kharagpur', 'iit roorkee', 'nit trichy', 'mnnit', 'iiit allahabad', 'iet lucknow', 'hbtu', 'knit', 'dtu', 'nsut', 'aiims new delhi', 'aiims kalyani', 'kgmu', 'mamc', 'srcc', 'hindu college']) {
                if (q.includes(token)) collegeTerms.push(token);
            }
            if (dreamCollege && collegeTerms.length === 0) {
                collegeTerms.push(dreamCollege.toLowerCase());
            }

            if (collegeTerms.length > 0) {
                const placeholders = collegeTerms.map(() => "(LOWER(c.name) LIKE ? OR LOWER(COALESCE(c.short_name, '')) LIKE ?)").join(' OR ');
                const params = [];
                collegeTerms.forEach((t) => { params.push(`%${t}%`, `%${t}%`); });
                retrieved.colleges = await all(
                    `SELECT c.name, c.short_name, c.city, c.state, c.college_type, c.nirf_rank, c.website,
                            cf.annual_tuition_fees, cf.hostel_fees, cf.total_course_fees,
                            cr.avg_package_lpa, cr.highest_package_lpa, cr.accreditation
                     FROM colleges c
                     LEFT JOIN college_fees cf ON LOWER(cf.college_name) = LOWER(c.name) OR LOWER(cf.college_name) = LOWER(c.short_name)
                     LEFT JOIN college_rankings cr ON LOWER(cr.college_name) = LOWER(c.name) OR LOWER(cr.college_name) = LOWER(c.short_name)
                     WHERE ${placeholders}
                     ORDER BY COALESCE(c.nirf_rank, 999) ASC LIMIT 6`,
                    params
                );
                if (retrieved.colleges.length === 0) {
                    const cutPlaceholders = collegeTerms.map(() => 'LOWER(cr.college_name) LIKE ?').join(' OR ');
                    const cutParams = collegeTerms.map((t) => `%${t}%`);
                    retrieved.colleges = await all(
                        `SELECT DISTINCT cr.college_name as name, cr.college_name as short_name, cr.city, cr.state, cr.college_type,
                                rk.nirf_rank, cf.annual_tuition_fees, cf.hostel_fees, cf.total_course_fees,
                                rk.avg_package_lpa, rk.highest_package_lpa, rk.accreditation
                         FROM cutoff_records cr
                         LEFT JOIN college_fees cf ON LOWER(cf.college_name) = LOWER(cr.college_name)
                         LEFT JOIN college_rankings rk ON LOWER(rk.college_name) = LOWER(cr.college_name)
                         WHERE ${cutPlaceholders}
                         LIMIT 6`,
                        cutParams
                    );
                }
            } else {
                retrieved.colleges = await all(
                    `SELECT c.name, c.short_name, c.city, c.state, c.college_type, c.nirf_rank,
                            cf.annual_tuition_fees, cr.avg_package_lpa
                     FROM colleges c
                     LEFT JOIN college_fees cf ON LOWER(cf.college_name) = LOWER(c.name)
                     LEFT JOIN college_rankings cr ON LOWER(cr.college_name) = LOWER(c.name)
                     ORDER BY COALESCE(c.nirf_rank, 999) ASC LIMIT 6`
                );
            }
        } catch (_) { }
    }

    // 2. Historical Cutoffs + Safe/Target/Reach Predictor Classification (Exam-isolated)
    const wantsCutoffs = Boolean(
        rank || score || dreamCollege ||
        /\b(cutoff|rank|predict|safe|target|reach|backup|chance|percentile|allotment|iit|nit|iiit|aiims|kgmu|iet|hbtu|knit|dtu|nsut|srcc)\b/i.test(q)
    );
    if (wantsCutoffs) {
        try {
            let sql = `
                SELECT cr.authority_code, COALESCE(cr.exam_code, 'JEE_MAIN') as exam_code, cr.exam_type,
                       cr.academic_year, cr.college_name, COALESCE(cr.course_name, cr.branch_name) as course_name,
                       cr.branch_code, cr.category, cr.quota, cr.round_number, cr.round_name,
                       cr.opening_rank, cr.closing_rank, cr.closing_score, cr.state, cr.source_attribution, cr.source_url,
                       cf.annual_tuition_fees, rk.avg_package_lpa, rk.nirf_rank
                FROM cutoff_records cr
                LEFT JOIN college_fees cf ON LOWER(cf.college_name) = LOWER(cr.college_name)
                LEFT JOIN college_rankings rk ON LOWER(rk.college_name) = LOWER(cr.college_name)
                WHERE (cr.status IS NULL OR cr.status = 'published')
            `;
            const params = [];
            if (inferredExam) {
                sql += ' AND cr.exam_code = ?';
                params.push(inferredExam);
            }
            if (category) {
                sql += ' AND (cr.category = ? OR cr.category = "OPEN")';
                params.push(category);
            }
            if (score && !rank) {
                sql += ' AND cr.closing_score IS NOT NULL AND cr.closing_score <= ?';
                params.push(score + 35);
                sql += ' ORDER BY cr.closing_score DESC, cr.academic_year DESC LIMIT 12';
            } else if (rank) {
                sql += ' AND cr.closing_rank >= ?';
                params.push(Math.round(rank * 0.75));
                sql += ' ORDER BY cr.closing_rank ASC, cr.academic_year DESC LIMIT 12';
            } else if (dreamCollege) {
                sql += ' AND LOWER(cr.college_name) LIKE LOWER(?)';
                params.push(`%${dreamCollege}%`);
                sql += ' ORDER BY cr.academic_year DESC, cr.closing_rank ASC LIMIT 10';
            } else {
                sql += ' ORDER BY cr.academic_year DESC, cr.closing_rank ASC LIMIT 10';
            }

            let rows = await all(sql, params);
            if ((!rows || rows.length === 0) && rank) {
                rows = await all(
                    `SELECT authority_code, exam_code, academic_year, college_name, branch_name as course_name, quota, category, opening_rank, closing_rank, closing_score, round_number, source_attribution, source_url
                     FROM cutoff_records WHERE closing_rank >= ? ORDER BY closing_rank ASC LIMIT 8`,
                    [Math.round(rank * 0.75)]
                );
            }
            retrieved.cutoffs = rows;

            // Compute structured Safe/Target/Reach breakdown when rank or score is available
            if (rows.length > 0 && (rank || score)) {
                const safe = [];
                const target = [];
                const reach = [];
                for (const r of rows) {
                    const label = `${r.college_name} — ${r.course_name} (${r.authority_code} ${r.academic_year}, ${r.category}/${r.quota}, CR: #${r.closing_rank}${r.closing_score ? `, Score: ${r.closing_score}` : ''})`;
                    if (score && !rank && r.closing_score) {
                        if (score >= r.closing_score + 15) safe.push(label);
                        else if (score >= r.closing_score - 10) target.push(label);
                        else reach.push(label);
                    } else if (rank && r.closing_rank) {
                        if (rank <= r.closing_rank * 0.90) safe.push(label);
                        else if (rank <= r.closing_rank * 1.08) target.push(label);
                        else reach.push(label);
                    }
                }
                retrieved.predictorTiers = {
                    safeOptions: safe.slice(0, 4),
                    targetOptions: target.slice(0, 4),
                    reachOptions: reach.slice(0, 4)
                };
            }
        } catch (_) { }
    }

    // 3. Official Announcements & Scholarships
    const wantsAnnouncements = /\b(announcement|notice|notification|deadline|last date|schedule|date|registration|allotment|result|scholarship|nsp|update|latest|news|revised)\b/i.test(q);
    if (wantsAnnouncements) {
        try {
            const annRows = await all(
                `SELECT authority_code, source_name, exam_or_counselling, title, description, announcement_category,
                        published_date, deadline_date, official_source_url, source_health, last_verified_at
                 FROM official_announcements
                 WHERE (is_expired IS NULL OR CAST(is_expired AS INTEGER) = 0)
                 ORDER BY is_urgent_deadline DESC, is_important DESC, COALESCE(published_date, created_at) DESC
                 LIMIT 6`
            );
            retrieved.announcements = annRows;
        } catch (_) { }
    }

    // 4. Counselling Packages (only if explicitly asked)
    if (/\b(package|plan|service|paid|mentorship|choice filling help|price|pricing|guidance fee)\b/i.test(q)) {
        try {
            retrieved.counsellingPackages = await all(
                `SELECT title, price_inr, tagline, deliverables_json, mentor_guidance_type, duration_label
                 FROM counselling_services WHERE CAST(is_active AS INTEGER) = 1 ORDER BY price_inr ASC LIMIT 5`
            );
        } catch (_) { }
    }

    // 5. Round schedules with revision detection
    if (q.includes('schedule') || q.includes('date') || q.includes('timeline') || q.includes('round') || q.includes('when') || q.includes('deadline')) {
        try {
            retrieved.schedules = await all(
                `SELECT cs.authority_code, cs.round_number, cs.event_name, cs.start_time, cs.end_time, cs.is_revised, cs.revision_notes, cs.official_source_url
                 FROM counselling_schedules cs
                 ORDER BY cs.is_revised DESC, cs.start_time ASC LIMIT 4`
            );
        } catch (_) { }
    }

    // 6. Decentralized University admissions (DU, BHU, JNU, etc.)
    if (q.includes('cuet') || q.includes('du') || q.includes('delhi university') || q.includes('bhu') || q.includes('jnu') || q.includes('jamia') || q.includes('central university')) {
        try {
            retrieved.universities = await all(
                `SELECT university_code, university_name, official_website, admission_portal_url, cuet_mode, eligibility_criteria, cuet_subject_requirements_json
                 FROM university_admissions LIMIT 6`
            );
        } catch (_) { }
    }

    // 7. Hackathons & Competitions
    if (q.includes('hackathon') || q.includes('sih') || q.includes('contest') || q.includes('competition') || q.includes('prize') || q.includes('unstop') || q.includes('team')) {
        try {
            retrieved.hackathons = await all(
                `SELECT title, organizer, domain, mode, registration_deadline, prize_money, registration_url, source_type
                 FROM hackathons
                 WHERE status != 'Closed'
                 ORDER BY is_featured DESC, registration_deadline ASC LIMIT 4`
            );
        } catch (_) { }
    }

    // 8. Senior Insider Experience Videos
    if (q.includes('video') || q.includes('hostel') || q.includes('mess') || q.includes('facility') || q.includes('campus') || q.includes('review') || q.includes('food') || q.includes('placement')) {
        try {
            retrieved.seniorVideos = await all(
                `SELECT title, college_name, senior_name, category, duration, views
                 FROM senior_experience_videos
                 WHERE status = 'approved'
                 ORDER BY views DESC LIMIT 4`
            );
        } catch (_) { }
    }

    return retrieved;
}

async function askUnifiedAssistant({
    prompt,
    domainHint,
    userId = null,
    userEmail = null,
    conversationId = null,
    createConversation = false,
    context = {}
}) {
    if (!prompt || !String(prompt).trim()) {
        throw new Error('Please enter a question for the AI assistant.');
    }

    const rawPrompt = String(prompt).trim();
    if (rawPrompt.length > 2000) {
        throw new Error('Prompt must not exceed 2000 characters.');
    }
    const detectedDomain = detectDomain(rawPrompt, domainHint);

    // Load verified prior conversation turns if conversationId is supplied
    let existingConv = null;
    let historyTurns = [];
    if (conversationId) {
        existingConv = await _findConversationRow(conversationId);
        if (existingConv) {
            if (existingConv.user_id || existingConv.user_email) {
                const ownerMatches = (userId && existingConv.user_id === userId)
                    || (userEmail && existingConv.user_email === userEmail);
                if (!ownerMatches) {
                    const err = new Error('Forbidden: You cannot access another user conversation.');
                    err.status = 403;
                    throw err;
                }
            }
            const priorRows = await all(
                'SELECT sender, message FROM chat_messages WHERE conversation_id = ? ORDER BY id DESC LIMIT 6',
                [existingConv.id]
            );
            historyTurns = priorRows.reverse().map((m) => ({
                role: m.sender === 'assistant' ? 'assistant' : 'user',
                content: m.message
            }));
        }
    }

    const faqMatch = matchFaq(rawPrompt);
    let result = null;
    let modelUsed = 'mycollegio-grounded-rag';
    let tokenUsage = null;
    let quotaExceeded = false;

    const isFollowUp = historyTurns.length > 0;
    const isPersonal = Boolean(userId);
    const { apiKey } = getGeminiConfig();

    // Standalone exact platform FAQ fast-path when unauthenticated, single-turn, or offline
    const useFaqShortcut = Boolean(
        faqMatch && (!apiKey || (!isFollowUp && !isPersonal && !context.preferGemini))
    );

    if (useFaqShortcut) {
        result = {
            topic: faqMatch.topic,
            sources: faqMatch.sources,
            answer: faqMatch.answer
        };
    } else {
        // Retrieve minimal controlled context strictly needed to answer this question
        const dynamicContext = await retrieveDynamicGroundedContext(rawPrompt, context, userId);

        if (apiKey) {
            const contextPayload = {};
            if (dynamicContext.authorizedStudent) contextPayload.studentProfile = dynamicContext.authorizedStudent;
            if (dynamicContext.predictorContext) contextPayload.predictorContext = dynamicContext.predictorContext;
            if (dynamicContext.predictorTiers) contextPayload.predictorTiers = dynamicContext.predictorTiers;
            if (dynamicContext.colleges.length) contextPayload.colleges = dynamicContext.colleges;
            if (dynamicContext.cutoffs.length) contextPayload.historicalCutoffs = dynamicContext.cutoffs;
            if (dynamicContext.announcements.length) contextPayload.importantAnnouncements = dynamicContext.announcements;
            if (dynamicContext.counsellingPackages.length) contextPayload.counsellingPackages = dynamicContext.counsellingPackages;
            if (dynamicContext.schedules.length) contextPayload.schedules = dynamicContext.schedules;
            if (dynamicContext.universities.length) contextPayload.universityPortals = dynamicContext.universities;
            if (dynamicContext.hackathons.length) contextPayload.hackathons = dynamicContext.hackathons;
            if (dynamicContext.seniorVideos.length) contextPayload.seniorVideos = dynamicContext.seniorVideos;

            const groundedPrompt = [
                `Current Date: ${new Date().toISOString().slice(0, 10)}`,
                `Student Question: ${rawPrompt}`,
                Object.keys(contextPayload).length
                    ? `Verified Platform Database Context:\n${JSON.stringify(contextPayload, null, 2)}`
                    : 'No specific database rows matched this query; rely strictly on verified admission principles and recommend official portals if time-sensitive.'
            ].join('\n\n');

            const geminiRes = await callGeminiApi({
                prompt: groundedPrompt,
                history: historyTurns
            });

            if (geminiRes && geminiRes.quotaExceeded) {
                quotaExceeded = true;
                modelUsed = geminiRes.model || 'gemini-quota-limited';
                result = {
                    topic: 'Temporary Service Notice',
                    sources: [],
                    answer: 'Our AI counsellor is temporarily unavailable. Please try again shortly.'
                };
            } else if (geminiRes && geminiRes.text) {
                const dynamicSources = [];
                if (dynamicContext.cutoffs.length) dynamicSources.push({ title: 'Historical Cutoff Archive', authority: 'JoSAA / CSAB / UPTAC / MCC / State DME / DU CSAS' });
                if (dynamicContext.announcements.length) dynamicSources.push({ title: 'Official Announcements Board', authority: 'NTA / JoSAA / MCC / NSP / UGC' });
                if (dynamicContext.colleges.length) dynamicSources.push({ title: 'Colleges, Fees & NIRF Registry', authority: 'MyCollegio Verified Database' });
                if (dynamicContext.universities.length) dynamicSources.push({ title: 'Central University Portals', authority: 'NTA CUET & Respective Universities' });
                if (dynamicContext.hackathons.length) dynamicSources.push({ title: 'Multi-Platform Opportunity Discovery', authority: 'Unstop / Brabble / SIH' });
                if (dynamicContext.seniorVideos.length) dynamicSources.push({ title: 'Senior Ground Reality Videos', authority: 'Verified Campus Seniors' });

                result = {
                    topic: detectedDomain === 'hackathon' ? 'Hackathon Discovery' : 'AI Admission Counsellor',
                    sources: dynamicSources.length ? dynamicSources : [{ title: 'MyCollegio Verified Knowledge Base', authority: 'Official Educational Guidance' }],
                    answer: geminiRes.text
                };
                modelUsed = geminiRes.model;
                tokenUsage = geminiRes.usage || null;
            }
        }

        // Graceful fallback when Gemini is unavailable/unconfigured
        if (!result) {
            if (faqMatch) {
                result = { topic: faqMatch.topic, sources: faqMatch.sources, answer: faqMatch.answer };
            } else if (detectedDomain === 'hackathon') {
                result = await answerHackathonQuery(rawPrompt);
            } else {
                result = await answerCounsellingQuery(rawPrompt, context);
            }
        }
    }

    const interactionDomain = faqMatch ? (faqMatch.domain || detectedDomain) : detectedDomain;

    const inserted = await run(
        `INSERT INTO ai_interactions (user_email, detected_domain, prompt, response, sources_json)
         VALUES (?, ?, ?, ?, ?)`,
        [userEmail || null, interactionDomain, rawPrompt, result.answer, JSON.stringify(result.sources || [])]
    );

    let activeConvId = conversationId || null;
    if (activeConvId || createConversation || userId || userEmail) {
        const conv = existingConv || await createOrGetConversation({
            conversationId: activeConvId,
            userId,
            userEmail,
            title: rawPrompt.slice(0, 72),
            domainHint: interactionDomain
        });
        if (conv) {
            activeConvId = conv.session_key || String(conv.id);
            await run(
                'INSERT INTO chat_messages (conversation_id, sender, message, sources_json, model_used, interaction_id) VALUES (?, ?, ?, ?, ?, ?)',
                [conv.id, 'user', rawPrompt, '[]', 'user', inserted.lastID]
            );
            await run(
                'INSERT INTO chat_messages (conversation_id, sender, message, sources_json, model_used, interaction_id) VALUES (?, ?, ?, ?, ?, ?)',
                [conv.id, 'assistant', result.answer, JSON.stringify(result.sources || []), modelUsed, inserted.lastID]
            );
            await run('UPDATE chat_conversations SET updated_at = CURRENT_TIMESTAMP WHERE id = ?', [conv.id]);
        }
    }

    return {
        interactionId: inserted.lastID,
        conversationId: activeConvId,
        detectedDomain: interactionDomain,
        topic: result.topic,
        answer: result.answer,
        sources: result.sources || [],
        modelUsed,
        quotaExceeded,
        usage: tokenUsage,
        disclaimer: 'Guidance is grounded in curated platform records and is not an admission or eligibility guarantee.'
    };
}

async function _findConversationRow(conversationId) {
    if (!conversationId) return null;
    const raw = String(conversationId).trim();
    const numericId = /^\d+$/.test(raw) ? parseInt(raw, 10) : -1;
    return await get('SELECT * FROM chat_conversations WHERE id = ? OR session_key = ?', [numericId, raw]);
}

async function createOrGetConversation({ conversationId = null, userId = null, userEmail = null, title = 'Admissions & Opportunity Assistant', domainHint = 'general' }) {
    if (conversationId) {
        const existing = await _findConversationRow(conversationId);
        if (existing) {
            if (existing.user_id || existing.user_email) {
                const ownerMatches = (userId && existing.user_id === userId)
                    || (userEmail && existing.user_email === userEmail);
                if (!ownerMatches) {
                    const err = new Error('Forbidden: You cannot access another user conversation.');
                    err.status = 403;
                    throw err;
                }
            }
            return existing;
        }
    }

    const sessionKey = 'conv_' + crypto.randomBytes(6).toString('hex');
    const ins = await run(
        `INSERT INTO chat_conversations (user_id, user_email, session_key, title, domain)
         VALUES (?, ?, ?, ?, ?)`,
        [userId || null, userEmail || null, sessionKey, (title || 'New Conversation').slice(0, 120), domainHint || 'general']
    );
    return await get('SELECT * FROM chat_conversations WHERE id = ?', [ins.lastID]);
}

async function getUserConversations({ userId = null, userEmail = null }) {
    if (userId) {
        return await all(
            'SELECT * FROM chat_conversations WHERE user_id = ? OR (user_email IS NOT NULL AND user_email = ?) ORDER BY updated_at DESC LIMIT 30',
            [userId, userEmail || '']
        );
    }
    if (userEmail) {
        return await all(
            'SELECT * FROM chat_conversations WHERE user_email = ? ORDER BY updated_at DESC LIMIT 30',
            [userEmail]
        );
    }
    return [];
}

async function getConversationWithMessages({ conversationId, userId = null, userEmail = null }) {
    const conv = await _findConversationRow(conversationId);
    if (!conv) return null;
    if (conv.user_id || conv.user_email) {
        const isOwner = (userId && conv.user_id === userId) || (userEmail && conv.user_email === userEmail);
        if (!isOwner) {
            const err = new Error('Forbidden: Access denied to conversation history.');
            err.status = 403;
            throw err;
        }
    }
    const messages = await all(
        'SELECT id, conversation_id, sender, message, sources_json, model_used, interaction_id, created_at FROM chat_messages WHERE conversation_id = ? ORDER BY id ASC',
        [conv.id]
    );
    return {
        conversation: conv,
        messages: messages.map(m => ({
            ...m,
            role: m.sender,
            content: m.message,
            sources: (() => { try { return JSON.parse(m.sources_json || '[]'); } catch { return []; } })()
        }))
    };
}

async function deleteConversation({ conversationId, userId = null, userEmail = null }) {
    const conv = await _findConversationRow(conversationId);
    if (!conv) return { deleted: false };
    if (conv.user_id || conv.user_email) {
        const isOwner = (userId && conv.user_id === userId) || (userEmail && conv.user_email === userEmail);
        if (!isOwner) {
            const err = new Error('Forbidden: Cannot delete another user conversation.');
            err.status = 403;
            throw err;
        }
    }
    await run('DELETE FROM chat_messages WHERE conversation_id = ?', [conv.id]);
    await run('DELETE FROM chat_conversations WHERE id = ?', [conv.id]);
    return { deleted: true };
}

async function submitAiFeedback({ interactionId, rating, comment }) {
    await run(
        `UPDATE ai_interactions SET feedback_rating = ?, feedback_comment = ? WHERE id = ?`,
        [rating || 'helpful', comment || '', interactionId]
    );
    return { success: true };
}

module.exports = {
    detectDomain,
    askUnifiedAssistant,
    submitAiFeedback,
    matchFaq,
    callGeminiApi,
    retrieveDynamicGroundedContext,
    createOrGetConversation,
    getUserConversations,
    getConversationWithMessages,
    deleteConversation
};
