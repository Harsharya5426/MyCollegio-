const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const testDbPath = path.join(__dirname, 'test_enhancements_e2e.db');
if (fs.existsSync(testDbPath)) fs.unlinkSync(testDbPath);
process.env.SQLITE_PATH = testDbPath;
process.env.NODE_ENV = 'test';

const { createApp, initDB } = require('../server');
const { getDb } = require('../src/db/sqlite');
const { provisionAdminAccount } = require('../src/services/auth_service');

let server;
let baseUrl;
let studentUser;
let studentToken;
let studentCookie = '';
let studentCsrf = '';
let mentorUser;
let mentorToken;
let adminToken;

test.before(async () => {
    await initDB();
    await provisionAdminAccount({
        username: 'enhadmin',
        email: 'enhadmin@mycollegio.in',
        fullName: 'Enhancements Admin',
        password: 'AdminStrongPassword1',
        department: 'Platform Ops',
        superAdmin: true
    });

    const app = createApp();
    await new Promise((resolve) => {
        server = app.listen(0, '127.0.0.1', () => {
            const addr = server.address();
            baseUrl = `http://127.0.0.1:${addr.port}`;
            resolve();
        });
    });
});

test.after(async () => {
    if (server) await new Promise((resolve) => server.close(resolve));
    await new Promise((resolve) => getDb().close(() => resolve()));
    if (fs.existsSync(testDbPath)) fs.unlinkSync(testDbPath);
});

function extractCookieMap(res) {
    const raw = res.headers.getSetCookie ? res.headers.getSetCookie() : [];
    const map = {};
    for (const c of raw) {
        const pair = c.split(';')[0];
        const eqIdx = pair.indexOf('=');
        if (eqIdx > 0) {
            map[pair.slice(0, eqIdx).trim()] = pair.slice(eqIdx + 1).trim();
        }
    }
    return map;
}

test('1. Simplified Student registration auto-generates permanent Enrollment ID and saves Dream College', async () => {
    // Missing Dream College should be rejected
    const missingDream = await fetch(`${baseUrl}/api/auth/register/student`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
            fullName: 'Rohan Sharma',
            email: 'rohan.no.dream@student.in',
            mobileNumber: '+919876543210',
            password: 'StrongPassword1',
            confirmPassword: 'StrongPassword1',
            termsAccepted: true
        })
    });
    assert.equal(missingDream.status, 400);

    // Valid registration WITHOUT manual studentId, collegeName, department, course, yearOfStudy
    const regRes = await fetch(`${baseUrl}/api/auth/register/student`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
            fullName: 'Rohan Sharma',
            email: 'rohan.e2e.unique@student.in',
            mobileNumber: '+919899112233',
            dreamCollege: 'IIT Delhi',
            password: 'StrongPassword1',
            confirmPassword: 'StrongPassword1',
            termsAccepted: true
        })
    });
    assert.equal(regRes.status, 201);
    const regData = await regRes.json();
    assert.equal(regData.success, true);
    assert.ok(regData.pendingRegistrationId);

    const verRes = await fetch(`${baseUrl}/api/auth/verify-email`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ token: regData.verificationToken })
    });
    assert.equal(verRes.status, 200);
    const verData = await verRes.json();
    assert.match(verData.user.student_id, /^MC-STU-\d{4}-/);
    assert.equal(verData.user.target_college, 'IIT Delhi');
    studentUser = verData.user;
});

