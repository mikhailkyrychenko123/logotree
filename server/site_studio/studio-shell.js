const ruler=document.querySelector('.wb-sheet-ruler');
if(ruler){
  ruler.replaceChildren();
  ruler.setAttribute('role','tablist');
  ruler.setAttribute('aria-label','Logo Tree pages');
  const pages=[
    ['Logo Game','game','/game/'],
    ['Logo Tree','tree','/logotree.html'],
    ['Free for Your Site','make','/free-for-your-site/'],
  ];
  for(const [label,mode,href] of pages){
    const button=document.createElement('button');
    button.type='button';button.className='wb-mode-tab';button.textContent=label;button.dataset.mode=mode;
    button.setAttribute('role','tab');
    button.setAttribute('aria-selected',String(mode==='make'));
    if(mode==='make')button.tabIndex=0;
    button.onclick=()=>location.assign(href);
    ruler.append(button);
  }
  for(const letter of 'DEFGHI'){
    const cell=document.createElement('span');cell.textContent=letter;cell.setAttribute('aria-hidden','true');ruler.append(cell);
  }
}
