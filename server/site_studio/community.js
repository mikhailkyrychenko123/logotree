const id=name=>document.getElementById(name);
const field=document.createElement.bind(document);
const base='/auth/social/';
const route=new URL(location.href);
let me, peer=route.searchParams.get('peer')||'', owner=route.searchParams.get('rival')||'', screen, requestId=0;
const status=id('status');
const report=message=>{status.textContent=message;};
function element(tag,text,className) {
  const entry=field(tag);
  if(text)entry.textContent=text;
  if(className)entry.className=className;
  return entry;
}
async function request(path, data) {
  const response=await fetch(base+path,data?{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(data)}:{cache:'no-store'});
  const result=await response.json();
  if(!response.ok)throw new Error(result.error||'Request failed.');
  return result;
}
function time(ts) {return ts?new Date(ts*1000).toLocaleString():'No activity yet';}
function presence(person) {return person.online?'Online':'Last online: '+time(person.lastSeen);}
function link(label,url) {const a=element('a',label);a.href=url;return a;}
function button(label,action) {const item=element('button',label);item.type='button';item.onclick=action;return item;}
function failure(error) {
  report(error.message);
  if(error.message.startsWith('Sign in'))status.append(' ',link('Open account','/account/'));
}

async function listContacts() {
  if(screen!=='messages')return;
  const search=id('find-traveler').value;
  const result=await request('contacts?'+new URLSearchParams({q:search}));
  if(screen!=='messages'||id('find-traveler').value!==search)return;
  me=result.me;
  const items=result.items.map(person=>{
    const item=button(person.name,()=>void showThread(person.id));
    item.dataset.peer=person.id;
    if(person.id===peer)item.setAttribute('aria-current','true');
    item.append(element('small',presence(person)));
    return item;
  });
  id('contacts').replaceChildren(...items);
}
async function showThread(target, quiet=false) {
  const token=++requestId;
  peer=target;
  if(!target)return;
  try {
    const result=await request('messages?'+new URLSearchParams({peer:target}));
    if(token!==requestId||target!==peer)return;
    me=result.me;
    const selected=[...id('contacts').children].find(item=>item.dataset.peer===target);
    for(const item of id('contacts').children)item.toggleAttribute('aria-current',item===selected);
    id('thread-title').textContent=target==='support'?'Logo Tree support':selected?.firstChild.textContent||'Traveler messages';
    id('thread-presence').textContent=selected?.querySelector('small')?.textContent||'';
    const thread=id('thread');
    const stamp=result.items.map(item=>item.id).join(',');
    if(thread.dataset.stamp!==stamp||thread.dataset.peer!==target) {
      thread.dataset.stamp=stamp;thread.dataset.peer=target;
      thread.replaceChildren(...result.items.map(item=>{
        const row=element('li',item.body,item.sender===me?'mine':'');
        row.append(element('small',time(item.sentAt)));
        return row;
      }));
      thread.scrollTop=thread.scrollHeight;
    }
    const block=id('block');
    block.hidden=target==='support';
    block.textContent=result.blocked?'Unblock':'Block';
    block.onclick=async()=>{
      try {await request('block',{peer:target,blocked:!result.blocked});await showThread(target);}
      catch(error){failure(error);}
    };
    id('send').hidden=result.blocked;
    if(!quiet)report('');
  } catch(error){failure(error);}
}

async function showInbox(support=false) {
  screen=support?'support':'messages';
  owner='';
  id('inbox').hidden=false;
  id('inbox').classList.toggle('support',support);
  id('inbox').querySelector('aside').hidden=support;
  id('offices').hidden=true;
  id('send').hidden=true;
  id('block').hidden=true;
  id('thread').replaceChildren();
  delete id('thread').dataset.peer;
  id('thread-title').textContent='Choose a traveler';
  if(support)peer='support';
  else if(peer==='support')peer='';
  try {
    await listContacts();
    if(peer)await showThread(peer);
  } catch(error){failure(error);}
}

async function showOffices(rival='') {
  screen='offices';owner=rival;
  requestId++;
  id('inbox').hidden=true;
  id('offices').hidden=false;
  try{
    const data=await request('offices?'+new URLSearchParams({peer:rival}));
    if(screen!=='offices'||owner!==rival)return;
    me=data.me;
    const own=data.owner.id===me;
    id('office-title').textContent=own?'Your offices':data.owner.name+' · Offices';
    const list=id('office-list');
    list.replaceChildren();
    if(!data.items.length)list.append(element('p','No offices are available.'));
    for(const office of data.items) {
      const card=element('article',null,'office-card'+(office.captor?' captured':''));
      card.append(element('strong',office.label),element('p',office.guards+' guards · '+office.mines+' mines · '+office.nets+' nets'));
      const actions=element('div',null,'office-actions');
      if(office.captor) {
        const captor=office.captor;
        card.append(element('p','Captured by '+captor.name+(captor.branch?' · Branch '+captor.branch:'')));
        actions.append(link('View captor’s offices','?rival='+encodeURIComponent(captor.id)));
        actions.append(button('Write to captor',()=>{peer=captor.id;void showInbox();}));
      }
      if((own&&office.captor)||(!own&&!office.captor)) {
        const raid=button(own?'Reclaim your office':'Raid this office',async()=>{
          raid.disabled=true;
          try {
            const result=await request('raid',{peer:data.owner.id,office:office.id});
            await showOffices(rival);
            report(result.won?(result.reclaimed?'Office reclaimed.':'Office captured.'):'Raid repelled.');
          } catch(error){failure(error);raid.disabled=false;}
        });
        actions.append(raid);
      }
      if(own&&!office.captor) {
        const url=new URL('/game/office/',location.origin);
        if(office.id.startsWith('conquered-'))url.searchParams.set('estate',office.id.slice(10));
        actions.append(link('Open office',url.href));
      }
      card.append(actions);
      list.append(card);
    }
    if(!own)list.prepend(button('Message '+data.owner.name,()=>{peer=data.owner.id;void showInbox();}));
    report('');
  }catch(error){failure(error);}
}

id('send').onsubmit=async event=>{
  event.preventDefault();
  const text=id('message');
  const target=peer;
  if(!target)return;
  const send=id('send').querySelector('button');
  send.disabled=true;
  try {
    await request('messages',{peer:target,text:text.value});
    text.value='';
    if(peer===target)await showThread(target);
  }catch(error){failure(error);}
  finally {send.disabled=false;}
};
id('show-messages').onclick=()=>void showInbox();
id('show-support').onclick=()=>void showInbox(true);
id('show-offices').onclick=()=>void showOffices();
let searchTimer;
id('find-traveler').oninput=()=>{
  clearTimeout(searchTimer);
  searchTimer=setTimeout(()=>listContacts().catch(failure),180);
};
setInterval(()=>{
  if(document.hidden)return;
  if(screen==='messages')listContacts().catch(failure);
  if((screen==='messages'||screen==='support')&&peer)void showThread(peer,true);
},12000);
if(owner)void showOffices(owner);
else if(route.hash==='#offices')void showOffices();
else void showInbox(route.hash==='#support');
