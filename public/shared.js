'use strict';

function showToast(message) {
  const toast = document.getElementById('toast');
  if (!toast) return;
  toast.textContent = message;
  toast.classList.remove('hidden');
  clearTimeout(showToast._timer);
  showToast._timer = setTimeout(() => toast.classList.add('hidden'), 3500);
}

function formatHL(value) {
  return Number(value || 0).toLocaleString('en-US', {
    minimumFractionDigits: 4,
    maximumFractionDigits: 4,
  });
}

function escapeHtml(str) {
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function renderAvatar(avatar, username) {
  if (avatar) {
    return `<img src="${escapeHtml(avatar)}" class="mini-avatar" alt="${escapeHtml(username)}" />`;
  }
  const letter = escapeHtml((username || 'P').trim().charAt(0).toUpperCase() || 'P');
  return `<span class="mini-avatar avatar-fallback">${letter}</span>`;
}

async function initAuthHeader() {
  const authSection = document.getElementById('authSection');
  if (!authSection) return null;

  const res = await fetch('/api/me', { credentials: 'include' });
  const data = await res.json();

  if (!data.authenticated || !data.user) {
    let providers = { discord: true, google: false, emailOtp: false };
    try {
      const pRes = await fetch('/api/auth/providers');
      if (pRes.ok) providers = await pRes.json();
    } catch {}

    authSection.innerHTML = `
      ${providers.google ? '<a href="/auth/google" class="btn btn-google btn-sm">Gmail</a>' : ''}
      ${providers.emailOtp ? '<button type="button" class="btn btn-google btn-sm" id="openEmailOtpBtn">Email Login</button>' : ''}
      <a href="/auth/discord" class="btn btn-discord btn-sm">Login with Discord</a>
    `;

    const otpBtn = document.getElementById('openEmailOtpBtn');
    const otpModal = document.getElementById('emailOtpModal');
    if (otpBtn && otpModal) {
      otpBtn.addEventListener('click', () => otpModal.classList.remove('hidden'));
    }
    return null;
  }

  const user = data.user;
  authSection.innerHTML = `
    <a href="/profile.html" class="muted" style="text-decoration:none;font-weight:600;">${escapeHtml(user.username)}</a>
    <button class="btn btn-ghost btn-sm" id="logoutBtn">Logout</button>
  `;
  document.getElementById('logoutBtn').addEventListener('click', async () => {
    await fetch('/auth/logout', { method: 'POST', credentials: 'include' });
    window.location.reload();
  });
  return user;
}

function bindEmailOtpModal() {
  const modal = document.getElementById('emailOtpModal');
  if (!modal) return;
  document.getElementById('closeOtpModalBtn')?.addEventListener('click', () => modal.classList.add('hidden'));

  document.getElementById('sendOtpBtn')?.addEventListener('click', async () => {
    const email = document.getElementById('otpEmailInput').value.trim();
    const feedback = document.getElementById('otpFeedback');
    feedback.textContent = '';
    try {
      const res = await fetch('/auth/email/send-otp', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify({ email }),
      });
      const data = await res.json();
      if (!res.ok) {
        feedback.textContent = data.error || 'Failed to send code.';
        feedback.className = 'form-feedback err';
        return;
      }
      document.getElementById('otpVerifyRow').classList.remove('hidden');
      feedback.textContent = '6-digit code sent! Check your Gmail inbox.';
      feedback.className = 'form-feedback ok';
    } catch (err) {
      feedback.textContent = err.message;
      feedback.className = 'form-feedback err';
    }
  });

  document.getElementById('verifyOtpBtn')?.addEventListener('click', async () => {
    const email = document.getElementById('otpEmailInput').value.trim();
    const otp = document.getElementById('otpCodeInput').value.trim();
    const feedback = document.getElementById('otpFeedback');
    try {
      const res = await fetch('/auth/email/verify-otp', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify({ email, otp }),
      });
      const data = await res.json();
      if (!res.ok) {
        feedback.textContent = data.error || 'Invalid code.';
        feedback.className = 'form-feedback err';
        return;
      }
      window.location.reload();
    } catch (err) {
      feedback.textContent = err.message;
      feedback.className = 'form-feedback err';
    }
  });
}

window.HLShared = {
  showToast,
  formatHL,
  escapeHtml,
  renderAvatar,
  initAuthHeader,
  bindEmailOtpModal,
};
