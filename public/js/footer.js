(function () {
  'use strict';

  function injectFooterStyles() {
    if (document.getElementById('mcSharedFooterStyles')) return;
    const style = document.createElement('style');
    style.id = 'mcSharedFooterStyles';
    style.textContent = `
      html, body { min-height: 100%; }
      body.mc-sticky-footer {
        min-height: 100vh;
        display: flex;
        flex-direction: column;
      }
      body.mc-sticky-footer > footer.mc-shared-footer {
        margin-top: auto !important;
      }
      footer.mc-shared-footer {
        width: 100%;
        background: #061A35;
        color: #E2E8F0;
        border-top: 1px solid rgba(217, 161, 54, 0.25);
        padding: 40px 20px 24px;
        font-family: var(--font-body, 'Inter', system-ui, -apple-system, sans-serif);
        box-sizing: border-box;
        position: relative;
        z-index: 5;
      }
      .mc-footer-inner {
        max-width: 1200px;
        margin: 0 auto;
      }
      .mc-footer-proof {
        display: grid;
        grid-template-columns: repeat(4, minmax(0, 1fr));
        gap: 14px;
        padding-bottom: 24px;
        margin-bottom: 28px;
        border-bottom: 1px solid rgba(255, 255, 255, 0.08);
      }
      .mc-footer-proof-item {
        display: flex;
        align-items: center;
        gap: 10px;
        font-size: 0.84rem;
        font-weight: 600;
        color: #F8FAFC;
      }
      .mc-footer-grid {
        display: grid;
        grid-template-columns: 1.5fr 1fr 1fr 1fr;
        gap: 28px;
        margin-bottom: 28px;
      }
      .mc-footer-brand-row {
        display: flex;
        align-items: center;
        gap: 10px;
        margin-bottom: 10px;
      }
      .mc-footer-logo {
        width: 34px;
        height: 34px;
        border-radius: 8px;
        object-fit: cover;
      }
      .mc-footer-brand-name {
        font-size: 1.2rem;
        font-weight: 800;
        color: #FFF9EB;
      }
      .mc-footer-brand-name .mc-my {
        color: #F4C27A;
      }
      .mc-footer-desc {
        font-size: 0.84rem;
        line-height: 1.55;
        color: #94A3B8;
        margin: 0 0 10px;
      }
      .mc-footer-col h4 {
        font-size: 0.85rem;
        font-weight: 700;
        text-transform: uppercase;
        letter-spacing: 0.04em;
        color: #F4C27A;
        margin: 0 0 12px;
      }
      .mc-footer-col ul {
        list-style: none;
        padding: 0;
        margin: 0;
        display: flex;
        flex-direction: column;
        gap: 8px;
      }
      .mc-footer-col a {
        color: #CBD5E1;
        text-decoration: none;
        font-size: 0.84rem;
        transition: color 0.15s ease;
      }
      .mc-footer-col a:hover {
        color: #F4C27A;
      }
      .mc-footer-bottom {
        display: flex;
        flex-wrap: wrap;
        justify-content: space-between;
        align-items: center;
        gap: 12px;
        padding-top: 18px;
        border-top: 1px solid rgba(255, 255, 255, 0.08);
        font-size: 0.78rem;
        color: #94A3B8;
      }
      .mc-footer-credit {
        opacity: 0.42;
        font-size: 0.74rem;
        letter-spacing: 0.02em;
      }
      @media (max-width: 960px) {
        .mc-footer-proof { grid-template-columns: repeat(2, minmax(0, 1fr)); }
        .mc-footer-grid { grid-template-columns: repeat(2, minmax(0, 1fr)); }
      }
      @media (max-width: 600px) {
        .mc-footer-proof { grid-template-columns: 1fr; }
        .mc-footer-grid { grid-template-columns: 1fr; }
        footer.mc-shared-footer { padding: 28px 16px 20px; }
      }
    `;
    document.head.appendChild(style);
  }

  function renderSharedFooter() {
    injectFooterStyles();

    // Only apply flex sticky-footer on body when body isn't a centered auth/splash container
    const bodyStyle = window.getComputedStyle(document.body);
    if (bodyStyle.display !== 'flex') {
      document.body.classList.add('mc-sticky-footer');
    }

    let footer = document.getElementById('mcSharedFooter') || document.querySelector('footer');
    if (!footer) {
      footer = document.createElement('footer');
      document.body.appendChild(footer);
    }
    footer.id = 'mcSharedFooter';
    footer.className = 'footer mc-shared-footer';
    footer.innerHTML = `
      <div class="mc-footer-inner">
        <div class="mc-footer-proof">
          <div class="mc-footer-proof-item"><span>🏛️</span><span>Verified Colleges &amp; Cutoffs</span></div>
          <div class="mc-footer-proof-item"><span>📹</span><span>Ground Reality Senior Videos</span></div>
          <div class="mc-footer-proof-item"><span>🤝</span><span>1-on-1 Senior Mentorship</span></div>
          <div class="mc-footer-proof-item"><span>🎯</span><span>Right College &bull; Real Guidance</span></div>
        </div>
        <div class="mc-footer-grid">
          <div>
            <div class="mc-footer-brand-row">
              <img src="/images/logo.png" alt="MyCollegio" class="mc-footer-logo" onerror="this.style.display='none'">
              <span class="mc-footer-brand-name"><span class="mc-my">My</span>Collegio</span>
            </div>
            <p class="mc-footer-desc">Choose the right college with verified cutoffs, counselling guidance, competitions, and student-to-student mentorship.</p>
          </div>
          <div class="mc-footer-col">
            <h4>Admissions &amp; Tools</h4>
            <ul>
              <li><a href="/home.html">Home</a></li>
              <li><a href="/predictor.html">College Predictor</a></li>
              <li><a href="/counselling.html">Counselling Hub</a></li>
              <li><a href="/hackathons.html">Hackathons &amp; Competitions</a></li>
            </ul>
          </div>
          <div class="mc-footer-col">
            <h4>Mentorship &amp; AI</h4>
            <ul>
              <li><a href="/senior-connect.html">Senior Connect</a></li>
              <li><a href="/senior-videos.html">Senior Videos</a></li>
              <li><a href="/mycollegio-ai.html">MyCollegio AI</a></li>
            </ul>
          </div>
          <div class="mc-footer-col">
            <h4>Account</h4>
            <ul>
              <li><a href="/index.html">Sign In / Register</a></li>
              <li><a href="/dashboard.html">Student Dashboard</a></li>
              <li><a href="/mentor-dashboard.html">Mentor Dashboard</a></li>
            </ul>
          </div>
        </div>
        <div class="mc-footer-bottom">
          <span>&copy; ${new Date().getFullYear()} MyCollegio. All rights reserved.</span>
          <a href="/feedback" class="mc-footer-feedback-link" style="color: #60a5fa; font-weight: 600; text-decoration: none; padding: 0.25rem 0.7rem; border-radius: 999px; border: 1px solid rgba(96, 165, 250, 0.35); display: inline-flex; align-items: center; gap: 0.35rem;" aria-label="Share Feedback about MyCollegio">&#128172; Share Feedback</a>
          <span class="mc-footer-credit">Developed by TechnoCat Arya</span>
          <span>Historical cutoffs &amp; external competition links are for informational guidance.</span>
        </div>
      </div>
    `;
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', renderSharedFooter);
  } else {
    renderSharedFooter();
  }
})();
