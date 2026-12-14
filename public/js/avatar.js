(function () {
  'use strict';

  const DEFAULT_AVATAR_SVG = 'data:image/svg+xml;utf8,' + encodeURIComponent(
    '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 96 96" fill="none">' +
    '<rect width="96" height="96" rx="48" fill="#0F2A4D"/>' +
    '<circle cx="48" cy="36" r="16" fill="#F4C27A"/>' +
    '<path d="M20 80c0-14.5 12.5-24 28-24s28 9.5 28 24" fill="#F4C27A" fill-opacity="0.9"/>' +
    '</svg>'
  );

  function getCsrfToken() {
    const m = document.cookie.match(/(?:^|;\s*)mc_csrf=([^;]+)/);
    return m ? decodeURIComponent(m[1]) : '';
  }

  function getAvatarSrc(user) {
    const url = user && typeof user.avatar_url === 'string' ? user.avatar_url.trim() : '';
    return url || DEFAULT_AVATAR_SVG;
  }

  function applyAvatarToAll(user) {
    const src = getAvatarSrc(user);
    document.querySelectorAll('#dashUserAvatar, #mentorBannerAvatar, #adminUserAvatar, .mc-user-avatar').forEach(img => {
      img.src = src;
      img.onerror = function () { this.src = DEFAULT_AVATAR_SVG; };
    });
  }

  function mountProfileAvatarEditor(containerId, user, onUpdated) {
    const host = document.getElementById(containerId);
    if (!host) return;
    let selectedFile = null;
    let previewUrl = null;
    let currentUser = user || {};

    function render() {
      const hasCustom = Boolean(currentUser && currentUser.avatar_url);
      const displaySrc = previewUrl || getAvatarSrc(currentUser);
      host.innerHTML = `
        <div style="display:flex;align-items:center;gap:16px;flex-wrap:wrap;padding:14px;background:rgba(15,42,77,0.45);border:1px solid rgba(217,161,54,0.28);border-radius:12px;">
          <img id="${containerId}_preview" src="${displaySrc}" alt="Profile Picture" style="width:68px;height:68px;border-radius:50%;object-fit:cover;border:2px solid #D9A136;background:#0F2A4D;">
          <div style="flex:1;min-width:200px;">
            <div style="font-weight:700;color:#F8FAFC;font-size:0.95rem;margin-bottom:4px;">Profile Picture</div>
            <div style="font-size:0.78rem;color:#94A3B8;margin-bottom:10px;">JPEG, JPG, PNG, or WebP (max 5 MB).</div>
            <div style="display:flex;gap:8px;flex-wrap:wrap;align-items:center;">
              <input type="file" id="${containerId}_input" aria-label="Upload profile picture" accept=".jpg,.jpeg,.png,.webp,image/jpeg,image/png,image/webp" style="display:none;">
              <button type="button" id="${containerId}_choose" style="padding:7px 12px;border-radius:8px;border:1px solid #D9A136;background:rgba(217,161,54,0.16);color:#F4C27A;font-weight:600;font-size:0.8rem;cursor:pointer;">
                ${hasCustom ? 'Change Profile Picture' : 'Upload Profile Picture'}
              </button>
              ${selectedFile ? `<button type="button" id="${containerId}_save" style="padding:7px 12px;border-radius:8px;border:none;background:#10B981;color:#fff;font-weight:700;font-size:0.8rem;cursor:pointer;">Save Picture</button>` : ''}
              ${hasCustom && !selectedFile ? `<button type="button" id="${containerId}_remove" style="padding:7px 12px;border-radius:8px;border:1px solid rgba(248,113,113,0.45);background:rgba(239,68,68,0.14);color:#FCA5A5;font-weight:600;font-size:0.8rem;cursor:pointer;">Remove Picture</button>` : ''}
            </div>
            <div id="${containerId}_msg" style="font-size:0.78rem;margin-top:8px;"></div>
          </div>
        </div>
      `;

      const input = document.getElementById(`${containerId}_input`);
      const chooseBtn = document.getElementById(`${containerId}_choose`);
      const saveBtn = document.getElementById(`${containerId}_save`);
      const removeBtn = document.getElementById(`${containerId}_remove`);
      const msgEl = document.getElementById(`${containerId}_msg`);

      chooseBtn?.addEventListener('click', () => input?.click());
      input?.addEventListener('change', () => {
        const file = input.files && input.files[0];
        if (!file) return;
        const okTypes = ['image/jpeg', 'image/png', 'image/webp'];
        if (!okTypes.includes(file.type)) {
          msgEl.style.color = '#FCA5A5';
          msgEl.textContent = 'Only JPEG, JPG, PNG, and WebP images are allowed.';
          input.value = '';
          return;
        }
        if (file.size > 5 * 1024 * 1024) {
          msgEl.style.color = '#FCA5A5';
          msgEl.textContent = 'Image must be 5 MB or smaller.';
          input.value = '';
          return;
        }
        selectedFile = file;
        if (previewUrl) URL.revokeObjectURL(previewUrl);
        previewUrl = URL.createObjectURL(file);
        render();
      });

      saveBtn?.addEventListener('click', async () => {
        if (!selectedFile) return;
        saveBtn.disabled = true;
        saveBtn.textContent = 'Uploading...';
        try {
          const fd = new FormData();
          fd.append('avatar', selectedFile);
          const res = await fetch('/api/auth/profile/avatar', {
            method: 'POST',
            credentials: 'include',
            headers: { 'X-CSRF-Token': getCsrfToken() },
            body: fd,
          });
          const data = await res.json();
          if (!res.ok || !data.success) {
            msgEl.style.color = '#FCA5A5';
            msgEl.textContent = data.error || 'Upload failed.';
            saveBtn.disabled = false;
            saveBtn.textContent = 'Save Picture';
            return;
          }
          selectedFile = null;
          if (previewUrl) { URL.revokeObjectURL(previewUrl); previewUrl = null; }
          currentUser = data.user || { ...currentUser, avatar_url: data.avatar_url };
          applyAvatarToAll(currentUser);
          if (typeof onUpdated === 'function') onUpdated(currentUser);
          render();
          const m = document.getElementById(`${containerId}_msg`);
          if (m) { m.style.color = '#6EE7B7'; m.textContent = 'Profile picture updated.'; }
        } catch (err) {
          msgEl.style.color = '#FCA5A5';
          msgEl.textContent = 'Network error while uploading image.';
          saveBtn.disabled = false;
          saveBtn.textContent = 'Save Picture';
        }
      });

      removeBtn?.addEventListener('click', async () => {
        removeBtn.disabled = true;
        try {
          const res = await fetch('/api/auth/profile/avatar', {
            method: 'DELETE',
            credentials: 'include',
            headers: { 'X-CSRF-Token': getCsrfToken() },
          });
          const data = await res.json();
          if (!res.ok || !data.success) {
            msgEl.style.color = '#FCA5A5';
            msgEl.textContent = data.error || 'Could not remove picture.';
            removeBtn.disabled = false;
            return;
          }
          currentUser = data.user || { ...currentUser, avatar_url: null };
          applyAvatarToAll(currentUser);
          if (typeof onUpdated === 'function') onUpdated(currentUser);
          render();
          const m = document.getElementById(`${containerId}_msg`);
          if (m) { m.style.color = '#6EE7B7'; m.textContent = 'Profile picture removed.'; }
        } catch (_) {
          msgEl.style.color = '#FCA5A5';
          msgEl.textContent = 'Network error while removing image.';
          removeBtn.disabled = false;
        }
      });
    }

    applyAvatarToAll(currentUser);
    render();
  }

  window.MyCollegioAvatar = {
    DEFAULT_AVATAR_SVG,
    getAvatarSrc,
    applyAvatarToAll,
    mountProfileAvatarEditor,
  };
})();
