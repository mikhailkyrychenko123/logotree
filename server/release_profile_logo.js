(() => {
  const byId = id => document.getElementById(id);
  const dialog = byId('identityDialog');
  const contact = 'basturmakievua@gmail.com';
  let access;
  let refreshing = false;
  let actionPending = false;

  async function request(action, data) {
    const response = await fetch('/auth/logo-access' + (action ? '/' + action : ''),
      action ? {method:'POST', headers:{'Content-Type':'application/json'}, body:JSON.stringify(data)} : {cache:'no-store'});
    const result = await response.json();
    if (!action && response.status === 401) return {signedIn:false};
    if (!response.ok) throw new Error(result.error || 'Logo access is temporarily unavailable.');
    return result;
  }

  function render() {
    if (!access) return;
    const {signedIn, unlocked, submissionCode, feed, rankBoostAvailable, donationBoosts} = access;
    byId('profileFeedRequest').hidden = !submissionCode;
    const unlock = byId('profileFeedStatus');
    unlock.textContent = !signedIn ? 'Sign in to submit a feed or redeem a code.' :
      !unlocked ? new Intl.NumberFormat('en-US').format(Math.max(0, access.requiredPoints - access.points)) +
        ' LP remaining to unlock feed submissions.' : '';
    if (submissionCode) {
      byId('profileFeedCode').value = submissionCode;
      byId('profileFeedEmail').href = 'mailto:' + contact + '?subject=' +
        encodeURIComponent('Logo Tree feed · ' + submissionCode);
      byId('profileReplaceLogo').href = 'mailto:' + contact + '?subject=' +
        encodeURIComponent('Logo Tree logo replacement · ' + submissionCode);
    }
    byId('profileReplaceLogo').hidden = !(feed && unlocked && submissionCode);
    byId('identityBoostButton').disabled = actionPending || !feed || !(rankBoostAvailable || donationBoosts);
    byId('identityCodeInput').disabled = actionPending || !signedIn;
    byId('identityCodeForm').querySelector('button').disabled = actionPending || !signedIn;
    byId('profileBoostAvailability').textContent = !signedIn ? 'Sign in to use top placements.' :
      !feed ? 'Your logo will appear here after your feed is reviewed and published.' :
      'League placement: ' + (rankBoostAvailable ? '1 available' : '0 available') +
      ' · Donation placements: ' + donationBoosts;
  }

  async function refresh() {
    if (refreshing || actionPending) return;
    refreshing = true;
    try {
      const next = await request();
      if (actionPending) return;
      const current = next.unlocked && !next.submissionCode ? await request('submission', {}) : next;
      if (actionPending) return;
      access = current;
      render();
    } catch (error) {
      byId('profileFeedStatus').textContent = error.message;
    } finally {
      refreshing = false;
    }
  }

  async function perform(action, data, message, success) {
    if (actionPending) return;
    actionPending = true;
    message.textContent = '';
    render();
    try {
      access = await request(action, data);
      message.textContent = success(access);
    } catch (error) {
      message.textContent = error.message;
    } finally {
      actionPending = false;
      render();
      void refresh();
    }
  }

  byId('identityCodeForm').addEventListener('submit', event => {
    event.preventDefault();
    const input = byId('identityCodeInput');
    void perform('redeem', {code:input.value}, byId('identityCodeMessage'), () => {
      input.value = '';
      return 'Code applied. You can submit or replace a logo and use two top placements.';
    });
  });

  byId('identityBoostButton').addEventListener('click', () => {
    void perform('promote', {}, byId('identityBoostMessage'), result => {
      const link = byId('profileViewPromotedLogo');
      link.href = '/game/logo/' + encodeURIComponent(result.feed.id) + '/';
      link.hidden = false;
      return result.placed ? 'Your logo is at the top.' :
        'Your logo is already at the top. No placement was used.';
    });
  });

  new MutationObserver(() => { if (dialog.open) void refresh(); })
    .observe(dialog, {attributes:true, attributeFilter:['open']});
  setInterval(() => { if (dialog.open) void refresh(); }, 3000);
  if (dialog.open) void refresh();
})();
