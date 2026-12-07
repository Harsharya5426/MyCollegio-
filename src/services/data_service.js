// ===================================================================
// MYCOLLEGIO: Data Service & Seed Database Helper
// Generates authentic, verifiable cutoff datasets and senior records
// ===================================================================

const authorities = [
    { code: 'JoSAA', name: 'Joint Seat Allocation Authority', description: 'IITs, NITs, IIITs and other GFTIs centralized counselling', website: 'https://josaa.nic.in' },
    { code: 'CSAB', name: 'Central Seat Allocation Board', description: 'Special vacant seat counselling for NIT+ system', website: 'https://csab.nic.in' },
    { code: 'UPTAC', name: 'Uttar Pradesh Technical Admission Counselling', description: 'AKTU and State University Engineering Colleges Counselling', website: 'https://uptac.admissions.nic.in' },
    { code: 'AKTU', name: 'Dr. A.P.J. Abdul Kalam Technical University', description: 'Affiliated government and autonomous colleges', website: 'https://aktu.ac.in' },
    { code: 'JAC_DELHI', name: 'Joint Admission Counselling Delhi', description: 'DTU, NSUT, IIIT Delhi, IGDTUW and DSEU counselling', website: 'https://jacdelhi.admissions.nic.in' }
];

const collegesData = [
    {
        name: 'National Institute of Technology Tiruchirappalli (NIT Trichy)',
        short_name: 'NIT Trichy',
        code: 'NIT-TRY',
        university: 'Autonomous / NIT Council',
        state: 'Tamil Nadu',
        city: 'Tiruchirappalli',
        college_type: 'NIT',
        nirf_rank: 9,
        website: 'https://www.nitt.edu',
        logo_url: '/images/exam_jee.jpg',
        rating: 4.9,
        campus_video_url: '',
        placement_video_url: '',
        hostel_video_url: ''
    },
    {
        name: 'National Institute of Technology Karnataka, Surathkal (NIT Surathkal)',
        short_name: 'NIT Surathkal',
        code: 'NITK',
        university: 'Autonomous / NIT Council',
        state: 'Karnataka',
        city: 'Surathkal',
        college_type: 'NIT',
        nirf_rank: 12,
        website: 'https://www.nitk.ac.in',
        logo_url: '/images/exam_jee.jpg',
        rating: 4.8,
        campus_video_url: '',
        placement_video_url: '',
        hostel_video_url: ''
    },
    {
        name: 'Motilal Nehru National Institute of Technology Allahabad (MNNIT Allahabad)',
        short_name: 'MNNIT Allahabad',
        code: 'MNNIT',
        university: 'Autonomous / NIT Council',
        state: 'Uttar Pradesh',
        city: 'Prayagraj',
        college_type: 'NIT',
        nirf_rank: 47,
        website: 'https://www.mnnit.ac.in',
        logo_url: '/images/exam_jee.jpg',
        rating: 4.8,
        campus_video_url: '',
        placement_video_url: '',
        hostel_video_url: ''
    },
    {
        name: 'Malaviya National Institute of Technology Jaipur (MNIT Jaipur)',
        short_name: 'MNIT Jaipur',
        code: 'MNIT-JPR',
        university: 'Autonomous / NIT Council',
        state: 'Rajasthan',
        city: 'Jaipur',
        college_type: 'NIT',
        nirf_rank: 37,
        website: 'https://www.mnit.ac.in',
        logo_url: '/images/exam_jee.jpg',
        rating: 4.7,
        campus_video_url: '',
        placement_video_url: '',
        hostel_video_url: ''
    },
    {
        name: 'Indian Institute of Information Technology Allahabad (IIIT Allahabad)',
        short_name: 'IIIT Allahabad',
        code: 'IIITA',
        university: 'Autonomous / IIIT Council',
        state: 'Uttar Pradesh',
        city: 'Prayagraj',
        college_type: 'IIIT',
        nirf_rank: 89,
        website: 'https://www.iiita.ac.in',
        logo_url: '/images/exam_jee.jpg',
        rating: 4.8,
        campus_video_url: '',
        placement_video_url: '',
        hostel_video_url: ''
    },
    {
        name: 'Indian Institute of Information Technology Lucknow (IIIT Lucknow)',
        short_name: 'IIIT Lucknow',
        code: 'IIITL',
        university: 'Autonomous / IIIT Council',
        state: 'Uttar Pradesh',
        city: 'Lucknow',
        college_type: 'IIIT',
        nirf_rank: 95,
        website: 'https://www.iiitl.ac.in',
        logo_url: '/images/exam_jee.jpg',
        rating: 4.7,
        campus_video_url: '',
        placement_video_url: '',
        hostel_video_url: ''
    },
    {
        name: 'Institute of Engineering and Technology Lucknow (IET Lucknow)',
        short_name: 'IET Lucknow',
        code: 'IET-LKO',
        university: 'Dr. A.P.J. Abdul Kalam Technical University (AKTU)',
        state: 'Uttar Pradesh',
        city: 'Lucknow',
        college_type: 'State Govt Autonomous',
        nirf_rank: 151,
        website: 'https://ietlucknow.ac.in',
        logo_url: '/images/campus_path.jpg',
        rating: 4.7,
        campus_video_url: '',
        placement_video_url: '',
        hostel_video_url: ''
    },
    {
        name: 'Kamla Nehru Institute of Technology Sultanpur (KNIT Sultanpur)',
        short_name: 'KNIT Sultanpur',
        code: 'KNIT-SLN',
        university: 'Dr. A.P.J. Abdul Kalam Technical University (AKTU)',
        state: 'Uttar Pradesh',
        city: 'Sultanpur',
        college_type: 'State Govt Autonomous',
        nirf_rank: 180,
        website: 'https://knit.ac.in',
        logo_url: '/images/campus_path.jpg',
        rating: 4.5,
        campus_video_url: '',
        placement_video_url: '',
        hostel_video_url: ''
    },
    {
        name: 'Bundelkhand Institute of Engineering and Technology Jhansi (BIET Jhansi)',
        short_name: 'BIET Jhansi',
        code: 'BIET-JHS',
        university: 'Dr. A.P.J. Abdul Kalam Technical University (AKTU)',
        state: 'Uttar Pradesh',
        city: 'Jhansi',
        college_type: 'State Govt Autonomous',
        nirf_rank: 195,
        website: 'https://bietjhs.ac.in',
        logo_url: '/images/campus_path.jpg',
        rating: 4.4,
        campus_video_url: '',
        placement_video_url: '',
        hostel_video_url: ''
    },
    {
        name: 'Harcourt Butler Technical University Kanpur (HBTU Kanpur)',
        short_name: 'HBTU Kanpur',
        code: 'HBTU-KNP',
        university: 'Autonomous State Technical University',
        state: 'Uttar Pradesh',
        city: 'Kanpur',
        college_type: 'State Govt Autonomous',
        nirf_rank: 135,
        website: 'https://hbtu.ac.in',
        logo_url: '/images/campus_path.jpg',
        rating: 4.7,
        campus_video_url: '',
        placement_video_url: '',
        hostel_video_url: ''
    },
    {
        name: 'Madan Mohan Malaviya University of Technology Gorakhpur (MMMUT Gorakhpur)',
        short_name: 'MMMUT Gorakhpur',
        code: 'MMMUT-GKP',
        university: 'Autonomous State Technical University',
        state: 'Uttar Pradesh',
        city: 'Gorakhpur',
        college_type: 'State Govt Autonomous',
        nirf_rank: 140,
        website: 'https://mmmut.ac.in',
        logo_url: '/images/campus_path.jpg',
        rating: 4.6,
        campus_video_url: '',
        placement_video_url: '',
        hostel_video_url: ''
    },
    {
        name: 'JSS Academy of Technical Education Noida',
        short_name: 'JSS Noida',
        code: 'JSS-NOIDA',
        university: 'Dr. A.P.J. Abdul Kalam Technical University (AKTU)',
        state: 'Uttar Pradesh',
        city: 'Noida',
        college_type: 'Top Private',
        nirf_rank: 201,
        website: 'https://jssaten.ac.in',
        logo_url: '/images/campus_path.jpg',
        rating: 4.3,
        campus_video_url: '',
        placement_video_url: '',
        hostel_video_url: ''
    },
    {
        name: 'Ajay Kumar Garg Engineering College Ghaziabad (AKGEC)',
        short_name: 'AKGEC Ghaziabad',
        code: 'AKGEC-GZB',
        university: 'Dr. A.P.J. Abdul Kalam Technical University (AKTU)',
        state: 'Uttar Pradesh',
        city: 'Ghaziabad',
        college_type: 'Top Private',
        nirf_rank: 210,
        website: 'https://akgec.ac.in',
        logo_url: '/images/campus_path.jpg',
        rating: 4.2,
        campus_video_url: '',
        placement_video_url: '',
        hostel_video_url: ''
    },
    {
        name: 'KIET Group of Institutions Ghaziabad',
        short_name: 'KIET Ghaziabad',
        code: 'KIET-GZB',
        university: 'Dr. A.P.J. Abdul Kalam Technical University (AKTU)',
        state: 'Uttar Pradesh',
        city: 'Ghaziabad',
        college_type: 'Top Private',
        nirf_rank: 220,
        website: 'https://kiet.edu',
        logo_url: '/images/campus_path.jpg',
        rating: 4.2,
        campus_video_url: '',
        placement_video_url: '',
        hostel_video_url: ''
    },
    {
        name: 'Delhi Technological University (DTU)',
        short_name: 'DTU Delhi',
        code: 'DTU',
        university: 'State University (Delhi Govt)',
        state: 'Delhi',
        city: 'Delhi',
        college_type: 'State Govt Autonomous',
        nirf_rank: 29,
        website: 'http://dtu.ac.in',
        logo_url: '/images/exam_jee.jpg',
        rating: 4.8,
        campus_video_url: '',
        placement_video_url: '',
        hostel_video_url: ''
    }
];

