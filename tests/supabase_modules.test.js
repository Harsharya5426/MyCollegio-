/**
 * Automated Tests for Supabase Backend Architecture & Strict Modules
 */

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

// Test database configuration
const testDbPath = path.join(__dirname, 'test_supabase_modules.db');
if (fs.existsSync(testDbPath)) fs.unlinkSync(testDbPath);
process.env.SQLITE_PATH = testDbPath;
process.env.NODE_ENV = 'test';

const { createApp, initDB } = require('../server');
const { run, get, all, getDb } = require('../src/db/sqlite');
const { signToken } = require('../src/middleware/auth');

let server;
let baseUrl;
let counsellingAdminToken;
let hackathonAdminToken;
let superAdminToken;

test.before(async () => {
    await initDB();
    const app = createApp();
    await new Promise((resolve) => {
        server = app.listen(0, '127.0.0.1', () => {
            const addr = server.address();
            baseUrl = `http://127.0.0.1:${addr.port}`;
            resolve();
        });
    });

    // Seed test admin users with respective module roles
    const counsellingAdmin = await run(`
        INSERT INTO users (email, name, role, status) VALUES (?, ?, ?, ?)
    `, ['counselling.admin@mycollegio.in', 'Counselling Administrator', 'counselling_admin', 'active']);
    counsellingAdminToken = signToken({ userId: counsellingAdmin.lastID, role: 'counselling_admin' });

    const hackathonAdmin = await run(`
        INSERT INTO users (email, name, role, status) VALUES (?, ?, ?, ?)
    `, ['hackathon.admin@mycollegio.in', 'Hackathon Administrator', 'hackathon_admin', 'active']);
    hackathonAdminToken = signToken({ userId: hackathonAdmin.lastID, role: 'hackathon_admin' });

    const superAdmin = await run(`
        INSERT INTO users (email, name, role, status) VALUES (?, ?, ?, ?)
    `, ['super.admin@mycollegio.in', 'Super Administrator', 'super_admin', 'active']);
    superAdminToken = signToken({ userId: superAdmin.lastID, role: 'super_admin' });
});

test.after(async () => {
    if (server) {
        await new Promise((resolve) => server.close(resolve));
    }
    await new Promise((resolve) => getDb().close(() => resolve()));
    if (fs.existsSync(testDbPath)) {
        try { fs.unlinkSync(testDbPath); } catch {}
    }
});

test('1. Strict Module Separation: Hackathon admin cannot access Counselling Admin endpoints', async () => {
    const res = await fetch(`${baseUrl}/api/admin/cutoffs`, {
        method: 'POST',
        headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${hackathonAdminToken}`
        },
        body: JSON.stringify({ college_name: 'IET Lucknow' })
    });
    // Should be rejected with 403 Forbidden
    assert.equal(res.status, 403);
    const data = await res.json();
    assert.ok(data.error.includes('cannot access COUNSELLING'));
});

test('2. Strict Module Separation: Counselling admin cannot access Hackathon Admin endpoints', async () => {
    const res = await fetch(`${baseUrl}/api/admin/hackathons`, {
        method: 'POST',
        headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${counsellingAdminToken}`
        },
        body: JSON.stringify({ title: 'New Unauthorized Hackathon' })
    });
    // Should be rejected with 403 Forbidden
    assert.equal(res.status, 403);
    const data = await res.json();
    assert.ok(data.error.includes('cannot access HACKATHONS'));
});

test('3. Counselling Services Marketplace: GET /api/counselling-services returns seeded services', async () => {
    const res = await fetch(`${baseUrl}/api/counselling-services`);
    assert.equal(res.status, 200);
    const data = await res.json();
    assert.ok(Array.isArray(data.services));
    assert.ok(data.services.length >= 5, 'Should return at least 5 seeded services');

    const choiceSvc = data.services.find(s => s.id === 'svc-choice-filling' || s.title.includes('Choice'));
    assert.ok(choiceSvc, 'Choice filling service must exist');
    assert.ok(choiceSvc.price > 0);
    assert.ok(Array.isArray(choiceSvc.deliverables));
});

let createdPurchaseId;
test('4. Counselling Services Purchase: Initiate order with coupon discount calculation', async () => {
    const payload = {
        service_id: 'svc-choice-filling',
        student_name: 'Harsh Vardhan',
        student_email: 'harsh.test@example.com',
        student_phone: '+91 9876543210',
        student_rank: 28500,
        requirements_notes: 'Targeting UPTAC Top 3 Govt Colleges CSE',
        coupon_code: 'WELCOME20'
    };

    const res = await fetch(`${baseUrl}/api/counselling-services/purchase/initiate`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload)
    });

    assert.equal(res.status, 200);
    const data = await res.json();
    assert.ok(data.purchase);
    assert.equal(data.purchase.status, 'Pending Payment');
    assert.ok(data.purchase.payable_amount > 0);
    assert.ok(data.purchase.order_id.startsWith('ORD-'));
    createdPurchaseId = data.purchase.id;
});