test('2. Student ID persists across logout/re-login & shows graceful unassigned mentor initially', async () => {
    const login1 = await fetch(`${baseUrl}/api/auth/login`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
            identifier: 'rohan.e2e.unique@student.in',
            password: 'StrongPassword1',
            role: 'student',
            requireEmailVerified: true
        })
    });
    assert.equal(login1.status, 200);
    const l1Data = await login1.json();
    assert.equal(l1Data.user.student_id, studentUser.student_id);
    assert.equal(l1Data.identity.studentId, studentUser.student_id);
    assert.equal(l1Data.identity.studentName, 'Rohan Sharma');
    assert.equal(l1Data.identity.dreamCollege, 'IIT Delhi');
    assert.equal(l1Data.identity.assignedMentor, null);

    // Logout and re-login
    await fetch(`${baseUrl}/api/auth/logout`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${l1Data.token}` }
    });

    const login2 = await fetch(`${baseUrl}/api/auth/login`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
            identifier: 'rohan.e2e.unique@student.in',
            password: 'StrongPassword1',
            role: 'student',
            requireEmailVerified: true
        })
    });
    assert.equal(login2.status, 200);
    const cookies = extractCookieMap(login2);
    studentCsrf = cookies.mc_csrf || '';
    studentCookie = Object.entries(cookies).map(([k, v]) => `${k}=${v}`).join('; ');
    const l2Data = await login2.json();
    studentToken = l2Data.token;
    assert.equal(l2Data.user.student_id, studentUser.student_id);
});

test('3. Mentor registration auto-generates permanent Mentor ID without manual input & enforces approval', async () => {
    const mReg = await fetch(`${baseUrl}/api/auth/register/mentor`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
            fullName: 'Dr. Kavita Nair',
            email: 'kavita.nair@iitd.ac.in',
            mobileNumber: '+919822233344',
            organizationName: 'IIT Delhi',
            department: 'Computer Science & Engineering',
            areaOfExpertise: 'JoSAA & Research Guidance',
            yearsOfExperience: 5,
            qualification: 'Ph.D. Computer Science',
            password: 'MentorStrongPassword1',
            confirmPassword: 'MentorStrongPassword1',
            termsAccepted: true
        })
    });
    assert.equal(mReg.status, 201);
    const mData = await mReg.json();
    assert.equal(mData.success, true);

    const mVer = await fetch(`${baseUrl}/api/auth/verify-email`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ token: mData.verificationToken })
    });
    const mVerData = await mVer.json();
    assert.match(mVerData.user.mentor_id, /^MC-MNT-\d{4}-/);
    mentorUser = mVerData.user;

    // Pending mentor can access website while profile awaits admin approval
    const pendingLogin = await fetch(`${baseUrl}/api/auth/login`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
            identifier: 'kavita.nair@iitd.ac.in',
            password: 'MentorStrongPassword1',
            role: 'senior',
            requireEmailVerified: true
        })
    });
    assert.equal(pendingLogin.status, 200);
    const pLoginData = await pendingLogin.json();
    assert.equal(pLoginData.pendingApproval, true);
    assert.equal(pLoginData.user.approval_status, 'pending');
});

test('4. Admin approves mentor, maps student-mentor, and both dashboards receive authorized mapped identities', async () => {
    // Student must NOT be allowed to assign mentors
    const forbiddenAssign = await fetch(`${baseUrl}/api/admin/students/${studentUser.id}/assign-mentor`, {
        method: 'POST',
        headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${studentToken}`
        },
        body: JSON.stringify({ mentorUserId: mentorUser.id })
    });
    assert.equal(forbiddenAssign.status, 403);

    // Admin 2FA login
    const aLogin = await fetch(`${baseUrl}/api/auth/admin/login`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ identifier: 'enhadmin', password: 'AdminStrongPassword1' })
    });
    assert.equal(aLogin.status, 200);
    const aData = await aLogin.json();
    const aVer = await fetch(`${baseUrl}/api/auth/admin/verify-2fa`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ challengeId: aData.challengeId, otp: aData.dev2faOtp })
    });
    assert.equal(aVer.status, 200);
    adminToken = (await aVer.json()).token;

    // Approve mentor
    const appRes = await fetch(`${baseUrl}/api/admin/mentors/${mentorUser.id}/approve`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${adminToken}` }
    });
    assert.equal(appRes.status, 200);

    // Assign mentor to student
    const assignRes = await fetch(`${baseUrl}/api/admin/students/${studentUser.id}/assign-mentor`, {
        method: 'POST',
        headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${adminToken}`
        },
        body: JSON.stringify({ mentorUserId: mentorUser.id })
    });
    assert.equal(assignRes.status, 200);
    const assignData = await assignRes.json();
    assert.equal(assignData.assignedMentor.mentorId, mentorUser.mentor_id);

    // Register a second unassigned student to verify mentor isolation
    await fetch(`${baseUrl}/api/auth/register/student`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
            fullName: 'Unassigned Student',
            email: 'unassigned.e2e@student.in',
            mobileNumber: '+919899445566',
            dreamCollege: 'NIT Trichy',
            password: 'StrongPassword1',
            confirmPassword: 'StrongPassword1',
            termsAccepted: true
        })
    });

    // Student /me reflects assignedMentor
    const stuMe = await fetch(`${baseUrl}/api/auth/me`, {
        headers: { Authorization: `Bearer ${studentToken}` }
    });
    const stuMeData = await stuMe.json();
    assert.equal(stuMeData.identity.studentId, studentUser.student_id);
    assert.equal(stuMeData.identity.assignedMentor.name, 'Dr. Kavita Nair');
    assert.equal(stuMeData.identity.assignedMentor.mentorId, mentorUser.mentor_id);

    // Mentor logs in & checks /me -> permanent Mentor ID + ONLY assigned student
    const mLogin = await fetch(`${baseUrl}/api/auth/login`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
            identifier: 'kavita.nair@iitd.ac.in',
            password: 'MentorStrongPassword1',
            role: 'senior',
            requireEmailVerified: true
        })
    });
    assert.equal(mLogin.status, 200);
    const mLoginData = await mLogin.json();
    mentorToken = mLoginData.token;
    assert.equal(mLoginData.user.mentor_id, mentorUser.mentor_id);

    const menMe = await fetch(`${baseUrl}/api/auth/me`, {
        headers: { Authorization: `Bearer ${mentorToken}` }
    });
    const menMeData = await menMe.json();
    assert.equal(menMeData.identity.mentorName, 'Dr. Kavita Nair');
    assert.equal(menMeData.identity.mentorId, mentorUser.mentor_id);
    assert.equal(menMeData.identity.assignedStudents.length, 1);
    assert.equal(menMeData.identity.assignedStudents[0].studentName, 'Rohan Sharma');
    assert.equal(menMeData.identity.assignedStudents[0].studentId, studentUser.student_id);
});

