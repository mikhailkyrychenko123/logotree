const form = document.querySelector('#credentials');
const submit = document.querySelector('#submit');
const status = document.querySelector('#status');
const dialog = document.querySelector('#auth-dialog');
const tabs = document.querySelector('#auth-tabs');
let mode = 'register';
let config = {};
let widget;
let pending = false;
let captchaRequested = false;

function message(text) {
  status.textContent = text;
  status.hidden = !text;
}

function render() {
  if (config.signedIn) {
    document.querySelector('#account-heading').textContent = 'Welcome back';
    return;
  }
  const registration = mode === 'register';
  document.querySelector('#tab-login').setAttribute('aria-selected', String(!registration));
  document.querySelector('#tab-register').setAttribute('aria-selected', String(registration));
  document.querySelector('#account-heading').textContent = registration ? 'Create your account' : 'Welcome back';
  submit.textContent = registration ? 'Create account' : 'Sign in';
  form.elements.password.autocomplete = registration ? 'new-password' : 'current-password';
  form.elements.password.minLength = registration ? 12 : 1;
  submit.disabled = pending || !config.captcha || widget === undefined;
}

function renderCaptcha() {
  if (!dialog.open || !config.captcha || widget !== undefined || !window.grecaptcha?.render) return;
  try {
    widget = window.grecaptcha.render('captcha', {
      sitekey: config.captcha,
      size: window.matchMedia('(max-width: 375px)').matches ? 'compact' : 'normal'
    });
    render();
  } catch {
    message('The security check could not load. Close this window and try again.');
  }
}

function loadCaptcha() {
  if (!dialog.open || !config.captcha || captchaRequested) return;
  captchaRequested = true;
  window.renderLogoTreeCaptcha = renderCaptcha;
  const script = document.createElement('script');
  script.async = true;
  script.defer = true;
  script.src = 'https://www.google.com/recaptcha/api.js?onload=renderLogoTreeCaptcha&render=explicit';
  script.onerror = () => message('The security check could not load. Reload to try again.');
  document.head.append(script);
}

function setMode(next) {
  if (next !== 'login' && next !== 'register') return;
  mode = next;
  form.elements.password.value = '';
  message('');
  if (widget !== undefined && window.grecaptcha) window.grecaptcha.reset(widget);
  render();
}

function openAuth(next = 'login') {
  setMode(next);
  if (!dialog.open) dialog.showModal();
  if (config.signedIn) return;
  loadCaptcha();
  renderCaptcha();
}

document.querySelectorAll('[data-open-auth]').forEach(button => {
  button.addEventListener('click', () => {
    document.querySelector('#mobile-menu').hidden = true;
    document.querySelector('#mobile-menu-open').setAttribute('aria-expanded', 'false');
    openAuth(button.dataset.openAuth);
  });
});

document.querySelectorAll('.auth-tab').forEach(button => {
  button.addEventListener('click', () => setMode(button.dataset.mode));
});

document.querySelector('#auth-close').addEventListener('click', () => dialog.close());
dialog.addEventListener('click', event => {
  if (event.target === dialog) dialog.close();
});

document.querySelector('#toggle-password').addEventListener('click', event => {
  const input = form.elements.password;
  const reveal = input.type === 'password';
  input.type = reveal ? 'text' : 'password';
  event.currentTarget.setAttribute('aria-label', reveal ? 'Hide password' : 'Show password');
});

const params = new URLSearchParams(location.search);
if (params.get('error') === 'google') message('Google sign-in could not be completed. Please try again.');

async function initialize() {
  const response = await fetch('/auth/config', {cache: 'no-store'});
  if (!response.ok) throw new Error('Account service is temporarily unavailable.');
  config = await response.json();
  document.querySelector('#google').hidden = !config.google;
  if (config.signedIn) {
    document.querySelector('#account-heading').textContent = 'Welcome back';
    document.querySelector('#auth-tabs').hidden = true;
    document.querySelector('.auth-intro').textContent = 'Your flight and progress are ready.';
    document.querySelector('#auth-divider').hidden = true;
    document.querySelector('#destinations').hidden = false;
    document.querySelector('#account-actions').hidden = false;
    document.querySelector('#password-settings').hidden = !config.hasPassword;
    document.querySelector('#google-password-note').hidden = !!config.hasPassword;
    document.querySelector('#google').hidden = true;
    form.hidden = true;
    document.querySelector('#play-label').textContent = 'Continue Playing';
    document.querySelector('.header-signin').textContent = 'My account';
    document.querySelector('.header-create').hidden = true;
    document.querySelector('.mobile-menu>div button:last-child').hidden = true;
  } else {
    document.querySelector('#google').hidden = !config.google;
    if (!config.captcha) {
      message(config.google ? 'Use Google sign-in while email access is being configured.' : 'Email sign-in is being configured.');
    }
    if (dialog.open) loadCaptcha();
  }
  render();
}

document.querySelector('#logout').addEventListener('click', async () => {
  try {
    const response = await fetch('/auth/logout', {method: 'POST'});
    if (!response.ok) throw new Error();
    location.assign('/');
  } catch {
    message('Could not log out. Please try again.');
  }
});

document.querySelector('#change-password').addEventListener('submit', async event => {
  event.preventDefault();
  const passwordForm = event.currentTarget;
  const {newPassword, confirmPassword} = Object.fromEntries(new FormData(passwordForm));
  if (newPassword !== confirmPassword) return message('The new passwords do not match.');
  const button = passwordForm.querySelector('button');
  if (button.disabled) return;
  button.disabled = true;
  message('');
  try {
    const response = await fetch('/auth/change-password', {
      method: 'POST', headers: {'Content-Type': 'application/json'},
      body: JSON.stringify({newPassword})
    });
    if (!response.ok) {
      const data = await response.json();
      throw new Error(data.error || 'Could not change your password.');
    }
    passwordForm.reset();
    document.querySelector('#password-settings').open = false;
    message('Password changed. Your other sessions have been signed out.');
  } catch (error) {
    message(error.message);
  } finally {
    button.disabled = false;
  }
});

form.addEventListener('submit', async event => {
  event.preventDefault();
  if (pending || widget === undefined) return;
  const captcha = window.grecaptcha.getResponse(widget);
  if (!captcha) return message('Complete the security check first.');
  pending = true;
  render();
  message('');
  try {
    const {email, password} = Object.fromEntries(new FormData(form));
    const response = await fetch('/auth/' + mode, {
      method: 'POST', headers: {'Content-Type': 'application/json'},
      body: JSON.stringify({email, password, captcha})
    });
    if (!response.ok) {
      const data = await response.json();
      throw new Error(data.error || 'Sign-in failed.');
    }
    location.assign('/game/');
  } catch (error) {
    message(error.message);
    if (widget !== undefined && window.grecaptcha) window.grecaptcha.reset(widget);
  } finally {
    pending = false;
    render();
  }
});

render();
initialize().then(() => {
  if (params.get('error') === 'google' || params.get('open') === 'login') openAuth('login');
}).catch(error => message(error.message));