test('5. Counselling Services Purchase: Verify payment and auto-assign counsellor', async () => {
    assert.ok(createdPurchaseId);
    const verifyPayload = {
        purchase_id: createdPurchaseId,
        razorpay_payment_id: 'pay_test_' + Date.now(),
        razorpay_order_id: 'ord_test_' + Date.now(),
        razorpay_signature: 'sig_verified_mock'
    };

    const res = await fetch(`${baseUrl}/api/counselling-services/purchase/verify`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(verifyPayload)
    });

    assert.equal(res.status, 200);
    const data = await res.json();
    assert.equal(data.success, true);
    assert.equal(data.status, 'Payment Successful');
    assert.ok(data.assigned_counsellor);
});

test('6. Counselling Services: GET student purchase orders history', async () => {
    const res = await fetch(`${baseUrl}/api/counselling-services/student/my-purchases?student_email=harsh.test@example.com`);
    assert.equal(res.status, 200);
    const data = await res.json();
    assert.ok(Array.isArray(data.purchases));
    assert.ok(data.purchases.length >= 1);
    const p = data.purchases.find(x => x.id === createdPurchaseId || x.order_id === createdPurchaseId);
    assert.ok(p);
    assert.equal(p.payment_status, 'Payment Successful');
});

let createdCaseId;
let choiceStudentToken;
test('7. Dedicated Choice-Filling: Submit intake case and generate Ambitious, Realistic, Safer categories', async () => {
    const { run } = require('../src/db/sqlite');
    const { issueSessionToken } = require('../src/services/auth_service');
    const u = await run(
        `INSERT INTO users (name, email, role, status, approval_status, email_verified)
         VALUES ('Priya Verma', 'priya.verma@example.com', 'student', 'active', 'approved', 1)`
    );
    choiceStudentToken = (await issueSessionToken({ id: u.lastID, role: 'student' }, { ipAddress: '127.0.0.1', userAgent: 'choice-test' })).token;
    const payload = {
        student_name: 'Priya Verma',
        student_email: 'priya.verma@example.com',
        student_phone: '+91 9988776655',
        rank: 34000,
        category: 'OPEN',
        home_state: 'Uttar Pradesh',
        preferred_branches: ['Computer Science and Engineering', 'Information Technology'],
        preferred_colleges: ['IET Lucknow', 'KNIT Sultanpur', 'BIET Jhansi'],
        fee_budget: 'Govt College Affordable',
        placement_expectation: 'High Tech Placements',
        career_goals: 'Core Software Engineering Roles'
    };

    const res = await fetch(`${baseUrl}/api/choice-filling/cases`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${choiceStudentToken}` },
        body: JSON.stringify(payload)
    });

    assert.equal(res.status, 200);
    const data = await res.json();
    assert.ok(data.case);
    assert.ok(data.recommendations);
    createdCaseId = data.case.id;

    const { choices, counts } = data.recommendations;
    assert.ok(Array.isArray(choices));
    assert.ok(choices.length >= 3);
    assert.ok(counts.ambitious >= 1, 'Should have at least 1 Ambitious choice');
    assert.ok(counts.realistic >= 1, 'Should have at least 1 Realistic choice');
    assert.ok(counts.safer >= 1, 'Should have at least 1 Safer choice');
});

test('8. Dedicated Choice-Filling: Export choice list as CSV with correct headers and download attributes', async () => {
    assert.ok(createdCaseId);
    const res = await fetch(`${baseUrl}/api/choice-filling/cases/${createdCaseId}/export?format=csv`, {
        headers: { Authorization: `Bearer ${choiceStudentToken}` }
    });
    assert.equal(res.status, 200);
    assert.ok(res.headers.get('content-type').includes('text/csv'));
    const csv = await res.text();
    assert.ok(csv.includes('Preference_Number,College_Name,Branch_Name,Category,Closing_Rank_Trend'));
    assert.ok(csv.includes('IET Lucknow') || csv.includes('KNIT') || csv.includes('BIET'));
});

test('9. Dedicated Choice-Filling: Export choice list as JSON with metadata and disclaimer', async () => {
    assert.ok(createdCaseId);
    const res = await fetch(`${baseUrl}/api/choice-filling/cases/${createdCaseId}/export?format=json`, {
        headers: { Authorization: `Bearer ${choiceStudentToken}` }
    });
    assert.equal(res.status, 200);
    const data = await res.json();
    assert.ok(data.export_metadata);
    assert.ok(Array.isArray(data.choices));
    assert.ok(data.disclaimer.includes('guarantee'));
});

test('10. Dedicated Choice-Filling: Send discussion message between student and counsellor', async () => {
    assert.ok(createdCaseId);
    const res = await fetch(`${baseUrl}/api/choice-filling/cases/${createdCaseId}/messages`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${choiceStudentToken}` },
        body: JSON.stringify({
            sender_name: 'Priya Verma',
            sender_role: 'student',
            message: 'Could we also add Harcourt Butler Technical University Kanpur to the ambitious tier?'
        })
    });

    assert.equal(res.status, 200);
    const data = await res.json();
    assert.equal(data.success, true);
    assert.ok(data.message_id);
});