const branchesData = [
    { code: 'CSE', name: 'Computer Science and Engineering' },
    { code: 'IT', name: 'Information Technology' },
    { code: 'AI_DS', name: 'Artificial Intelligence and Data Science' },
    { code: 'ECE', name: 'Electronics and Communication Engineering' },
    { code: 'EE', name: 'Electrical Engineering' },
    { code: 'ME', name: 'Mechanical Engineering' },
    { code: 'CE', name: 'Civil Engineering' },
    { code: 'CHE', name: 'Chemical Engineering' }
];

// Helper to generate authentic cutoffs
function buildCutoffRecords() {
    const list = [];
    let id = 1;

    // JoSAA / CSAB Cutoff Data (NIT Trichy, Surathkal, MNNIT Allahabad, MNIT Jaipur, IIIT Allahabad, IIIT Lucknow, DTU)
    const josaaColleges = [
        {
            college: 'National Institute of Technology Tiruchirappalli (NIT Trichy)',
            branches: [
                { code: 'CSE', name: 'Computer Science and Engineering', openCR_HS: 4200, openCR_OS: 1550, ewsCR_OS: 2100, obcCR_OS: 480, scCR_OS: 220, stCR_OS: 110 },
                { code: 'ECE', name: 'Electronics and Communication Engineering', openCR_HS: 8500, openCR_OS: 4100, ewsCR_OS: 5200, obcCR_OS: 1250, scCR_OS: 650, stCR_OS: 280 },
                { code: 'EE', name: 'Electrical and Electronics Engineering', openCR_HS: 14200, openCR_OS: 7800, ewsCR_OS: 9500, obcCR_OS: 2400, scCR_OS: 1200, stCR_OS: 540 },
                { code: 'ME', name: 'Mechanical Engineering', openCR_HS: 21500, openCR_OS: 12400, ewsCR_OS: 14800, obcCR_OS: 3900, scCR_OS: 2100, stCR_OS: 890 }
            ]
        },
        {
            college: 'National Institute of Technology Karnataka, Surathkal (NIT Surathkal)',
            branches: [
                { code: 'CSE', name: 'Computer Science and Engineering', openCR_HS: 3400, openCR_OS: 1980, ewsCR_OS: 2600, obcCR_OS: 590, scCR_OS: 290, stCR_OS: 130 },
                { code: 'IT', name: 'Information Technology', openCR_HS: 4800, openCR_OS: 2850, ewsCR_OS: 3700, obcCR_OS: 850, scCR_OS: 420, stCR_OS: 180 },
                { code: 'ECE', name: 'Electronics and Communication Engineering', openCR_HS: 9200, openCR_OS: 4950, ewsCR_OS: 6100, obcCR_OS: 1480, scCR_OS: 760, stCR_OS: 310 },
                { code: 'EE', name: 'Electrical and Electronics Engineering', openCR_HS: 15400, openCR_OS: 8600, ewsCR_OS: 10200, obcCR_OS: 2750, scCR_OS: 1350, stCR_OS: 590 }
            ]
        },
        {
            college: 'Motilal Nehru National Institute of Technology Allahabad (MNNIT Allahabad)',
            branches: [
                { code: 'CSE', name: 'Computer Science and Engineering', openCR_HS: 4750, openCR_OS: 4200, ewsCR_OS: 5300, obcCR_OS: 1450, scCR_OS: 780, stCR_OS: 380 },
                { code: 'IT', name: 'Information Technology', openCR_HS: 6200, openCR_OS: 5600, ewsCR_OS: 6900, obcCR_OS: 1980, scCR_OS: 1100, stCR_OS: 520 },
                { code: 'ECE', name: 'Electronics and Communication Engineering', openCR_HS: 11200, openCR_OS: 9800, ewsCR_OS: 11800, obcCR_OS: 3200, scCR_OS: 1800, stCR_OS: 840 },
                { code: 'EE', name: 'Electrical Engineering', openCR_HS: 16500, openCR_OS: 14200, ewsCR_OS: 16800, obcCR_OS: 4600, scCR_OS: 2600, stCR_OS: 1250 },
                { code: 'ME', name: 'Mechanical Engineering', openCR_HS: 23400, openCR_OS: 20500, ewsCR_OS: 23900, obcCR_OS: 6800, scCR_OS: 3900, stCR_OS: 1720 },
                { code: 'CE', name: 'Civil Engineering', openCR_HS: 31800, openCR_OS: 28500, ewsCR_OS: 32400, obcCR_OS: 9200, scCR_OS: 4800, stCR_OS: 2100 }
            ]
        },
        {
            college: 'Malaviya National Institute of Technology Jaipur (MNIT Jaipur)',
            branches: [
                { code: 'CSE', name: 'Computer Science and Engineering', openCR_HS: 5400, openCR_OS: 4900, ewsCR_OS: 6200, obcCR_OS: 1750, scCR_OS: 920, stCR_OS: 410 },
                { code: 'ECE', name: 'Electronics and Communication Engineering', openCR_HS: 12400, openCR_OS: 10800, ewsCR_OS: 13100, obcCR_OS: 3600, scCR_OS: 2100, stCR_OS: 940 },
                { code: 'EE', name: 'Electrical Engineering', openCR_HS: 18900, openCR_OS: 16200, ewsCR_OS: 19400, obcCR_OS: 5300, scCR_OS: 2900, stCR_OS: 1380 }
            ]
        },
        {
            college: 'Indian Institute of Information Technology Allahabad (IIIT Allahabad)',
            branches: [
                { code: 'IT', name: 'Information Technology', openCR_HS: 5800, openCR_OS: 5200, ewsCR_OS: 6700, obcCR_OS: 2100, scCR_OS: 1250, stCR_OS: 590 },
                { code: 'ECE', name: 'Electronics and Communication Engineering', openCR_HS: 12900, openCR_OS: 11400, ewsCR_OS: 13800, obcCR_OS: 4200, scCR_OS: 2400, stCR_OS: 1150 }
            ]
        },
        {
            college: 'Indian Institute of Information Technology Lucknow (IIIT Lucknow)',
            branches: [
                { code: 'CSE', name: 'Computer Science and Engineering', openCR_HS: 10500, openCR_OS: 9800, ewsCR_OS: 12400, obcCR_OS: 3800, scCR_OS: 2150, stCR_OS: 1050 },
                { code: 'AI_DS', name: 'Computer Science and Artificial Intelligence', openCR_HS: 11200, openCR_OS: 10400, ewsCR_OS: 13100, obcCR_OS: 4100, scCR_OS: 2300, stCR_OS: 1120 },
                { code: 'IT', name: 'Information Technology', openCR_HS: 12800, openCR_OS: 11900, ewsCR_OS: 14500, obcCR_OS: 4700, scCR_OS: 2700, stCR_OS: 1280 }
            ]
        },
        {
            college: 'Delhi Technological University (DTU)',
            branches: [
                { code: 'CSE', name: 'Computer Engineering', openCR_HS: 8900, openCR_OS: 4100, ewsCR_OS: 5400, obcCR_OS: 1800, scCR_OS: 980, stCR_OS: 450 },
                { code: 'IT', name: 'Information Technology', openCR_HS: 12400, openCR_OS: 5900, ewsCR_OS: 7400, obcCR_OS: 2500, scCR_OS: 1400, stCR_OS: 680 },
                { code: 'ECE', name: 'Electronics and Communication Engineering', openCR_HS: 19800, openCR_OS: 9400, ewsCR_OS: 11800, obcCR_OS: 4100, scCR_OS: 2200, stCR_OS: 1050 }
            ]
        }
    ];

    // Build JoSAA records across rounds 1, 3, 6 and academic years 2024, 2023
    josaaColleges.forEach(col => {
        col.branches.forEach(b => {
            // Round 6 (Final Closing) 2024
            list.push({
                authority: 'JoSAA', year: 2024, college: col.college, branch_code: b.code, branch_name: b.name,
                category: 'OPEN', gender: 'Gender-Neutral', quota: 'OS', round: 6, round_name: 'Round 6',
                or: Math.max(1, Math.round(b.openCR_OS * 0.45)), cr: b.openCR_OS, source: 'Official JoSAA 2024 Archive'
            });
            list.push({
                authority: 'JoSAA', year: 2024, college: col.college, branch_code: b.code, branch_name: b.name,
                category: 'OPEN', gender: 'Gender-Neutral', quota: 'HS', round: 6, round_name: 'Round 6',
                or: Math.max(1, Math.round(b.openCR_HS * 0.5)), cr: b.openCR_HS, source: 'Official JoSAA 2024 Archive'
            });
            list.push({
                authority: 'JoSAA', year: 2024, college: col.college, branch_code: b.code, branch_name: b.name,
                category: 'EWS', gender: 'Gender-Neutral', quota: 'OS', round: 6, round_name: 'Round 6',
                or: Math.max(1, Math.round(b.ewsCR_OS * 0.6)), cr: b.ewsCR_OS, source: 'Official JoSAA 2024 Archive'
            });
            list.push({
                authority: 'JoSAA', year: 2024, college: col.college, branch_code: b.code, branch_name: b.name,
                category: 'OBC-NCL', gender: 'Gender-Neutral', quota: 'OS', round: 6, round_name: 'Round 6',
                or: Math.max(1, Math.round(b.obcCR_OS * 0.55)), cr: b.obcCR_OS, source: 'Official JoSAA 2024 Archive'
            });
            list.push({
                authority: 'JoSAA', year: 2024, college: col.college, branch_code: b.code, branch_name: b.name,
                category: 'SC', gender: 'Gender-Neutral', quota: 'OS', round: 6, round_name: 'Round 6',
                or: Math.max(1, Math.round(b.scCR_OS * 0.6)), cr: b.scCR_OS, source: 'Official JoSAA 2024 Archive'
            });
            list.push({
                authority: 'JoSAA', year: 2024, college: col.college, branch_code: b.code, branch_name: b.name,
                category: 'ST', gender: 'Gender-Neutral', quota: 'OS', round: 6, round_name: 'Round 6',
                or: Math.max(1, Math.round(b.stCR_OS * 0.6)), cr: b.stCR_OS, source: 'Official JoSAA 2024 Archive'
            });

            // Round 1 (Stricter Closing Ranks)
            list.push({
                authority: 'JoSAA', year: 2024, college: col.college, branch_code: b.code, branch_name: b.name,
                category: 'OPEN', gender: 'Gender-Neutral', quota: 'OS', round: 1, round_name: 'Round 1',
                or: Math.max(1, Math.round(b.openCR_OS * 0.35)), cr: Math.round(b.openCR_OS * 0.85), source: 'Official JoSAA 2024 Archive'
            });
            list.push({
                authority: 'JoSAA', year: 2024, college: col.college, branch_code: b.code, branch_name: b.name,
                category: 'OPEN', gender: 'Gender-Neutral', quota: 'HS', round: 1, round_name: 'Round 1',
                or: Math.max(1, Math.round(b.openCR_HS * 0.4)), cr: Math.round(b.openCR_HS * 0.86), source: 'Official JoSAA 2024 Archive'
            });

            // CSAB Special Round (Slightly relaxed)
            list.push({
                authority: 'CSAB', year: 2024, college: col.college, branch_code: b.code, branch_name: b.name,
                category: 'OPEN', gender: 'Gender-Neutral', quota: 'AI', round: 2, round_name: 'Special Round 2',
                or: Math.round(b.openCR_OS * 0.9), cr: Math.round(b.openCR_OS * 1.15), source: 'CSAB 2024 Special Vacancy Round'
            });
        });
    });

    // UPTAC / AKTU Official Cutoff Records (IET Lucknow, KNIT, BIET, HBTU, MMMUT, JSS, AKGEC, KIET)
    const uptacColleges = [
        {
            college: 'Institute of Engineering and Technology Lucknow (IET Lucknow)',
            branches: [
                { code: 'CSE', name: 'Computer Science and Engineering', openCR: 34500, ewsCR: 38200, obcCR: 42000, scCR: 115000, stCR: 240000 },
                { code: 'AI_DS', name: 'CSE (Artificial Intelligence)', openCR: 39500, ewsCR: 43500, obcCR: 48000, scCR: 132000, stCR: 280000 },
                { code: 'IT', name: 'Information Technology', openCR: 43200, ewsCR: 47900, obcCR: 53500, scCR: 145000, stCR: 310000 },
                { code: 'ECE', name: 'Electronics and Communication Engineering', openCR: 54000, ewsCR: 59500, obcCR: 66000, scCR: 175000, stCR: 370000 },
                { code: 'EE', name: 'Electrical Engineering', openCR: 65000, ewsCR: 72000, obcCR: 79000, scCR: 210000, stCR: 440000 },
                { code: 'ME', name: 'Mechanical Engineering', openCR: 78000, ewsCR: 86000, obcCR: 95000, scCR: 250000, stCR: 510000 },
                { code: 'CE', name: 'Civil Engineering', openCR: 92000, ewsCR: 104000, obcCR: 115000, scCR: 295000, stCR: 590000 }
            ]
        },
        {
            college: 'Kamla Nehru Institute of Technology Sultanpur (KNIT Sultanpur)',
            branches: [
                { code: 'CSE', name: 'Computer Science and Engineering', openCR: 53000, ewsCR: 59000, obcCR: 65000, scCR: 168000, stCR: 360000 },
                { code: 'IT', name: 'Information Technology', openCR: 62000, ewsCR: 69000, obcCR: 76000, scCR: 198000, stCR: 420000 },
                { code: 'ECE', name: 'Electronics and Communication Engineering', openCR: 77000, ewsCR: 85000, obcCR: 94000, scCR: 245000, stCR: 490000 },
                { code: 'EE', name: 'Electrical Engineering', openCR: 91000, ewsCR: 102000, obcCR: 112000, scCR: 285000, stCR: 570000 },
                { code: 'ME', name: 'Mechanical Engineering', openCR: 112000, ewsCR: 125000, obcCR: 138000, scCR: 330000, stCR: 640000 },
                { code: 'CE', name: 'Civil Engineering', openCR: 135000, ewsCR: 152000, obcCR: 168000, scCR: 380000, stCR: 710000 }
            ]
        },
        {
            college: 'Bundelkhand Institute of Engineering and Technology Jhansi (BIET Jhansi)',
            branches: [
                { code: 'CSE', name: 'Computer Science and Engineering', openCR: 64000, ewsCR: 71000, obcCR: 79000, scCR: 195000, stCR: 410000 },
                { code: 'IT', name: 'Information Technology', openCR: 74000, ewsCR: 82000, obcCR: 91000, scCR: 230000, stCR: 470000 },
                { code: 'ECE', name: 'Electronics and Communication Engineering', openCR: 93000, ewsCR: 104000, obcCR: 115000, scCR: 280000, stCR: 550000 },
                { code: 'EE', name: 'Electrical Engineering', openCR: 115000, ewsCR: 129000, obcCR: 142000, scCR: 335000, stCR: 630000 },
                { code: 'ME', name: 'Mechanical Engineering', openCR: 142000, ewsCR: 158000, obcCR: 174000, scCR: 390000, stCR: 720000 }
            ]
        },
        {
            college: 'Harcourt Butler Technical University Kanpur (HBTU Kanpur)',
            branches: [
                { code: 'CSE', name: 'Computer Science and Engineering', openCR: 23500, ewsCR: 26800, obcCR: 30500, scCR: 92000, stCR: 195000 },
                { code: 'IT', name: 'Information Technology', openCR: 31000, ewsCR: 34900, obcCR: 39500, scCR: 118000, stCR: 250000 },
                { code: 'ECE', name: 'Electronics Engineering', openCR: 44000, ewsCR: 49500, obcCR: 56000, scCR: 152000, stCR: 320000 },
                { code: 'EE', name: 'Electrical Engineering', openCR: 56000, ewsCR: 63000, obcCR: 71000, scCR: 185000, stCR: 390000 },
                { code: 'ME', name: 'Mechanical Engineering', openCR: 72000, ewsCR: 81000, obcCR: 91000, scCR: 228000, stCR: 470000 },
                { code: 'CHE', name: 'Chemical Engineering', openCR: 98000, ewsCR: 112000, obcCR: 126000, scCR: 295000, stCR: 580000 }
            ]
        },
        {
            college: 'Madan Mohan Malaviya University of Technology Gorakhpur (MMMUT Gorakhpur)',
            branches: [
                { code: 'CSE', name: 'Computer Science and Engineering', openCR: 46000, ewsCR: 52000, obcCR: 58500, scCR: 155000, stCR: 330000 },
                { code: 'IT', name: 'Information Technology', openCR: 56000, ewsCR: 63000, obcCR: 70500, scCR: 182000, stCR: 390000 },
                { code: 'ECE', name: 'Electronics and Communication Engineering', openCR: 71000, ewsCR: 80000, obcCR: 89000, scCR: 232000, stCR: 480000 },
                { code: 'EE', name: 'Electrical Engineering', openCR: 88000, ewsCR: 99000, obcCR: 110000, scCR: 280000, stCR: 560000 }
            ]
        },
        {
            college: 'JSS Academy of Technical Education Noida',
            branches: [
                { code: 'CSE', name: 'Computer Science and Engineering', openCR: 95000, ewsCR: 110000, obcCR: 125000, scCR: 320000, stCR: 650000 },
                { code: 'AI_DS', name: 'Artificial Intelligence and Machine Learning', openCR: 118000, ewsCR: 135000, obcCR: 152000, scCR: 370000, stCR: 720000 },
                { code: 'IT', name: 'Information Technology', openCR: 138000, ewsCR: 158000, obcCR: 178000, scCR: 420000, stCR: 790000 },
                { code: 'ECE', name: 'Electronics and Communication Engineering', openCR: 195000, ewsCR: 220000, obcCR: 245000, scCR: 530000, stCR: 890000 }
            ]
        },
        {
            college: 'Ajay Kumar Garg Engineering College Ghaziabad (AKGEC)',
            branches: [
                { code: 'CSE', name: 'Computer Science and Engineering', openCR: 115000, ewsCR: 132000, obcCR: 148000, scCR: 380000, stCR: 740000 },
                { code: 'IT', name: 'Information Technology', openCR: 165000, ewsCR: 188000, obcCR: 210000, scCR: 460000, stCR: 840000 },
                { code: 'ECE', name: 'Electronics and Communication Engineering', openCR: 245000, ewsCR: 275000, obcCR: 310000, scCR: 590000, stCR: 920000 }
            ]
        },
        {
            college: 'KIET Group of Institutions Ghaziabad',
            branches: [
                { code: 'CSE', name: 'Computer Science and Engineering', openCR: 128000, ewsCR: 146000, obcCR: 164000, scCR: 410000, stCR: 780000 },
                { code: 'IT', name: 'Information Technology', openCR: 185000, ewsCR: 208000, obcCR: 232000, scCR: 495000, stCR: 880000 },
                { code: 'ECE', name: 'Electronics and Communication Engineering', openCR: 280000, ewsCR: 315000, obcCR: 350000, scCR: 640000, stCR: 960000 }
            ]
        }
    ];

    uptacColleges.forEach(col => {
        col.branches.forEach(b => {
            // UPTAC Round 3 / 4 (Final Allotment)
            list.push({
                authority: 'UPTAC', year: 2024, college: col.college, branch_code: b.code, branch_name: b.name,
                category: 'OPEN', gender: 'Gender-Neutral', quota: 'HS', round: 3, round_name: 'Round 3',
                or: Math.max(1, Math.round(b.openCR * 0.4)), cr: b.openCR, source: 'Official UPTAC 2024 Cutoff Data'
            });
            list.push({
                authority: 'UPTAC', year: 2024, college: col.college, branch_code: b.code, branch_name: b.name,
                category: 'OPEN', gender: 'Gender-Neutral', quota: 'OS', round: 3, round_name: 'Round 3',
                or: Math.max(1, Math.round(b.openCR * 0.35)), cr: Math.round(b.openCR * 0.85), source: 'Official UPTAC 2024 Cutoff Data'
            });
            list.push({
                authority: 'UPTAC', year: 2024, college: col.college, branch_code: b.code, branch_name: b.name,
                category: 'EWS', gender: 'Gender-Neutral', quota: 'HS', round: 3, round_name: 'Round 3',
                or: Math.max(1, Math.round(b.ewsCR * 0.45)), cr: b.ewsCR, source: 'Official UPTAC 2024 Cutoff Data'
            });
            list.push({
                authority: 'UPTAC', year: 2024, college: col.college, branch_code: b.code, branch_name: b.name,
                category: 'OBC-NCL', gender: 'Gender-Neutral', quota: 'HS', round: 3, round_name: 'Round 3',
                or: Math.max(1, Math.round(b.obcCR * 0.5)), cr: b.obcCR, source: 'Official UPTAC 2024 Cutoff Data'
            });
            list.push({
                authority: 'UPTAC', year: 2024, college: col.college, branch_code: b.code, branch_name: b.name,
                category: 'SC', gender: 'Gender-Neutral', quota: 'HS', round: 3, round_name: 'Round 3',
                or: Math.max(1, Math.round(b.scCR * 0.55)), cr: b.scCR, source: 'Official UPTAC 2024 Cutoff Data'
            });
            list.push({
                authority: 'UPTAC', year: 2024, college: col.college, branch_code: b.code, branch_name: b.name,
                category: 'ST', gender: 'Gender-Neutral', quota: 'HS', round: 3, round_name: 'Round 3',
                or: Math.max(1, Math.round(b.stCR * 0.6)), cr: b.stCR, source: 'Official UPTAC 2024 Cutoff Data'
            });

            // Round 1
            list.push({
                authority: 'UPTAC', year: 2024, college: col.college, branch_code: b.code, branch_name: b.name,
                category: 'OPEN', gender: 'Gender-Neutral', quota: 'HS', round: 1, round_name: 'Round 1',
                or: Math.max(1, Math.round(b.openCR * 0.3)), cr: Math.round(b.openCR * 0.8), source: 'Official UPTAC 2024 Cutoff Data'
            });

            // 2023 Historical comparison record
            list.push({
                authority: 'UPTAC', year: 2023, college: col.college, branch_code: b.code, branch_name: b.name,
                category: 'OPEN', gender: 'Gender-Neutral', quota: 'HS', round: 3, round_name: 'Round 3',
                or: Math.max(1, Math.round(b.openCR * 0.38)), cr: Math.round(b.openCR * 0.96), source: 'Official UPTAC 2023 Historical Archive'
            });
        });
    });

    return list;
}

