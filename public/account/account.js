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
    form.hidden = true;
    modeButton.hidden = true;
    return;
  }
  document.querySelector('#google').hidden = !config.google;
  if (!config.captcha) {
    document.querySelector('#preview').hidden = config.google;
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
    location.assign('/tree-flight.html');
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
