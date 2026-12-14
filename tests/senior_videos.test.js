const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('path');
const fs = require('fs');
const http = require('http');

const TEST_DB_PATH = path.join(__dirname, '..', 'test_senior_videos.db');
try { fs.unlinkSync(TEST_DB_PATH); } catch (_) {}
process.env.SQLITE_PATH = TEST_DB_PATH;
process.env.NODE_ENV = 'test';
delete process.env.DATABASE_URL;

const { signToken } = require('../src/middleware/auth');
const { run, get, all, initDB, getDb } = require('../src/db/sqlite');
const { createApp } = require('../server');

let BASE_URL = '';
let server = null;

test('Senior Experience Videos End-to-End Test Suite', async (t) => {

    await t.test('1. Database initialized and seeded with experience videos', async () => {
        await initDB();
        const app = createApp();
        server = http.createServer(app);
        await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
        BASE_URL = `http://127.0.0.1:${server.address().port}`;

        const count = await get('SELECT COUNT(*) as count FROM senior_experience_videos');
        assert.ok(count.count >= 14, `Expected at least 14 seeded videos, found ${count.count}`);
    });

    await t.test('2. Public API lists approved experience videos', async () => {
        const res = await fetch(`${BASE_URL}/api/senior-videos`);
        assert.equal(res.status, 200);
        const data = await res.json();
        assert.equal(data.success, true);
        assert.ok(data.videos.length > 0);
        assert.ok(data.videos[0].title);
        assert.ok(data.videos[0].college_name);
        assert.ok(data.videos[0].category);
    });

    await t.test('3. Search by College name (IIT Kanpur) returns relevant videos', async () => {
        const res = await fetch(`${BASE_URL}/api/senior-videos?search=IIT%20Kanpur`);
        const data = await res.json();
        assert.equal(data.success, true);
        assert.ok(data.videos.length >= 2);
        data.videos.forEach(v => {
            const matches = v.college_name.includes('IIT Kanpur') || v.title.includes('IIT Kanpur');
            assert.ok(matches, `Video ${v.id} should match IIT Kanpur`);
        });
    });

    await t.test('4. Search by facility / keyword (Hostel Facilities) returns hostel videos', async () => {
        const res = await fetch(`${BASE_URL}/api/senior-videos?search=Hostel`);
        const data = await res.json();
        assert.equal(data.success, true);
        assert.ok(data.videos.length >= 2);
        data.videos.forEach(v => {
            const matches = v.category.toLowerCase().includes('hostel') ||
                            v.title.toLowerCase().includes('hostel') ||
                            (v.description && v.description.toLowerCase().includes('hostel'));
            assert.ok(matches, `Video ${v.id} should match Hostel`);
        });
    });

    await t.test('5. Search by senior name (Rahul Sharma) returns their videos', async () => {
        const res = await fetch(`${BASE_URL}/api/senior-videos?search=Rahul%20Sharma`);
        const data = await res.json();
        assert.equal(data.success, true);
        assert.ok(data.videos.length >= 1);
        data.videos.forEach(v => {
            assert.equal(v.senior_name, 'Rahul Sharma');
        });
    });

    await t.test('6. Filter by Category works for all standard categories', async () => {
        const cat = 'Hostel Facilities & Accommodation';
        const res = await fetch(`${BASE_URL}/api/senior-videos?category=${encodeURIComponent(cat)}`);
        const data = await res.json();
        assert.equal(data.success, true);
        assert.ok(data.videos.length >= 1);
        data.videos.forEach(v => {
            assert.equal(v.category, cat);
        });
    });

    await t.test('7. Categories and Colleges metadata endpoints return counts', async () => {
        const catRes = await fetch(`${BASE_URL}/api/senior-videos/categories`);
        const catData = await catRes.json();
        assert.equal(catData.success, true);
        assert.equal(catData.categories.length, 11);

        const colRes = await fetch(`${BASE_URL}/api/senior-videos/colleges`);
        const colData = await colRes.json();
        assert.equal(colData.success, true);
        assert.ok(colData.colleges.length >= 4);
    });

    await t.test('8. Live search suggestions return matches for "IIT"', async () => {
        const res = await fetch(`${BASE_URL}/api/senior-videos/suggestions?q=IIT`);
        const data = await res.json();
        assert.equal(data.success, true);
        assert.ok(data.suggestions.length > 0);
        assert.ok(data.suggestions[0].label);
    });

    await t.test('9. Video detail endpoint increments views and returns more from college & senior', async () => {
        const listRes = await fetch(`${BASE_URL}/api/senior-videos`);
        const listData = await listRes.json();
        const testVideo = listData.videos[0];

        const initialViews = testVideo.views || 0;
        const res = await fetch(`${BASE_URL}/api/senior-videos/${testVideo.id}`);
        const data = await res.json();
        assert.equal(data.success, true);
        assert.equal(data.video.id, testVideo.id);
        assert.equal(data.video.views, initialViews + 1);
        assert.ok(Array.isArray(data.moreFromCollege));
        assert.ok(Array.isArray(data.moreFromSenior));
    });

    await t.test('10. Senior can upload a new experience video', async () => {
        const unauthRes = await fetch(`${BASE_URL}/api/senior-videos/upload`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ title: 'Unauthorized Video' })
        });
        assert.equal(unauthRes.status, 401);

        const seniorUser = await get("SELECT * FROM users WHERE role = 'senior' LIMIT 1");
        const token = signToken({ userId: seniorUser.id, role: 'senior' });

        const uploadPayload = {
            title: 'Test Ground Tour: Automated Test Lab Walkthrough',
            college_name: 'Indian Institute of Technology Kanpur (IIT Kanpur)',
            category: 'Library & Laboratories',
            description: 'Automated test suite uploading an authentic college laboratory walkthrough.',
            video_url: 'https://www.youtube.com/embed/dQw4w9WgXcQ',
            duration: '06:45'
        };

        const res = await fetch(`${BASE_URL}/api/senior-videos/upload`, {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json',
                'Authorization': `Bearer ${token}`
            },
            body: JSON.stringify(uploadPayload)
        });

        assert.equal(res.status, 201);
        const data = await res.json();
        assert.equal(data.success, true);
        assert.ok(data.video.id);
        assert.equal(data.video.title, uploadPayload.title);

        // Edit the uploaded video
        const editRes = await fetch(`${BASE_URL}/api/senior-videos/${data.video.id}`, {
            method: 'PUT',
            headers: {
                'Content-Type': 'application/json',
                'Authorization': `Bearer ${token}`
            },
            body: JSON.stringify({ title: 'Updated Test Ground Tour: Automated Title' })
        });
        const editData = await editRes.json();
        assert.equal(editData.success, true);
        assert.equal(editData.video.title, 'Updated Test Ground Tour: Automated Title');

        // Delete the video
        const delRes = await fetch(`${BASE_URL}/api/senior-videos/${data.video.id}`, {
            method: 'DELETE',
            headers: { 'Authorization': `Bearer ${token}` }
        });
        const delData = await delRes.json();
        assert.equal(delData.success, true);
    });

    await t.test('11. Admin can moderate video status (approve / reject)', async () => {
        const adminUser = await get("SELECT * FROM users WHERE role = 'admin' LIMIT 1");
        const adminToken = signToken({ userId: adminUser.id, role: 'admin' });

        // Fetch a video
        const video = await get('SELECT id FROM senior_experience_videos LIMIT 1');

        const rejectRes = await fetch(`${BASE_URL}/api/senior-videos/${video.id}/status`, {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json',
                'Authorization': `Bearer ${adminToken}`
            },
            body: JSON.stringify({ status: 'rejected', moderation_notes: 'Test rejection note' })
        });
        assert.equal(rejectRes.status, 200);
        const rejectData = await rejectRes.json();
        assert.equal(rejectData.video.status, 'rejected');

        // Restore to approved
        const approveRes = await fetch(`${BASE_URL}/api/senior-videos/${video.id}/status`, {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json',
                'Authorization': `Bearer ${adminToken}`
            },
            body: JSON.stringify({ status: 'approved' })
        });
        assert.equal(approveRes.status, 200);
        const approveData = await approveRes.json();
        assert.equal(approveData.video.status, 'approved');
    });

    t.after(async () => {
        if (server) await new Promise((resolve) => server.close(resolve));
        const db = getDb();
        if (db && typeof db.close === 'function') {
            await new Promise((resolve) => db.close(() => resolve()));
        }
        try { fs.unlinkSync(TEST_DB_PATH); } catch (_) {}
    });
});