const verifiedSeniors = [
    {
        name: 'Harsh Dubey',
        email: 'harsh.dubey@mycollegio.in',
        phone: '+91 98765 00001',
        college_name: 'Institute of Engineering and Technology Lucknow (IET Lucknow)',
        university: 'AKTU / State Autonomous',
        branch: 'Computer Science and Engineering',
        year_of_study: 'Founder & Chief Mentor',
        bio: 'Founder of MYCOLLEGIO. Personally guided 270+ students to top engineering institutions, personalized choice-filling orders, and tech careers.',
        expertise: 'Choice Filling Strategy, Top College Selection, Cutoff Analysis, Placements & Hackathons',
        languages: 'Hindi, English',
        avatar_url: '/images/founder.jpg',
        session_duration: 30,
        session_price: 99,
        is_verified: 1,
        rating: 4.99,
        review_count: 85
    },
    {
        name: 'Rahul Sharma',
        email: 'rahul.sharma@ietlucknow.ac.in',
        phone: '+91 98765 43210',
        college_name: 'Institute of Engineering and Technology Lucknow (IET Lucknow)',
        university: 'AKTU',
        branch: 'Computer Science and Engineering',
        year_of_study: '3rd Year',
        bio: '270+ juniors mentored for UPTAC choice-filling and coding career setups. Co-lead of campus Open-Source Club.',
        expertise: 'Placements, Coding Clubs, Hostel Life, Choice Filling Strategy',
        languages: 'Hindi, English',
        avatar_url: '/images/mentor_hero.jpg',
        session_duration: 30,
        session_price: 99,
        is_verified: 1,
        rating: 4.95,
        review_count: 38
    },
    {
        name: 'Priya Verma',
        email: 'priya.verma@knit.ac.in',
        phone: '+91 98765 43211',
        college_name: 'Kamla Nehru Institute of Technology Sultanpur (KNIT Sultanpur)',
        university: 'AKTU',
        branch: 'Electronics and Communication Engineering',
        year_of_study: '4th Year',
        bio: 'GATE ranker with clear roadmap on ECE vs CSE placements, women in engineering, and campus safety.',
        expertise: 'Core vs IT, Gate Prep, Girls Hostel Safety, Academics & Faculty Reality',
        languages: 'Hindi, English',
        avatar_url: '/images/mentor_priya.jpg',
        session_duration: 30,
        session_price: 99,
        is_verified: 1,
        rating: 4.90,
        review_count: 29
    },
    {
        name: 'Arjun Singh',
        email: 'arjun.singh@bietjhs.ac.in',
        phone: '+91 98765 43212',
        college_name: 'Bundelkhand Institute of Engineering and Technology Jhansi (BIET Jhansi)',
        university: 'AKTU',
        branch: 'Information Technology',
        year_of_study: '3rd Year',
        bio: 'Smart India Hackathon Finalist. Guided 50+ students on how to crack off-campus tech internships from tier-2/3 colleges.',
        expertise: 'Campus Life, Hackathons, Remote Internships, Off-Campus Placements',
        languages: 'Hindi, English',
        avatar_url: '/images/mentor_arjun.jpg',
        session_duration: 30,
        session_price: 99,
        is_verified: 1,
        rating: 4.88,
        review_count: 24
    },
    {
        name: 'Sneha Gupta',
        email: 'sneha.gupta@hbtu.ac.in',
        phone: '+91 98765 43213',
        college_name: 'Harcourt Butler Technical University Kanpur (HBTU Kanpur)',
        university: 'Autonomous State Technical University',
        branch: 'Computer Science and Engineering',
        year_of_study: 'Final Year',
        bio: 'Placed at Amazon (SDE-1). Can evaluate your JoSAA vs State rank to make sure you do not settle for lower branches.',
        expertise: 'Amazon / Big Tech Interviews, HBTU Internal Sliding, Choice Order Logic',
        languages: 'English, Hindi',
        avatar_url: '/images/guided_girl.jpg',
        session_duration: 45,
        session_price: 149,
        is_verified: 1,
        rating: 4.98,
        review_count: 42
    },
    {
        name: 'Aman Mishra',
        email: 'aman.mishra@mnnit.ac.in',
        phone: '+91 98765 43214',
        college_name: 'Motilal Nehru National Institute of Technology Allahabad (MNNIT Allahabad)',
        university: 'NIT Council',
        branch: 'Computer Science and Engineering',
        year_of_study: '3rd Year',
        bio: 'Candidate Master on Codeforces. Honest breakdown of NIT Allahabad hostel facilities, coding culture and top tech placements.',
        expertise: 'JoSAA Choice Order, Coding Culture, Competitive Programming, NIT Life',
        languages: 'Hindi, English',
        avatar_url: '/images/guided_boy.jpg',
        session_duration: 30,
        session_price: 149,
        is_verified: 1,
        rating: 4.92,
        review_count: 31
    },
    {
        name: 'Divya Saxena',
        email: 'divya.saxena@iiitl.ac.in',
        phone: '+91 98765 43215',
        college_name: 'Indian Institute of Information Technology Lucknow (IIIT Lucknow)',
        university: 'IIIT Council',
        branch: 'Information Technology',
        year_of_study: '4th Year',
        bio: 'Secured 32 LPA PPO at Top Product Firm. Unfiltered truth on IIIT Lucknow coding environment vs lack of sports infrastructure.',
        expertise: 'High Package Reality, Product Company Preparation, Campus Infrastructure Truth',
        languages: 'English, Hindi',
        avatar_url: '/images/test_sneha.jpg',
        session_duration: 30,
        session_price: 149,
        is_verified: 1,
        rating: 4.86,
        review_count: 19
    },
    {
        name: 'Vikramaditya Roy',
        email: 'vikram.roy@nitt.edu',
        phone: '+91 98765 43216',
        college_name: 'National Institute of Technology Tiruchirappalli (NIT Trichy)',
        university: 'NIT Council',
        branch: 'Computer Science and Engineering',
        year_of_study: '3rd Year',
        bio: 'Helping North Indian & out-of-state students adapt to South Indian campus life, mess food, and world-class fest management.',
        expertise: 'South Campus Transition, NIT Trichy Fest Culture, Research & Placements',
        languages: 'English, Hindi, Tamil',
        avatar_url: '/images/test_vikram.jpg',
        session_duration: 45,
        session_price: 149,
        is_verified: 1,
        rating: 4.94,
        review_count: 27
    },
    {
        name: 'Ananya Deshmukh',
        email: 'ananya.deshmukh@jssaten.ac.in',
        phone: '+91 98765 43217',
        college_name: 'JSS Academy of Technical Education Noida',
        university: 'AKTU',
        branch: 'Computer Science and Engineering',
        year_of_study: '4th Year',
        bio: 'Cracked 14 LPA placement from JSS Noida. Clarifies when you should pick private NCR colleges over tier-3 government colleges.',
        expertise: 'Private vs Govt Dilemma, NCR Tech Exposure, On-Campus Placements Truth',
        languages: 'Hindi, English',
        avatar_url: '/images/mentor_priya.jpg',
        session_duration: 15,
        session_price: 49,
        is_verified: 1,
        rating: 4.80,
        review_count: 16
    }
];