test('5. Dream College recommendations & dashboard update work dynamically with real fallback', async () => {
    // Student initial Dream College (IIT Delhi)
    const recRes1 = await fetch(`${baseUrl}/api/recommendations/dream-college`, {
        headers: { Authorization: `Bearer ${studentToken}` }
    });
    assert.equal(recRes1.status, 200);
    const rec1 = await recRes1.json();
    assert.equal(rec1.dreamCollege, 'IIT Delhi');
    assert.ok(Array.isArray(rec1.recommendedVideos));
    assert.ok(Array.isArray(rec1.recommendedReviews));
    assert.ok(Array.isArray(rec1.admissionGuidance) && rec1.admissionGuidance.length > 0);

    // Update Dream College on dashboard
    const updRes = await fetch(`${baseUrl}/api/auth/dream-college`, {
        method: 'PUT',
        headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${studentToken}`,
            Cookie: studentCookie,
            'X-CSRF-Token': studentCsrf
        },
        body: JSON.stringify({ dreamCollege: 'Delhi University' })
    });
    assert.equal(updRes.status, 200);
    const updData = await updRes.json();
    assert.equal(updData.user.target_college, 'Delhi University');
    assert.equal(updData.identity.dreamCollege, 'Delhi University');

    // Sparse/unmatched college triggers honest fallback alternatives
    const sparseRes = await fetch(`${baseUrl}/api/recommendations/dream-college?college=Zyxwvut+Institute+Unknown`);
    assert.equal(sparseRes.status, 200);
    const sparseData = await sparseRes.json();
    assert.equal(sparseData.hasExactMatches, false);
    assert.equal(sparseData.fallbackUsed, true);
    assert.ok(sparseData.recommendedVideos.length > 0 || sparseData.admissionGuidance.length > 0);

    // Videos & reviews prioritization params succeed
    const vidsRes = await fetch(`${baseUrl}/api/senior-videos?dream_college=IIT+Kanpur`);
    assert.equal(vidsRes.status, 200);
    const vidsData = await vidsRes.json();
    assert.equal(vidsData.success, true);

    const revRes = await fetch(`${baseUrl}/api/college-reviews?dream_college=IET+Lucknow`);
    assert.equal(revRes.status, 200);
    const revData = await revRes.json();
    assert.equal(revData.success, true);
    assert.ok(revData.reviews.length > 0);
});

test('6. Counselling services return structured USPs, deliverables & frontend templates comply', async () => {
    const svcRes = await fetch(`${baseUrl}/api/counselling-services`);
    assert.equal(svcRes.status, 200);
    const svcData = await svcRes.json();
    assert.ok(svcData.services.length >= 9);
    for (const s of svcData.services) {
        assert.ok(Array.isArray(s.usps) && s.usps.length > 0, `Missing usps on ${s.service_code}`);
        assert.ok(Array.isArray(s.deliverables) && s.deliverables.length > 0, `Missing deliverables on ${s.service_code}`);
        assert.ok(s.session_info && s.support_duration, `Missing session/support meta on ${s.service_code}`);
    }

    const indexHtml = fs.readFileSync(path.join(__dirname, '..', 'public', 'index.html'), 'utf8');
    assert.ok(indexHtml.includes('What is your Dream College/University?'));
    assert.ok(!indexHtml.includes('id="stuId"'));
    assert.ok(!indexHtml.includes('id="stuCollege"'));
    assert.ok(!indexHtml.includes('id="stuDept"'));
    assert.ok(!indexHtml.includes('id="stuCourse"'));
    assert.ok(!indexHtml.includes('id="stuYear"'));
    assert.ok(!indexHtml.includes('id="menId"'));

    const counsellingHtml = fs.readFileSync(path.join(__dirname, '..', 'public', 'counselling.html'), 'utf8');
    assert.ok(counsellingHtml.includes('service-card-light'));
    assert.ok(counsellingHtml.includes('Why Choose This Package (Key USPs)'));
    assert.ok(counsellingHtml.includes('What Will You Get? (Expected Deliverables)'));
    assert.ok(counsellingHtml.includes('govt-dock-marquee'));

    const requiredGovUrls = [
        'https://www.ugc.gov.in/',
        'https://www.aicte-india.org/',
        'https://nta.ac.in/',
        'https://josaa.nic.in/',
        'https://cuet.nta.nic.in/',
        'https://scholarships.gov.in/',
        'https://www.education.gov.in/',
        'https://mcc.nic.in/',
        'https://facilities.aicte-india.org/',
        'https://www.nbaind.org/'
    ];
    for (const govUrl of requiredGovUrls) {
        assert.ok(counsellingHtml.includes(`href="${govUrl}" target="_blank" rel="noopener noreferrer"`), `Missing govt link ${govUrl}`);
    }

    const dashboardHtml = fs.readFileSync(path.join(__dirname, '..', 'public', 'dashboard.html'), 'utf8');
    assert.ok(dashboardHtml.includes('stuIdentityCode'));
    assert.ok(dashboardHtml.includes('stuAssignedMentorName'));
    assert.ok(dashboardHtml.includes('stuAssignedMentorId'));
    assert.ok(dashboardHtml.includes('dreamCollegeRecommendationsSection'));
    assert.ok(!dashboardHtml.includes('id="viewSenior"'), 'Student dashboard must not embed Mentor Dashboard DOM');
    assert.ok(!dashboardHtml.includes('id="availabilityModal"'), 'Student dashboard must not contain mentor availability controls');
    assert.ok(!dashboardHtml.includes('mentorAssignedStudentsList'), 'Student dashboard must not embed mentor-only student rosters');

    const mentorDashboardHtml = fs.readFileSync(path.join(__dirname, '..', 'public', 'mentor-dashboard.html'), 'utf8');
    assert.ok(mentorDashboardHtml.includes('mentorAssignedStudentsList'));
    assert.ok(mentorDashboardHtml.includes('id="viewSenior"'));
    assert.ok(!mentorDashboardHtml.includes('id="viewStudent"'), 'Mentor dashboard must remain strictly separate from Student Dashboard DOM');

    const prdPanelsJs = fs.readFileSync(path.join(__dirname, '..', 'public', 'js', 'prd-panels.js'), 'utf8');
    assert.ok(!prdPanelsJs.includes('PRD §'), 'Public panel headers must not expose internal PRD section numbers');

    const homeHtml = fs.readFileSync(path.join(__dirname, '..', 'public', 'home.html'), 'utf8');
    assert.ok(!homeHtml.includes('Unstop-inspired'), 'Homepage must use clean product branding copy');
    assert.ok(!homeHtml.includes('>SECTION 1<') && !homeHtml.includes('>SECTION 2<'), 'Homepage hub badges should use descriptive labels');
});

test('7. Strict registration-first enforcement, dashboard backend guards, cross-role isolation & logout', async () => {
    // 1. Unregistered student & mentor login rejected with exact message (no auto-creation)
    const noStu = await fetch(`${baseUrl}/api/auth/login`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ identifier: 'ghost.student@example.in', password: 'StrongPassword1', role: 'student' })
    });
    assert.equal(noStu.status, 404);
    assert.equal((await noStu.json()).error, 'Account not found! Please register first to access your dashboard.');

    const noMen = await fetch(`${baseUrl}/api/auth/login`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ identifier: 'ghost.mentor@example.in', password: 'StrongPassword1', role: 'senior' })
    });
    assert.equal(noMen.status, 404);
    assert.equal((await noMen.json()).error, 'Account not found! Please register first to access your dashboard.');

    const noOtp = await fetch(`${baseUrl}/api/auth/otp/request`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ phone: '+919877665544' })
    });
    assert.equal(noOtp.status, 404);

    // 2. Wrong password returns exact message
    const wrongPwd = await fetch(`${baseUrl}/api/auth/login`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ identifier: 'rohan.e2e.unique@student.in', password: 'WrongPassword99' })
    });
    assert.equal(wrongPwd.status, 401);
    assert.equal((await wrongPwd.json()).error, 'Incorrect password. Please enter your correct credentials.');

    // 3. Direct unverified login rejected even if client omits requireEmailVerified
    const unverifiedBypass = await fetch(`${baseUrl}/api/auth/login`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ identifier: 'unassigned.e2e@student.in', password: 'StrongPassword1', requireEmailVerified: false })
    });
    assert.ok([403, 404].includes(unverifiedBypass.status));

    // 4. Student can sign in using auto-generated Student Enrollment ID (MC-STU-...)
    const idLogin = await fetch(`${baseUrl}/api/auth/login`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ identifier: studentUser.student_id, password: 'StrongPassword1', role: 'student' })
    });
    assert.equal(idLogin.status, 200);
    const idCookies = extractCookieMap(idLogin);
    const stuCookieHdr = Object.entries(idCookies).map(([k, v]) => `${k}=${v}`).join('; ');
    const stuCsrfVal = idCookies.mc_csrf || '';

    // 5. Mentor signs in with cookie
    const menLogin = await fetch(`${baseUrl}/api/auth/login`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ identifier: mentorUser.mentor_id, password: 'MentorStrongPassword1', role: 'senior' })
    });
    assert.equal(menLogin.status, 200);
    const menCookies = extractCookieMap(menLogin);
    const menCookieHdr = Object.entries(menCookies).map(([k, v]) => `${k}=${v}`).join('; ');

    // 6. Unauthenticated users cannot access any dashboard directly (redirected to /index.html)
    for (const p of ['/student-dashboard', '/mentor-dashboard', '/dashboard.html', '/admin.html']) {
        const res = await fetch(`${baseUrl}${p}`, { redirect: 'manual' });
        assert.equal(res.status, 302, `${p} must redirect unauthenticated user`);
        assert.ok((res.headers.get('location') || '').includes('/index.html'));
    }

    // 7. Authenticated Student lands on /student-dashboard (200) and is DENIED (403) on /mentor-dashboard & /admin.html
    const stuDash = await fetch(`${baseUrl}/student-dashboard`, { headers: { Cookie: stuCookieHdr }, redirect: 'manual' });
    assert.equal(stuDash.status, 200);
    const stuOnMen = await fetch(`${baseUrl}/mentor-dashboard`, { headers: { Cookie: stuCookieHdr }, redirect: 'manual' });
    assert.equal(stuOnMen.status, 403);
    const stuOnAdm = await fetch(`${baseUrl}/admin.html`, { headers: { Cookie: stuCookieHdr }, redirect: 'manual' });
    assert.equal(stuOnAdm.status, 403);

    // 8. Authenticated Mentor lands on /mentor-dashboard (200) and is DENIED (403) on /student-dashboard & /admin.html
    const menDash = await fetch(`${baseUrl}/mentor-dashboard`, { headers: { Cookie: menCookieHdr }, redirect: 'manual' });
    assert.equal(menDash.status, 200);
    const menOnStu = await fetch(`${baseUrl}/student-dashboard`, { headers: { Cookie: menCookieHdr }, redirect: 'manual' });
    assert.equal(menOnStu.status, 403);
    const menOnAdm = await fetch(`${baseUrl}/admin.html`, { headers: { Cookie: menCookieHdr }, redirect: 'manual' });
    assert.equal(menOnAdm.status, 403);

    // 9. Logout terminates authenticated cookie session & blocks subsequent dashboard access
    const logoutRes = await fetch(`${baseUrl}/api/auth/logout`, {
        method: 'POST',
        headers: { Cookie: stuCookieHdr, 'X-CSRF-Token': stuCsrfVal }
    });
    assert.equal(logoutRes.status, 200);

    const postLogoutDash = await fetch(`${baseUrl}/student-dashboard`, { headers: { Cookie: stuCookieHdr }, redirect: 'manual' });
    assert.equal(postLogoutDash.status, 302);
    assert.ok((postLogoutDash.headers.get('location') || '').includes('/index.html'));

    // 10. UI templates enforce Login/Registration links & Terms acceptance
    const indexHtml = fs.readFileSync(path.join(__dirname, '..', 'public', 'index.html'), 'utf8');
    assert.ok(indexHtml.includes("Don't have an account?"));
    assert.ok(indexHtml.includes('Register Now'));
    assert.ok(indexHtml.includes('Already have an account?'));
    assert.ok(indexHtml.includes('id="regTermsCheckbox"'));
    assert.ok(indexHtml.includes('verify-registration-otp'));
});
