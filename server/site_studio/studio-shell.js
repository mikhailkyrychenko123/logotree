(() => {
  const workspace=document.querySelector('.workbench');
  const sidebar=document.getElementById('studio-sidebar');
  const toggle=document.querySelector('.game-side-toggle');
  const mobileToggle=document.querySelector('.game-mobile-toggle');
  const backdrop=document.querySelector('.game-side-backdrop');
  const mobile=matchMedia('(max-width:800px), (max-width:960px) and (pointer:coarse)');
  const close=document.createElement('button');
  close.type='button';close.className='drawer-close';close.textContent='Close settings ×';
  sidebar.prepend(close);
  let open=true;
  function setOpen(value,restore=false) {
    open=value;
    workspace.classList.toggle('sidebar-closed',!open);
    workspace.classList.toggle('drawer-open',mobile.matches&&open);
    document.body.classList.toggle('studio-drawer-open',mobile.matches&&open);
    sidebar.inert=!open;
    backdrop.hidden=!(mobile.matches&&open);
    for(const button of [toggle,mobileToggle]) {
      button.setAttribute('aria-expanded',String(open));
      button.setAttribute('aria-label',open?'Close widget settings':'Open widget settings');
    }
    toggle.textContent=open?'‹':'›';
    if(mobile.matches&&open) requestAnimationFrame(()=>{if(open)close.focus();});
    else if(restore)(mobile.matches?mobileToggle:toggle).focus();
  }
  toggle.onclick=()=>setOpen(!open);
  mobileToggle.onclick=()=>setOpen(!open,true);
  close.onclick=backdrop.onclick=()=>setOpen(false,true);
  document.addEventListener('keydown',event=>{
    if(event.key==='Escape'&&open&&mobile.matches)setOpen(false,true);
    if(event.key==='Tab'&&open&&mobile.matches) {
      const focusable=[...sidebar.querySelectorAll('button:not([disabled]),input:not([disabled]),select:not([disabled]),a[href],summary')]
        .filter(element=>element.getClientRects().length&&!element.closest('details:not([open]) > :not(summary)'));
      if(!focusable.length)return;
      if(event.shiftKey&&document.activeElement===focusable[0]){event.preventDefault();focusable.at(-1).focus();}
      else if(!event.shiftKey&&document.activeElement===focusable.at(-1)){event.preventDefault();focusable[0].focus();}
    }
  });
  mobile.addEventListener('change',()=>setOpen(!mobile.matches));
  setOpen(!mobile.matches);
})();
