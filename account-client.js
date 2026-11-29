'use strict';

let account = null;
let accountVersion = 0;
let authMode = 'login';
let authStatus = '';
let authSubmitting = false;
let profileWrites = Promise.resolve();
const remoteNotes = new Map();
const accountChannel = typeof BroadcastChannel === 'function' ? new BroadcastChannel('spectrum-account') : null;

function drawAccountUI() {
  const signedIn = Boolean(account);
  const button = el('account-button');
  button.textContent = account?.username || t('登录 / 注册');
  button.setAttribute('aria-label', signedIn ? t('当前账户：{0}', account.username) : t('登录 / 注册'));
  button.toggleAttribute('data-signed-in', signedIn);
  el('account-title').textContent = t(signedIn ? '账户' : '登录 / 注册');
  el('auth-view').hidden = signedIn;
  el('signed-in-view').hidden = !signedIn;
  el('signed-in-as').textContent = signedIn ? t('当前账户：{0}', account.username) : '';
  el('auth-status').textContent = t(authStatus);
  el('auth-submit').textContent = t(authMode === 'register' ? '注册' : '登录');
  el('auth-submit').disabled = authSubmitting;
  el('logout').disabled = authSubmitting;
  el('profile-scope').textContent = t(signedIn ? '画像会保存到当前账号。' : '访客画像会保存在当前浏览器。');
}

function changeAuthMode(mode) {
  authMode = mode;
  authStatus = '';
  const password = el('auth-form').elements.password;
  password.value = '';
  password.autocomplete = mode === 'register' ? 'new-password' : 'current-password';
  if (mode === 'register') password.minLength = 15;
  else password.removeAttribute('minlength');
  el('registration-hint').hidden = mode !== 'register';
  for (const button of el('auth-modes').querySelectorAll('button')) button.setAttribute('aria-pressed',String(button.dataset.auth === mode));
  drawAccountUI();
}

function applyAccount(data) {
  if ((data.account?.id ?? null) === (account?.id ?? null)) return;
  account = data.account;
  accountVersion += 1;
  remoteNotes.clear();
  if (account) {
    customProfile = data.profile;
    profile = data.choice === 'custom' && !customProfile ? 'tf' : data.choice;
  } else {
    setGuestProfile();
  }
  model = {configured:false};
  clearFeed();
  renderedId = null;
  renderedDetail = '';
  if (el('profile-dialog').open) el('profile-dialog').close();
  if (el('model-dialog').open) el('model-dialog').close();
  el('model-form').reset();
  drawAccountUI();
  draw();
  void sync();
  void refreshModel();
  document.dispatchEvent(new Event('spectrum:account'));
}

async function refreshAccount() {
  const version = accountVersion;
  try {
    const data = await radarApi('account');
    if (version === accountVersion) applyAccount(data);
  } catch {
    // The guest demo continues when the account service is unavailable.
  }
}

function accountFailure(error) {
  if (error.code === 'sign_in_required' || error.code === 'account_changed') void refreshAccount();
  return t(error.message);
}

async function saveAccountProfile(update) {
  const version = accountVersion;
  const request = profileWrites.catch(() => {}).then(async () => {
    if (version !== accountVersion) return false;
    try {
      await radarApi('account/profile',{...update,owner:account.id});
      return version === accountVersion;
    } catch (error) {
      if (version !== accountVersion) return false;
      throw error;
    }
  });
  profileWrites = request;
  return request;
}

async function finishAuthentication(mode, fields) {
  if (authSubmitting) return;
  authSubmitting = true;
  authStatus = '';
  drawAccountUI();
  try {
    const data = await radarApi('account/' + mode, fields);
    applyAccount(data);
    accountChannel?.postMessage('session-changed');
    el('auth-form').reset();
    el('account-dialog').close();
  } catch (error) {
    authStatus = error.message;
  } finally {
    authSubmitting = false;
    drawAccountUI();
  }
}

function initAccountUI() {
  el('account-button').addEventListener('click', () => {
    if (filePreview) {
      location.assign(liveDemo + (location.hash || '#radar'));
      return;
    }
    const dialog = el('account-dialog');
    authStatus = '';
    if (!account) changeAuthMode('login');
    drawAccountUI();
    showSpectrumDialog(dialog,el('account-button'));
    if (!account) el('auth-form').elements.username.focus();
  });
  el('close-account').addEventListener('click', () => el('account-dialog').close());
  el('account-dialog').addEventListener('close', () => {
    if (!el('account-dialog').open) el('auth-form').elements.password.value = '';
  });
  el('auth-modes').addEventListener('click',event => {
    const button = event.target.closest('[data-auth]');
    if (button && !authSubmitting) changeAuthMode(button.dataset.auth);
  });
  el('auth-form').addEventListener('submit',event => {
    event.preventDefault();
    const form = event.currentTarget;
    const fields = {username:form.elements.username.value, password:form.elements.password.value};
    void finishAuthentication(authMode,fields);
  });
  el('logout').addEventListener('click',() => { void finishAuthentication('logout',{}); });
  accountChannel?.addEventListener('message',event => {
    if (event.data === 'session-changed') void refreshAccount();
  });
  drawAccountUI();
  if (!filePreview) return refreshAccount();
}
