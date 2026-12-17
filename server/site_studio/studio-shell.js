const ruler=document.querySelector('.wb-sheet-ruler');
const sidebar=document.querySelector('#studio-sidebar');
if(sidebar){
  sidebar.hidden=false;
  sidebar.removeAttribute('aria-hidden');
  const build=document.querySelector('#studio-build-settings');
  const fine=document.querySelector('#fine-settings');
  for(const panel of [build,fine]){
    if(!panel)continue;
    panel.removeAttribute('name');
    panel.open=true;
    sidebar.append(panel);
  }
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
