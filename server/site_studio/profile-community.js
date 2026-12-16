(() => {
  const dialog=document.getElementById('identityDialog');
  const panel=document.getElementById('identityPanelMessages');
  if(!dialog||!panel)return;
  const $=name=>document.getElementById('social'+name);
  const base='/auth/social/';
  let peer='',owner='',view='messages',me='',busy=false;
  const make=(tag,text,cls)=>{const node=document.createElement(tag);if(text)node.textContent=text;if(cls)node.className=cls;return node;};
  const setStatus=text=>{
    const node=$('Status');node.replaceChildren();if(!text)return;node.append(document.createTextNode(text));
    if(/sign in/i.test(text)){const link=make('a','Open account');link.href='/account/';link.target='_top';link.style.marginLeft='5px';node.append(link);}
  };
  const request=async(path,data)=>{
    const response=await fetch(base+path,data?{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(data)}:{cache:'no-store'});
    const result=await response.json();if(!response.ok)throw new Error(result.error||'Request failed.');return result;
  };
  const when=stamp=>stamp?new Date(stamp*1000).toLocaleString():'No activity yet';
  const button=(text,action,cls='')=>{const node=make('button',text,cls);node.type='button';node.addEventListener('click',action);return node;};
  function unreadBadge(count){const badge=document.getElementById('identityMessagesUnread');badge.textContent=count?String(count):'';badge.hidden=!count;document.getElementById('identityTabMessages')?.setAttribute('aria-label',count?`Messages, ${count} unread`:'Messages');}
  function signedOut(message='Sign in to use messages and support.'){
    $('Contacts').replaceChildren();$('Thread').replaceChildren();$('ThreadTitle').textContent='Sign in to message';$('Presence').textContent='Sign in to find travelers, send messages and contact support.';
    $('Send').hidden=true;$('Block').hidden=true;unreadBadge(0);setStatus(message);
  }
  async function refreshContacts(){
    if(view!=='messages'||!dialog.open)return;
    const list=$('Contacts');list.replaceChildren();
    let result;
    try{result=await request('contacts?'+new URLSearchParams({q:$('FindTraveler').value}));}
    catch(error){if(/sign in/i.test(error.message)){signedOut(error.message);return;}throw error;}
    me=result.me;
    for(const person of result.items){
      const row=button(person.name,()=>{peer=person.id;void thread(peer);},'profile-social-contact'+(peer===person.id?' selected':''));
      row.dataset.peer=person.id;
      row.dataset.name=person.name;
      row.append(make('small',person.online?'Online':'Last seen '+when(person.lastSeen)));
      if(person.unread){const badge=make('span',String(person.unread),'profile-social-count');row.append(badge);}
      list.append(row);
    }
    unreadBadge(result.unreadTotal);
  }
  async function thread(target){
    peer=target;
    try{
      const result=await request('messages?'+new URLSearchParams({peer:target}));me=result.me;
      $('ThreadTitle').textContent=target==='support'?'Logo Tree support':[...$('Contacts').children].find(row=>row.dataset.peer===target)?.dataset.name||'Traveler messages';
      $('Presence').textContent=target==='support'?'We usually reply as soon as we can.':[...$('Contacts').children].find(row=>row.dataset.peer===target)?.querySelector('small')?.textContent||'';
      const list=$('Thread');list.replaceChildren(...result.items.map(item=>{const line=make('li',item.body,item.sender===me?'mine':'');line.append(make('small',when(item.sentAt)));return line;}));list.scrollTop=list.scrollHeight;
      $('Block').hidden=target==='support';$('Block').textContent=result.blocked?'Unblock':'Block';$('Block').onclick=async()=>{try{await request('block',{peer:target,blocked:!result.blocked});await thread(target);}catch(error){setStatus(error.message);}};
      $('Send').hidden=!!result.blocked;
      if(target!=='support')await refreshContacts();
      else unreadBadge((await request('contacts')).unreadTotal);
      setStatus('');
    }catch(error){if(/sign in/i.test(error.message))signedOut(error.message);else{setStatus(error.message);$('Thread').replaceChildren();$('Send').hidden=true;}}
  }
  function showView(next){
    view=next;owner='';$('Inbox').hidden=next==='offices';$('Offices').hidden=next!=='offices';
    for(const tab of panel.querySelectorAll('[data-social-view]'))tab.setAttribute('aria-pressed',String(tab.dataset.socialView===next));
    $('ContactList').hidden=next==='support';
    if(next==='support'){peer='support';void thread('support');}
    else if(next==='messages'){peer='';$('ThreadTitle').textContent='Choose a traveler';$('Presence').textContent='';$('Thread').replaceChildren();$('Send').hidden=true;void refreshContacts();}
    else void loadOffices('');
  }
  async function loadOffices(rival=''){
    view='offices';owner=rival;$('OfficeTitle').textContent='Your offices';$('OfficeList').replaceChildren(make('p','Loading offices…'));
    try{
      const data=await request('offices?'+new URLSearchParams({peer:rival}));if(view!=='offices'||owner!==rival)return;
      const own=data.owner.id===data.me;$('OfficeTitle').textContent=own?'Your offices':data.owner.name+' · Offices';
      const list=$('OfficeList');list.replaceChildren();
      if(!data.items.length)list.append(make('p','No offices are available.'));
      for(const office of data.items){
        const card=make('article',null,'profile-social-office'+(office.captor?' captured':''));card.append(make('strong',office.label),make('p',office.guards+' guards · '+office.mines+' mines · '+office.nets+' nets'));
        const actions=make('div',null,'profile-social-actions');
        if(office.captor){const captor=office.captor;card.append(make('p','Captured by '+captor.name+(captor.branch?' · Branch '+captor.branch:'')));actions.append(button('View their offices',()=>void loadOffices(captor.id)),button('Message',()=>{showView('messages');peer=captor.id;void thread(captor.id);}));}
        if((own&&office.captor)||(!own&&!office.captor))actions.append(button(own?'Reclaim office':'Raid office',async event=>{
          event.currentTarget.disabled=true;try{const result=await request('raid',{peer:data.owner.id,office:office.id});setStatus(result.won?(result.reclaimed?'Office reclaimed.':'Office captured.'):'Raid repelled.');await loadOffices(rival);}catch(error){setStatus(error.message);event.currentTarget.disabled=false;}
        }));
        if(own&&!office.captor){const link=make('a','Open office');link.href='/game/office/'+(office.id.startsWith('conquered-')?'?estate='+encodeURIComponent(office.id.slice(10)):'');actions.append(link);}
        card.append(actions);list.append(card);
      }
      if(!own)list.prepend(button('Message '+data.owner.name,()=>{showView('messages');peer=data.owner.id;void thread(data.owner.id);}));
      setStatus('');
    }catch(error){$('OfficeList').replaceChildren();if(/sign in/i.test(error.message))signedOut(error.message);else setStatus(error.message);}
  }
  $('Send').addEventListener('submit',async event=>{
    event.preventDefault();const input=$('Message');const send=$('Send').querySelector('button');if(!peer||busy)return;
    busy=true;send.disabled=true;try{await request('messages',{peer,text:input.value});input.value='';await thread(peer);}catch(error){setStatus(error.message);}finally{busy=false;send.disabled=false;}
  });
  panel.querySelectorAll('[data-social-view]').forEach(tab=>tab.addEventListener('click',()=>showView(tab.dataset.socialView)));
  let searchTimer;
  $('FindTraveler').addEventListener('input',()=>{clearTimeout(searchTimer);searchTimer=setTimeout(()=>void refreshContacts(),180);});
  const profileTab=document.getElementById('identityTabMessages');
  document.getElementById('identityOpenMessages').addEventListener('click',()=>profileTab.click());
  document.getElementById('identityOpenSupport').addEventListener('click',()=>{
    profileTab.click();panel.querySelector('[data-social-view="support"]').click();
  });
  function activateFromRoute(){
    if(panel.hidden)return;
    const query=new URLSearchParams(location.search);peer=query.get('peer')||'';owner=query.get('rival')||'';
    const initial=query.get('view')||(location.hash==='#support'?'support':'messages');
    if(initial==='offices')void loadOffices(owner);else if(initial==='support')showView('support');else{showView('messages');if(peer)void thread(peer);}
  }
  profileTab.addEventListener('click',activateFromRoute);
  new MutationObserver(activateFromRoute).observe(panel,{attributes:true,attributeFilter:['hidden']});
  const updateUnread=()=>{
    if(!dialog.open||document.hidden)return;
    request('contacts').then(result=>unreadBadge(result.unreadTotal)).catch(error=>{if(/sign in/i.test(error.message)&&!panel.hidden)signedOut(error.message);});
  };
  new MutationObserver(updateUnread).observe(dialog,{attributes:true,attributeFilter:['open']});
  updateUnread();
  setInterval(()=>{if(!document.hidden&&dialog.open){request('contacts').then(result=>unreadBadge(result.unreadTotal)).catch(error=>{if(/sign in/i.test(error.message)&&!panel.hidden)signedOut(error.message);});if(view==='messages')void refreshContacts();if(peer&&(view==='messages'||view==='support'))void thread(peer);}},15000);
})();
