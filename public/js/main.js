/* ============================================
   MyCollegio — Main JavaScript
   ============================================ */

document.addEventListener('DOMContentLoaded', () => {
  initNavbar();
  initScrollAnimations();
  initMobileNav();
  initCounterAnimations();
});

/* ---------- Navbar Scroll Effect ---------- */
function initNavbar() {
  const navbar = document.getElementById('navbar');
  let lastScroll = 0;

  window.addEventListener('scroll', () => {
    const currentScroll = window.pageYOffset;

    if (currentScroll > 50) {
      navbar.classList.add('scrolled');
    } else {
      navbar.classList.remove('scrolled');
    }

    lastScroll = currentScroll;
  });
}

/* ---------- Mobile Nav ---------- */
function initMobileNav() {
  const hamburger = document.getElementById('hamburger');
  const mobileNav = document.getElementById('mobileNav');

  if (hamburger) {
    hamburger.addEventListener('click', () => {
      hamburger.classList.toggle('active');
      mobileNav.classList.toggle('open');
      document.body.style.overflow = mobileNav.classList.contains('open') ? 'hidden' : '';
    });
  }
}

function closeMobileNav() {
  const hamburger = document.getElementById('hamburger');
  const mobileNav = document.getElementById('mobileNav');
  hamburger.classList.remove('active');
  mobileNav.classList.remove('open');
  document.body.style.overflow = '';
}

/* ---------- Scroll Animations ---------- */
function initScrollAnimations() {
  const elements = document.querySelectorAll('.animate-on-scroll');

  const observer = new IntersectionObserver((entries) => {
    entries.forEach(entry => {
      if (entry.isIntersecting) {
        entry.target.classList.add('animated');
        observer.unobserve(entry.target);
      }
    });
  }, {
    threshold: 0.1,
    rootMargin: '0px 0px -50px 0px'
  });

  elements.forEach(el => observer.observe(el));
}

/* ---------- Counter Animations ---------- */
function initCounterAnimations() {
  const counters = document.querySelectorAll('.hero-stat-value');

  const observer = new IntersectionObserver((entries) => {
    entries.forEach(entry => {
      if (entry.isIntersecting) {
        animateCounter(entry.target);
        observer.unobserve(entry.target);
      }
    });
  }, { threshold: 0.5 });

  counters.forEach(counter => observer.observe(counter));
}

function animateCounter(element) {
  const target = parseInt(element.getAttribute('data-count'));
  const suffix = element.textContent.replace(/[0-9,]/g, '');
  const duration = 2000;
  const start = performance.now();

  function update(currentTime) {
    const elapsed = currentTime - start;
    const progress = Math.min(elapsed / duration, 1);

    // Ease out cubic
    const eased = 1 - Math.pow(1 - progress, 3);
    const current = Math.floor(eased * target);

    if (target >= 1000) {
      element.textContent = formatNumber(current) + suffix;
    } else {
      element.textContent = current + suffix;
    }

    if (progress < 1) {
      requestAnimationFrame(update);
    }
  }

  requestAnimationFrame(update);
}

function formatNumber(num) {
  if (num >= 1000) {
    return (num / 1000).toFixed(num >= 10000 ? 0 : 0) + 'K';
  }
  return num.toLocaleString();
}

/* ---------- FAQ Toggle ---------- */
function toggleFaq(element) {
  const faqItem = element.parentElement;
  const isActive = faqItem.classList.contains('active');

  // Close all
  document.querySelectorAll('.faq-item').forEach(item => {
    item.classList.remove('active');
  });

  // Open clicked (if it wasn't already open)
  if (!isActive) {
    faqItem.classList.add('active');
  }
}

/* ---------- Predictor Demo ---------- */
function showPrediction() {
  const exam = document.getElementById('examSelect').value;
  const rank = document.getElementById('rankInput').value;
  const category = document.getElementById('categorySelect').value;
  const state = document.getElementById('stateSelect').value;
  const branch = document.getElementById('branchSelect').value;

  // Simple demo notification
  const btn = document.querySelector('.btn-predict');
  const originalText = btn.innerHTML;

  btn.innerHTML = '✨ Generating your college list...';
  btn.style.pointerEvents = 'none';

  setTimeout(() => {
    btn.innerHTML = '🎉 Results Ready! Scroll up to see →';
    btn.style.background = 'linear-gradient(135deg, #00E676, #00B4D8)';

    // Scroll to hero card which shows results
    const heroCard = document.querySelector('.hero-card');
    if (heroCard) {
      heroCard.style.boxShadow = '0 0 60px rgba(108, 92, 231, 0.4)';
      heroCard.style.borderColor = 'rgba(108, 92, 231, 0.5)';

      setTimeout(() => {
        heroCard.scrollIntoView({ behavior: 'smooth', block: 'center' });
      }, 300);
    }

    setTimeout(() => {
      btn.innerHTML = originalText;
      btn.style.pointerEvents = '';
      btn.style.background = '';

      if (heroCard) {
        heroCard.style.boxShadow = '';
        heroCard.style.borderColor = '';
      }
    }, 4000);
  }, 1500);
}

/* ---------- Smooth scroll for anchor links ---------- */
document.querySelectorAll('a[href^="#"]').forEach(anchor => {
  anchor.addEventListener('click', function (e) {
    const href = this.getAttribute('href');
    if (href === '#') return;

    e.preventDefault();
    const target = document.querySelector(href);
    if (target) {
      const navHeight = document.getElementById('navbar').offsetHeight;
      const targetPosition = target.getBoundingClientRect().top + window.pageYOffset - navHeight;

      window.scrollTo({
        top: targetPosition,
        behavior: 'smooth'
      });
    }
  });
});

/* ---------- Parallax-lite for hero orbs ---------- */
window.addEventListener('mousemove', (e) => {
  const orbs = document.querySelectorAll('.hero-bg .orb');
  const x = (e.clientX / window.innerWidth - 0.5) * 2;
  const y = (e.clientY / window.innerHeight - 0.5) * 2;

  orbs.forEach((orb, i) => {
    const speed = (i + 1) * 8;
    orb.style.transform = `translate(${x * speed}px, ${y * speed}px)`;
  });
});

/* ---------- Interactive Ripple Effect on Buttons ---------- */
document.addEventListener('click', (e) => {
  const btn = e.target.closest('.btn, .btn-primary, .btn-secondary, .mc-dock-btn, .btn-fill-cred, .btn-duration, .date-chip, .slot-pill');
  if (!btn) return;
  const ripple = document.createElement('span');
  ripple.className = 'btn-ripple-wave';
  const rect = btn.getBoundingClientRect();
  const size = Math.max(rect.width, rect.height);
  ripple.style.width = ripple.style.height = `${size}px`;
  ripple.style.left = `${e.clientX - rect.left - size / 2}px`;
  ripple.style.top = `${e.clientY - rect.top - size / 2}px`;
  btn.appendChild(ripple);
  setTimeout(() => ripple.remove(), 600);
});

// Load Unified Platform Shell (Theme, Global Search, Unified AI, Auth Helper)
(function loadPlatformShell() {
  if (!document.querySelector('script[src="/js/platform.js"]')) {
    const s = document.createElement('script');
    s.src = '/js/platform.js';
    s.defer = true;
    document.body.appendChild(s);
  }
})();