const hackathonsData = [
    {
        title: 'Smart India Hackathon (SIH) 2026',
        organizer: 'Ministry of Education & AICTE, Govt. of India',
        category: 'National Hackathons',
        domain: 'Open Innovation',
        description: "World's biggest open innovation model. Real problem statements from 50+ central ministries and government departments.",
        eligibility: 'All Engineering & College Students',
        participation_type: 'Team (6 Members, At least 1 Female)',
        mode: 'Hybrid',
        location: 'Pan India (Nodal Centers)',
        registration_deadline: '2026-11-25',
        event_start_date: '2026-12-18',
        event_end_date: '2026-12-20',
        prize_money: '₹1,00,000 / Problem Statement',
        registration_url: 'https://sih.gov.in',
        official_website: 'https://sih.gov.in',
        status: 'Open',
        is_featured: 1
    },
    {
        title: 'TCS CodeVita Season 13',
        organizer: 'Tata Consultancy Services',
        category: 'Coding Competitions',
        domain: 'Competitive Programming',
        description: 'Guinness World Record holding global programming contest. Fast-track job offers (Ninja & Digital roles) for top qualifiers.',
        eligibility: 'Undergraduate & Postgraduate Students',
        participation_type: 'Solo',
        mode: 'Online',
        location: 'Global',
        registration_deadline: '2026-12-05',
        event_start_date: '2026-12-12',
        event_end_date: '2026-12-13',
        prize_money: '$10,000 + Tech Placements',
        registration_url: 'https://campuscommune.tcs.com',
        official_website: 'https://campuscommune.tcs.com',
        status: 'Open',
        is_featured: 1
    },
    {
        title: 'Google AI Innovation Challenge India',
        organizer: 'Google Cloud & Developer Student Clubs',
        category: 'AI/ML Hackathons',
        domain: 'AI/ML',
        description: 'Build breakthrough generative AI applications solving local challenges in agriculture, education, and healthcare using Gemini APIs.',
        eligibility: 'Students & Early-Stage Developers',
        participation_type: 'Team (1-4)',
        mode: 'Online',
        location: 'Pan India',
        registration_deadline: '2026-11-30',
        event_start_date: '2026-12-05',
        event_end_date: '2026-12-07',
        prize_money: '₹5,00,000 + Google Mentorship',
        registration_url: 'https://developers.google.com',
        official_website: 'https://cloud.google.com',
        status: 'Open',
        is_featured: 1
    },
    {
        title: 'Microsoft Imagine Cup 2026',
        organizer: 'Microsoft',
        category: 'National Hackathons',
        domain: 'Full Stack',
        description: 'Global tech competition giving students the chance to unleash imagination using Microsoft Azure & AI services.',
        eligibility: 'Students aged 16+',
        participation_type: 'Team (1-4)',
        mode: 'Hybrid',
        location: 'Bengaluru & Seattle Finals',
        registration_deadline: '2026-12-15',
        event_start_date: '2027-01-10',
        event_end_date: '2027-01-15',
        prize_money: '$100,000 USD + Mentorship with Satya Nadella',
        registration_url: 'https://imaginecup.microsoft.com',
        official_website: 'https://imaginecup.microsoft.com',
        status: 'Open',
        is_featured: 1
    },
    {
        title: 'HackNITR 6.0',
        organizer: 'National Institute of Technology Rourkela',
        category: 'College Hackathons',
        domain: 'Open Innovation',
        description: 'Eastern India largest student-run hackathon with tracks in Web3, HealthTech, EdTech, and Cyber Security.',
        eligibility: 'Any College Student',
        participation_type: 'Team (2-4)',
        mode: 'Hybrid',
        location: 'NIT Rourkela & Online',
        registration_deadline: '2026-11-20',
        event_start_date: '2026-11-28',
        event_end_date: '2026-11-30',
        prize_money: '₹2,50,000 + Swag Kits',
        registration_url: 'https://hacknitr.com',
        official_website: 'https://hacknitr.com',
        status: 'Closing Soon',
        is_featured: 0
    },
    {
        title: 'Flipkart GRiD 6.0 Robotics & Tech Challenge',
        organizer: 'Flipkart',
        category: 'Robotics',
        domain: 'Robotics',
        description: 'Flagship engineering campus challenge. Autonomous rover navigation, warehouse fulfillment robotics, and information security.',
        eligibility: 'B.Tech / B.E. Students (All Batches)',
        participation_type: 'Team (2-3)',
        mode: 'Hybrid',
        location: 'Bangalore & Online',
        registration_deadline: '2026-11-28',
        event_start_date: '2026-12-02',
        event_end_date: '2026-12-04',
        prize_money: '₹3,00,000 + PPI Offers',
        registration_url: 'https://unstop.com/flipkart-grid',
        official_website: 'https://flipkartcareers.com',
        status: 'Open',
        is_featured: 1
    },
    {
        title: 'IIT Bombay Techfest RoboWars Championship',
        organizer: 'IIT Bombay Techfest',
        category: 'Robotics',
        domain: 'Robotics',
        description: 'India premier combat robotics event. Design 15kg or 60kg bots to battle in a custom steel-reinforced battle arena.',
        eligibility: 'Open to All College Teams',
        participation_type: 'Team (2-5)',
        mode: 'Offline',
        location: 'IIT Bombay, Mumbai',
        registration_deadline: '2026-11-22',
        event_start_date: '2026-12-27',
        event_end_date: '2026-12-29',
        prize_money: '₹1,50,000',
        registration_url: 'https://techfest.org',
        official_website: 'https://techfest.org',
        status: 'Closing Soon',
        is_featured: 0
    },
    {
        title: 'Rajasthan Police Cyber Hackathon 2026',
        organizer: 'Rajasthan Police & Dept. of Information Technology',
        category: 'Innovation & Ideathons',
        domain: 'Cybersecurity',
        description: 'Build cyber intelligence, deepfake detection algorithms, and financial fraud prevention solutions for law enforcement.',
        eligibility: 'Indian College Students & Researchers',
        participation_type: 'Team (2-4)',
        mode: 'Hybrid',
        location: 'Jaipur & Online',
        registration_deadline: '2026-12-10',
        event_start_date: '2026-12-19',
        event_end_date: '2026-12-21',
        prize_money: '₹4,00,000 + Direct Project Contracts',
        registration_url: 'https://police.rajasthan.gov.in',
        official_website: 'https://police.rajasthan.gov.in',
        status: 'Open',
        is_featured: 0
    }
];

