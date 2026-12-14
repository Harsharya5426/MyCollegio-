// ===================================================================
// MYCOLLEGIO UNIFIED PLATFORM SYSTEM
// Features:
// 1. Light/Dark Theme Switching (Light Theme by Default)
// 2. Multilinguality & i18n Engine (English, हिन्दी, Hinglish, मराठी, বাংলা, తెలుగు)
// 3. Automated Navigation Controls Injection (Header + Floating Dock + Mobile)
// 4. Auth Session & RBAC Helper (window.MyCollegioAuth)
// 5. Global Search Modal (Ctrl+K) & Unified AI Assistant
// ===================================================================

(function () {
    'use strict';

    const THEME_KEY = 'mc_theme';
    const LANG_KEY = 'mc_lang';
    const TOKEN_KEY = 'mc_token';
    const USER_KEY = 'mc_user';

    // -------------------------------------------------------------------
    // 0. Centralized Auth State & Single-Flight Route Guard
    //    States: 'loading' | 'authenticated' | 'unauthenticated' | 'error'
    // -------------------------------------------------------------------
    const authState = {
        status: 'loading',
        user: null,
        error: null
    };
    window.MyCollegioAuthState = authState;

    let _authInitPromise = null;

    function isAuthGatewayPath(pathname) {
        const path = String(pathname || window.location.pathname).toLowerCase();
        return path === '/' || path === '' || path.endsWith('/index.html') || path.endsWith('/index') || path.endsWith('/mentor-pending.html') || path.endsWith('/feedback.html') || path.endsWith('/feedback');
    }

    function clearLocalAuth() {
        sessionStorage.removeItem('mc_session_authenticated');
        localStorage.removeItem(TOKEN_KEY);
        localStorage.removeItem(USER_KEY);
    }

    function enforceRoleGuard(user) {
        if (!user) return;
        const path = window.location.pathname.toLowerCase();
        const role = user.role;
        if (path.includes('student-dashboard') && role !== 'student' && role !== 'admin' && role !== 'super_admin') {
            window.location.replace('/home.html');
        } else if (path.includes('mentor-dashboard') && role !== 'senior' && role !== 'admin' && role !== 'super_admin') {
            window.location.replace('/home.html');
        }
    }

    async function initCentralizedAuth() {
        if (_authInitPromise) return _authInitPromise;

        _authInitPromise = (async () => {
            const path = window.location.pathname.toLowerCase();
            const isAuthPage = isAuthGatewayPath(path);
            localStorage.removeItem(TOKEN_KEY); // Scrub legacy localStorage token; HttpOnly cookie is authoritative
            let cachedUser = null;
            try {
                cachedUser = JSON.parse(localStorage.getItem(USER_KEY) || 'null');
            } catch {
                cachedUser = null;
            }

            try {
                const res = await fetch('/api/auth/me', {
                    method: 'GET',
                    credentials: 'include'
                });

                if (res.ok) {
                    const data = await res.json();
                    if (data && data.success && data.user) {
                        authState.status = 'authenticated';
                        authState.user = data.user;
                        authState.error = null;
                        sessionStorage.setItem('mc_session_authenticated', 'true');
                        localStorage.setItem(USER_KEY, JSON.stringify(data.user));
                        window.dispatchEvent(new CustomEvent('mc_auth_change', { detail: { user: data.user } }));
                        if (window.MyCollegioAuth && typeof window.MyCollegioAuth.syncNavAuth === 'function') {
                            window.MyCollegioAuth.syncNavAuth();
                        }
                        if (isAuthPage && (path === '/' || path === '' || path.endsWith('/index.html') || path.endsWith('/index'))) {
                            window.location.replace('/home.html');
                            return authState;
                        }
                        enforceRoleGuard(data.user);
                        return authState;
                    }
                }

                if (res.status === 401 || res.status === 403) {
                    clearLocalAuth();
                    authState.status = 'unauthenticated';
                    authState.user = null;
                    authState.error = null;
                    if (!isAuthPage) {
                        const target = window.location.pathname + window.location.search;
                        if (target && !target.toLowerCase().includes('index.html')) {
                            sessionStorage.setItem('mc_redirect_after_login', target);
                        }
                        window.location.replace('/index.html');
                    }
                    return authState;
                }

                // Non-401 server error (5xx)
                authState.status = 'error';
                authState.error = `Auth check failed (${res.status})`;
                if (cachedUser) {
                    authState.user = cachedUser;
                }
                return authState;
            } catch (err) {
                // Network error: do not falsely log out an active session
                authState.status = 'error';
                authState.error = err.message || 'Network error';
                if (cachedUser) {
                    authState.user = cachedUser;
                }
                return authState;
            }
        })();

        return _authInitPromise;
    }

    // Initialize centralized auth check (non-blocking while 'loading')
    initCentralizedAuth();

    // -------------------------------------------------------------------
    // 1. Single Unified Official MyCollegio Brand Theme (No Theme Switcher)
    // -------------------------------------------------------------------
    document.documentElement.setAttribute('data-theme', 'brand');

    window.MyCollegioTheme = {
        get() {
            return 'brand';
        },
        set() {
            document.documentElement.setAttribute('data-theme', 'brand');
        },
        toggle() {
            return 'brand';
        },
        syncButtons() {
            // Theme toggling disabled: single official brand theme active
        }
    };

    // -------------------------------------------------------------------
    // 2. Multilinguality (i18n) Engine & Comprehensive Full-Page Dictionaries
    // -------------------------------------------------------------------
    const TRANSLATIONS = {
        // Navigation & General
        "Counselling Hub": { hi: "काउंसलिंग हब", hg: "Counselling Hub", mr: "समुपदेशन केंद्र", bn: "কাউন্সেলিং হাব", te: "కౌన్సెలింగ్ హబ్" },
        "Hackathons & Contests": { hi: "हैकाथॉन और प्रतियोगिताएं", hg: "Hackathons & Contests", mr: "हॅकाथॉन आणि स्पर्धा", bn: "হ্যাকাথন ও প্রতিযোগিতা", te: "హ్యాకథాన్‌లు & పోటీలు" },
        "Senior Connect": { hi: "सीनियर कनेक्ट", hg: "Senior Connect", mr: "सिनियर कनेक्ट", bn: "সিনিয়র কানেক্ট", te: "సీనియర్ కనెక్ట్" },
        "Predictor": { hi: "कॉलेज प्रिडिक्टर", hg: "College Predictor", mr: "कॉलेज प्रिडिक्टर", bn: "কলেজ প্রেডিক্টর", te: "కాలేజ్ ప్రిడిక్టర్" },
        "College Predictor": { hi: "कॉलेज प्रिडिक्टर", hg: "College Predictor", mr: "कॉलेज प्रिडिक्टर", bn: "কলেজ প্রেডিক্টর", te: "కాలేజ్ ప్రిడిక్టర్" },
        "Dashboard": { hi: "डैशबोर्ड", hg: "Dashboard", mr: "डॅशबोर्ड", bn: "ড্যাশবোর্ড", te: "డ్యాష్‌బోర్డ్" },
        "Student Dashboard": { hi: "विद्यार्थी डैशबोर्ड", hg: "Student Dashboard", mr: "विद्यार्थी डॅशबोर्ड", bn: "শিক্ষার্থী ড্যাশবোর্ড", te: "విద్యార్థి డాష్‌బోర్డ్" },
        "Admin": { hi: "एडमिन", hg: "Admin", mr: "ॲडमिन", bn: "অ্যাডমিন", te: "అడ్మిన్" },
        "Admin Console": { hi: "एडमिन कंसोल", hg: "Admin Console", mr: "ॲडमिन कन्सोल", bn: "অ্যাডমিন কনসোল", te: "అడ్మిన్ కన్సోల్" },
        "FAQ": { hi: "प्रश्नोत्तर (FAQ)", hg: "FAQ Doubts", mr: "वारंवार विचारले जाणारे प्रश्न", bn: "সাধারণ প্রশ্নোত্তর", te: "తరచుగా అడిగే ప్రశ్నలు" },
        "Frequently Asked Questions": { hi: "अक्सर पूछे जाने वाले प्रश्न", hg: "Frequently Asked Questions", mr: "वारंवार विचारले जाणारे प्रश्न", bn: "সাধারণত জিজ্ঞাসিত প্রশ্নাবলী", te: "తరచుగా అడిగే ప్రశ్నలు" },
        "Sign In": { hi: "साइन इन", hg: "Sign In", mr: "साइन इन", bn: "সাইন ইন", te: "సైన్ ఇన్" },
        "Sign In 🔑": { hi: "साइन इन 🔑", hg: "Sign In 🔑", mr: "साइन इन 🔑", bn: "সাইন ইন 🔑", te: "సైన్ ఇన్ 🔑" },
        "Click to Sign In 🔑": { hi: "साइन इन करने के लिए क्लिक करें 🔑", hg: "Sign In Karne Ke Liye Click Karein 🔑", mr: "साइन इन करण्यासाठी क्लिक करा 🔑", bn: "সাইন ইন করতে ক্লিক করুন 🔑", te: "సైన్ ఇన్ చేయడానికి క్లిక్ చేయండి 🔑" },
        "Logout": { hi: "लॉग आउट", hg: "Log Out", mr: "लॉग आउट", bn: "লগ আউট", te: "లాగ్ అవుట్" },
        "Right College • Real Guidance • Brighter Future": { hi: "सही कॉलेज • असली मार्गदर्शन • उज्ज्वल भविष्य", hg: "Sahi College • Real Guidance • Brighter Future", mr: "योग्य कॉलेज • खरे मार्गदर्शन • उज्ज्वल भविष्य", bn: "সঠিক কলেজ • আসল গাইডেন্স • উজ্জ্বল ভবিষ্যৎ", te: "సరైన కాలేజ్ • నిజమైన గైడెన్స్ • ఉజ్వల భవిష్యత్తు" },
        "Right College • Real Guidance • Brighter Future.": { hi: "सही कॉलेज • असली मार्गदर्शन • उज्ज्वल भविष्य।", hg: "Sahi College • Real Guidance • Brighter Future.", mr: "योग्य कॉलेज • खरे मार्गदर्शन • उज्ज्वल भविष्य.", bn: "সঠিক কলেজ • আসল গাইডেন্স • উজ্জ্বল ভবিষ্যৎ।", te: "సరైన కాలేజ్ • నిజమైన గైడెన్స్ • ఉజ్వల భవిష్యత్తు." },
        "🔍 Search": { hi: "🔍 खोजें", hg: "🔍 Search Karein", mr: "🔍 शोधा", bn: "🔍 খুঁজুন", te: "🔍 వెతకండి" },
        "Search": { hi: "खोजें", hg: "Search", mr: "शोधा", bn: "খুঁজুন", te: "వెతకండి" },
        "✨ Ask MyCollegio AI": { hi: "✨ माइकोलॉजियो एआई से पूछें", hg: "✨ MyCollegio AI Se Poochho", mr: "✨ मायकॉलेजियो AI ला विचारा", bn: "✨ মাইকলেজিও এআই-কে জিজ্ঞাসা করুন", te: "✨ మైకాలేజియో AIని అడగండి" },
        "📈 Predictor": { hi: "📈 प्रिडिक्टर", hg: "📈 Predictor", mr: "📈 प्रिडिक्टर", bn: "📈 প্রেডিক্টর", te: "📈 ప్రిడిక్టర్" },
        "👥 Seniors": { hi: "👥 सीनियर्स", hg: "👥 Seniors", mr: "👥 सिनियर्स", bn: "👥 সিনিয়র", te: "👥 సీనియర్లు" },
        "🏛️ Counselling": { hi: "🏛️ काउंसलिंग", hg: "🏛️ Counselling", mr: "🏛️ समुपदेशन", bn: "🏛️ কাউন্সেলিং", te: "🏛️ కౌన్సెలింగ్" },
        "📊 Dashboard": { hi: "📊 डैशबोर्ड", hg: "📊 Dashboard", mr: "📊 डॅशबोर्ड", bn: "📊 ড্যাশবোর্ড", te: "📊 డాష్‌బోర్డ్" },
        "Guide Students for Lifetime Success": { hi: "छात्रों को आजीवन सफलता के लिए मार्गदर्शन", hg: "Guide Students for Lifetime Success", mr: "विद्यार्थ्यांना आजीवन यशासाठी मार्गदर्शन", bn: "শিক্ষার্থীদের আজীবন সাফল্যের জন্য দিকনির্দেশনা", te: "జీవితకాల విజయం కోసం విద్యార్థులకు మార్గదర్శకత్వం" },
        "developed by technoact arya": { hi: "technoact arya द्वारा विकसित", hg: "developed by technoact arya", mr: "technoact arya द्वारे विकसित", bn: "technoact arya द्वारा निर्मित", te: "technoact arya ద్వారా అభివృద్ధి చేయబడింది" },

        // Actions & Buttons
        "Calculate Cutoffs": { hi: "कटऑफ देखें", hg: "Cutoffs Check Karein", mr: "कटऑफ तपासा", bn: "কাটঅফ গণনা করুন", te: "కటాఫ్‌లను లెక్కించండి" },
        "Calculate Realistic College Cutoffs →": { hi: "सटीक कॉलेज कटऑफ देखें →", hg: "Realistic College Cutoffs Dekhein →", mr: "अचूक कॉलेज कटऑफ तपासा →", bn: "সঠিক কলেজ কাটঅফ দেখুন →", te: "ఖచ్చితమైన కాలేజ్ కటాఫ్‌లను చూడండి →" },
        "Run Advanced College Predictor →": { hi: "एडवांस्ड कॉलेज प्रिडिक्टर चलाएं →", hg: "Advanced College Predictor Run Karein →", mr: "प्रगत कॉलेज प्रिडिक्टर चालवा →", bn: "উন্নত কলেজ প্রেডিক্টর চালান →", te: "అడ్వాన్స్‌డ్ కాలేజ్ ప్రిడిక్టర్ రన్ చేయండి →" },
        "Book Call →": { hi: "कॉल बुक करें →", hg: "Call Book Karo →", mr: "कॉल बुक करा →", bn: "কল বুক করুন →", te: "కాల్ బుక్ చేయండి →" },
        "Book 1-on-1 Call": { hi: "1-ऑन-1 कॉल बुक करें", hg: "1-on-1 Call Book Karein", mr: "1-ऑन-1 कॉल बुक करा", bn: "১-অন-১ কল বুক করুন", te: "1-ఆన్-1 కాల్ బుక్ చేయండి" },
        "Find My Sessions": { hi: "मेरे सेशन्स ढूंढें", hg: "Mere Sessions Dhoondo", mr: "माझे सत्र शोधा", bn: "আমার সেশন খুঁজুন", te: "నా సెషన్‌లను కనుగొనండి" },
        "Confirm & Generate Zoom Meeting →": { hi: "पुष्टि करें और ज़ूम मीटिंग बनाएं →", hg: "Confirm & Zoom Meeting Generate Karein →", mr: "पुष्टी करा आणि झूम मीटिंग तयार करा →", bn: "নিশ্চিত করুন এবং জুম মিটিং তৈরি করুন →", te: "నిర్ధారించండి & జూమ్ మీటింగ్ సృష్టించండి →" },
        "Apply Now ↗": { hi: "अभी आवेदन करें ↗", hg: "Abhi Apply Karein ↗", mr: "आता अर्ज करा ↗", bn: "এখনই আবেদন করুন ↗", te: "ఇప్పుడే దరఖాస్తు చేసుకోండి ↗" },
        "Register Now": { hi: "अभी रजिस्टर करें", hg: "Abhi Register Karein", mr: "आता नोंदणी करा", bn: "এখনই নিবন্ধন করুন", te: "ఇప్పుడే నమోదు చేసుకోండి" },
        "Save to Shortlist": { hi: "शॉर्टलिस्ट में जोड़ें", hg: "Shortlist Mein Save Karein", mr: "शॉर्टलिस्टमध्ये सेव्ह करा", bn: "শর্টলিস্টে সংরক্ষণ করুন", te: "షార్ట్‌లిస్ట్‌లో సేవ్ చేయండి" },
        "Watch Senior Video Library →": { hi: "सीनियर वीडियो लाइब्रेरी देखें →", hg: "Senior Video Library Dekhein →", mr: "सिनियर व्हिडिओ लायब्ररी पहा →", bn: "সিনিয়র ভিডিও লাইব্রেরি দেখুন →", te: "సీనియర్ వీడియో లైబ్రరీని చూడండి →" },
        "Filter Results": { hi: "परिणाम फ़िल्टर करें", hg: "Results Filter Karein", mr: "निकाल फिल्टर करा", bn: "ফলাফল ফিল্টার করুন", te: "ఫలితాలను ఫిల్టర్ చేయండి" },
        "Reset Filters": { hi: "फ़िल्टर रीसेट करें", hg: "Filters Reset Karein", mr: "फिल्टर रीसेट करा", bn: "ফিল্টার রিসেট করুন", te: "ఫిల్టర్‌లను రీసెట్ చేయండి" },
        "Download PDF Checklist": { hi: "पीडीएफ चेकलिस्ट डाउनलोड करें", hg: "PDF Checklist Download Karein", mr: "पीडीएफ चेकलिस्ट डाउनलोड करा", bn: "পিডিএফ চেকলিস্ট ডাউনলোড করুন", te: "PDF చెక్‌లిస్ట్‌ను డౌన్‌లోడ్ చేయండి" },
        "Send": { hi: "भेजें", hg: "Send Karein", mr: "पाठवा", bn: "পাঠান", te: "పంపండి" },
        "Submit": { hi: "जमा करें", hg: "Submit Karein", mr: "प्रस्तुत करा", bn: "জমা দিন", te: "సమర్పించండి" },
        "Cancel": { hi: "रद्द करें", hg: "Cancel Karein", mr: "रद्द करा", bn: "বাতিল করুন", te: "రద్దు చేయండి" },
        "Close": { hi: "बंद करें", hg: "Close Karein", mr: "बंद करा", bn: "বন্ধ করুন", te: "మూసివేయండి" },

        // Form Labels & Fields
        "Your Exam Rank (CRL)": { hi: "आपकी परीक्षा रैंक (CRL)", hg: "Apni Exam Rank (CRL)", mr: "तुमची परीक्षा रँक (CRL)", bn: "আপনার পরীক্ষার র‍্যাঙ্ক (CRL)", te: "మీ పరీక్ష ర్యాంక్ (CRL)" },
        "All India Rank (AIR)": { hi: "ऑल इंडिया रैंक (AIR)", hg: "All India Rank (AIR)", mr: "अखिल भारतीय रँक (AIR)", bn: "অল ইন্ডিয়া র‍্যাঙ্ক (AIR)", te: "ఆల్ ఇండియా ర్యాంక్ (AIR)" },
        "Category": { hi: "श्रेणी (Category)", hg: "Category", mr: "प्रवर्ग (Category)", bn: "শ্রেণী (Category)", te: "వర్గం (Category)" },
        "Home State": { hi: "गृह राज्य (Home State)", hg: "Home State", mr: "गृह राज्य", bn: "গৃহ রাজ্য", te: "సొంత రాష్ట్రం" },
        "Branch / Department": { hi: "ब्रांच / विभाग", hg: "Branch / Stream", mr: "शाखा / विभाग", bn: "বিভাগ / ব্রাঞ্চ", te: "బ్రాంచ్ / విభాగం" },
        "Authority": { hi: "काउंसलिंग प्राधिकरण", hg: "Counselling Authority", mr: "समुपदेशन प्राधिकरण", bn: "কাউন্সেলিং কর্তৃপক্ষ", te: "కౌన్సెలింగ్ అథారిటీ" },
        "Full Name": { hi: "पूरा नाम", hg: "Full Name", mr: "पूर्ण नाव", bn: "পুরো নাম", te: "పూర్తి పేరు" },
        "Email Address": { hi: "ईमेल पता", hg: "Email Address", mr: "ईमेल पत्ता", bn: "ইমেল ঠিকানা", te: "ఇమెయిల్ చిరునామా" },
        "WhatsApp / Phone": { hi: "व्हाट्सएप / फोन", hg: "WhatsApp / Phone Number", mr: "व्हॉट्सॲप / फोन", bn: "হোয়াটসঅ্যাপ / ফোন", te: "వాట్సాప్ / ఫోన్" },
        "Choose Consultation Date": { hi: "परामर्श की तारीख चुनें", hg: "Consultation Date Select Karein", mr: "सल्लामसलत तारीख निवडा", bn: "পরামর্শের তারিখ বাছুন", te: "కన్సల్టేషన్ తేదీని ఎంచుకోండి" },
        "Choose Time Slot": { hi: "समय स्लॉट चुनें", hg: "Time Slot Select Karein", mr: "वेळ स्लॉट निवडा", bn: "সময় স্লট বাছুন", te: "సమయ స్లాట్‌ను ఎంచుకోండి" },

        // Placeholders
        "Enter your rank...": { hi: "अपनी रैंक दर्ज करें...", hg: "Apni rank daalein...", mr: "तुमची रँक प्रविष्ट करा...", bn: "আপনার র‍্যাঙ্ক লিখুন...", te: "మీ ర్యాంక్‌ను నమోదు చేయండి..." },
        "Search colleges, seniors, hackathons, FAQs...": { hi: "कॉलेज, सीनियर, हैकाथॉन, प्रश्नोत्तर खोजें...", hg: "Colleges, seniors, hackathons, FAQs search karein...", mr: "कॉलेजेस, सिनियर्स, हॅकाथॉन, प्रश्न शोधा...", bn: "কলেজ, সিনিয়র, হ্যাকাথন ও প্রশ্ন খুঁজুন...", te: "కాలేజీలు, సీనియర్లు, హ్యాకథాన్‌లు వెతకండి..." },
        "Search by college name, city, or branch...": { hi: "कॉलेज का नाम, शहर या ब्रांच से खोजें...", hg: "College name, city ya branch se dhoondein...", mr: "कॉलेजचे नाव, शहर किंवा शाखेनुसार शोधा...", bn: "কলেজের নাম, শহর বা ব্রাঞ্চ দিয়ে খুঁজুন...", te: "కాలేజ్ పేరు, నగరం లేదా బ్రాంచ్ ద్వారా వెతకండి..." },

        // Headings & Subtitles
        "College Cutoff Predictor": { hi: "कॉलेज कटऑफ प्रिडिक्टर", hg: "College Cutoff Predictor", mr: "कॉलेज कटऑफ प्रिडिक्टर", bn: "কলেজ কাটঅফ প্রেডিক্টর", te: "కాలేజ్ కటాఫ్ ప్రిడిక్టర్" },
        "Direct 1-on-1 Guidance with Seniors": { hi: "सीनियर छात्रों के साथ सीधा 1-ऑन-1 मार्गदर्शन", hg: "Verified Seniors Ke Saath Direct 1-on-1 Guidance", mr: "सिनियर्ससोबत थेट 1-ऑन-1 मार्गदर्शन", bn: "সিনিয়রদের সাথে সরাসরি ১-অন-১ গাইডেন্স", te: "సీనియర్లతో డైరెక్ట్ 1-ఆన్-1 గైడెన్స్" },
        "Hackathons, Contests & Tech Internships": { hi: "हैकाथॉन, प्रतियोगिताएं और इंटर्नशिप", hg: "Hackathons, Contests & Coding Competitions", mr: "हॅकाथॉन, स्पर्धा आणि इंटर्नशिप", bn: "হ্যাকাথন, প্রতিযোগিতা এবং ইন্টার্নশিপ", te: "హ్యాకథాన్‌లు, పోటీలు & ఇంటర్న్‌షిప్‌లు" },
        "Authorized Credentials & Quick Login": { hi: "आधिकारिक क्रेडेंशियल्स और त्वरित लॉगिन", hg: "Authorized Credentials & Quick Demo Login", mr: "अधिकृत क्रेडेन्शियल आणि जलद लॉगिन", bn: "অনুমোদিত শংসাপত্র এবং দ্রুত লগইন", te: "అధికారిక ఆధారాలు & త్వరిత లాగిన్" },
        "My Booked Guidance Sessions": { hi: "मेरे बुक किए गए मार्गदर्शन सत्र", hg: "Mere Book Kiye Hue Guidance Sessions", mr: "माझे बुक केलेले मार्गदर्शन सत्र", bn: "আমার বুক করা গাইডেন্স সেশন", te: "నా బుక్ చేసిన గైడెన్స్ సెషన్‌లు" },
        "Verified Seniors Only": { hi: "केवल सत्यापित सीनियर", hg: "Sirf Verified Seniors", mr: "फक्त पडताळणी केलेले सिनियर्स", bn: "শুধুমাত্র যাচাইকৃত সিনিয়র", te: "ధృవీకరించబడిన సీనియర్లు మాత్రమే" },
        "High Chance Options": { hi: "उच्च संभावना वाले विकल्प", hg: "High Chance Options (Pakka Milega)", mr: "उच्च शक्यता असलेले पर्याय", bn: "উচ্চ সম্ভাবনাময় বিকল্প", te: "అధిక అవకాశం ఉన్న ఎంపికలు" },
        "Moderate Chance Options": { hi: "मध्यम संभावना वाले विकल्प", hg: "Moderate Chance Options", mr: "मध्यम शक्यता असलेले पर्याय", bn: "মাঝারি সম্ভাবনাময় বিকল্প", te: "మధ్యస్థ అవకాశం ఉన్న ఎంపికలు" },
        "Low Chance Options": { hi: "कम संभावना वाले विकल्प", hg: "Low Chance Options", mr: "कमी शक्यता असलेले पर्याय", bn: "কম সম্ভাবনাময় বিকল্প", te: "తక్కువ అవకాశం ఉన్న ఎంపికలు" },
        "Everything you need to know": { hi: "सब कुछ जो आपको जानना आवश्यक है", hg: "Sab Kuch Jo Aapko Jaanna Zaroori Hai", mr: "तुम्हाला माहित असणे आवश्यक असलेले सर्वकाही", bn: "আপনার যা কিছু জানা প্রয়োজন", te: "మీరు తెలుసుకోవలసిన ప్రతిదీ" },
        "How It Works": { hi: "यह कैसे काम करता है", hg: "Yeh Kaise Kaam Karta Hai", mr: "हे कसे कार्य करते", bn: "এটি কিভাবে কাজ করে", te: "ఇది ఎలా పనిచేస్తుంది" },
        "Why MyCollegio": { hi: "माइकोलॉजियो क्यों?", hg: "MyCollegio Kyun?", mr: "मायकॉलेजियो का?", bn: "কেন মাইকলেজিও?", te: "మైకాలేజియో ఎందుకు?" },

        // Proof Points Bar
        "500+ Verified Colleges & Cutoffs": { hi: "500+ सत्यापित कॉलेज और कटऑफ", hg: "500+ Verified Colleges & Cutoffs", mr: "500+ पडताळणी केलेले कॉलेजेस आणि कटऑफ", bn: "৫০০+ যাচাইকৃত কলেজ ও কাটঅফ", te: "500+ ధృవీకరించబడిన కాలేజీలు & కటాఫ్‌లు" },
        "1000+ Ground Reality Videos": { hi: "1000+ ग्राउंड रियलिटी वीडियो", hg: "1000+ Ground Reality Videos", mr: "1000+ ग्राउंड रियालिटी व्हिडिओ", bn: "১০০০+ বাস্তব ভিডিও রিভিউ", te: "1000+ గ్రౌండ్ రియాలిటీ వీడియోలు" },
        "1-on-1 Zoom Senior Mentorship": { hi: "1-ऑन-1 ज़ूम सीनियर मेंटरशिप", hg: "1-on-1 Zoom Senior Mentorship", mr: "1-ऑन-1 झूम सिनियर मेंटॉरशिप", bn: "১-অন-১ জুম সিনিয়র মেন্টরশিপ", te: "1-ఆన్-1 జూమ్ సీనియర్ మెంటార్‌షిప్" },
        "100% Student ID Card Verified": { hi: "100% छात्र आईडी कार्ड सत्यापित", hg: "100% Student ID Card Verified", mr: "100% विद्यार्थी ओळखपत्र पडताळणी", bn: "১০০% ছাত্র আইডি কার্ড যাচাইকৃত", te: "100% విద్యార్థి ID కార్డ్ ధృవీకరించబడింది" },

        // Important Paragraphs
        "Explore our two dedicated hubs — Complete Counselling & Admission Guidance, and National Hackathon & Technical Competitions.": {
            hi: "हमारे दो समर्पित हब देखें — संपूर्ण काउंसलिंग और प्रवेश मार्गदर्शन, और राष्ट्रीय हैकाथॉन व तकनीकी प्रतियोगिताएं।",
            hg: "Hamare do dedicated hubs explore karein — Complete Counselling & Admission Guidance, aur National Hackathons & Technical Competitions.",
            mr: "आमचे दोन समर्पित हब एक्सप्लोर करा — संपूर्ण समुपदेशन आणि प्रवेश मार्गदर्शन, आणि हॅकाथॉन व तांत्रिक स्पर्धा.",
            bn: "আমাদের দুটি নিবেদিত হাব দেখুন — সম্পূর্ণ কাউন্সেলিং এবং ভর্তি গাইডেন্স, এবং হ্যাকাথন ও প্রযুক্তি প্রতিযোগিতা।",
            te: "మా రెండు ప్రత్యేక హబ్‌లను అన్వేషించండి — పూర్తి కౌన్సెలింగ్ & అడ్మిషన్ మార్గదర్శకత్వం, మరియు హ్యాకథాన్‌లు."
        },
        "Skip sugarcoated brochures. Watch unfiltered video reviews of hostels, labs, placements, mess food, and real campus culture.": {
            hi: "दिखावटी ब्रोशर छोड़ें। हॉस्टल, लैब, प्लेसमेंट, मेस के खाने और वास्तविक कैंपस संस्कृति के अनफ़िल्टर्ड वीडियो रिव्यू देखें।",
            hg: "Sugarcoated brochures chhodo. Hostels, labs, placements, mess food aur campus culture ke real unfiltered video reviews dekhein.",
            mr: "दिखाऊ माहितीपत्रके सोडा. वसतिगृह, लॅब, प्लेसमेंट, मेसचे जेवण आणि वास्तविक कॅम्पस संस्कृतीचे खरे व्हिडिओ पहा.",
            bn: "বিজ্ঞাপনী প্রচারপত্র বাদ দিন। হোস্টেল, ল্যাব, প্লেসমেন্ট, মেসের খাবার এবং ক্যাম্পাসের আসল ভিডিও রিভিউ দেখুন।",
            te: "బ్రోచర్‌లను పక్కన పెట్టండి. హాస్టళ్లు, ల్యాబ్‌లు, ప్లేస్‌మెంట్‌లు, మెస్ ఫుడ్ మరియు క్యాంపస్ కల్చర్ యొక్క అసలైన వీడియోలను చూడండి."
        },
        "Original topic-wise reality videos recorded by current students. No promotional PR — just real, structured, ground-level college truths.": {
            hi: "वर्तमान छात्रों द्वारा रिकॉर्ड किए गए विषयवार वास्तविक वीडियो। कोई प्रचार नहीं — केवल वास्तविक, संरचित, जमीनी स्तर की कॉलेज सच्चाई।",
            hg: "Current students ke record kiye topic-wise real videos. No promotional PR — sirf real ground-level sachai.",
            mr: "सध्याच्या विद्यार्थ्यांनी रेकॉर्ड केलेले विषयानुसार वास्तव व्हिडिओ. कोणतीही जाहिरात नाही — फक्त खरी, संरचित, जमिनीवरील कॉलेजची सत्यता.",
            bn: "বর্তমান শিক্ষার্থীদের রেকর্ড করা বিষয়ভিত্তিক আসল ভিডিও। কোনো প্রচার নয় — কেবল বাস্তব গ্রাউন্ড-লেভেল সত্য।",
            te: "ప్రస్తుత విద్యార్థులు రికార్డ్ చేసిన అంశాల వారీగా అసలైన వీడియోలు. ఎటువంటి ప్రమోషన్లు లేవు — కేవలం అసలైన కాలేజీ నిజాలు."
        },
        "Centralized student admission workspace. Manage your JoSAA/UPTAC choices, senior video consultations, and official reporting documents.": {
            hi: "केंद्रीकृत छात्र प्रवेश कार्यक्षेत्र। अपनी JoSAA/UPTAC चॉइस, सीनियर वीडियो परामर्श और आधिकारिक रिपोर्टिंग दस्तावेजों को प्रबंधित करें।",
            hg: "Centralized student admission workspace. Apni JoSAA/UPTAC choices, senior consultations aur reporting documents manage karein.",
            mr: "केंद्रीकृत विद्यार्थी प्रवेश कार्यक्षेत्र. तुमच्या JoSAA/UPTAC पसंती, सिनियर व्हिडिओ सल्लामसलत आणि कागदपत्रे व्यवस्थापित करा.",
            bn: "কেন্দ্রীভূত শিক্ষার্থী ভর্তি ওয়ার্কস্পেস। আপনার JoSAA/UPTAC পছন্দ, সিনিয়র ভিডিও পরামর্শ এবং রিপোর্টিং নথি পরিচালনা করুন।",
            te: "కేంద్రీకృత విద్యార్థి అడ్మిషన్ వర్క్‌స్పేస్. మీ JoSAA/UPTAC ఎంపికలు, సీనియర్ సంప్రదింపులు మరియు పత్రాలను నిర్వహించండి."
        },
        "Empowering students to gain admission to their top-choice branches with MyCollegio guidance to guide students for lifetime success.": {
            hi: "छात्रों को आजीवन सफलता के लिए मार्गदर्शन करने हेतु माइकोलॉजियो के साथ उनकी शीर्ष पसंद की शाखाओं में प्रवेश पाने के लिए सशक्त बनाना।",
            hg: "Students ko lifetime success guide karne ke liye MyCollegio guidance se unki top-choice branches mein admission dilana.",
            mr: "विद्यार्थ्यांना आजीवन यशासाठी मार्गदर्शन करण्यासाठी मायकॉलेजियोच्या मार्गदर्शनासह त्यांच्या आवडीच्या शाखांमध्ये प्रवेश मिळवून देणे.",
            bn: "শিক্ষার্থীদের আজীবন সাফল্যের জন্য দিকনির্দেশনা দিয়ে তাদের পছন্দের বিভাগে ভর্তি হতে সহায়তা করা।",
            te: "జీవితకాల విజయం కోసం మైకాలేజియో మార్గదర్శకత్వంతో విద్యార్థులకు వారి ఉత్తమ బ్రాంచ్‌లలో ప్రవేశం పొందేలా సాధికారత కల్పించడం."
        },
        "Enter your exam rank and category. Get an instant, realistic breakdown of High, Moderate, and Backup college possibilities.": {
            hi: "अपनी परीक्षा रैंक और श्रेणी दर्ज करें। उच्च, मध्यम और बैकअप कॉलेज संभावनाओं का त्वरित, यथार्थवादी विवरण प्राप्त करें।",
            hg: "Apni exam rank aur category enter karein. High, Moderate aur Backup college possibilities ka realistic breakdown paayein.",
            mr: "तुमची परीक्षा रँक आणि प्रवर्ग प्रविष्ट करा. उच्च, मध्यम आणि बॅकअप कॉलेज शक्यतांचे त्वरित, वास्तववादी वर्गीकरण मिळवा.",
            bn: "আপনার পরীক্ষার র‍্যাঙ্ক ও শ্রেণী লিখুন। উচ্চ, মাঝারি এবং ব্যাকআপ কলেজের বাস্তবসম্মত তালিকা পান।",
            te: "మీ పరీక్ష ర్యాంక్ మరియు వర్గాన్ని నమోదు చేయండి. కళాశాల అవకాశాల యొక్క తక్షణ విశ్లేషణను పొందండి."
        },
        "Clear your branch and campus doubts directly with seniors already studying in your target college departments.": {
            hi: "अपने लक्षित कॉलेज विभागों में पहले से पढ़ रहे सीनियरों से सीधे अपनी ब्रांच और कैंपस की शंकाओं का समाधान करें।",
            hg: "Target college departments ke seniors se directly branch aur campus ke doubts clear karein.",
            mr: "तुमच्या लक्ष्यित कॉलेज विभागांमध्ये शिकत असलेल्या सिनियर्सकडून थेट तुमच्या शंकांचे निरसन करा.",
            bn: "আপনার পছন্দের কলেজে অধ্যয়নরত সিনিয়রদের সাথে সরাসরি ব্রাঞ্চ এবং ক্যাম্পাস সম্পর্কিত যাবতীয় সন্দেহ দূর করুন।",
            te: "మీ లక్ష్య కళాశాల విభాగాలలో చదువుతున్న సీనియర్లతో నేరుగా మీ సందేహాలను నివృత్తి చేసుకోండి."
        },

        // FAQs Questions & Answers
        "How does the College Predictor work?": {
            hi: "कॉलेज प्रिडिक्टर कैसे काम करता है?",
            hg: "College Predictor Kaise Kaam Karta Hai?",
            mr: "कॉलेज प्रिडिक्टर कसे कार्य करतो?",
            bn: "কলেজ প্রেডিক্টর কিভাবে কাজ করে?",
            te: "కాలేజ్ ప్రిడిక్టర్ ఎలా పనిచేస్తుంది?"
        },
        "Our algorithm checks official opening and closing ranks from past 3 years across JoSAA, CSAB, and State counselling rounds, filtering by your category, domicile, and branch preference to give you realistic High, Moderate, and Backup options.": {
            hi: "हमारा एल्गोरिदम पिछले 3 वर्षों के JoSAA, CSAB और राज्य काउंसलिंग राउंड के आधिकारिक ओपनिंग और क्लोजिंग रैंक का विश्लेषण करता है, आपकी श्रेणी, अधिवास और ब्रांच प्राथमिकता के अनुसार आपको वास्तविक उच्च, मध्यम और बैकअप विकल्प प्रदान करता है।",
            hg: "Hamara algorithm past 3 years ke JoSAA, CSAB aur State cutoffs ko category, domicile aur branch preference se filter karke High, Moderate aur Backup options deta hai.",
            mr: "आमचा अल्गोरिदम मागील 3 वर्षांतील JoSAA, CSAB आणि राज्य समुपदेशनाच्या अधिकृत रँक तपासतो आणि श्रेणी, अधिवास व शाखेनुसार वास्तववादी पर्याय देतो.",
            bn: "আমাদের অ্যালগরিদম বিগত ৩ বছরের JoSAA, CSAB এবং রাজ্য কাউন্সেলিংয়ের কাটঅফ বিশ্লেষণ করে আপনার জন্য সঠিক বিকল্প প্রস্তুত করে।",
            te: "మా అల్గోరిథం గత 3 సంవత్సరాల అధికారిక కటాఫ్‌లను తనిఖీ చేసి, మీ వర్గం మరియు ప్రాధాన్యతల ఆధారంగా వాస్తవిక ఎంపికలను అందిస్తుంది."
        },
        "Are the seniors verified students?": {
            hi: "क्या सीनियर सत्यापित छात्र हैं?",
            hg: "Kya Seniors Verified Students Hain?",
            mr: "सिनियर्स पडताळणी केलेले विद्यार्थी आहेत का?",
            bn: "সিনিয়ররা কি যাচাইকৃত শিক্ষার্থী?",
            te: "సీనియర్లు ధృవీకరించబడిన విద్యార్థులేనా?"
        },
        "Yes! Every student mentor on MyCollegio submits their college ID card and fee receipt before being approved to mentor junior aspirants.": {
            hi: "हाँ! माइकोलॉजियो पर प्रत्येक छात्र मेंटर को जूनियर उम्मीदवारों का मार्गदर्शन करने के लिए स्वीकृत होने से पहले अपना कॉलेज आईडी कार्ड और फीस रसीद जमा करनी होती है।",
            hg: "Haan! MyCollegio par har mentor junior aspirants ko guide karne se pehle apna college ID card aur fee receipt submit karta hai.",
            mr: "होय! मायकॉलेजियोवरील प्रत्येक विद्यार्थी मेंटॉरला कनिष्ठ विद्यार्थ्यांना मार्गदर्शन करण्यास मान्यता मिळण्यापूर्वी त्यांचे ओळखपत्र आणि फी पावती सादर करावी लागते.",
            bn: "হ্যাঁ! মাইকলেজিওতে প্রতিটি ছাত্র মেন্টরকে অনুমোদন পাওয়ার আগে তাদের কলেজ আইডি কার্ড এবং ফি রসিদ জমা দিতে হয়।",
            te: "అవును! మైకాలేజియోలోని ప్రతి విద్యార్థి మెంటార్ తమ కాలేజ్ ఐడీ కార్డ్ మరియు ఫీజు రసీదును సమర్పించిన తర్వాతే ఆమోదించబడతారు."
        },
        "How are the Senior Insider videos different from YouTube?": {
            hi: "सीनियर इनसाइडर वीडियो यूट्यूब से कैसे अलग हैं?",
            hg: "Senior Insider Videos YouTube Se Kaise Alag Hain?",
            mr: "सिनियर इनसायडर व्हिडिओ युट्यूबपेक्षा वेगळे कसे आहेत?",
            bn: "সিনিয়র ইনসাইডার ভিডিওগুলি ইউটিউব থেকে কীভাবে আলাদা?",
            te: "సీనియర్ ఇన్‌సైడర్ వీడియోలు యూట్యూబ్ కంటే ఎలా భిన్నంగా ఉంటాయి?"
        },
        "Unlike sponsored influencer vlogs or generic drone shots, our videos are standardized into structured topics (Mess, Washrooms, Labs, Actual Placements, Coding Culture) recorded directly by current batch students without marketing filters.": {
            hi: "प्रायोजित इन्फ्लुएंसर व्लॉग या ड्रोन दृश्यों के विपरीत, हमारे वीडियो वर्तमान बैच के छात्रों द्वारा बिना किसी मार्केटिंग फ़िल्टर के सीधे रिकॉर्ड किए गए संरचित विषयों (मेस, वॉशरूम, लैब, वास्तविक प्लेसमेंट, कोडिंग संस्कृति) में मानकीकृत हैं।",
            hg: "Sponsored vlogs ya drone shots ke mukable, hamare videos current students ke bina marketing filter record kiye structured ground-reality topics cover karte hain.",
            mr: "प्रायोजित व्लॉग किंवा ड्रोन शॉट्सच्या विपरीत, आमचे व्हिडिओ वर्तमान विद्यार्थ्यांनी मार्केटिंग फिल्टरशिवाय थेट रेकॉर्ड केलेल्या संरचित विषयांमध्ये मानकीकृत आहेत.",
            bn: "স্পন্সরড ভ্লগ বা ড্রোন শটের বিপরীতে, আমাদের ভিডিওগুলি বর্তমান শিক্ষার্থীদের দ্বারা সরাসরি রেকর্ড করা বাস্তবভিত্তিক বিষয়ের উপর তৈরি।",
            te: "ప్రాయోజిత వ్లాగ్‌లలా కాకుండా, మా వీడియోలు ప్రస్తుత విద్యార్థులచే నేరుగా రికార్డ్ చేయబడిన అంశాలను (మెస్, ల్యాబ్స్, ప్లేస్‌మెంట్స్) కవర్ చేస్తాయి."
        },
        "Can I talk to seniors before counselling begins?": {
            hi: "क्या मैं काउंसलिंग शुरू होने से पहले सीनियरों से बात कर सकता हूँ?",
            hg: "Kya Counselling Shuru Hone Se Pehle Seniors Se Baat Kar Sakte Hain?",
            mr: "समुपदेशन सुरू होण्यापूर्वी मी सिनियर्सशी बोलू शकतो का?",
            bn: "কাউন্সেলিং শুরু হওয়ার আগে কি আমি সিনিয়রদের সাথে কথা বলতে পারি?",
            te: "కౌన్సెలింగ్ ప్రారంభానికి ముందే నేను సీనియర్లతో మాట్లాడవచ్చా?"
        },
        "Yes! You can book 15-minute 1-on-1 guidance calls immediately to prepare your target college list and choice-filling order in advance.": {
            hi: "हाँ! आप अपनी लक्षित कॉलेज सूची और चॉइस-फिलिंग क्रम को पहले से तैयार करने के लिए तुरंत 15 मिनट की 1-ऑन-1 मार्गदर्शन कॉल बुक कर सकते हैं।",
            hg: "Haan! Aap apni target college list aur choice-filling order pehle se prepare karne ke liye 15-minute ki 1-on-1 call book kar sakte hain.",
            mr: "होय! तुम्ही तुमच्या लक्ष्यित कॉलेजची यादी आणि चॉइस-फिलिंग क्रम तयार करण्यासाठी ताबडतोब 15 मिनिटांचे 1-ऑन-1 कॉल बुक करू शकता.",
            bn: "হ্যাঁ! আপনি আপনার পছন্দের কলেজ তালিকা এবং চয়েস-ফিলিং ক্রম আগে থেকে প্রস্তুত করতে অবিলম্বে ১৫ মিনিটের ১-অন-১ কল বুক করতে পারেন।",
            te: "అవును! మీ కాలేజ్ ఎంపిక జాబితాను ముందుగానే సిద్ధం చేసుకోవడానికి మీరు వెంటనే 15 నిమిషాల 1-ఆన్-1 గైడెన్స్ కాల్‌ను బుక్ చేసుకోవచ్చు."
        },

        // Footer & Legal
        "Quick Links": { hi: "त्वरित लिंक", hg: "Quick Links", mr: "द्रुत लिंक्स", bn: "দ্রুত লিঙ্ক", te: "త్వరిత లింకులు" },
        "Counselling Tools": { hi: "काउंसलिंग टूल्स", hg: "Counselling Tools", mr: "समुपदेशन साधने", bn: "কাউন্সেলিং সরঞ্জাম", te: "కౌన్సెలింగ్ సాధనాలు" },
        "Student Support": { hi: "छात्र सहायता", hg: "Student Support", mr: "विद्यार्थी सहाय्य", bn: "শিক্ষার্থী সহায়তা", te: "విద్యార్థి మద్దతు" },
        "Legal & Compliance": { hi: "कानूनी और अनुपालन", hg: "Legal & Compliance", mr: "कायदेशीर आणि अनुपालन", bn: "আইনি ও সম্মতি", te: "చట్టపరమైన & సమ్మతి" },
        "Terms & Conditions": { hi: "नियम एवं शर्तें", hg: "Terms & Conditions", mr: "अटी आणि शर्ती", bn: "নিয়ম ও শর্তাবলী", te: "నిబంధనలు & షరతులు" },
        "Privacy Policy": { hi: "गोपनीयता नीति", hg: "Privacy Policy", mr: "गोपनीयता धोरण", bn: "গোপনীয়তা নীতি", te: "గోప్యతా విధానం" },
        "Refund Policy": { hi: "रिफंड नीति", hg: "Refund Policy", mr: "परतावा धोरण", bn: "ফেরত নীতি", te: "రీఫండ్ విధానం" },
        "Anti-Ragging Affidavits": { hi: "रैगिंग-रोधी हलफनामा", hg: "Anti-Ragging Affidavits", mr: "अँटी-रॅगिंग प्रतिज्ञापत्र", bn: "অ্যান্টি-র‌্যাগিং হলফনামা", te: "యాంటీ-ర్యాగింగ్ అఫిడవిట్స్" },
        "All rights reserved.": { hi: "सर्वाधिकार सुरक्षित।", hg: "All rights reserved.", mr: "सर्व हक्क राखीव.", bn: "সর্বস্বত্ব সংরক্ষিত।", te: "అన్ని హక్కులూ ప్రత్యేకించబడ్డాయి." }
    };

    // Sub-phrase Vocabulary Glossary for Deep Paragraph & Dynamic String Translation
    const GLOSSARY_TERMS = [
        { en: "College Predictor", hi: "कॉलेज प्रिडिक्टर", hg: "College Predictor", mr: "कॉलेज प्रिडिक्टर", bn: "কলেজ প্রেডিক্টর", te: "కాలేజ్ ప్రిడిక్టర్" },
        { en: "Senior Connect", hi: "सीनियर कनेक्ट", hg: "Senior Connect", mr: "सिनियर कनेक्ट", bn: "সিনিয়র কানেক্ট", te: "సీనియర్ కనెక్ట్" },
        { en: "Counselling Hub", hi: "काउंसलिंग हब", hg: "Counselling Hub", mr: "समुपदेशन केंद्र", bn: "কাউন্সেলিং হাব", te: "కౌన్సెలింగ్ హబ్" },
        { en: "Student Dashboard", hi: "विद्यार्थी डैशबोर्ड", hg: "Student Dashboard", mr: "विद्यार्थी डॅशबोर्ड", bn: "শিক্ষার্থী ড্যাশবোর্ড", te: "విద్యార్థి డాష్‌బోర్డ్" },
        { en: "Choice Filling", hi: "चॉइस फिलिंग", hg: "Choice Filling", mr: "चॉइस फिलिंग", bn: "চয়েস ফিলিং", te: "ఛాయిస్ ఫిల్లింగ్" },
        { en: "Physical Reporting", hi: "भौतिक रिपोर्टिंग", hg: "Physical Reporting", mr: "प्रत्यक्ष रिपोर्टिंग", bn: "শারীরিক রিপোর্টিং", te: "ఫిజికల్ రిపోర్టింగ్" },
        { en: "Closing Rank", hi: "क्लोजिंग रैंक", hg: "Closing Rank", mr: "क्लोजिंग रँक", bn: "ক্লোজিং র‍্যাঙ্ক", te: "క్లోజింగ్ ర్యాంక్" },
        { en: "Opening Rank", hi: "ओपनिंग रैंक", hg: "Opening Rank", mr: "ओपनिंग रँक", bn: "ওপেনিং র‍্যাঙ্ক", te: "ఓపెనింగ్ ర్యాంక్" },
        { en: "Seat Acceptance Fee", hi: "सीट स्वीकृति शुल्क", hg: "Seat Acceptance Fee", mr: "जागा स्वीकृती शुल्क", bn: "আসন গ্রহণযোগ্যতা ফি", te: "సీటు అంగీకార రుసుము" },
        { en: "Seat Allotment", hi: "सीट आवंटन", hg: "Seat Allotment", mr: "जागा वाटप", bn: "আসন বরাদ্দ", te: "సీటు కేటాయింపు" },
        { en: "Hackathons", hi: "हैकाथॉन", hg: "Hackathons", mr: "हॅकाथॉन", bn: "হ্যাকাথন", te: "హ్యాకథాన్‌లు" },
        { en: "Hackathon", hi: "हैकाथॉन", hg: "Hackathon", mr: "हॅकाथॉन", bn: "হ্যাকাথন", te: "హ్యాకథాన్" },
        { en: "Predictor", hi: "प्रिडिक्टर", hg: "Predictor", mr: "प्रिडिक्टर", bn: "প্রেডিক্টর", te: "ప్రిడిక్టర్" },
        { en: "Counselling", hi: "काउंसलिंग", hg: "Counselling", mr: "समुपदेशन", bn: "কাউন্সেলিং", te: "కౌన్సెలింగ్" },
        { en: "Colleges", hi: "कॉलेज", hg: "Colleges", mr: "महाविद्यालये", bn: "কলেজগুলি", te: "కళాశాలలు" },
        { en: "College", hi: "कॉलेज", hg: "College", mr: "महाविद्यालय", bn: "কলেজ", te: "కళాశాల" },
        { en: "Cutoffs", hi: "कटऑफ", hg: "Cutoffs", mr: "कटऑफ", bn: "কাটঅফ", te: "కటాఫ్‌లు" },
        { en: "Cutoff", hi: "कटऑफ", hg: "Cutoff", mr: "कटऑफ", bn: "কাটঅফ", te: "కటాఫ్" },
        { en: "Seniors", hi: "सीनियर", hg: "Seniors", mr: "सिनियर्स", bn: "সিনিয়ররা", te: "సీనియర్లు" },
        { en: "Senior", hi: "सीनियर", hg: "Senior", mr: "सिनियर", bn: "সিনিয়র", te: "సీనియర్" },
        { en: "Students", hi: "छात्र", hg: "Students", mr: "विद्यार्थी", bn: "শিক্ষার্থীরা", te: "విద్యార్థులు" },
        { en: "Student", hi: "छात्र", hg: "Student", mr: "विद्यार्थी", bn: "শিক্ষার্থী", te: "విద్యార్థి" },
        { en: "Hostels", hi: "हॉस्टल", hg: "Hostels", mr: "वसतिगृहे", bn: "হোস্টেলগুলি", te: "హాస్టల్స్" },
        { en: "Hostel", hi: "हॉस्टल", hg: "Hostel", mr: "वसतिगृह", bn: "হোস্টেল", te: "హాస్టల్" },
        { en: "Placements", hi: "प्लेसमेंट", hg: "Placements", mr: "प्लेसमेंट", bn: "প্লেসমেন্ট", te: "ప్లేస్‌మెంట్స్" },
        { en: "Placement", hi: "प्लेसमेंट", hg: "Placement", mr: "प्लेसमेंट", bn: "প্লেসমেন্ট", te: "ప్లేస్‌మెంట్" },
        { en: "Admissions", hi: "प्रवेश", hg: "Admissions", mr: "प्रवेश", bn: "ভর্তি", te: "ప్రవేశాలు" },
        { en: "Admission", hi: "प्रवेश", hg: "Admission", mr: "प्रवेश", bn: "ভর্তি", te: "ప్రవేశం" },
        { en: "Guidance", hi: "मार्गदर्शन", hg: "Guidance", mr: "मार्गदर्शन", bn: "দিকনির্দেশনা", te: "మార్గదర్శకత్వం" },
        { en: "Verified", hi: "सत्यापित", hg: "Verified", mr: "पडताळणी केलेले", bn: "যাচাইকৃত", te: "ధృవీకరించబడిన" },
        { en: "Dashboard", hi: "डैशबोर्ड", hg: "Dashboard", mr: "डॅशबोर्ड", bn: "ড্যাশবোর্ড", te: "డాష్‌బోర్డ్" },
        { en: "Documents", hi: "दस्तावेज", hg: "Documents", mr: "कागदपत्रे", bn: "নথিপত্র", te: "పత్రాలు" },
        { en: "Document", hi: "दस्तावेज", hg: "Document", mr: "कागदपत्र", bn: "নথি", te: "పత్రం" },
        { en: "Success", hi: "सफलता", hg: "Success", mr: "यश", bn: "সাফল্য", te: "విజయం" },
        { en: "Lifetime", hi: "आजीवन", hg: "Lifetime", mr: "आजीवन", bn: "আজীবন", te: "జీవితకాల" },
        { en: "Rank", hi: "रैंक", hg: "Rank", mr: "रँक", bn: "র‍্যাঙ্ক", te: "ర్యాంక్" },
        { en: "Category", hi: "श्रेणी", hg: "Category", mr: "प्रवर्ग", bn: "শ্রেণী", te: "వర్గం" },
        { en: "Branch", hi: "शाखा", hg: "Branch", mr: "शाखा", bn: "বিভাগ", te: "విభాగం" },
        { en: "Round", hi: "राउंड", hg: "Round", mr: "फेरी", bn: "রাউন্ড", te: "రౌండ్" },
        { en: "Apply", hi: "आवेदन करें", hg: "Apply Karein", mr: "अर्ज करा", bn: "আবেদন করুন", te: "దరఖాస్తు చేసుకోండి" },
        { en: "Book", hi: "बुक करें", hg: "Book Karein", mr: "बुक करा", bn: "বুক করুন", te: "బుక్ చేయండి" },
        { en: "Search", hi: "खोजें", hg: "Search", mr: "शोधा", bn: "খুঁজুন", te: "వెతకండి" },
        { en: "Login", hi: "लॉगिन", hg: "Login", mr: "लॉगिन", bn: "লগইন", te: "లాగిన్" },
        { en: "Logout", hi: "लॉग आउट", hg: "Logout", mr: "लॉग आउट", bn: "লগ আউট", te: "లాగ్ అవుట్" },
        { en: "Sign In", hi: "साइन इन", hg: "Sign In", mr: "साइन इन", bn: "সাইন ইন", te: "సైన్ ఇన్" },
        { en: "Register", hi: "पंजीकरण करें", hg: "Register Karein", mr: "नोंदणी करा", bn: "নিবন্ধন করুন", te: "నమోదు చేసుకోండి" }
    ];

    // Build compiled regex glossary maps sorted by phrase length descending
    const GLOSSARY_MAPS = {};
    ['hi', 'hg', 'mr', 'bn', 'te'].forEach(lang => {
        GLOSSARY_MAPS[lang] = GLOSSARY_TERMS
            .filter(t => t[lang] && t[lang] !== t.en)
            .sort((a, b) => b.en.length - a.en.length)
            .map(t => ({
                pattern: new RegExp('\\b' + t.en.replace(/[.*+?^$\{\}()|[\]\\]/g, '\\$&') + '\\b', 'gi'),
                replacement: t[lang]
            }));
    });

    // Lowercase lookup index for case-insensitive exact matching
    const LOWERCASE_MAP = {};
    Object.keys(TRANSLATIONS).forEach(k => {
        LOWERCASE_MAP[k.toLowerCase().trim()] = TRANSLATIONS[k];
    });

    function normalizeTextForI18n(s) {
        return String(s || '')
            .replace(/&amp;/g, '&')
            .replace(/&bull;/g, '•')
            .replace(/&copy;/g, '©')
            .replace(/\s+/g, ' ')
            .trim();
    }

    function translateSingleString(raw, lang) {
        if (!raw || lang === 'en') return raw;
        const trimmed = raw.trim();
        if (!trimmed) return raw;

        const leadingWs = raw.match(/^\s*/)[0];
        const trailingWs = raw.match(/\s*$/)[0];

        // 1. Direct match in curated dictionary
        if (TRANSLATIONS[trimmed] && TRANSLATIONS[trimmed][lang]) {
            return leadingWs + TRANSLATIONS[trimmed][lang] + trailingWs;
        }

        // 2. Normalized match
        const norm = normalizeTextForI18n(trimmed);
        if (TRANSLATIONS[norm] && TRANSLATIONS[norm][lang]) {
            return leadingWs + TRANSLATIONS[norm][lang] + trailingWs;
        }

        // 3. Lowercase check
        const lower = norm.toLowerCase();
        if (LOWERCASE_MAP[lower] && LOWERCASE_MAP[lower][lang]) {
            return leadingWs + LOWERCASE_MAP[lower][lang] + trailingWs;
        }

        // 4. Sub-phrase glossary replacement for paragraphs and complex sentences
        let result = trimmed;
        const rules = GLOSSARY_MAPS[lang];
        if (rules && rules.length > 0) {
            for (let i = 0; i < rules.length; i++) {
                if (rules[i].pattern.test(result)) {
                    result = result.replace(rules[i].pattern, rules[i].replacement);
                }
            }
        }

        return leadingWs + result + trailingWs;
    }

    function walkDomTextNodes(root, callback) {
        if (!root) return;
        const walker = document.createTreeWalker(
            root,
            NodeFilter.SHOW_TEXT,
            {
                acceptNode(node) {
                    const parent = node.parentElement;
                    if (!parent) return NodeFilter.FILTER_REJECT;
                    const tag = parent.tagName.toLowerCase();
                    if (tag === 'script' || tag === 'style' || tag === 'code' || tag === 'pre' || tag === 'noscript' || tag === 'svg' || tag === 'textarea') {
                        return NodeFilter.FILTER_REJECT;
                    }
                    if (parent.classList.contains('lang-select-nav') || parent.id === 'navLangSelect' || parent.id === 'mobileLangSelect') {
                        return NodeFilter.FILTER_REJECT;
                    }
                    if (!node.nodeValue || !node.nodeValue.trim()) {
                        return NodeFilter.FILTER_REJECT;
                    }
                    return NodeFilter.FILTER_ACCEPT;
                }
            },
            false
        );
        const nodes = [];
        while (walker.nextNode()) {
            nodes.push(walker.currentNode);
        }
        nodes.forEach(callback);
    }

    function translateDomTree(root, lang) {
        walkDomTextNodes(root, (node) => {
            if (node._origText === undefined) {
                node._origText = node.nodeValue;
            }
            const orig = node._origText;
            if (lang === 'en') {
                if (node.nodeValue !== orig) {
                    node.nodeValue = orig;
                }
            } else {
                const translated = translateSingleString(orig, lang);
                if (translated && node.nodeValue !== translated) {
                    node.nodeValue = translated;
                }
            }
        });
    }

    const LANGUAGES = [
        { code: 'en', label: 'English' },
        { code: 'hi', label: 'हिन्दी (Hindi)' },
        { code: 'hg', label: 'Hinglish' },
        { code: 'mr', label: 'मराठी (Marathi)' },
        { code: 'bn', label: 'বাংলা (Bengali)' },
        { code: 'te', label: 'తెలుగు (Telugu)' }
    ];

    window.MyCollegioI18n = {
        languages: LANGUAGES,
        get() {
            return localStorage.getItem(LANG_KEY) || 'en';
        },
        t(phrase, targetLang) {
            const lang = targetLang || this.get();
            if (lang === 'en' || !TRANSLATIONS[phrase]) return phrase;
            return TRANSLATIONS[phrase][lang] || phrase;
        },
        setLanguage(lang) {
            localStorage.setItem(LANG_KEY, lang);
            document.documentElement.setAttribute('lang', lang);

            // Update all select dropdowns across navbar and mobile menu
            document.querySelectorAll('.lang-select-nav, #navLangSelect, #mobileLangSelect').forEach(sel => {
                sel.value = lang;
            });

            // 1. Translate input & textarea placeholders
            document.querySelectorAll('input[placeholder], textarea[placeholder]').forEach(el => {
                if (!el.dataset.origPlaceholder) {
                    el.dataset.origPlaceholder = el.placeholder;
                }
                const orig = el.dataset.origPlaceholder;
                el.placeholder = lang === 'en' ? orig : translateSingleString(orig, lang);
            });

            // 2. Translate button & submit input values
            document.querySelectorAll('input[type="submit"], input[type="button"]').forEach(el => {
                if (!el.dataset.origValue) {
                    el.dataset.origValue = el.value;
                }
                const orig = el.dataset.origValue;
                el.value = lang === 'en' ? orig : translateSingleString(orig, lang);
            });

            // 3. Translate title & aria-label attributes
            document.querySelectorAll('[title]').forEach(el => {
                if (el.classList.contains('lang-select-nav')) return;
                if (!el.dataset.origTitle) {
                    el.dataset.origTitle = el.title;
                }
                const orig = el.dataset.origTitle;
                el.title = lang === 'en' ? orig : translateSingleString(orig, lang);
            });

            // 4. Translate elements with explicit data-i18n
            document.querySelectorAll('[data-i18n]').forEach(el => {
                const key = el.getAttribute('data-i18n');
                if (key) {
                    if (!el.dataset.origText) el.dataset.origText = el.textContent;
                    el.textContent = lang === 'en' ? el.dataset.origText : translateSingleString(key, lang);
                }
            });

            // 5. Walk entire DOM text nodes and translate comprehensive page content
            translateDomTree(document.body, lang);

            window.dispatchEvent(new CustomEvent('mc_language_change', { detail: { lang } }));
        }
    };

    // Auto-translation observer for dynamically loaded content (predictor results, senior cards, etc.)
    if (typeof MutationObserver !== 'undefined') {
        let dynamicTimer = null;
        const domObserver = new MutationObserver((mutations) => {
            const currentLang = window.MyCollegioI18n.get();
            if (currentLang === 'en') return;
            clearTimeout(dynamicTimer);
            dynamicTimer = setTimeout(() => {
                mutations.forEach(m => {
                    m.addedNodes.forEach(node => {
                        if (node.nodeType === 1) { // Element node
                            translateDomTree(node, currentLang);
                        } else if (node.nodeType === 3 && node.nodeValue?.trim()) { // Text node
                            if (node._origText === undefined) node._origText = node.nodeValue;
                            node.nodeValue = translateSingleString(node._origText, currentLang);
                        }
                    });
                });
            }, 80);
        });

        if (document.body) {
            domObserver.observe(document.body, { childList: true, subtree: true });
        } else {
            document.addEventListener('DOMContentLoaded', () => {
                domObserver.observe(document.body, { childList: true, subtree: true });
            });
        }
    }

    // -------------------------------------------------------------------
    // 2.5 XSS & URL Sanitization Helpers (window.MyCollegioSecurity)
    // -------------------------------------------------------------------
    function escapeHtml(str) {
        return String(str ?? '')
            .replace(/&/g, '&amp;')
            .replace(/</g, '&lt;')
            .replace(/>/g, '&gt;')
            .replace(/"/g, '&quot;')
            .replace(/'/g, '&#39;');
    }

    function safeUrl(rawUrl, fallback = '#') {
        const s = String(rawUrl || '').trim();
        if (!s) return fallback;
        if (s.startsWith('/') && !s.startsWith('//')) return s;
        try {
            const parsed = new URL(s, window.location.origin);
            if (parsed.protocol === 'http:' || parsed.protocol === 'https:') {
                return parsed.href;
            }
        } catch (_) { }
        return fallback;
    }

    function sanitizeHtml(dirtyHtml) {
        if (!dirtyHtml) return '';
        try {
            const doc = new DOMParser().parseFromString(String(dirtyHtml), 'text/html');
            const blockedTags = doc.querySelectorAll('script, style, iframe, object, embed, link, meta, base, form');
            blockedTags.forEach(el => el.remove());
            const allEls = doc.body.querySelectorAll('*');
            allEls.forEach(el => {
                for (const attr of Array.from(el.attributes)) {
                    const name = attr.name.toLowerCase();
                    const val = attr.value.trim().toLowerCase();
                    if (name.startsWith('on') || name === 'srcdoc') {
                        el.removeAttribute(attr.name);
                    } else if ((name === 'href' || name === 'src' || name === 'xlink:href') &&
                               (val.startsWith('javascript:') || val.startsWith('vbscript:') || val.startsWith('data:text/html'))) {
                        el.removeAttribute(attr.name);
                    }
                }
            });
            return doc.body.innerHTML;
        } catch (_) {
            return escapeHtml(dirtyHtml);
        }
    }

    window.MyCollegioSecurity = { escapeHtml, safeUrl, sanitizeHtml };

    // -------------------------------------------------------------------
    // 3. User Authentication Session Management Helper & Universal Modal
    // -------------------------------------------------------------------
    window.MyCollegioAuth = {
        getToken() {
            return '';
        },
        getUser() {
            try {
                return JSON.parse(localStorage.getItem(USER_KEY) || 'null');
            } catch {
                return null;
            }
        },
        setSession(token, user) {
            sessionStorage.setItem('mc_session_authenticated', 'true');
            localStorage.removeItem(TOKEN_KEY);
            if (user) localStorage.setItem(USER_KEY, JSON.stringify(user));
            this.syncNavAuth();
            window.dispatchEvent(new CustomEvent('mc_auth_change', { detail: { user } }));
        },
        async logout() {
            const headers = {};
            const csrfMatch = document.cookie.match(/(?:^|;\s*)mc_csrf=([^;]+)/);
            if (csrfMatch && csrfMatch[1]) {
                headers['X-CSRF-Token'] = decodeURIComponent(csrfMatch[1]);
            }
            try {
                await fetch('/api/auth/logout', {
                    method: 'POST',
                    credentials: 'include',
                    headers
                });
            } catch (_) { }
            sessionStorage.removeItem('mc_session_authenticated');
            localStorage.removeItem(TOKEN_KEY);
            localStorage.removeItem(USER_KEY);
            sessionStorage.removeItem('mc_redirect_after_login');
            this.syncNavAuth();
            window.dispatchEvent(new CustomEvent('mc_auth_change', { detail: { user: null } }));
            window.location.replace('/index.html');
        },
        async authFetch(url, options = {}) {
            const method = String(options.method || 'GET').toUpperCase();
            const isMutation = ['POST', 'PUT', 'PATCH', 'DELETE'].includes(method);

            const readCsrfCookie = () => {
                const m = document.cookie.match(/(?:^|;\s*)mc_csrf=([^;]+)/);
                return (m && m[1]) ? decodeURIComponent(m[1]) : '';
            };

            let csrfToken = readCsrfCookie();
            if (isMutation && !csrfToken && !url.includes('/api/auth/csrf')) {
                try {
                    const csrfRes = await fetch('/api/auth/csrf', { method: 'GET', credentials: 'include' });
                    if (csrfRes.ok) {
                        const csrfData = await csrfRes.json();
                        csrfToken = csrfData.csrfToken || readCsrfCookie();
                    }
                } catch (_) { }
            }

            const buildHeaders = (csrfVal) => {
                const h = Object.assign({}, options.headers || {});
                if (csrfVal) h['X-CSRF-Token'] = csrfVal;
                return h;
            };

            let res = await fetch(url, Object.assign({ credentials: 'include' }, options, { headers: buildHeaders(csrfToken) }));

            // If CSRF cookie rotated or expired, refresh CSRF token once and retry
            if (res.status === 403 && isMutation && !url.includes('/api/auth/csrf')) {
                try {
                    const clone = res.clone();
                    const errBody = await clone.json().catch(() => ({}));
                    if (String(errBody.error || '').toLowerCase().includes('csrf')) {
                        const csrfRes = await fetch('/api/auth/csrf', { method: 'GET', credentials: 'include' });
                        if (csrfRes.ok) {
                            const csrfData = await csrfRes.json();
                            const freshCsrf = csrfData.csrfToken || readCsrfCookie();
                            if (freshCsrf) {
                                res = await fetch(url, Object.assign({ credentials: 'include' }, options, { headers: buildHeaders(freshCsrf) }));
                            }
                        }
                    }
                } catch (_) { }
            }

            if (res.status === 401 && !url.includes('/api/auth/')) {
                // If unauthorized on protected endpoint, prompt login modal
                this.openLoginModal({ message: 'Session expired or login required.' });
            }
            return res;
        },
        syncNavAuth() {
            const user = this.getUser();
            const navCtas = document.querySelectorAll('.nav-cta');
            const path = window.location.pathname.toLowerCase();
            const isHomePage = path.endsWith('/home.html') || path.endsWith('/home') || path === '/' || path === '';

            // Show pending-approval notice across the site when a mentor's profile awaits admin approval
            let pendingBanner = document.getElementById('mcMentorPendingBanner');
            if (user && user.role === 'senior' && user.approval_status && user.approval_status !== 'approved' && !path.includes('mentor-pending')) {
                if (!pendingBanner && document.body) {
                    pendingBanner = document.createElement('div');
                    pendingBanner.id = 'mcMentorPendingBanner';
                    pendingBanner.style.cssText = 'background:#FEF3C7;color:#92400E;border-bottom:1px solid #F59E0B;padding:9px 16px;font-size:0.84rem;font-weight:600;text-align:center;z-index:9998;position:relative;';
                    pendingBanner.innerHTML = '⏳ <strong>Mentor Profile Pending Admin Approval:</strong> You can explore the full MyCollegio platform while an administrator reviews and approves your mentor profile. <a href="/mentor-pending.html" style="color:#082447;text-decoration:underline;margin-left:6px;">View Status</a>';
                    document.body.prepend(pendingBanner);
                }
            } else if (pendingBanner) {
                pendingBanner.remove();
            }

            navCtas.forEach(cta => {
                let pill = cta.querySelector('.user-auth-pill');
                let signInBtn = cta.querySelector('.btn-signin, a[href*="index.html"]');

                // Requirement: Student Dashboard option should ONLY be visible on the Home Page navbar.
                // On all other pages, it is contained inside the Assistive Ball options dock.
                if (!isHomePage) {
                    if (pill) pill.remove();
                    if (signInBtn) signInBtn.style.display = 'none';
                    return;
                }

                if (!pill) {
                    pill = document.createElement('a');
                    pill.className = 'user-auth-pill student-dash-pill';
                    cta.appendChild(pill);
                } else if (pill.tagName !== 'A') {
                    const newPill = document.createElement('a');
                    newPill.className = pill.className;
                    pill.replaceWith(newPill);
                    pill = newPill;
                }

                if (user) {
                    if (signInBtn) signInBtn.style.display = 'none';
                    if (['admin', 'super_admin'].includes(user.role)) {
                        pill.href = '/admin-dashboard';
                        pill.title = 'Admin Console';
                        pill.innerHTML = `<span>🛡️ Admin Console</span>`;
                    } else if (user.role === 'senior') {
                        pill.href = '/mentor-dashboard';
                        pill.title = 'Mentor Dashboard';
                        pill.innerHTML = `<span>👥 Mentor Dashboard</span>`;
                    } else {
                        pill.href = '/student-dashboard';
                        pill.title = user.name ? `Logged in as ${user.name} • Student Dashboard` : 'Student Dashboard';
                        pill.innerHTML = `<span>🎓 Student Dashboard</span>`;
                    }
                } else {
                    pill.href = '/index.html';
                    pill.title = 'Login or Register to access your Dashboard';
                    pill.innerHTML = `<span>🔐 Login / Register</span>`;
                    if (signInBtn) signInBtn.style.display = 'none';
                }
            });
        },
        openLoginModal(options = {}) {
            let modal = document.getElementById('mcAuthModal');
            if (!modal) {
                modal = document.createElement('div');
                modal.id = 'mcAuthModal';
                modal.className = 'mc-auth-backdrop';
                modal.innerHTML = `
                    <div class="mc-auth-card-popup" role="dialog" aria-label="Sign In to MyCollegio">
                        <div class="mc-checkout-header">
                            <div>
                                <h3 class="mc-checkout-title">🔑 Sign In to MyCollegio</h3>
                                <small style="color:var(--text-muted);" id="mcAuthNotice">${options.message || 'Access verified college cutoffs, 1-on-1 seniors & downloads.'}</small>
                            </div>
                            <button type="button" class="mc-checkout-close" id="mcCloseAuth">✕</button>
                        </div>

                        <!-- Password Login Form (Registered Accounts Only) -->
                        <form id="mcAuthLoginForm">
                            <div style="margin-bottom:12px;">
                                <label style="display:block;font-size:0.78rem;font-weight:700;margin-bottom:4px;color:var(--text-muted);text-transform:uppercase;">Email Address</label>
                                <input type="text" id="mcAuthEmail" class="mc-card-input" placeholder="Enter your email address" required>
                            </div>
                            <div style="margin-bottom:14px;">
                                <label style="display:block;font-size:0.78rem;font-weight:700;margin-bottom:4px;color:var(--text-muted);text-transform:uppercase;">Password</label>
                                <input type="password" id="mcAuthPassword" class="mc-card-input" placeholder="Enter your password" required>
                            </div>
                            <button type="submit" class="mc-coupon-btn" style="width:100%;padding:12px;font-size:0.95rem;">Login →</button>
                            <div style="text-align:center;margin-top:10px;font-size:0.8rem;color:var(--text-muted);">
                                Don't have an account? <a href="/index.html?mode=register" style="color:var(--primary);font-weight:700;text-decoration:underline;">Register Now</a>
                            </div>
                        </form>
                    </div>
                `;
                document.body.appendChild(modal);

                // Wiring modal buttons
                document.getElementById('mcCloseAuth').onclick = () => modal.classList.remove('open');

                const formLogin = document.getElementById('mcAuthLoginForm');

                // Email & Password login submit (Enforces registration first)
                formLogin.onsubmit = async (e) => {
                    e.preventDefault();
                    const identifier = document.getElementById('mcAuthEmail').value.trim();
                    const password = document.getElementById('mcAuthPassword').value;
                    if (!identifier || !password) {
                        alert('Please enter your Email / Login ID and password.');
                        return;
                    }
                    try {
                        const res = await fetch('/api/auth/login', {
                            method: 'POST',
                            credentials: 'include',
                            headers: { 'Content-Type': 'application/json' },
                            body: JSON.stringify({ identifier, password, requireEmailVerified: true })
                        });
                        const data = await res.json();
                        if (res.ok && data.success) {
                            window.MyCollegioAuth.setSession(data.token, data.user);
                            modal.classList.remove('open');
                            if (typeof window.__mcAuthCallback === 'function') window.__mcAuthCallback(data.user);
                        } else {
                            alert(data.error || 'Sign in failed.');
                        }
                    } catch (err) {
                        alert(err.message);
                    }
                };

                window.__mcQuickLogin = async (email) => {
                    try {
                        const res = await fetch('/api/auth/demo-login', {
                            method: 'POST',
                            headers: { 'Content-Type': 'application/json' },
                            body: JSON.stringify({ email })
                        });
                        const data = await res.json();
                        if (data.success) {
                            window.MyCollegioAuth.setSession(data.token, data.user);
                            modal.classList.remove('open');
                            if (typeof window.__mcAuthCallback === 'function') window.__mcAuthCallback(data.user);
                        } else {
                            alert(data.error || 'Demo login failed.');
                        }
                    } catch (err) {
                        alert(err.message);
                    }
                };
            }

            window.__mcAuthCallback = options.onSuccess || null;
            if (options.message) {
                const notice = document.getElementById('mcAuthNotice');
                if (notice) notice.textContent = options.message;
            }
            modal.classList.add('open');
        }
    };

    // -------------------------------------------------------------------
    // 3B. Universal Interactive Payment Gateway System
    // -------------------------------------------------------------------
    window.MyCollegioPayment = {
        openCheckout({ itemType, itemRefId, title, amount, metadata = {}, onSuccess, onCancel }) {
            const user = window.MyCollegioAuth.getUser();
            if (!user || !user.email) {
                window.MyCollegioAuth.openLoginModal({
                    message: `Please sign in to complete payment for "${title || 'Service'}".`,
                    onSuccess: () => {
                        this.openCheckout({ itemType, itemRefId, title, amount, metadata, onSuccess, onCancel });
                    }
                });
                return;
            }

            let modal = document.getElementById('mcCheckoutModal');
            if (!modal) {
                modal = document.createElement('div');
                modal.id = 'mcCheckoutModal';
                modal.className = 'mc-checkout-backdrop';
                document.body.appendChild(modal);
            }

            const grossAmount = Math.max(0, parseInt(amount, 10) || 0);
            let discountAmount = 0;
            let appliedCoupon = null;

            function computePayable() {
                return Math.max(0, grossAmount - discountAmount);
            }

            function render() {
                const netAmount = computePayable();
                // 18% GST display breakdown (inclusive)
                const baseBeforeGst = (netAmount / 1.18).toFixed(2);
                const gstAmount = (netAmount - parseFloat(baseBeforeGst)).toFixed(2);

                modal.innerHTML = `
                    <div class="mc-checkout-card" role="dialog" aria-label="Payment Gateway Checkout">
                        <div class="mc-checkout-header">
                            <div>
                                <h3 class="mc-checkout-title">
                                    💳 Secure Checkout
                                    <span class="mc-checkout-badge">SSL 256-Bit Encrypted</span>
                                </h3>
                                <small style="color:var(--text-muted);">Completing payment as <strong>${user.name || user.email}</strong></small>
                            </div>
                            <button type="button" class="mc-checkout-close" id="mcCloseCheckout">✕</button>
                        </div>

                        <!-- Order Summary Card -->
                        <div class="mc-order-summary">
                            <div class="mc-order-row">
                                <span style="font-weight:600;">${title || 'MyCollegio Counselling Service'}</span>
                                <span style="font-weight:700;">₹${grossAmount}</span>
                            </div>
                            ${discountAmount > 0 ? `
                                <div class="mc-order-row" style="color:#10B981;">
                                    <span>Coupon Discount (${appliedCoupon})</span>
                                    <span>- ₹${discountAmount}</span>
                                </div>
                            ` : ''}
                            <div class="mc-order-row" style="font-size:0.82rem;color:var(--text-muted);">
                                <span>Base Amount: ₹${baseBeforeGst} &bull; GST (18%): ₹${gstAmount}</span>
                                <span>(Inclusive)</span>
                            </div>
                            <div class="mc-order-row total">
                                <span>Total Amount Payable</span>
                                <span>₹${netAmount}</span>
                            </div>
                        </div>

                        <!-- Coupon Input Wrap -->
                        <div class="mc-coupon-wrap">
                            <input type="text" id="mcCouponInput" class="mc-coupon-input" placeholder="Enter coupon (e.g. COLLEGIO50, FIRST100)" value="${appliedCoupon || ''}">
                            <button type="button" id="mcApplyCouponBtn" class="mc-coupon-btn">Apply</button>
                        </div>
                        <div id="mcCouponFeedback" class="mc-coupon-feedback"></div>

                        <!-- Payment Method Selector Tabs -->
                        <div class="mc-pay-tabs">
                            <div class="mc-pay-tab active" data-tab="upi">
                                <span>⚡ UPI Instant</span>
                                <span style="font-size:0.7rem;opacity:0.8;">GPay / PhonePe / QR</span>
                            </div>
                            <div class="mc-pay-tab" data-tab="cards">
                                <span>💳 Cards</span>
                                <span style="font-size:0.7rem;opacity:0.8;">Visa / RuPay / MC</span>
                            </div>
                            <div class="mc-pay-tab" data-tab="netbanking">
                                <span>🏦 NetBanking</span>
                                <span style="font-size:0.7rem;opacity:0.8;">HDFC / SBI / ICICI</span>
                            </div>
                        </div>

                        <!-- UPI Panel -->
                        <div class="mc-tab-panel active" id="mcPanelUpi">
                            <div style="font-size:0.82rem;color:var(--text-muted);margin-bottom:8px;">Choose preferred UPI app:</div>
                            <div class="mc-upi-grid">
                                <button type="button" class="mc-upi-app-btn selected" data-app="gpay">🔵 Google Pay</button>
                                <button type="button" class="mc-upi-app-btn" data-app="phonepe">🟣 PhonePe</button>
                                <button type="button" class="mc-upi-app-btn" data-app="paytm">🔷 Paytm</button>
                                <button type="button" class="mc-upi-app-btn" data-app="bhim">🇮🇳 BHIM UPI</button>
                            </div>
                            <div class="mc-card-group">
                                <label class="mc-card-label">Or Enter Virtual Payment Address (VPA)</label>
                                <input type="text" id="mcVpaInput" class="mc-card-input" placeholder="username@okhdfcbank" value="${user.email ? user.email.split('@')[0] + '@upi' : ''}">
                            </div>
                        </div>

                        <!-- Cards Panel -->
                        <div class="mc-tab-panel" id="mcPanelCards">
                            <div class="mc-card-group">
                                <label class="mc-card-label">Card Number</label>
                                <input type="text" id="mcCardNumber" class="mc-card-input" placeholder="4111 •••• •••• 1111" maxlength="19" value="4532 8920 1284 3910">
                            </div>
                            <div class="mc-card-row">
                                <div class="mc-card-group">
                                    <label class="mc-card-label">Valid Thru</label>
                                    <input type="text" id="mcCardExpiry" class="mc-card-input" placeholder="MM/YY" maxlength="5" value="12/28">
                                </div>
                                <div class="mc-card-group">
                                    <label class="mc-card-label">CVV / CVC</label>
                                    <input type="password" id="mcCardCvv" class="mc-card-input" placeholder="•••" maxlength="4" value="842">
                                </div>
                            </div>
                        </div>

                        <!-- NetBanking Panel -->
                        <div class="mc-tab-panel" id="mcPanelNetbanking">
                            <div class="mc-card-group">
                                <label class="mc-card-label">Select Bank</label>
                                <select id="mcBankSelect" class="mc-card-input">
                                    <option value="HDFC">HDFC Bank</option>
                                    <option value="SBI">State Bank of India (SBI)</option>
                                    <option value="ICICI">ICICI Bank</option>
                                    <option value="AXIS">Axis Bank</option>
                                    <option value="PNB">Punjab National Bank</option>
                                </select>
                            </div>
                        </div>

                        <!-- Pay CTA Button -->
                        <button type="button" id="mcPayNowBtn" class="mc-coupon-btn" style="width:100%;padding:14px;font-size:1.05rem;margin-top:16px;box-shadow:0 8px 24px rgba(245,158,11,0.35);">
                            🔒 Pay ₹${netAmount} Securely →
                        </button>

                        <div class="mc-trust-footer">
                            <span class="mc-trust-badge">🛡️ RBI / NPCI Compliant</span>
                            <span class="mc-trust-badge">⚡ Instant Activation</span>
                            <span class="mc-trust-badge">🧾 GST Invoice Included</span>
                        </div>
                    </div>
                `;

                // Wire Close
                document.getElementById('mcCloseCheckout').onclick = () => {
                    modal.classList.remove('open');
                    if (typeof onCancel === 'function') onCancel();
                };

                // Wire Tabs
                modal.querySelectorAll('.mc-pay-tab').forEach(tab => {
                    tab.onclick = () => {
                        modal.querySelectorAll('.mc-pay-tab').forEach(t => t.classList.remove('active'));
                        modal.querySelectorAll('.mc-tab-panel').forEach(p => p.classList.remove('active'));
                        tab.classList.add('active');
                        const target = tab.dataset.tab;
                        if (target === 'upi') document.getElementById('mcPanelUpi').classList.add('active');
                        else if (target === 'cards') document.getElementById('mcPanelCards').classList.add('active');
                        else if (target === 'netbanking') document.getElementById('mcPanelNetbanking').classList.add('active');
                    };
                });

                // Wire UPI App Pills
                modal.querySelectorAll('.mc-upi-app-btn').forEach(btn => {
                    btn.onclick = () => {
                        modal.querySelectorAll('.mc-upi-app-btn').forEach(b => b.classList.remove('selected'));
                        btn.classList.add('selected');
                    };
                });

                // Wire Coupon Apply
                document.getElementById('mcApplyCouponBtn').onclick = async () => {
                    const code = document.getElementById('mcCouponInput').value.trim();
                    const fb = document.getElementById('mcCouponFeedback');
                    if (!code) {
                        fb.className = 'mc-coupon-feedback error';
                        fb.textContent = 'Please enter a coupon code (e.g. COLLEGIO50).';
                        return;
                    }
                    fb.className = 'mc-coupon-feedback';
                    fb.textContent = 'Validating coupon...';
                    try {
                        const res = await fetch('/api/coupons/validate', {
                            method: 'POST',
                            headers: { 'Content-Type': 'application/json' },
                            body: JSON.stringify({ code, amount: grossAmount, itemType })
                        });
                        const data = await res.json();
                        if (data.valid) {
                            discountAmount = data.discountAmount;
                            appliedCoupon = code.toUpperCase();
                            render();
                            const newFb = document.getElementById('mcCouponFeedback');
                            newFb.className = 'mc-coupon-feedback success';
                            newFb.textContent = `🎉 ${data.message || `Coupon ${appliedCoupon} applied!`}`;
                        } else {
                            fb.className = 'mc-coupon-feedback error';
                            fb.textContent = data.message || 'Invalid or inapplicable coupon.';
                        }
                    } catch (err) {
                        fb.className = 'mc-coupon-feedback error';
                        fb.textContent = 'Error verifying coupon: ' + err.message;
                    }
                };

                // Wire Pay Now Action
                document.getElementById('mcPayNowBtn').onclick = async () => {
                    const btn = document.getElementById('mcPayNowBtn');
                    btn.innerHTML = '⚡ Processing Payment with Gateway...';
                    btn.style.pointerEvents = 'none';

                    try {
                        // 1. Create order on backend
                        const idempotencyKey = `IDEM-${Date.now()}-${Math.random().toString(36).substring(2, 7)}`;
                        const orderRes = await window.MyCollegioAuth.authFetch('/api/payments/create-order', {
                            method: 'POST',
                            headers: { 'Content-Type': 'application/json' },
                            body: JSON.stringify({
                                student_email: user.email,
                                item_type: itemType,
                                item_ref_id: itemRefId,
                                amount: grossAmount,
                                coupon_code: appliedCoupon,
                                idempotency_key: idempotencyKey
                            })
                        });
                        const orderData = await orderRes.json();
                        if (!orderData.success) {
                            throw new Error(orderData.error || 'Failed to initialize payment order.');
                        }

                        const order = orderData.order;

                        // 2. Gateway Simulation Handshake
                        await new Promise(resolve => setTimeout(resolve, 800));

                        // 3. Verify and capture payment
                        const mockPaymentId = `PAY_${Date.now()}`;
                        const verifyRes = await window.MyCollegioAuth.authFetch('/api/payments/verify', {
                            method: 'POST',
                            headers: { 'Content-Type': 'application/json' },
                            body: JSON.stringify({
                                order_id: order.order_id,
                                gateway_payment_id: mockPaymentId,
                                signature: 'mock_signature'
                            })
                        });
                        const verifyData = await verifyRes.json();
                        if (!verifyData.success) {
                            throw new Error(verifyData.error || 'Payment signature verification failed.');
                        }

                        const p = verifyData.payment;

                        // 4. Render Celebration & Receipt
                        modal.innerHTML = `
                            <div class="mc-checkout-card" role="dialog" aria-label="Payment Receipt">
                                <div class="mc-payment-success-box">
                                    <div class="mc-success-icon">✓</div>
                                    <h3 style="font-family:var(--font-heading);font-size:1.6rem;color:var(--primary);margin-bottom:6px;">Payment Successful!</h3>
                                    <p style="color:var(--text-secondary);font-size:0.9rem;margin-bottom:16px;">
                                        Your payment of <strong>₹${p.net_amount}</strong> has been received & verified.
                                    </p>

                                    <div class="mc-receipt-card">
                                        <div class="mc-receipt-item">
                                            <span style="color:var(--text-muted);">Receipt Number:</span>
                                            <strong>${p.receipt_number || 'RCPT-CONFIRMED'}</strong>
                                        </div>
                                        <div class="mc-receipt-item">
                                            <span style="color:var(--text-muted);">Order ID:</span>
                                            <span>${p.order_id}</span>
                                        </div>
                                        <div class="mc-receipt-item">
                                            <span style="color:var(--text-muted);">Item / Service:</span>
                                            <span>${title || 'MyCollegio Access'}</span>
                                        </div>
                                        <div class="mc-receipt-item">
                                            <span style="color:var(--text-muted);">Amount Paid:</span>
                                            <strong style="color:#10B981;">₹${p.net_amount} (GST 18% Included)</strong>
                                        </div>
                                        <div class="mc-receipt-item">
                                            <span style="color:var(--text-muted);">Transaction Time:</span>
                                            <span>${new Date().toLocaleString('en-IN')}</span>
                                        </div>
                                    </div>

                                    <button type="button" id="mcDoneBtn" class="mc-coupon-btn" style="width:100%;padding:13px;font-size:1rem;">
                                        ✓ Continue & Access Service
                                    </button>
                                </div>
                            </div>
                        `;

                        document.getElementById('mcDoneBtn').onclick = () => {
                            modal.classList.remove('open');
                            if (typeof onSuccess === 'function') onSuccess(p);
                        };
                    } catch (err) {
                        alert('Payment Error: ' + err.message);
                        btn.innerHTML = `🔒 Pay ₹${computePayable()} Securely →`;
                        btn.style.pointerEvents = '';
                    }
                };
            }

            render();
            modal.classList.add('open');
        }
    };

    // -------------------------------------------------------------------
    // 4. Inject Intuitive Navigation Controls into Navbar (Search & Language)
    // -------------------------------------------------------------------
    function injectHeaderControls() {
        if (document.getElementById('navControlsGroup')) return;

        const currentLang = window.MyCollegioI18n.get();

        const group = document.createElement('div');
        group.id = 'navControlsGroup';
        group.className = 'nav-controls-group';
        group.style.cssText = 'display:flex; align-items:center; gap:8px;';
        group.innerHTML = `
            <button type="button" class="nav-search-btn" id="navSearchTrigger" title="Search colleges, cutoffs, seniors...">
                <span>🔍</span><span class="nav-search-text"> Search</span>
            </button>
            <div class="lang-symbol-wrap" title="Change Language / भाषा">
                <svg class="lang-symbol-icon" viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                    <path d="m5 8 6 6"/>
                    <path d="m4 14 6-6 2-3"/>
                    <path d="M2 5h12"/>
                    <path d="M7 2h1"/>
                    <path d="m22 22-5-10-5 10"/>
                    <path d="M14 18h6"/>
                </svg>
                <select class="lang-symbol-select" id="navLangSelect" aria-label="Select Platform Language">
                    ${LANGUAGES.map(l => `<option value="${l.code}" ${l.code === currentLang ? 'selected' : ''}>${l.label}</option>`).join('')}
                </select>
            </div>
        `;

        // Find best mounting container in navbar
        const navCta = document.querySelector('.nav-cta');
        const navContainer = document.querySelector('.navbar .container');
        const authContainer = document.querySelector('.auth-container');

        if (navCta) {
            navCta.prepend(group);
        } else if (navContainer) {
            const hamburger = navContainer.querySelector('.hamburger');
            if (hamburger) {
                navContainer.insertBefore(group, hamburger);
            } else {
                navContainer.appendChild(group);
            }
        } else if (authContainer) {
            // For login gateway page index.html
            group.style.cssText = 'position: absolute; top: 16px; right: 20px; z-index: 100; display:flex; align-items:center; gap:8px;';
            authContainer.parentElement.prepend(group);
        }

        const searchBtn = group.querySelector('#navSearchTrigger');
        if (searchBtn) {
            searchBtn.addEventListener('click', (e) => {
                e.preventDefault();
                if (window.MyCollegioDock && typeof window.MyCollegioDock.openSearch === 'function') {
                    window.MyCollegioDock.openSearch();
                } else {
                    const searchModal = document.getElementById('mcGlobalSearchModal');
                    if (searchModal) {
                        searchModal.classList.add('open');
                        document.getElementById('mcSearchInput')?.focus();
                    }
                }
            });
        }

        const langSelect = document.getElementById('navLangSelect');
        if (langSelect) {
            langSelect.addEventListener('change', (e) => {
                window.MyCollegioI18n.setLanguage(e.target.value);
            });
        }

        // Also inject into mobile navigation if present
        const mobileNav = document.getElementById('mobileNav');
        if (mobileNav && !document.getElementById('mobileNavControls')) {
            const mobileCtrl = document.createElement('div');
            mobileCtrl.id = 'mobileNavControls';
            mobileCtrl.style.cssText = 'display: flex; gap: 10px; margin: 16px 0; justify-content: center;';
            mobileCtrl.innerHTML = `
                <div class="lang-symbol-wrap" title="Change Language / भाषा">
                    <svg class="lang-symbol-icon" viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                        <path d="m5 8 6 6"/>
                        <path d="m4 14 6-6 2-3"/>
                        <path d="M2 5h12"/>
                        <path d="M7 2h1"/>
                        <path d="m22 22-5-10-5 10"/>
                        <path d="M14 18h6"/>
                    </svg>
                    <select class="lang-symbol-select" id="mobileLangSelect" aria-label="Mobile Language Selector">
                        ${LANGUAGES.map(l => `<option value="${l.code}" ${l.code === currentLang ? 'selected' : ''}>${l.label}</option>`).join('')}
                    </select>
                </div>
            `;
            mobileNav.prepend(mobileCtrl);

            document.getElementById('mobileLangSelect')?.addEventListener('change', (e) => {
                window.MyCollegioI18n.setLanguage(e.target.value);
            });
        }
    }

    // -------------------------------------------------------------------
    // 4B. Universal Mobile Hamburger Drawer Wiring (All Pages)
    // -------------------------------------------------------------------
    function initMobileNavigation() {
        const hamburger = document.getElementById('hamburger');
        const mobileNav = document.getElementById('mobileNav');
        if (!hamburger || !mobileNav) return;

        window.closeMobile = function () {
            hamburger.classList.remove('active');
            mobileNav.classList.remove('open');
            document.body.style.overflow = '';
        };

        if (!hamburger.dataset.mcWired) {
            hamburger.dataset.mcWired = 'true';
            hamburger.addEventListener('click', (e) => {
                e.stopPropagation();
                hamburger.classList.toggle('active');
                mobileNav.classList.toggle('open');
                document.body.style.overflow = mobileNav.classList.contains('open') ? 'hidden' : '';
            });
        }

        if (!mobileNav.dataset.mcWired) {
            mobileNav.dataset.mcWired = 'true';
            mobileNav.addEventListener('click', (e) => {
                if (e.target.closest('a, button.btn')) {
                    window.closeMobile();
                }
            });
            document.addEventListener('keydown', (e) => {
                if (e.key === 'Escape' && mobileNav.classList.contains('open')) {
                    window.closeMobile();
                }
            });
        }
    }

    // Dynamic Active Nav Indicator & Icon Decorator
    function highlightAndDecorateNavbar() {
        const path = window.location.pathname.toLowerCase();

        // Ensure no admin options appear in student/public navbar
        if (!path.includes('admin')) {
            document.querySelectorAll('.navbar a[href*="admin.html"], .mobile-nav a[href*="admin.html"]').forEach(el => el.remove());
        }

        const navIconMap = {
            'counselling': '🏛️',
            'predictor': '⚡',
            'senior': '👥',
            'hackathon': '🏆',
            'dashboard': '📊',
            'admin': '🛡️',
            'home': '🏠',
            'faq': '❓'
        };

        document.querySelectorAll('.nav-links a, .mobile-nav a').forEach(link => {
            const href = (link.getAttribute('href') || '').toLowerCase();
            const text = link.innerText.trim();

            // Decorate with intuitive icon if not already present
            let hasIcon = false;
            for (const key of Object.keys(navIconMap)) {
                if (text.includes(navIconMap[key])) {
                    hasIcon = true;
                    break;
                }
            }
            if (!hasIcon) {
                for (const key of Object.keys(navIconMap)) {
                    if (href.includes(key)) {
                        link.innerHTML = `<span style="font-size:0.95em;">${navIconMap[key]}</span> <span>${text}</span>`;
                        break;
                    }
                }
            }

            // Check if active
            const linkPath = href.split('?')[0].split('#')[0];
            const isMatch = (linkPath && path.endsWith(linkPath)) || (path === '/' && (linkPath === '/home.html' || linkPath === '/index.html'));
            if (isMatch) {
                link.classList.add('active');
                link.setAttribute('aria-current', 'page');
            } else if (linkPath && !href.startsWith('#')) {
                link.classList.remove('active');
                link.removeAttribute('aria-current');
            }
        });
    }

    // -------------------------------------------------------------------
    // -------------------------------------------------------------------
    // 5. Inject Floating Platform Dock (Language, Navigation, Search, AI)
    // -------------------------------------------------------------------
    function formatAiResponse(raw) {
        if (!raw) return '';
        // Escape HTML tags to prevent XSS
        let text = String(raw).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

        // Convert simple Markdown tables (| Col | Col |) into clean responsive HTML tables
        const lines = text.split(/\r?\n/);
        const transformed = [];
        let inTable = false;
        let tableRows = [];
        const flushTable = () => {
            if (!tableRows.length) return;
            const headerCells = tableRows[0];
            const bodyRows = tableRows.slice(1).filter(r => !r.every(c => /^[-:]+$/.test(c.trim())));
            let html = '<div style="overflow-x:auto;margin:8px 0;"><table style="width:100%;border-collapse:collapse;font-size:0.8rem;border:1px solid #CBD5E1;border-radius:8px;overflow:hidden;">';
            html += '<thead><tr style="background:#082447;color:#FFF;">' + headerCells.map(c => `<th style="padding:6px 8px;text-align:left;border:1px solid #1E3A5F;">${c.trim()}</th>`).join('') + '</tr></thead>';
            if (bodyRows.length) {
                html += '<tbody>' + bodyRows.map((row, idx) =>
                    `<tr style="background:${idx % 2 === 0 ? '#FFFFFF' : '#F8FAFC'};">` +
                    row.map(c => `<td style="padding:6px 8px;border:1px solid #E2E8F0;color:#0F172A;">${c.trim()}</td>`).join('') +
                    '</tr>'
                ).join('') + '</tbody>';
            }
            html += '</table></div>';
            transformed.push(html);
            tableRows = [];
        };

        for (const line of lines) {
            const trimmed = line.trim();
            if (trimmed.startsWith('|') && trimmed.endsWith('|') && trimmed.length > 2) {
                inTable = true;
                tableRows.push(trimmed.slice(1, -1).split('|'));
            } else {
                if (inTable) {
                    inTable = false;
                    flushTable();
                }
                transformed.push(line);
            }
        }
        if (inTable) flushTable();
        text = transformed.join('\n');

        // Headings
        text = text.replace(/^### (.*$)/gim, '<h4 style="margin:10px 0 4px;font-size:0.96rem;color:#082447;font-weight:700;">$1</h4>');
        text = text.replace(/^## (.*$)/gim, '<h3 style="margin:12px 0 6px;font-size:1.05rem;color:#082447;font-weight:700;">$1</h3>');
        // Inline code & Bold
        text = text.replace(/`([^`]+)`/g, '<code style="background:#F1F5F9;padding:1px 5px;border-radius:4px;font-size:0.82em;color:#0F172A;">$1</code>');
        text = text.replace(/\*\*(.*?)\*\*/g, '<strong style="color:#082447;">$1</strong>');
        // Bullet points
        text = text.replace(/^\s*[-•*]\s+(.*$)/gim, '<div style="margin:3px 0 3px 12px;display:flex;align-items:flex-start;gap:6px;"><span>•</span><span>$1</span></div>');
        // Numbered points
        text = text.replace(/^\s*(\d+)\.\s+(.*$)/gim, '<div style="margin:3px 0 3px 12px;display:flex;align-items:flex-start;gap:6px;"><strong>$1.</strong><span>$2</span></div>');
        // Markdown Links: external URLs open cleanly in new tab; internal relative links navigate in-app
        text = text.replace(/\[([^\]]+)\]\((https?:\/\/[^\s)]+)\)/g, '<a href="$2" target="_blank" rel="noopener noreferrer" class="mc-ai-link" style="color:#0369A1;font-weight:700;text-decoration:underline;">$1 ↗</a>');
        text = text.replace(/\[([^\]]+)\]\(([^\s)]+)\)/g, '<a href="$2" class="mc-ai-link" style="color:#B45309;font-weight:700;text-decoration:underline;">$1</a>');
        return text;
    }

    function injectFloatingUI() {
        if (document.getElementById('mcAssistiveContainer')) return;

        const path = window.location.pathname.toLowerCase();
        const isAuthPage = path === '/' || path === '' || path.endsWith('/index.html') || path.endsWith('/index');
        const isPredictor = path.includes('predictor');
        const isSeniors = path.includes('senior-connect');
        const isVideos = path.includes('senior-videos');
        const isCounselling = path.includes('counselling');
        const isDashboard = path.includes('dashboard');

        // Create Master Assistive Container
        const container = document.createElement('div');
        container.id = 'mcAssistiveContainer';
        container.className = 'mc-assistive-container';
        container.innerHTML = `
            <!-- Interactive Dock Menu (Initially Hidden) -->
            <div class="mc-assistive-menu" id="mcAssistiveMenu" role="menu" aria-label="Quick Actions Dock">
                <div class="mc-menu-header">
                    <div class="mc-menu-brand">
                        <span class="mc-menu-dot"></span>
                        <span class="mc-menu-title">⚡ Quick Actions &amp; Tools</span>
                    </div>
                    <button type="button" class="mc-menu-close-btn" id="mcAssistiveCloseBtn" aria-label="Close menu">&times;</button>
                </div>

                <!-- Main Action Cards Grid -->
                <div class="mc-menu-grid">
                    <a href="/predictor.html" class="mc-menu-card ${isPredictor ? 'active' : ''}" role="menuitem">
                        <div class="mc-card-icon">📈</div>
                        <div class="mc-card-text">
                            <div class="mc-card-name">Predictor</div>
                            <div class="mc-card-sub">Cutoffs &amp; Safe Bets</div>
                        </div>
                    </a>
                    <a href="/senior-connect.html" class="mc-menu-card ${isSeniors ? 'active' : ''}" role="menuitem">
                        <div class="mc-card-icon">👥</div>
                        <div class="mc-card-text">
                            <div class="mc-card-name">Seniors</div>
                            <div class="mc-card-sub">1-on-1 Zoom Calls</div>
                        </div>
                    </a>
                    <a href="/senior-videos.html" class="mc-menu-card ${isVideos ? 'active' : ''}" role="menuitem">
                        <div class="mc-card-icon">📹</div>
                        <div class="mc-card-text">
                            <div class="mc-card-name">Experience Videos</div>
                            <div class="mc-card-sub">Campus &amp; Hostel Tours</div>
                        </div>
                    </a>
                    <a href="/counselling.html" class="mc-menu-card ${isCounselling ? 'active' : ''}" role="menuitem">
                        <div class="mc-card-icon">🏛️</div>
                        <div class="mc-card-text">
                            <div class="mc-card-name">Counselling</div>
                            <div class="mc-card-sub">Choice Filling Order</div>
                        </div>
                    </a>
                    <a href="/dashboard.html" class="mc-menu-card ${isDashboard ? 'active' : ''}" role="menuitem" title="Open Student Dashboard">
                        <div class="mc-card-icon">🎓</div>
                        <div class="mc-card-text">
                            <div class="mc-card-name">Student Dashboard</div>
                            <div class="mc-card-sub">Vault &amp; Reporting</div>
                        </div>
                    </a>
                </div>

                <!-- Featured Action Buttons (Search & Ask AI) -->
                <div class="mc-menu-actions">
                    <button type="button" id="mcSearchBtn" class="mc-menu-action-btn search-btn" role="menuitem" title="Global Search">
                        <span class="action-icon">🔍</span>
                        <span class="action-label">Global Search</span>
                    </button>
                    <button type="button" id="mcAiBtn" class="mc-menu-action-btn ai-btn" role="menuitem" title="Ask MyCollegio AI">
                        <span class="action-icon">✨</span>
                        <span class="action-label">Ask MyCollegio AI</span>
                    </button>
                </div>

                <!-- Quick Utility Footer -->
                <div class="mc-menu-footer">
                    <button type="button" id="mcScrollTopBtn" class="mc-util-btn" title="Scroll to Top">
                        <span>🔝</span> Top
                    </button>
                    <a href="/dashboard.html" class="mc-util-btn ${isDashboard ? 'active' : ''}" title="Go to Student Dashboard">
                        <span>🎓</span> Dashboard
                    </a>
                    <a href="/home.html" class="mc-util-btn" title="Home Page">
                        <span>🏠</span> Home
                    </a>
                </div>
            </div>

            <!-- Floating Assist Tooltip Badge (Auto-dismisses on interaction) -->
            <div class="mc-assist-badge" id="mcAssistBadge" role="tooltip" aria-hidden="false">
                <span class="badge-sparkle">✨</span>
                <span class="badge-text">Assist</span>
                <span class="badge-arrow"></span>
            </div>

            <!-- Assistive Floating Ball -->
            <button type="button" class="mc-assistive-ball" id="mcAssistiveBall" aria-label="Toggle Assistive Quick Dock" aria-haspopup="true" aria-expanded="false" title="Click for Instant Assistance & Tools">
                <span class="mc-ball-pulse"></span>
                <span class="mc-ball-gradient-bg"></span>
                <span class="mc-ball-icon-wrap">
                    <span class="mc-ball-icon default-icon">✨</span>
                    <span class="mc-ball-icon close-icon">&times;</span>
                </span>
            </button>
        `;
        document.body.appendChild(container);

        // Global Search Modal
        const searchModal = document.createElement('div');
        searchModal.id = 'mcSearchModal';
        searchModal.className = 'mc-modal-backdrop';
        searchModal.innerHTML = `
            <div class="mc-modal-card" role="dialog" aria-label="Global Search">
                <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:14px;">
                    <h3 style="margin:0;color:#082447;">🔍 Global Platform Search</h3>
                    <button id="mcCloseSearch" class="mc-dock-btn" type="button">✕</button>
                </div>
                <input id="mcSearchInput" aria-label="Search colleges, seniors, hackathons, and FAQs" type="text" placeholder="Search colleges, seniors, hackathons, FAQs..." style="width:100%;padding:12px 14px;border-radius:10px;border:1px solid var(--border-light);background:var(--bg-surface);color:var(--text-primary);margin-bottom:14px;font-size:0.95rem;">
                <div id="mcSearchResults" style="font-size:0.9rem;color:var(--text-secondary);max-height:300px;overflow-y:auto;">Type to search across Counselling, Seniors & Hackathons.</div>
            </div>
        `;
        document.body.appendChild(searchModal);

        // Unified AI Assistant Modal
        const aiModal = document.createElement('div');
        aiModal.id = 'mcAiModal';
        aiModal.className = 'mc-modal-backdrop mc-ai-docked';
        aiModal.innerHTML = `
            <div class="mc-ai-modal-card" role="dialog" aria-label="Unified AI Assistant">
                <!-- AI Modal Fixed Header -->
                <div class="mc-ai-header">
                    <div class="mc-ai-header-left">
                        <div class="mc-ai-avatar-badge">✨</div>
                        <div>
                            <h3 class="mc-ai-header-title">AI Admission Counsellor</h3>
                            <div class="mc-ai-online-status">
                                <span class="mc-ai-pulse-dot"></span>
                                <span>Powered by Gemini AI • Grounded in Official Data</span>
                            </div>
                        </div>
                    </div>
                    <div class="mc-ai-header-actions">
                        <button type="button" id="mcNewAiChat" class="mc-ai-header-btn" title="Start new conversation">+ New</button>
                        <button type="button" class="mc-ai-header-btn" onclick="window.__mcAiClearChat()" title="Clear conversation">Clear</button>
                        <button id="mcMinimizeAi" class="mc-dock-btn" type="button" aria-label="Minimize" title="Minimize Chat" style="width:32px;height:32px;font-size:1rem;display:flex;align-items:center;justify-content:center;">—</button>
                        <button id="mcCloseAi" class="mc-dock-btn" type="button" aria-label="Close" title="Close Chat" style="width:32px;height:32px;font-size:1.05rem;display:flex;align-items:center;justify-content:center;">✕</button>
                    </div>
                </div>

                <!-- Quick Doubt / Suggested Starter Questions Strip -->
                <div id="mcAiPills" class="mc-ai-pills-bar">
                    <button type="button" class="mc-ai-chip" data-faq="Help me find colleges based on my rank.">🎯 Colleges for my Rank</button>
                    <button type="button" class="mc-ai-chip" data-faq="Explain the NEET counselling process.">🩺 NEET Counselling Process</button>
                    <button type="button" class="mc-ai-chip" data-faq="Compare IITs and NITs.">⚖️ Compare IITs &amp; NITs</button>
                    <button type="button" class="mc-ai-chip" data-faq="Show previous-year college cutoffs.">📊 Previous-Year Cutoffs</button>
                    <button type="button" class="mc-ai-chip" data-faq="Help me choose my Dream College.">🎓 Choose Dream College</button>
                    <button type="button" class="mc-ai-chip" data-faq="Explain the latest counselling announcements.">📢 Latest Announcements</button>
                    <button type="button" class="mc-ai-chip" data-faq="What is freeze float slide?">🔄 Freeze / Float / Slide</button>
                    <button type="button" class="mc-ai-chip" data-faq="How do I get admission into Delhi University and BHU through CUET UG?">🏛️ CUET Portals</button>
                </div>

                <!-- Scrollable Messages Stream -->
                <div id="mcAiMessages">
                    <div class="mc-ai-msg-bot">
                        <div class="mc-ai-msg-badge">✨ AI Admission Counsellor</div>
                        <div class="mc-ai-msg-body">
                            Welcome! I am your <strong>AI Admission Counsellor</strong>, powered by Google Gemini AI and grounded in verified official cutoffs, live announcements, and MyCollegio's college registries.<br><br>
                            Ask me in English or Hindi about:
                            <ul style="margin:8px 0 0 18px;padding:0;">
                                <li>📊 <strong>College Predictor &amp; Cutoffs:</strong> JoSAA, CSAB, NEET UG (MCC 15% AIQ vs 85% State), CUET UG, and UPTAC trends.</li>
                                <li>📢 <strong>Official Deadlines &amp; Notices:</strong> Verified admission announcements and government scholarships.</li>
                                <li>🎓 <strong>Personalized Decisions:</strong> Dream College advice, Safe/Target/Reach options, fees, and comparisons.</li>
                            </ul>
                        </div>
                    </div>
                </div>

                <!-- Fixed Footer Input Dock -->
                <form id="mcAiForm" class="mc-ai-footer">
                    <div class="mc-ai-input-wrap">
                        <textarea id="mcAiInput" aria-label="Ask MyCollegio AI a question" class="mc-ai-input-field" rows="1" required placeholder="Ask about cutoffs, counselling, Dream College (English/Hindi)... (Enter to send)" autocomplete="off"></textarea>
                        <button type="button" id="mcAiVoiceBtn" class="mc-ai-header-btn" title="Voice Input" aria-label="Voice Input" style="display:none;padding:6px 10px;">🎙️</button>
                        <button type="submit" id="mcAiSendBtn" class="mc-ai-send-btn">
                            <span>Ask AI</span>
                            <span>→</span>
                        </button>
                    </div>
                    <div class="mc-ai-trust-label">
                        <span>🔒 Grounded in Database Registries</span>
                        <span>•</span>
                        <span>Synced across pages</span>
                    </div>
                </form>
            </div>
        `;
        document.body.appendChild(aiModal);

        // Persistent Minimized Sticky Pill
        const aiMiniBar = document.createElement('button');
        aiMiniBar.type = 'button';
        aiMiniBar.id = 'mcAiMiniBar';
        aiMiniBar.className = 'mc-ai-mini-bar';
        aiMiniBar.innerHTML = `<span class="mc-ai-pulse-dot"></span><span>AI Assistant (Minimized)</span><span>▲</span>`;
        document.body.appendChild(aiMiniBar);

        // Assistive Menu Controls & Affordance Badge
        const ball = document.getElementById('mcAssistiveBall');
        const menu = document.getElementById('mcAssistiveMenu');
        const closeMenuBtn = document.getElementById('mcAssistiveCloseBtn');
        const badge = document.getElementById('mcAssistBadge');

        // Permanent Floating Assist Affordance Badge
        if (badge) {
            badge.addEventListener('click', (e) => {
                e.stopPropagation();
                toggleDockMenu(e);
            });
        }

        // Ripple & Bounce Feedback
        const triggerBallFeedback = () => {
            if (!ball) return;
            // Bounce
            ball.classList.remove('bouncing');
            void ball.offsetWidth; // Force DOM reflow
            ball.classList.add('bouncing');
            setTimeout(() => ball.classList.remove('bouncing'), 450);

            // Ripple
            const ripple = document.createElement('span');
            ripple.className = 'mc-ball-ripple';
            ball.appendChild(ripple);
            setTimeout(() => {
                if (ripple.parentNode) ripple.parentNode.removeChild(ripple);
            }, 600);
        };

        const openDockMenu = () => {
            if (!menu || !ball) return;
            menu.classList.add('open');
            ball.classList.add('open');
            ball.setAttribute('aria-expanded', 'true');
            if (badge) badge.classList.add('menu-open');
        };

        const closeDockMenu = () => {
            if (!menu || !ball) return;
            menu.classList.remove('open');
            ball.classList.remove('open');
            ball.setAttribute('aria-expanded', 'false');
            if (badge) badge.classList.remove('menu-open');
        };

        const toggleDockMenu = (e) => {
            if (e) {
                e.stopPropagation();
                e.preventDefault();
            }
            triggerBallFeedback();
            if (menu.classList.contains('open')) {
                closeDockMenu();
            } else {
                openDockMenu();
            }
        };

        if (ball) ball.addEventListener('click', toggleDockMenu);
        if (closeMenuBtn) closeMenuBtn.addEventListener('click', (e) => {
            e.stopPropagation();
            closeDockMenu();
        });

        // Close menu when clicking outside
        document.addEventListener('click', (e) => {
            if (menu && menu.classList.contains('open')) {
                if (!menu.contains(e.target) && !ball.contains(e.target)) {
                    closeDockMenu();
                }
            }
        });

        // Close menu on link navigation inside menu
        menu.addEventListener('click', (e) => {
            const anchor = e.target.closest('a');
            if (anchor) closeDockMenu();
        });

        // Search & Persistent Multi-Page AI Controls
        const AI_STATE_KEY = 'mc_ai_widget_state';
        const AI_CONV_KEY = 'mc_ai_conversation_id';
        const AI_HISTORY_KEY = 'mc_ai_guest_history';
        let isAiSending = false;

        const saveGuestHistory = (role, content, meta = {}) => {
            try {
                const list = JSON.parse(localStorage.getItem(AI_HISTORY_KEY) || '[]');
                list.push({ role, content, ...meta, ts: Date.now() });
                localStorage.setItem(AI_HISTORY_KEY, JSON.stringify(list.slice(-30)));
            } catch (_) { }
        };

        const appendBotMessage = (msgBox, { answer, topic, detectedDomain, modelUsed, interactionId, disclaimer }) => {
            const domainTag = detectedDomain === 'hackathon' ? '🏆 Hackathons & Contests' : '🎓 AI Admission Counsellor';
            const modelBadge = (modelUsed && modelUsed.startsWith('gemini')) ? ' • ✨ Gemini AI' : ' • 🛡️ Grounded Registries';
            msgBox.innerHTML += `
                <div class="mc-ai-msg-bot">
                    <div class="mc-ai-msg-badge">${domainTag}${topic ? ` • ${topic}` : ''}${modelBadge}</div>
                    <div class="mc-ai-msg-body">${formatAiResponse(answer || '')}</div>
                    <div class="mc-ai-msg-footer">
                        <span style="flex:1;">✓ Verified Authority Grounding • ${disclaimer || 'Not an admission guarantee'}</span>
                        <div style="display:flex;gap:6px;align-items:center;">
                            ${interactionId ? `
                                <button type="button" onclick="window.__mcAiFeedback(${interactionId},'helpful')" style="padding:2px 8px;border-radius:6px;cursor:pointer;border:1px solid rgba(244,194,122,0.3);background:rgba(255,255,255,0.06);color:#F4C27A;font-size:0.75rem;">👍 Useful</button>
                                <button type="button" onclick="window.__mcAiFeedback(${interactionId},'reported')" style="padding:2px 8px;border-radius:6px;cursor:pointer;border:1px solid rgba(244,194,122,0.3);background:rgba(255,255,255,0.06);color:#F4C27A;font-size:0.75rem;">🚩 Flag</button>
                            ` : ''}
                        </div>
                    </div>
                </div>
            `;
        };

        const restoreAiHistory = async () => {
            const msgBox = document.getElementById('mcAiMessages');
            if (!msgBox) return;
            const convId = localStorage.getItem(AI_CONV_KEY);
            let loaded = false;

            if (convId) {
                try {
                    const res = await window.MyCollegioAuth.authFetch(`/api/ai/conversations/${encodeURIComponent(convId)}`);
                    if (res.ok) {
                        const data = await res.json();
                        if (Array.isArray(data.messages) && data.messages.length > 0) {
                            msgBox.innerHTML = '';
                            data.messages.forEach(m => {
                                if (m.role === 'user') {
                                    msgBox.innerHTML += `<div class="mc-ai-msg-user">${String(m.content).replace(/</g, '&lt;').replace(/\n/g, '<br>')}</div>`;
                                } else {
                                    appendBotMessage(msgBox, { answer: m.content, modelUsed: m.model_used });
                                }
                            });
                            msgBox.scrollTop = msgBox.scrollHeight;
                            loaded = true;
                        }
                    }
                } catch (_) { }
            }

            if (!loaded) {
                try {
                    const saved = JSON.parse(localStorage.getItem(AI_HISTORY_KEY) || '[]');
                    if (saved.length > 0) {
                        msgBox.innerHTML = '';
                        saved.forEach(m => {
                            if (m.role === 'user') {
                                msgBox.innerHTML += `<div class="mc-ai-msg-user">${String(m.content).replace(/</g, '&lt;').replace(/\n/g, '<br>')}</div>`;
                            } else {
                                appendBotMessage(msgBox, m);
                            }
                        });
                        msgBox.scrollTop = msgBox.scrollHeight;
                    }
                } catch (_) { }
            }
        };

        const setAiWidgetState = (nextState) => {
            localStorage.setItem(AI_STATE_KEY, nextState);
            if (nextState === 'open') {
                aiModal.classList.add('open');
                aiMiniBar.classList.remove('visible');
                const inp = document.getElementById('mcAiInput');
                if (inp) inp.focus();
            } else if (nextState === 'minimized') {
                aiModal.classList.remove('open');
                aiMiniBar.classList.add('visible');
            } else {
                aiModal.classList.remove('open');
                aiMiniBar.classList.remove('visible');
            }
        };

        const openSearch = () => {
            closeDockMenu();
            searchModal.classList.add('open');
            document.getElementById('mcSearchInput').focus();
        };
        const closeSearch = () => searchModal.classList.remove('open');
        const openAi = () => {
            closeDockMenu();
            window.location.href = '/mycollegio-ai';
        };
        const minimizeAi = () => setAiWidgetState('minimized');
        const closeAi = () => setAiWidgetState('closed');

        document.getElementById('mcSearchBtn').addEventListener('click', openSearch);
        document.getElementById('mcCloseSearch').addEventListener('click', closeSearch);
        document.getElementById('mcAiBtn').addEventListener('click', openAi);
        document.getElementById('mcMinimizeAi').addEventListener('click', minimizeAi);
        document.getElementById('mcCloseAi').addEventListener('click', closeAi);
        aiMiniBar.addEventListener('click', openAi);

        document.getElementById('mcNewAiChat').addEventListener('click', () => {
            localStorage.removeItem(AI_CONV_KEY);
            localStorage.removeItem(AI_HISTORY_KEY);
            window.__mcAiClearChat();
        });

        // Optional browser Voice Input (Web Speech API, graceful hide when unsupported)
        const voiceBtn = document.getElementById('mcAiVoiceBtn');
        const SpeechRec = window.SpeechRecognition || window.webkitSpeechRecognition;
        if (voiceBtn && SpeechRec) {
            voiceBtn.style.display = 'inline-flex';
            const rec = new SpeechRec();
            rec.lang = 'en-IN';
            rec.interimResults = false;
            voiceBtn.addEventListener('click', () => {
                try {
                    voiceBtn.textContent = '⏺️';
                    rec.start();
                } catch (_) {
                    voiceBtn.textContent = '🎙️';
                }
            });
            rec.onresult = (ev) => {
                const transcript = ev.results?.[0]?.[0]?.transcript || '';
                const inp = document.getElementById('mcAiInput');
                if (inp && transcript) {
                    inp.value = (inp.value ? inp.value + ' ' : '') + transcript;
                    inp.focus();
                }
                voiceBtn.textContent = '🎙️';
            };
            rec.onerror = () => { voiceBtn.textContent = '🎙️'; };
            rec.onend = () => { voiceBtn.textContent = '🎙️'; };
        }

        // Enter submits; Shift+Enter adds newline in textarea
        document.getElementById('mcAiInput').addEventListener('keydown', (e) => {
            if (e.key === 'Enter' && !e.shiftKey) {
                e.preventDefault();
                document.getElementById('mcAiForm').dispatchEvent(new Event('submit', { cancelable: true }));
            }
        });

        // Restore persisted chat messages & open/minimized state across navigation
        restoreAiHistory().then(() => {
            const persisted = localStorage.getItem(AI_STATE_KEY);
            if (persisted === 'open' || persisted === 'minimized') {
                setAiWidgetState(persisted);
            }
        });

        // Utility: Scroll to Top
        const scrollTopBtn = document.getElementById('mcScrollTopBtn');
        if (scrollTopBtn) {
            scrollTopBtn.addEventListener('click', () => {
                window.scrollTo({ top: 0, behavior: 'smooth' });
                closeDockMenu();
            });
        }

        // Global Export for Programmatic Control & Keyboard Shortcuts
        window.MyCollegioDock = {
            open: openDockMenu,
            close: closeDockMenu,
            toggle: toggleDockMenu,
            openSearch,
            closeSearch,
            openAi,
            closeAi
        };

        // Backdrop click to close modals cleanly
        searchModal.addEventListener('click', (e) => {
            if (e.target === searchModal) closeSearch();
        });
        aiModal.addEventListener('click', (e) => {
            if (e.target === aiModal) closeAi();
        });

        // Redirect & stack handler: when any link inside search results or AI messages is clicked,
        // close the modal immediately so the target page renders unobstructed on the normal viewport stack
        searchModal.addEventListener('click', (e) => {
            const anchor = e.target.closest('a');
            if (anchor) closeSearch();
        });
        aiModal.addEventListener('click', (e) => {
            const anchor = e.target.closest('a');
            if (anchor && !anchor.hasAttribute('target')) closeAi();
        });

        // Quick FAQ pill clicks
        document.getElementById('mcAiPills').addEventListener('click', (e) => {
            const pill = e.target.closest('button[data-faq]');
            if (!pill) return;
            const faqQuestion = pill.getAttribute('data-faq');
            const input = document.getElementById('mcAiInput');
            input.value = faqQuestion;
            document.getElementById('mcAiForm').dispatchEvent(new Event('submit', { cancelable: true }));
        });

        // Escape & Ctrl + K keyboard shortcut
        document.addEventListener('keydown', (e) => {
            if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
                e.preventDefault();
                openSearch();
            } else if (e.key === 'Escape') {
                closeDockMenu();
                closeSearch();
                closeAi();
            }
        });

        // Instant Debounced Global Search
        let searchTimer = null;
        document.getElementById('mcSearchInput').addEventListener('input', (e) => {
            clearTimeout(searchTimer);
            const q = e.target.value.trim();
            if (!q) {
                document.getElementById('mcSearchResults').innerHTML = 'Type to search across Counselling & Hackathons.';
                return;
            }
            searchTimer = setTimeout(async () => {
                const res = await fetch(`/api/search?q=${encodeURIComponent(q)}`);
                const data = await res.json();
                const r = data.results || {};
                const sections = [];
                if (r.colleges?.length) {
                    sections.push(`<div><strong>Colleges (${r.colleges.length})</strong><ul style="margin:4px 0 0 16px;">${r.colleges.map((c) => `<li><a href="/predictor.html" style="color:#B45309;font-weight:600;text-decoration:none;">${c.name} (${c.state})</a></li>`).join('')}</ul></div>`);
                }
                if (r.seniors?.length) {
                    sections.push(`<div><strong>Seniors (${r.seniors.length})</strong><ul style="margin:4px 0 0 16px;">${r.seniors.map((s) => `<li><a href="/senior-connect.html" style="color:#B45309;font-weight:600;text-decoration:none;">${s.name} — ${s.college_name}</a></li>`).join('')}</ul></div>`);
                }
                if (r.hackathons?.length) {
                    sections.push(`<div><strong>Hackathons (${r.hackathons.length})</strong><ul style="margin:4px 0 0 16px;">${r.hackathons.map((h) => `<li><a href="/hackathons.html" style="color:#B45309;font-weight:600;text-decoration:none;">${h.title} (${h.domain})</a></li>`).join('')}</ul></div>`);
                }
                document.getElementById('mcSearchResults').innerHTML = sections.length ? sections.join('<hr style="margin:8px 0;opacity:0.2;">') : 'No matching results found.';
            }, 250);
        });

        // AI Assistant Form Submission, Duplicate Lock & Multi-Page DB Persistence
        document.getElementById('mcAiForm').addEventListener('submit', async (e) => {
            e.preventDefault();
            if (isAiSending) return;
            const input = document.getElementById('mcAiInput');
            const sendBtn = document.getElementById('mcAiSendBtn');
            const msgBox = document.getElementById('mcAiMessages');
            const prompt = input.value.trim();
            if (!prompt) return;

            isAiSending = true;
            if (sendBtn) {
                sendBtn.disabled = true;
                sendBtn.style.opacity = '0.6';
            }
            input.value = '';

            // 1. Render User Message Bubble
            msgBox.innerHTML += `
                <div class="mc-ai-msg-user">${prompt.replace(/</g, '&lt;').replace(/\n/g, '<br>')}</div>
            `;
            saveGuestHistory('user', prompt);
            msgBox.scrollTo({ top: msgBox.scrollHeight, behavior: 'smooth' });

            // 2. Render Live Typing / Thinking Indicator
            const typingId = 'typing_' + Date.now();
            msgBox.innerHTML += `
                <div id="${typingId}" class="mc-ai-typing-indicator">
                    <span class="mc-ai-dot"></span>
                    <span class="mc-ai-dot"></span>
                    <span class="mc-ai-dot"></span>
                    <span style="font-size: 0.78rem; color: #F4C27A; margin-left: 6px;">Analyzing cutoffs, schedules &amp; official registries...</span>
                </div>
            `;
            msgBox.scrollTo({ top: msgBox.scrollHeight, behavior: 'smooth' });

            try {
                const convId = localStorage.getItem(AI_CONV_KEY) || null;
                let predictorInputs = null;
                try {
                    const rawPred = sessionStorage.getItem('mc_last_predictor_inputs');
                    if (rawPred) predictorInputs = JSON.parse(rawPred);
                } catch (_) { }

                const res = await window.MyCollegioAuth.authFetch('/api/chat', {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({ prompt, conversationId: convId, createConversation: true, predictorInputs })
                });
                const data = await res.json();

                const typingEl = document.getElementById(typingId);
                if (typingEl) typingEl.remove();

                if (!res.ok || !data.success) {
                    throw new Error(data.error || `AI assistant temporarily unavailable (${res.status})`);
                }

                if (data.conversationId) {
                    localStorage.setItem(AI_CONV_KEY, data.conversationId);
                }

                appendBotMessage(msgBox, data);
                saveGuestHistory('assistant', data.answer, {
                    topic: data.topic,
                    detectedDomain: data.detectedDomain,
                    modelUsed: data.modelUsed,
                    interactionId: data.interactionId,
                    disclaimer: data.disclaimer
                });
                msgBox.scrollTo({ top: msgBox.scrollHeight, behavior: 'smooth' });
            } catch (err) {
                const typingEl = document.getElementById(typingId);
                if (typingEl) typingEl.remove();

                msgBox.innerHTML += `
                    <div class="mc-ai-msg-bot" style="border-color:#EF4444;">
                        <div style="color:#EF4444;font-weight:700;margin-bottom:4px;">⚠️ Assistant Unavailable</div>
                        <div style="font-size:0.85rem;color:#FCA5A5;">${String(err.message || 'Unable to retrieve answer right now.').replace(/</g, '&lt;')}</div>
                    </div>
                `;
                msgBox.scrollTo({ top: msgBox.scrollHeight, behavior: 'smooth' });
            } finally {
                isAiSending = false;
                if (sendBtn) {
                    sendBtn.disabled = false;
                    sendBtn.style.opacity = '1';
                }
            }
        });

        window.__mcAiClearChat = () => {
            localStorage.removeItem(AI_HISTORY_KEY);
            const msgBox = document.getElementById('mcAiMessages');
            if (msgBox) {
                msgBox.innerHTML = `
                    <div class="mc-ai-msg-bot">
                        <div class="mc-ai-msg-badge">✨ MyCollegio Assistant</div>
                        <div class="mc-ai-msg-body">
                            Conversation cleared. How can I assist you with your college admissions, cutoffs, or hackathons today?
                        </div>
                    </div>
                `;
                msgBox.scrollTo({ top: 0, behavior: 'smooth' });
            }
        };

        window.__mcAiFeedback = async (interactionId, rating) => {
            await fetch('/api/ai/feedback', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ interactionId, rating })
            });
            alert(rating === 'reported' ? 'Reported for review. Thank you!' : 'Thanks for your feedback!');
        };
    }

    // -------------------------------------------------------------------
    // 6. Advanced Motion & Animation Engine
    // -------------------------------------------------------------------
    function initAdvancedMotion() {
        // 6.1 Scroll Reveal Observer
        if ('IntersectionObserver' in window) {
            const revealTargets = document.querySelectorAll(
                '.step-card, .stat-card, .feature-card, .senior-card-full, .competition-card, ' +
                '.choice-flow-card, .review-video-card, .mc-slide-cream, .mc-slide-yellow, ' +
                '.mc-slide-dark, .admin-card-wrap, .kpi-box, .faq-item, .reveal-on-scroll'
            );

            const revealObserver = new IntersectionObserver((entries, obs) => {
                entries.forEach((entry, idx) => {
                    if (entry.isIntersecting) {
                        entry.target.classList.add('is-visible');
                        // Trigger any stat counter inside the card
                        const counters = entry.target.querySelectorAll('[data-counter], .stat-num, .trust-num, .kpi-val');
                        counters.forEach(c => animateCounter(c));
                        obs.unobserve(entry.target);
                    }
                });
            }, {
                threshold: 0.12,
                rootMargin: '0px 0px -40px 0px'
            });

            revealTargets.forEach((el, index) => {
                if (!el.classList.contains('reveal-on-scroll')) {
                    el.classList.add('reveal-on-scroll');
                    // Add gentle stagger delay within row
                    const stagger = (index % 4) * 0.1;
                    if (stagger > 0) {
                        el.style.transitionDelay = `${stagger}s`;
                    }
                }
                revealObserver.observe(el);
            });
        }

        // 6.2 Animated Number Counter
        function animateCounter(el) {
            if (el.dataset.animated === 'true') return;
            const originalText = el.innerText.trim();
            const match = originalText.match(/^([^\d]*)(\d[\d,]*)(.*)$/);
            if (!match) return;

            const prefix = match[1] || '';
            const rawNum = parseInt(match[2].replace(/,/g, ''), 10);
            const suffix = match[3] || '';
            if (isNaN(rawNum) || rawNum === 0) return;

            el.dataset.animated = 'true';
            const duration = 1400; // ms
            const startTime = performance.now();

            function updateCounter(currentTime) {
                const elapsed = currentTime - startTime;
                const progress = Math.min(elapsed / duration, 1);
                // easeOutQuad
                const easeProgress = 1 - (1 - progress) * (1 - progress);
                const currentVal = Math.floor(easeProgress * rawNum);
                el.innerText = prefix + currentVal.toLocaleString('en-IN') + suffix;

                if (progress < 1) {
                    requestAnimationFrame(updateCounter);
                } else {
                    el.innerText = originalText;
                }
            }
            requestAnimationFrame(updateCounter);
        }

        // 6.3 Interactive Button Wave Ripple
        document.addEventListener('click', (e) => {
            const btn = e.target.closest('.btn, .btn-primary, .btn-secondary, .btn-submit, .tab-btn, .btn-fill-cred, .mc-slide-cta-navy');
            if (!btn) return;

            const rect = btn.getBoundingClientRect();
            const ripple = document.createElement('span');
            ripple.className = 'btn-ripple-wave';
            const size = Math.max(rect.width, rect.height) * 2;
            ripple.style.width = ripple.style.height = `${size}px`;
            ripple.style.left = `${e.clientX - rect.left - size / 2}px`;
            ripple.style.top = `${e.clientY - rect.top - size / 2}px`;

            btn.style.position = 'relative';
            btn.style.overflow = 'hidden';
            btn.appendChild(ripple);

            setTimeout(() => {
                ripple.remove();
            }, 650);
        });

        // 6.4 Smooth FAQ Accordion Toggle
        const faqItems = document.querySelectorAll('.faq-item');
        faqItems.forEach(item => {
            const question = item.querySelector('.faq-question') || item;
            question.addEventListener('click', () => {
                const wasActive = item.classList.contains('active');
                faqItems.forEach(other => other.classList.remove('active'));
                if (!wasActive) {
                    item.classList.add('active');
                }
            });
        });
    }

    // -------------------------------------------------------------------
    // 7. Custom Saffron Dual-Ring Cursor & Global Saffron Bubble Pop FX
    // -------------------------------------------------------------------
    function initCustomCursorAndBubbleBurst() {
        if (typeof window === 'undefined' || typeof document === 'undefined') return;
        const isTouchDevice = window.matchMedia && window.matchMedia('(pointer: coarse)').matches;
        if (isTouchDevice) return;

        // 7.1 Inject Dynamic Styles for Dual-Ring Cursor & Saffron Bubble Pop
        if (!document.getElementById('mc-cursor-bubble-styles')) {
            const style = document.createElement('style');
            style.id = 'mc-cursor-bubble-styles';
            style.textContent = `
                /* Dual-Ring Saffron Cursor Elements */
                .mc-cursor-dot {
                    position: fixed;
                    top: 0;
                    left: 0;
                    width: 8px;
                    height: 8px;
                    background: linear-gradient(135deg, #F7B519 0%, #F28C0F 100%);
                    border: 1.5px solid #FFFFFF;
                    border-radius: 50%;
                    pointer-events: none !important;
                    z-index: 99999999;
                    transform: translate(-50%, -50%);
                    box-shadow: 0 0 10px rgba(242, 140, 15, 0.85), 0 0 20px rgba(247, 181, 25, 0.6);
                    transition: width 0.18s ease, height 0.18s ease, transform 0.1s ease, opacity 0.25s ease;
                    will-change: transform, left, top;
                    opacity: 0;
                }
                .mc-cursor-aura {
                    position: fixed;
                    top: 0;
                    left: 0;
                    width: 36px;
                    height: 36px;
                    border: 2px solid rgba(247, 181, 25, 0.75);
                    background: rgba(254, 243, 199, 0.12);
                    border-radius: 50%;
                    pointer-events: none !important;
                    z-index: 99999998;
                    transform: translate(-50%, -50%);
                    box-shadow: 0 0 16px rgba(247, 181, 25, 0.35), inset 0 0 8px rgba(247, 181, 25, 0.15);
                    transition: width 0.24s cubic-bezier(0.16, 1, 0.3, 1), height 0.24s cubic-bezier(0.16, 1, 0.3, 1), border-color 0.2s ease, background 0.2s ease, transform 0.14s ease, opacity 0.25s ease;
                    will-change: transform, left, top;
                    opacity: 0;
                }
                .mc-cursor-aura.hovering {
                    width: 54px;
                    height: 54px;
                    border-color: #F28C0F;
                    background: rgba(247, 181, 25, 0.22);
                    box-shadow: 0 0 24px rgba(242, 140, 15, 0.55), inset 0 0 12px rgba(247, 181, 25, 0.25);
                }
                .mc-cursor-dot.hovering {
                    width: 6px;
                    height: 6px;
                    background: #D97706;
                }
                .mc-cursor-aura.active-click {
                    width: 28px;
                    height: 28px;
                    background: rgba(242, 140, 15, 0.4);
                    border-color: #F7B519;
                    box-shadow: 0 0 20px rgba(242, 140, 15, 0.7);
                }
                .mc-cursor-dot.active-click {
                    transform: translate(-50%, -50%) scale(1.4);
                }
                @media (hover: none) and (pointer: coarse) {
                    .mc-cursor-dot, .mc-cursor-aura {
                        display: none !important;
                    }
                }

                /* Saffron Bubble Pop Hierarchy */
                .mc-bubble-pop-wrapper {
                    position: fixed;
                    pointer-events: none !important;
                    z-index: 99999995;
                    transform: translate(-50%, -50%);
                }
                .mc-saffron-main-bubble {
                    position: absolute;
                    top: 0;
                    left: 0;
                    border-radius: 50%;
                    background: radial-gradient(circle at 35% 35%, rgba(255, 255, 255, 0.96) 0%, rgba(254, 240, 138, 0.72) 28%, rgba(247, 181, 25, 0.52) 62%, rgba(242, 140, 15, 0.85) 100%);
                    box-shadow: inset 0 0 10px rgba(255, 255, 255, 0.85), inset -2px -2px 6px rgba(217, 119, 6, 0.45), 0 0 22px rgba(247, 181, 25, 0.6);
                    border: 1.5px solid rgba(255, 255, 255, 0.85);
                    transform: translate(-50%, -50%) scale(0.2);
                    animation: mcBubbleExpandPop 0.38s cubic-bezier(0.12, 0.82, 0.34, 1) forwards;
                }
                @keyframes mcBubbleExpandPop {
                    0% {
                        transform: translate(-50%, -50%) scale(0.2);
                        opacity: 0.95;
                    }
                    60% {
                        transform: translate(-50%, -50%) scale(1.15);
                        opacity: 0.9;
                    }
                    84% {
                        transform: translate(-50%, -50%) scale(1.32);
                        opacity: 0.75;
                    }
                    100% {
                        transform: translate(-50%, -50%) scale(1.52);
                        opacity: 0;
                    }
                }
                .mc-bubble-shockwave {
                    position: absolute;
                    top: 0;
                    left: 0;
                    border-radius: 50%;
                    border: 2px solid #F7B519;
                    transform: translate(-50%, -50%) scale(0.3);
                    opacity: 0.95;
                    animation: mcShockwavePulse 0.46s cubic-bezier(0.16, 1, 0.3, 1) forwards;
                }
                @keyframes mcShockwavePulse {
                    0% {
                        transform: translate(-50%, -50%) scale(0.3);
                        opacity: 0.95;
                    }
                    100% {
                        transform: translate(-50%, -50%) scale(2.4);
                        opacity: 0;
                    }
                }
                .mc-saffron-droplet {
                    position: absolute;
                    top: 0;
                    left: 0;
                    border-radius: 50%;
                    background: radial-gradient(circle at 35% 35%, #FFFDF0 0%, #FDE68A 30%, #F7B519 70%, #D97706 100%);
                    box-shadow: 0 0 10px rgba(242, 140, 15, 0.75);
                    pointer-events: none !important;
                    animation: mcDropletFlight 0.58s cubic-bezier(0.16, 1, 0.3, 1) forwards;
                }
                @keyframes mcDropletFlight {
                    0% {
                        transform: translate(-50%, -50%) scale(1);
                        opacity: 1;
                    }
                    65% {
                        opacity: 0.9;
                    }
                    100% {
                        transform: translate(calc(-50% + var(--dx)), calc(-50% + var(--dy))) scale(0.15);
                        opacity: 0;
                    }
                }
                .mc-saffron-spark {
                    position: absolute;
                    top: 0;
                    left: 0;
                    color: #F7B519;
                    font-size: 11px;
                    user-select: none;
                    line-height: 1;
                    pointer-events: none !important;
                    animation: mcSparkleTwinkle 0.52s ease-out forwards;
                }
                @keyframes mcSparkleTwinkle {
                    0% {
                        transform: translate(-50%, -50%) scale(0.2) rotate(0deg);
                        opacity: 1;
                    }
                    50% {
                        transform: translate(calc(-50% + var(--dx)), calc(-50% + var(--dy))) scale(1.2) rotate(90deg);
                        opacity: 0.95;
                    }
                    100% {
                        transform: translate(calc(-50% + var(--dx)), calc(-50% + var(--dy))) scale(0) rotate(180deg);
                        opacity: 0;
                    }
                }
            `;
            document.head.appendChild(style);
        }

        // 7.2 Create Cursor DOM Elements attached to Document Root (immune to body scroll & perspective)
        const rootContainer = document.documentElement || document.body;
        let dot = document.querySelector('.mc-cursor-dot');
        let aura = document.querySelector('.mc-cursor-aura');

        if (!dot) {
            dot = document.createElement('div');
            dot.className = 'mc-cursor-dot';
            rootContainer.appendChild(dot);
        }
        if (!aura) {
            aura = document.createElement('div');
            aura.className = 'mc-cursor-aura';
            rootContainer.appendChild(aura);
        }

        // 7.3 Cursor Coordinates & Smooth Inertia Loop
        let mouseX = -100;
        let mouseY = -100;
        let auraX = -100;
        let auraY = -100;
        let isVisible = false;

        function updateCursorPositions() {
            if (isVisible) {
                // Smooth Lerp for Aura
                auraX += (mouseX - auraX) * 0.22;
                auraY += (mouseY - auraY) * 0.22;

                dot.style.left = `${mouseX}px`;
                dot.style.top = `${mouseY}px`;
                aura.style.left = `${auraX}px`;
                aura.style.top = `${auraY}px`;
            }
            requestAnimationFrame(updateCursorPositions);
        }
        requestAnimationFrame(updateCursorPositions);

        function handlePointerMove(e) {
            mouseX = e.clientX;
            mouseY = e.clientY;
            if (!isVisible) {
                isVisible = true;
                auraX = mouseX;
                auraY = mouseY;
                dot.style.opacity = '1';
                aura.style.opacity = '1';
            }
        }

        window.addEventListener('pointermove', handlePointerMove, { passive: true });
        window.addEventListener('mousemove', handlePointerMove, { passive: true });

        document.addEventListener('mouseleave', () => {
            isVisible = false;
            dot.style.opacity = '0';
            aura.style.opacity = '0';
        });

        document.addEventListener('mouseenter', () => {
            isVisible = true;
            dot.style.opacity = '1';
            aura.style.opacity = '1';
        });

        // 7.4 Interactive Element Hover Detection on Move & Scroll
        const interactiveSelector = 'a, button, input, select, textarea, [role="button"], .role-select-btn, .btn, .nav-btn, .pill-btn, .tab-btn, .action-btn, .clickable, .faq-item, .glass-card, .search-trigger-btn';

        function checkHoverState(e) {
            const target = e.target || (mouseX >= 0 && mouseY >= 0 ? document.elementFromPoint(mouseX, mouseY) : null);
            if (target && target.closest && target.closest(interactiveSelector)) {
                aura.classList.add('hovering');
                dot.classList.add('hovering');
            } else {
                aura.classList.remove('hovering');
                dot.classList.remove('hovering');
            }
        }

        document.addEventListener('mouseover', (e) => {
            if (e.target && e.target.closest && e.target.closest(interactiveSelector)) {
                aura.classList.add('hovering');
                dot.classList.add('hovering');
            }
        }, { passive: true });

        document.addEventListener('mouseout', (e) => {
            if (e.target && e.target.closest && e.target.closest(interactiveSelector)) {
                aura.classList.remove('hovering');
                dot.classList.remove('hovering');
            }
        }, { passive: true });

        // Maintain live position & hover state seamlessly during fast scrolling and wheel gestures
        window.addEventListener('scroll', () => {
            if (mouseX >= 0 && mouseY >= 0) {
                const target = document.elementFromPoint(mouseX, mouseY);
                if (target && target.closest && target.closest(interactiveSelector)) {
                    aura.classList.add('hovering');
                    dot.classList.add('hovering');
                } else {
                    aura.classList.remove('hovering');
                    dot.classList.remove('hovering');
                }
            }
        }, { passive: true });

        window.addEventListener('wheel', (e) => {
            if (e.clientX && e.clientY) {
                mouseX = e.clientX;
                mouseY = e.clientY;
                if (!isVisible) {
                    isVisible = true;
                    auraX = mouseX;
                    auraY = mouseY;
                    dot.style.opacity = '1';
                    aura.style.opacity = '1';
                }
            }
        }, { passive: true });

        document.addEventListener('mousedown', () => {
            aura.classList.add('active-click');
            dot.classList.add('active-click');
        });

        document.addEventListener('mouseup', () => {
            aura.classList.remove('active-click');
            dot.classList.remove('active-click');
        });

        // 7.5 Global Saffron Bubble Burst on Click (Anywhere on Website)
        function triggerSaffronBubblePop(x, y) {
            const wrapper = document.createElement('div');
            wrapper.className = 'mc-bubble-pop-wrapper';
            wrapper.style.left = `${x}px`;
            wrapper.style.top = `${y}px`;

            // Main Saffron Soap Bubble
            const mainBubble = document.createElement('div');
            mainBubble.className = 'mc-saffron-main-bubble';
            const bubbleSize = 36 + Math.floor(Math.random() * 14); // 36px to 50px
            mainBubble.style.width = `${bubbleSize}px`;
            mainBubble.style.height = `${bubbleSize}px`;
            wrapper.appendChild(mainBubble);

            // Expanding Saffron Shockwave
            const shockwave = document.createElement('div');
            shockwave.className = 'mc-bubble-shockwave';
            shockwave.style.width = `${bubbleSize * 0.85}px`;
            shockwave.style.height = `${bubbleSize * 0.85}px`;
            wrapper.appendChild(shockwave);

            // 7 to 9 Radiating Saffron Micro-Droplets
            const dropletCount = 7 + Math.floor(Math.random() * 3);
            for (let i = 0; i < dropletCount; i++) {
                const droplet = document.createElement('div');
                droplet.className = 'mc-saffron-droplet';

                const angle = (i / dropletCount) * Math.PI * 2 + (Math.random() * 0.4 - 0.2);
                const distance = 28 + Math.floor(Math.random() * 38); // 28px - 66px
                const dx = Math.cos(angle) * distance;
                const dy = Math.sin(angle) * distance;
                const size = 4 + Math.floor(Math.random() * 4); // 4px - 8px

                droplet.style.width = `${size}px`;
                droplet.style.height = `${size}px`;
                droplet.style.setProperty('--dx', `${dx}px`);
                droplet.style.setProperty('--dy', `${dy}px`);
                droplet.style.animationDelay = `${Math.floor(Math.random() * 60)}ms`;

                wrapper.appendChild(droplet);
            }

            // 3 Golden Twinkles
            const sparkSymbols = ['✦', '✧', '★'];
            for (let j = 0; j < 3; j++) {
                const spark = document.createElement('div');
                spark.className = 'mc-saffron-spark';
                spark.textContent = sparkSymbols[j % sparkSymbols.length];

                const sparkAngle = Math.random() * Math.PI * 2;
                const sparkDist = 20 + Math.floor(Math.random() * 26);
                spark.style.setProperty('--dx', `${Math.cos(sparkAngle) * sparkDist}px`);
                spark.style.setProperty('--dy', `${Math.sin(sparkAngle) * sparkDist}px`);

                wrapper.appendChild(spark);
            }

            rootContainer.appendChild(wrapper);

            // Clean up DOM after animation finishes
            setTimeout(() => {
                if (wrapper && wrapper.parentNode) {
                    wrapper.parentNode.removeChild(wrapper);
                }
            }, 680);
        }

        // Attach global click listener across entire site
        document.addEventListener('click', (e) => {
            triggerSaffronBubblePop(e.clientX, e.clientY);
        }, true);
    }

    // -------------------------------------------------------------------
    // 8. Bootstrap Platform System on Document Ready
    // -------------------------------------------------------------------
    function initPlatform() {
        const path = window.location.pathname.toLowerCase();
        const isAuthPage = path === '/' || path === '' || path.endsWith('/index.html') || path.endsWith('/index');

        if (!isAuthPage) {
            injectHeaderControls();
            initMobileNavigation();
            injectFloatingUI();
            window.MyCollegioAuth.syncNavAuth();
            highlightAndDecorateNavbar();
        }

        // Apply saved language if any
        const savedLang = window.MyCollegioI18n.get();
        if (savedLang !== 'en') {
            window.MyCollegioI18n.setLanguage(savedLang);
        }

        // Sync buttons with theme
        window.MyCollegioTheme.syncButtons(window.MyCollegioTheme.get());

        // Initialize Advanced Motion, Reveal and Ripple Framework
        initAdvancedMotion();

        // Initialize Dual-Ring Saffron Cursor & Global Bubble Burst FX
        initCustomCursorAndBubbleBurst();
    }

    if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', initPlatform);
    } else {
        initPlatform();
    }

    // Load PRD Panels on Role Dashboards and Admin Console
    const pName = window.location.pathname.toLowerCase();
    if (pName.includes('dashboard') || pName.includes('admin')) {
        const s = document.createElement('script');
        s.src = '/js/prd-panels.js';
        s.defer = true;
        document.body.appendChild(s);
    }
})();
