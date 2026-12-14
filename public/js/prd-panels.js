// MYCOLLEGIO Student & Admin UI Panels
(function () {
    const path = window.location.pathname.toLowerCase();

    function createSection(id, title, subtitle) {
        const sec = document.createElement('section');
        sec.id = id;
        sec.style.cssText = 'max-width:1220px;margin:28px auto;padding:24px;border-radius:18px;background:var(--bg-card);border:1px solid var(--border-subtle);';
        sec.innerHTML = `<div style="margin-bottom:16px;"><h3 style="margin:0 0 4px 0;">${title}</h3><small style="color:var(--text-muted);">${subtitle}</small></div>`;
        return sec;
    }

    if (path.endsWith('/dashboard.html') || path.endsWith('/student-dashboard') || path.endsWith('/student-dashboard.html')) {
        const container = document.querySelector('main') || document.body;
        const user = window.MyCollegioAuth?.getUser();
        const email = user?.email || null;

        // 1. Notifications & Preferences Panel
        const notifSec = createSection('prdNotificationsPanel', '🔔 Notifications & Preferences', 'Admission alerts and notification preferences');
        notifSec.innerHTML += `
            <div id="mcNotifList" style="margin-bottom:14px;">Loading notifications...</div>
            <div style="display:flex;gap:14px;flex-wrap:wrap;font-size:0.85rem;">
                <label><input type="checkbox" id="prefEmail" checked> Email Alerts</label>
                <label><input type="checkbox" id="prefSms"> SMS Alerts</label>
                <label><input type="checkbox" id="prefWhatsapp"> WhatsApp Alerts</label>
                <button type="button" id="saveNotifPrefsBtn" class="mc-dock-btn primary" style="padding:6px 14px;">Save Preferences</button>
            </div>
        `;
        container.appendChild(notifSec);

        // 2. Private Documents Vault
        const docSec = createSection('prdDocumentsPanel', '📁 Secure Documents Vault', 'Upload marksheets, JEE scorecards, and IDs in private student storage');
        docSec.innerHTML += `
            <form id="mcDocUploadForm" style="display:flex;gap:10px;flex-wrap:wrap;margin-bottom:14px;align-items:center;">
                <select id="mcDocType" aria-label="Document type" style="padding:8px 12px;border-radius:8px;background:var(--bg-surface);color:var(--text-primary);border:1px solid var(--border-subtle);">
                    <option value="scorecard">JEE Scorecard</option>
                    <option value="marksheet">Academic Marksheet</option>
                    <option value="identity">Identity / Domicile</option>
                    <option value="admission">Admission Letter</option>
                </select>
                <input type="file" id="mcDocFile" aria-label="Select document file to upload" accept=".pdf,.png,.jpg,.jpeg,.webp" required style="color:var(--text-secondary);">
                <button type="submit" class="mc-dock-btn primary" style="padding:8px 14px;">Upload Securely</button>
            </form>
            <div id="mcDocsList" style="font-size:0.9rem;color:var(--text-secondary);">Sign in to manage private documents.</div>
        `;
        container.appendChild(docSec);

        // 3. Payments & Referrals
        const paySec = createSection('prdPaymentsPanel', '💳 Payments, Receipts & Referrals', 'Transaction history and referral reward points');
        paySec.innerHTML += `
            <div id="mcReferralBox" style="padding:12px;border-radius:10px;background:var(--bg-surface);margin-bottom:12px;">Loading referral info...</div>
            <div id="mcPaymentsList" style="font-size:0.9rem;color:var(--text-secondary);">Loading payment history...</div>
        `;
        container.appendChild(paySec);

        async function loadDashboardPrdData() {
            if (!email) {
                document.getElementById('mcNotifList').innerHTML = '<span style="color:var(--text-muted);font-size:0.85rem;">Sign in with your student credentials to view your live alerts and channel preferences.</span>';
                document.getElementById('mcReferralBox').innerHTML = '<span style="color:var(--text-muted);font-size:0.85rem;">Sign in to view your referral code and reward points balance.</span>';
                document.getElementById('mcPaymentsList').innerHTML = '<span style="color:var(--text-muted);font-size:0.85rem;">Sign in to inspect transaction history and download official receipts.</span>';
                return;
            }

            const apiFetch = window.MyCollegioAuth?.authFetch?.bind(window.MyCollegioAuth) || ((u, o = {}) => fetch(u, Object.assign({ credentials: 'include' }, o)));

            const nRes = await apiFetch(`/api/notifications?email=${encodeURIComponent(email)}`);
            const nData = await nRes.json();
            document.getElementById('mcNotifList').innerHTML = (nData.notifications || []).length
                ? nData.notifications.map((n) => `<div style="padding:8px 12px;margin-bottom:6px;border-radius:8px;background:var(--bg-surface);"><strong>${n.title}</strong> — ${n.message}</div>`).join('')
                : 'No notifications yet.';

            const rRes = await apiFetch(`/api/referrals/me?email=${encodeURIComponent(email)}`);
            const rData = await rRes.json();
            document.getElementById('mcReferralBox').innerHTML = `Your Referral Code: <strong>${rData.referralCode || 'MC-STU-101'}</strong> &bull; Reward Points: <strong>${rData.rewardPoints || 0}</strong>`;

            const pRes = await apiFetch('/api/payments/history');
            const pData = await pRes.json();
            document.getElementById('mcPaymentsList').innerHTML = (pData.payments || []).length
                ? pData.payments.map((p) => `<div style="padding:8px 12px;margin-bottom:6px;border-radius:8px;background:var(--bg-surface);">${p.order_id} — ₹${p.net_amount} (${p.status}) ${p.receipt_number ? `[${p.receipt_number}]` : ''}</div>`).join('')
                : 'No payment transactions yet.';

            if (window.MyCollegioAuth?.getUser?.()) {
                const dRes = await apiFetch('/api/documents');
                const dData = await dRes.json();
                document.getElementById('mcDocsList').innerHTML = (dData.documents || []).length
                    ? dData.documents.map((d) => `<div style="display:flex;justify-content:space-between;padding:8px 12px;margin-bottom:6px;border-radius:8px;background:var(--bg-surface);"><span>[${d.doc_type}] ${d.original_name}</span><button type="button" onclick="window.__mcDelDoc(${d.id})" style="color:#EF4444;background:transparent;">Delete</button></div>`).join('')
                    : 'No documents uploaded yet.';
            }
        }

        document.getElementById('saveNotifPrefsBtn').addEventListener('click', async () => {
            if (!email) {
                alert('Please sign in at /index.html with your student account to save notification preferences.');
                return;
            }
            const apiFetch = window.MyCollegioAuth?.authFetch?.bind(window.MyCollegioAuth) || ((u, o = {}) => fetch(u, Object.assign({ credentials: 'include' }, o)));
            await apiFetch('/api/notifications/preferences', {
                method: 'PUT',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                    email,
                    email_enabled: document.getElementById('prefEmail').checked ? 1 : 0,
                    sms_enabled: document.getElementById('prefSms').checked ? 1 : 0,
                    whatsapp_enabled: document.getElementById('prefWhatsapp').checked ? 1 : 0
                })
            });
            alert('Notification preferences saved!');
        });

        document.getElementById('mcDocUploadForm').addEventListener('submit', async (e) => {
            e.preventDefault();
            if (!window.MyCollegioAuth?.getUser?.()) {
                alert('Please sign in at /index.html first to upload private documents.');
                return;
            }
            const file = document.getElementById('mcDocFile').files[0];
            if (!file) return;
            const reader = new FileReader();
            reader.onload = async () => {
                const res = await window.MyCollegioAuth.authFetch('/api/documents/upload', {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({
                        docType: document.getElementById('mcDocType').value,
                        originalName: file.name,
                        mimeType: file.type || 'application/pdf',
                        base64Data: reader.result
                    })
                });
                const d = await res.json();
                if (d.success) {
                    loadDashboardPrdData();
                    alert('Document uploaded securely!');
                } else {
                    alert(d.error || 'Upload failed');
                }
            };
            reader.readAsDataURL(file);
        });

        window.__mcDelDoc = async (id) => {
            await window.MyCollegioAuth.authFetch(`/api/documents/${id}`, { method: 'DELETE' });
            loadDashboardPrdData();
        };

        loadDashboardPrdData();
    }

    if (path.endsWith('/admin.html')) {
        const container = document.querySelector('main') || document.body;
        const adminSec = createSection('prdAdminPanel', '🛡️ Platform Operations: Moderation, Content, Coupons & Audit Logs', 'Centralized governance modules');
        adminSec.innerHTML += `
            <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(280px,1fr));gap:16px;">
                <div style="padding:14px;border-radius:12px;background:var(--bg-surface);">
                    <h4 style="margin-top:0;">🏆 Pending Hackathon Submissions</h4>
                    <div id="mcAdminPendingHacks">Loading...</div>
                </div>
                <div style="padding:14px;border-radius:12px;background:var(--bg-surface);">
                    <h4 style="margin-top:0;">🎟️ Active Coupons</h4>
                    <div id="mcAdminCoupons">Loading...</div>
                </div>
                <div style="padding:14px;border-radius:12px;background:var(--bg-surface);">
                    <h4 style="margin-top:0;">📰 CMS Content</h4>
                    <div id="mcAdminCms">Loading...</div>
                </div>
                <div style="padding:14px;border-radius:12px;background:var(--bg-surface);">
                    <h4 style="margin-top:0;">📜 Recent Audit Logs</h4>
                    <div id="mcAdminAudit">Loading...</div>
                </div>
            </div>
        `;
        container.appendChild(adminSec);

        async function loadAdminPrd() {
            const apiFetch = window.MyCollegioAuth?.authFetch?.bind(window.MyCollegioAuth) || ((u, o = {}) => fetch(u, Object.assign({ credentials: 'include' }, o)));
            const [pH, cP, cM, aL] = await Promise.all([
                apiFetch('/api/admin/hackathons/pending').then((r) => r.json()),
                apiFetch('/api/admin/coupons').then((r) => r.json()),
                apiFetch('/api/admin/cms').then((r) => r.json()),
                apiFetch('/api/admin/audit-logs').then((r) => r.json())
            ]);

            document.getElementById('mcAdminPendingHacks').innerHTML = (pH.hackathons || []).length
                ? pH.hackathons.map((h) => `<div style="margin-bottom:8px;"><strong>${h.title}</strong> <button onclick="window.__mcModHack(${h.id},'verified')">✅</button> <button onclick="window.__mcModHack(${h.id},'rejected')">❌</button></div>`).join('')
                : 'No pending submissions.';

            document.getElementById('mcAdminCoupons').innerHTML = (cP.coupons || []).map((c) => `<div><strong>${c.code}</strong> (${c.discount_value}${c.discount_type === 'percent' ? '%' : '₹'} off)</div>`).join('') || 'None';
            document.getElementById('mcAdminCms').innerHTML = (cM.items || []).map((i) => `<div><strong>${i.title}</strong> [${i.status}]</div>`).join('') || 'None';
            document.getElementById('mcAdminAudit').innerHTML = (aL.logs || []).slice(0, 5).map((l) => `<div style="font-size:0.8rem;">${l.action} — ${l.actor_email || 'guest'}</div>`).join('') || 'No logs yet.';
        }

        window.__mcModHack = async (id, verification_status) => {
            const apiFetch = window.MyCollegioAuth?.authFetch?.bind(window.MyCollegioAuth) || ((u, o = {}) => fetch(u, Object.assign({ credentials: 'include' }, o)));
            await apiFetch(`/api/admin/hackathons/${id}/moderate`, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ verification_status })
            });
            loadAdminPrd();
        };

        loadAdminPrd();
    }
})();