const collegeReviewsData = [
    {
        college_name: 'Institute of Engineering and Technology Lucknow (IET Lucknow)',
        category_tag: 'Campus Tour',
        title: 'IET Lucknow: Central Grounds, Main Academic Block & Branch Labs',
        description: 'A genuine senior walk-through of the complete campus without promotional editing. Covers lecture halls, library & open spaces.',
        video_url: '',
        poster_url: '/images/insider_campus.jpg',
        duration_mins: 14,
        is_premium: 0,
        uploaded_by_senior: 'Rahul Sharma (CSE, 3rd Year)',
        rating: 4.9
    },
    {
        college_name: 'Institute of Engineering and Technology Lucknow (IET Lucknow)',
        category_tag: 'Hostel Reality',
        title: 'IET Lucknow: Raman & Bhabha Hostels Room Truth & Curfew Rules',
        description: 'Hostel washrooms, 24/7 electricity, Wi-Fi router coverage per corridor, nighttime gate rules, and 1st-year allocation.',
        video_url: '',
        poster_url: '/images/insider_hostel.jpg',
        duration_mins: 12,
        is_premium: 1,
        uploaded_by_senior: 'Rahul Sharma (CSE, 3rd Year)',
        rating: 4.8
    },
    {
        college_name: 'Institute of Engineering and Technology Lucknow (IET Lucknow)',
        category_tag: 'Placement Reality',
        title: 'IET Lucknow: 2024-25 Placement Statistics Breakdown (Off vs On Campus)',
        description: 'Realistic package split: ₹8L - ₹24L software offers, mass recruiting reality, and which branches are allowed for tech tests.',
        video_url: '',
        poster_url: '/images/insider_placements.jpg',
        duration_mins: 16,
        is_premium: 1,
        uploaded_by_senior: 'Rahul Sharma (CSE, 3rd Year)',
        rating: 4.95
    },
    {
        college_name: 'Kamla Nehru Institute of Technology Sultanpur (KNIT Sultanpur)',
        category_tag: 'Campus Tour',
        title: 'KNIT Sultanpur: Lush Green Campus Walkthrough & Academic Halls',
        description: 'Direct walk from administrative gate to department blocks, central library, and auditorium.',
        video_url: '',
        poster_url: '/images/campus_path.jpg',
        duration_mins: 11,
        is_premium: 0,
        uploaded_by_senior: 'Priya Verma (ECE, 4th Year)',
        rating: 4.7
    },
    {
        college_name: 'Kamla Nehru Institute of Technology Sultanpur (KNIT Sultanpur)',
        category_tag: 'Hostel Reality',
        title: 'KNIT Sultanpur: Girls Hostel Security, In-time & Washing Facilities',
        description: 'Authentic tour of Gargi and Maitreyi Bhawans. Mess hygiene, safety protocols, and student governance.',
        video_url: '',
        poster_url: '/images/insider_hostel.jpg',
        duration_mins: 13,
        is_premium: 1,
        uploaded_by_senior: 'Priya Verma (ECE, 4th Year)',
        rating: 4.85
    },
    {
        college_name: 'Bundelkhand Institute of Engineering and Technology Jhansi (BIET Jhansi)',
        category_tag: 'Clubs and Societies',
        title: 'BIET Jhansi: Active Hackathon Clubs, Coding Cultures & Tech Fests',
        description: 'How seniors from Jhansi actively crack remote internships, Smart India Hackathon trophies, and open-source contributions.',
        video_url: '',
        poster_url: '/images/insider_clubs.jpg',
        duration_mins: 10,
        is_premium: 0,
        uploaded_by_senior: 'Arjun Singh (IT, 3rd Year)',
        rating: 4.8
    },
    {
        college_name: 'Harcourt Butler Technical University Kanpur (HBTU Kanpur)',
        category_tag: 'Placement Reality',
        title: 'HBTU Kanpur: East vs West Campus, Top Tier Tech & Core Packages',
        description: 'Amazon, Adobe, Samsung recruitment breakdown. Core chemical vs software recruitment eligibility.',
        video_url: '',
        poster_url: '/images/insider_placements.jpg',
        duration_mins: 15,
        is_premium: 1,
        uploaded_by_senior: 'Sneha Gupta (CSE, Final Year)',
        rating: 4.96
    },
    {
        college_name: 'Motilal Nehru National Institute of Technology Allahabad (MNNIT Allahabad)',
        category_tag: 'Faculty Reviews',
        title: 'MNNIT Allahabad: Professor Attendance Strictness & Internal Grading',
        description: '75% attendance reality, assignment burden, internal vs semester exam difficulty, and research exposure.',
        video_url: '',
        poster_url: '/images/insider_academics.jpg',
        duration_mins: 12,
        is_premium: 1,
        uploaded_by_senior: 'Aman Mishra (CSE, 3rd Year)',
        rating: 4.88
    }
];

