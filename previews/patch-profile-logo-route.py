from pathlib import Path
import sys
p=Path(sys.argv[1])
s=p.read_text(encoding='utf-8')
a="""        width: 124px !important;
        min-width: 124px !important;
        max-width: 124px !important;
        height: 124px !important;
        flex: 0 0 124px !important;
        aspect-ratio: auto;"""
b="""        width: min(100%, 124px);
        height: auto;
        flex: 0 0 auto;
        aspect-ratio: 1;"""
assert s.count(a)==1
s=s.replace(a,b)
a='      function openIdentity(){updateIdentityCard();if(!identityDialog.open)identityDialog.showModal();}'
b='''      function openIdentity(panelId){
        updateIdentityCard();
        if(typeof panelId==="string"&&["identityPanelName","identityPanelLogo","identityPanelTree"].includes(panelId))setIdentityPanel(panelId);
        if(!identityDialog.open)identityDialog.showModal();
      }
      function openRequestedIdentity(){
        const panel=new URLSearchParams(location.search).get("profileTab");
        openIdentity(panel==="logo"?"identityPanelLogo":"identityPanelName");
      }'''
assert s.count(a)==1
s=s.replace(a,b)
s=s.replace('''      if(embeddedProfile){
        openIdentity();''','''      if(embeddedProfile){
        openRequestedIdentity();''')
start=s.index('      if(new URLSearchParams(location.search).get("profile")==="1")')
end=s.index('      const attackEstate=',start)
block=s[start:end]
assert 'openIdentity();' in block
block=block.replace('        openIdentity();','        openRequestedIdentity();')
s=s[:start]+block+s[end:]
p.write_text(s,encoding='utf-8')
