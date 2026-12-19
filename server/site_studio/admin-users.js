const $ = id => document.getElementById(id);
const status = $('admin-status');
const make = (tag,text,className) => {
  const el=document.createElement(tag);
  if(text)el.textContent=text;
  if(className)el.className=className;
  return el;
};
async function request(path,data) {
  const endpoint=path.startsWith('site-settings')?'/adm/'+path:'/adm/users/'+path;
  const response=await fetch(endpoint,data?{
    method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(data),
  }:{cache:'no-store'});
  const result=await response.json();
  if(!response.ok)throw new Error(result.error||'The request failed.');
  return result;
}
async function generalSettings() {
  const result=await request('site-settings');
  const selected=document.querySelector(`[name="skin"][value="${result.skin}"]`)
    ||document.querySelector('[name="skin"][value="58"]');
  selected.checked=true;
  $('logo-zoom').value=result.logoZoom==='full'?'full':'popup';
}
function button(label,handler) {
  const node=make('button',label);
  node.type='button';
  node.onclick=async()=>{
    node.disabled=true;
    status.textContent='';
    try{await handler();}catch(error){status.textContent=error.message;}
    finally{node.disabled=false;}
  };
  return node;
}
const date=timestamp=>timestamp?new Date(timestamp*1000).toLocaleString():'No recorded activity';
let screen='feeds', support, userQuery=0;
async function users() {
  const revision=++userQuery;
  const result=await request('list?'+new URLSearchParams({q:$('admin-user-search').value}));
  if(revision!==userQuery)return;
  const cards=result.items.map(user=>{
    const card=make('article',null,'admin-user');
    card.append(make('h3',user.name),make('strong',user.email),
      make('small',user.id),
      make('small',[user.blocked?'Blocked':'Active',user.google?'Google':'Email',user.password?'Password configured':'No password',user.points+' LP',user.branch?'Branch '+user.branch:'No branch'].join(' · ')),
      make('small','Last activity: '+date(user.lastSeen)));
    const actions=make('div',null,'admin-actions');
    actions.append(
      button(user.blocked?'Unblock':'Block',async()=>{
        await request('block',{id:user.id,blocked:!user.blocked});
        await users();
        status.textContent=user.blocked?'Account unblocked.':'Account blocked and sessions revoked.';
      }),
      button('Temporary password',async()=>{
        if(!confirm('Set a temporary password and sign out '+user.email+'?'))return;
        const result=await request('reset',{id:user.id});
        const output=make('input');
        output.value=result.temporaryPassword;
        output.readOnly=true;
        output.setAttribute('aria-label','Temporary password');
        status.replaceChildren('Temporary password, valid for 24 hours: ',output);
        output.select();
      }),
      button('Grant test resources',async()=>{
        if(!confirm('Grant maximum test resources to '+user.email+'?'))return;
        await request('resources',{id:user.id});
        status.textContent='Resources added. Sign in again to load the updated balance.';
      }),
      button('Delete',async()=>{
        const email=prompt('Type '+user.email+' to permanently delete this account and its progress.');
        if(email!==user.email)return;
        await request('delete',{id:user.id,confirm:email});
        await users();
        status.textContent='Account deleted.';
      }),
    );
    card.append(actions);
    return card;
  });
  $('admin-users-list').replaceChildren(...cards);
  if(!cards.length)$('admin-users-list').append(make('p','No matching users.'));
}
async function thread(owner,email) {
  support={owner,email};
  const result=await request('support?'+new URLSearchParams({owner}));
  if(screen!=='support'||support?.owner!==owner)return;
  $('admin-support-title').textContent=email;
  $('admin-support-thread').replaceChildren(...result.items.map(item=>{
    const row=make('li');
    row.append(make('strong',item.sender==='support'?'Support':'Traveler'),' · '+date(item.sentAt),make('div',item.body));
    return row;
  }));
  $('admin-support-form').hidden=false;
}
async function supportList() {
  const result=await request('support');
  if(screen!=='support')return;
  $('admin-support-list').replaceChildren(...result.items.map(item=>button(item.email+' · '+item.count,
    ()=>thread(item.id,item.email))));
  if(!result.items.length)$('admin-support-list').append(make('p','No support messages.'));
}
for(const tab of document.querySelectorAll('[data-admin]')) {
  tab.onclick=async()=>{
    screen=tab.dataset.admin;
    for(const other of document.querySelectorAll('[data-admin]')) {
      other.toggleAttribute('aria-current',other===tab);
      $('admin-'+other.dataset.admin).hidden=other!==tab;
    }
    status.textContent='';
    try{
      if(screen==='users')await users();
      if(screen==='support')await supportList();
      if(screen==='general')await generalSettings();
    }catch(error){status.textContent=error.message;}
  };
}
const skinForm=$('site-skin-form');
skinForm.onsubmit=async event=>{
  event.preventDefault();
  const button=skinForm.querySelector('button[type="submit"]');
  const output=$('site-skin-status');
  button.disabled=true;output.textContent='';
  try{
    const result=await request('site-settings',Object.fromEntries(new FormData(skinForm)));
    output.textContent=result.saved?'Settings saved. Refresh open pages to see the changes.':'';
    status.textContent='';
  }catch(error){output.textContent=error.message;}
  finally{button.disabled=false;}
};
let timer;
$('admin-user-search').oninput=()=>{
  clearTimeout(timer);
  timer=setTimeout(()=>users().catch(error=>{status.textContent=error.message;}),180);
};
$('admin-support-form').onsubmit=async event=>{
  event.preventDefault();
  if(!support)return;
  const current=support;
  const form=event.currentTarget;
  const send=form.querySelector('button');
  send.disabled=true;
  try {
    await request('support',{id:current.owner,text:form.elements.text.value});
    form.reset();
    await thread(current.owner,current.email);
    await supportList();
  } catch(error){status.textContent=error.message;}
  finally{send.disabled=false;}
};