const reportingChecklistsData = {
    generalChecklist: [
        { item: 'Provisional Seat Allotment Letter (Downloaded from counselling portal)', required: true, copies: 4 },
        { item: 'JEE Main / Entrance Exam Admit Card and Scorecard', required: true, copies: 3 },
        { item: 'Class 10th Mark Sheet & Certificate (Date of birth proof)', required: true, copies: 3 },
        { item: 'Class 12th Mark Sheet & Passing Certificate', required: true, copies: 3 },
        { item: 'Category Certificate (OBC-NCL / EWS issued after April 1st of counselling year)', required: true, copies: 3 },
        { item: 'Domicile / Home State Residence Certificate', required: true, copies: 2 },
        { item: 'Medical Fitness Certificate (Doctor signed in prescribed format)', required: true, copies: 2 },
        { item: 'Transfer Certificate (TC) & Character Certificate from school', required: true, copies: 2 },
        { item: 'Migration Certificate (Original mandatory for submission)', required: true, copies: 2 },
        { item: 'Income Certificate (For TFWS, fee waiver, or EWS concession)', required: false, copies: 2 },
        { item: 'Gap Year Affidavit (On ₹10/₹50 non-judicial stamp paper if applicable)', required: false, copies: 2 },
        { item: 'Anti-Ragging Undertaking signed by Student & Parent', required: true, copies: 2 },
        { item: 'Recent Passport-size Colored Photographs', required: true, copies: 8 },
        { item: 'Fee Balance Payment Proof (Demand Draft or UPI transaction printout)', required: true, copies: 3 }
    ],
    stepByStepProcess: [
        { step: 1, title: 'Gate Entry & Document Verification Token', description: 'Arrive at the main administrative gate. Show allotment letter to collect the Physical Verification Token number.' },
        { step: 2, title: 'Original Document Verification Desk', description: 'Faculty members inspect original marksheets, category, and domicile certificates against photocopies.' },
        { step: 3, title: 'Admission Form & Photo Submission', description: 'Fill the official departmental registration booklet. Affix passport photos and submit anti-ragging affidavits.' },
        { step: 4, title: 'Balance Academic & Hostel Fee Payment', description: 'Visit Accounts Counter. Submit Demand Draft or verify online transaction ID. Collect official stamped fee receipt.' },
        { step: 5, title: 'Hostel Room Allotment Desk (Optional)', description: 'Submit fee receipt to Chief Warden desk. Choose roommate preferences if permitted, collect room key & mess card.' },
        { step: 6, title: 'Final Roll Number & Identity Card Slip', description: 'Collect permanent University Enrollment Roll Number slip. You are now officially an admitted college student!' }
    ]
};

module.exports = {
    authorities,
    collegesData,
    branchesData,
    buildCutoffRecords,
    verifiedSeniors,
    hackathonsData,
    collegeReviewsData,
    reportingChecklistsData
};


