const form = document.querySelector('#credentials');
const submit = document.querySelector('#submit');
const status = document.querySelector('#status');
const modeButton = document.querySelector('#switch');
let mode = 'register';
let config = {};
let widget;
let pending = false;

function message(text) {
  status.textContent = text;
  status.hidden = !text;
  if (text) status.scrollIntoView({block:'nearest'});
}
function render() {
  const registration = mode === 'register';
  document.querySelector('#account-heading').textContent = registration ? 'Create account' : 'Log in';
  modeButton.textContent = registration ? 'Log in' : 'Create account';
  submit.textContent = registration ? 'Sign up' : 'Log in';
  form.elements.password.autocomplete = registration ? 'new-password' : 'current-password';
  form.elements.password.minLength = registration ? 12 : 1;
  submit.disabled = pending || !config.captcha || widget === undefined;
}
modeButton.onclick = () => {
  mode = mode === 'register' ? 'login' : 'register';
  form.elements.password.value = '';
  render();
};
const params = new URLSearchParams(location.search);
if (params.get('error') === 'google') message('Google sign-in could not be completed. Please try again.');

async function initialize() {
  const response = await fetch('/auth/config', {cache:'no-store'});
  if (!response.ok) throw new Error('Account service is temporarily unavailable.');
  config = await response.json();
  if (config.signedIn) {
    document.querySelector('#account-heading').textContent = 'Welcome back';
    document.querySelector('#destinations').hidden = false;
    document.querySelector('#account-actions').hidden = false;
    document.querySelector('#password-settings').hidden = !config.hasPassword;
    document.querySelector('#google-password-note').hidden = config.hasPassword;
    form.hidden = true;
    modeButton.hidden = true;
    return;
  }
  document.querySelector('#google').hidden = !config.google;
  if (!config.captcha) {
    message(config.google ? 'Continue with Google while email sign-in is being configured.' : 'Account sign-in is being configured.');
    return;
  }
  const script = document.createElement('script');
  window.renderLogoTreeCaptcha = () => {
    widget = window.grecaptcha.render('captcha', {
      sitekey:config.captcha,
      size:window.matchMedia('(max-width: 375px)').matches ? 'compact' : 'normal'
    });
    render();
  };
  script.src = 'https://www.google.com/recaptcha/api.js?onload=renderLogoTreeCaptcha&render=explicit';
  script.onerror = () => message('The security check could not load. Reload to try again.');
  document.head.append(script);
}
document.querySelector('#logout').onclick = async () => {
  try {
    const response = await fetch('/auth/logout', {method:'POST'});
    if (!response.ok) throw new Error();
    location.assign('/');
  } catch {
    message('Could not log out. Please try again.');
  }
};
document.querySelector('#change-password').onsubmit = async event => {
  event.preventDefault();
  const passwordForm = event.currentTarget;
  const {currentPassword, newPassword, confirmPassword} = Object.fromEntries(new FormData(passwordForm));
  if (newPassword !== confirmPassword) return message('The new passwords do not match.');
  const button = passwordForm.querySelector('button');
  if (button.disabled) return;
  button.disabled = true;
  message('');
  try {
    const response = await fetch('/auth/change-password', {
      method:'POST', headers:{'Content-Type':'application/json'},
      body:JSON.stringify({currentPassword, newPassword})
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
};
form.onsubmit = async event => {
  event.preventDefault();
  if (pending || widget === undefined) return;
  const captcha = window.grecaptcha.getResponse(widget);
  if (!captcha) return message('Complete the security check first.');
  pending = true;
  render();
  message('');
  try {
    const {email,password} = Object.fromEntries(new FormData(form));
    const response = await fetch('/auth/' + mode, {
      method:'POST', headers:{'Content-Type':'application/json'},
      body:JSON.stringify({email,password,captcha})
    });
    if (!response.ok) {
      const data = await response.json();
      throw new Error(data.error || 'Sign-in failed.');
    }
    location.assign('/game/');
  } catch (error) {
    message(error.message);
    window.grecaptcha.reset(widget);
  } finally {
    pending = false;
    render();
  }
};
render();
initialize().catch(error => message(error.message));