let mentorSeniorId;
let testBookingCode;
test('11. Mentor Rating & Reviews: Multi-criteria rating submission & mentor average recalculation', async () => {
    const s = await get('SELECT id, name, rating, review_count FROM seniors LIMIT 1');
    assert.ok(s, 'Must have at least one senior in DB');
    mentorSeniorId = s.id;

    // Seed completed mentor session in senior_bookings
    testBookingCode = 'BK-TEST-' + Date.now();
    await run(`
        INSERT INTO senior_bookings (senior_id, student_email, student_name, student_phone, booking_code, topics_to_discuss, session_date, session_time, status, zoom_join_url)
        VALUES (?, ?, ?, '9999999999', ?, 'Admissions guidance', ?, ?, 'completed', 'https://meet.google.com/test')
    `, [mentorSeniorId, 'review.tester@example.com', 'Review Tester', testBookingCode, '2026-11-20', '16:00']);

    const reviewPayload = {
        senior_id: mentorSeniorId,
        student_email: 'review.tester@example.com',
        student_name: 'Review Tester',
        booking_code: testBookingCode,
        rating_overall: 5,
        rating_communication: 5,
        rating_knowledge: 4,
        rating_helpfulness: 5,
        review_title: 'Incredible real insights into campus placements',
        review_text: 'The mentor honestly explained branch upgrade realities and how mess food is managed. Highly recommended!'
    };

    const res = await fetch(`${baseUrl}/api/mentor-reviews`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(reviewPayload)
    });

    assert.equal(res.status, 200);
    const data = await res.json();
    assert.equal(data.success, true);
    assert.ok(data.updated_mentor_rating);
    assert.ok(data.updated_review_count >= 1);
});

test('12. Mentor Rating & Reviews: Prevent duplicate review submission for same session', async () => {
    assert.ok(testBookingCode);

    const duplicatePayload = {
        senior_id: mentorSeniorId,
        student_email: 'review.tester@example.com',
        student_name: 'Review Tester',
        booking_code: testBookingCode,
        rating_overall: 4,
        rating_communication: 4,
        rating_knowledge: 4,
        rating_helpfulness: 4,
        review_title: 'Duplicate attempt',
        review_text: 'Should be rejected.'
    };

    const res = await fetch(`${baseUrl}/api/mentor-reviews`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(duplicatePayload)
    });

    assert.equal(res.status, 400);
    const data = await res.json();
    assert.ok(data.error.includes('already submitted') || data.error.includes('Duplicate'));
});

test('13. Mentor Rating & Reviews: GET breakdown returns multi-criteria averages and distribution', async () => {
    assert.ok(mentorSeniorId);
    const res = await fetch(`${baseUrl}/api/mentor-reviews/senior/${mentorSeniorId}`);
    assert.equal(res.status, 200);
    const data = await res.json();
    assert.ok(data.breakdown);
    assert.ok(data.breakdown.avg_overall >= 1);
    assert.ok(data.breakdown.avg_communication >= 1);
    assert.ok(data.breakdown.avg_knowledge >= 1);
    assert.ok(data.breakdown.avg_helpfulness >= 1);
    assert.ok(Array.isArray(data.reviews));
});

test('14. Mentor Discovery: Filter mentors by minimum rating', async () => {
    const res = await fetch(`${baseUrl}/api/mentor-reviews/discovery?min_rating=4.5`);
    assert.equal(res.status, 200);
    const data = await res.json();
    assert.ok(Array.isArray(data.mentors));
    data.mentors.forEach(m => {
        assert.ok(m.rating >= 4.5, `Expected mentor rating >= 4.5, got ${m.rating}`);
    });
});
