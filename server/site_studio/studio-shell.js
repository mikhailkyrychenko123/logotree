const ruler=document.querySelector('.wb-sheet-ruler');
const sidebar=document.querySelector('#studio-sidebar');
if(sidebar){
  sidebar.hidden=false;
  sidebar.removeAttribute('aria-hidden');
  sidebar.querySelector('[data-section="overview"]')?.remove();
  const build=document.querySelector('#studio-build-settings');
  const fine=document.querySelector('#fine-settings');
  for(const panel of [build,fine]){
    if(!panel)continue;
    panel.removeAttribute('name');
    panel.open=true;
    sidebar.append(panel);
  }
  const buildGrid=build?.querySelector('.widget-build-grid');
  const dynamicContent=document.createElement('section');
  dynamicContent.className='studio-content-dynamic';
  for(const selector of ['#occasion-settings','#text-settings']){
    const control=document.querySelector(selector);
    if(control)dynamicContent.append(control);
  }
  const feedControl=sidebar.querySelector('.widget-feed');
  if(dynamicContent.childElementCount&&feedControl)buildGrid.insertBefore(dynamicContent,feedControl);
  sidebar.querySelectorAll('.fine-section[name]').forEach(section=>section.removeAttribute('name'));
  const sheetHead=document.createElement('div');
  sheetHead.className='studio-editor-sheet-head';
  sheetHead.innerHTML='<strong>Widget editor</strong><button type="button" aria-label="Close widget settings">×</button>';
  sheetHead.querySelector('button').onclick=()=>document.querySelector('.wb-side-toggle')?.click();
  const settingsTabs=document.createElement('nav');
  settingsTabs.className='studio-mobile-settings-tabs';
  settingsTabs.setAttribute('aria-label','Widget settings');
  const tabNames=[['format','Format'],['content','Content'],['layout','Layout'],['appearance','Appearance']];
  let activeSettingsTab='format';
  const fineSections=[...sidebar.querySelectorAll('.fine-section')];
  function selectSettingsTab(name){
    activeSettingsTab=name;
    const mobile=matchMedia('(max-width: 800px)').matches;
    sidebar.dataset.editorTab=name;
    settingsTabs.querySelectorAll('button').forEach(button=>button.setAttribute('aria-pressed',String(button.dataset.tab===name)));
    const groups={
      format:[sidebar.querySelector('.widget-format')],
      content:[sidebar.querySelector('.studio-content-dynamic'),sidebar.querySelector('.widget-feed'),sidebar.querySelector('.widget-photo')],
      layout:fineSections.slice(0,2),
      appearance:fineSections.slice(2)
    };
    const all=[sidebar.querySelector('.widget-format'),sidebar.querySelector('.studio-content-dynamic'),sidebar.querySelector('.widget-feed'),sidebar.querySelector('.widget-photo'),...fineSections].filter(Boolean);
    all.forEach(item=>item.classList.toggle('studio-tab-hidden',mobile&&!groups[name].includes(item)));
    build?.classList.toggle('studio-tab-hidden',mobile&&!['format','content'].includes(name));
    fine?.classList.toggle('studio-tab-hidden',mobile&&!['layout','appearance'].includes(name));
    if(mobile){
      if(build)build.open=['format','content'].includes(name);
      if(fine)fine.open=['layout','appearance'].includes(name);
      fineSections.forEach((section,index)=>section.open=(name==='layout'&&index<2)||(name==='appearance'&&index>=2));
    }else{
      build?.classList.remove('studio-tab-hidden');fine?.classList.remove('studio-tab-hidden');
      all.forEach(item=>item.classList.remove('studio-tab-hidden'));
      if(build)build.open=true;if(fine)fine.open=true;
    }
  }
  for(const [key,label] of tabNames){
    const button=document.createElement('button');
    button.type='button';button.dataset.tab=key;button.textContent=label;
    button.setAttribute('aria-pressed',String(key===activeSettingsTab));
    button.onclick=()=>selectSettingsTab(key);
    settingsTabs.append(button);
  }
  sidebar.prepend(settingsTabs);
  sidebar.prepend(sheetHead);
  selectSettingsTab(activeSettingsTab);
  matchMedia('(max-width: 800px)').addEventListener('change',()=>selectSettingsTab(activeSettingsTab));
  document.querySelector('.studio-stage-controls')?.remove();
}
if(ruler){
  ruler.replaceChildren();
  ruler.setAttribute('role','tablist');
  ruler.setAttribute('aria-label','Logo Tree pages');
  const pages=[
    ['Logo Game','game','/game/'],
    ['Logo Tree','tree','/logotree.html'],
    ['Free for Your Site','make','/free-for-your-site/'],
  ];
  const tabIcons={
    game:'<path d="M7 8h10a4 4 0 0 1 3.8 5l-.9 3a2 2 0 0 1-3.2 1l-2.2-1.7h-5L7.3 17a2 2 0 0 1-3.2-1l-.9-3A4 4 0 0 1 7 8Zm1 3v4m-2-2h4m6-1h.01M18 14h.01"/>',
    tree:'<path d="M12 21V9m0 7C5 16 3 13 3 8c5 0 9 3 9 8Zm0 0c7 0 9-3 9-8-5 0-9 3-9 8Zm0-8c-3-2-3-5 0-7 3 2 3 5 0 7ZM8 22h8"/>',
    make:'<path d="m8 8-5 4 5 4m8-8 5 4-5 4m-3-7-2 6"/>'
  };
  for(const [label,mode,href] of pages){
    const button=document.createElement('button');
    button.type='button';button.className='wb-mode-tab';button.dataset.mode=mode;
    button.innerHTML='<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">'+tabIcons[mode]+'</svg><span></span>';
    button.querySelector('span').textContent=label;
    button.setAttribute('role','tab');
    button.setAttribute('aria-selected',String(mode==='make'));
    if(mode==='make')button.tabIndex=0;
    button.onclick=()=>location.assign(href);
    ruler.append(button);
  }
  const mobileFooter=document.createElement('nav');
  mobileFooter.className='wb-mobile-mode-footer';
  mobileFooter.setAttribute('aria-label','Logo Tree pages');
  for(const [label,mode,href] of pages){
    const button=document.createElement('button');
    button.type='button';button.className='wb-mode-tab';button.dataset.mode=mode;
    button.innerHTML='<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">'+tabIcons[mode]+'</svg><span></span>';
    button.querySelector('span').textContent=label;
    if(mode==='make')button.setAttribute('aria-current','page');
    button.onclick=()=>location.assign(href);
    mobileFooter.append(button);
  }
  document.body.append(mobileFooter);
}
