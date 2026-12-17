fetch('/auth/site-skin', {cache:'no-store'})
  .then(response => response.ok ? response.json() : null)
  .then(settings => {
    if (settings?.skin === '58' || settings?.skin === 'current') {
      document.body.dataset.siteSkin = settings.skin;
    }
  })
  .catch(() => {});
