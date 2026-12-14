from pathlib import Path
import sys
p=Path(sys.argv[1])
s=p.read_text(encoding='utf-8')
def swap(a,b):
    global s
    assert s.count(a)==1,a
    s=s.replace(a,b)
def between(a,b,value):
    global s
    start=s.index(a)
    end=s.index(b,start)
    s=s[:start]+value+s[end:]
swap('</head>','<link rel="stylesheet" href="./traveler-profile.css">\n</head>')
start=s.index('      <section id="identityPanelCode"')
end=s.index('      </section>', start)+len('      </section>\n')
code=s[s.index('        <form id="identityCodeForm"',start):s.index('        <button id="identityUnlockButton"',start)]
s=s[:start]+s[end:]
s="\n".join(line for line in s.split("\n") if 'id="identityTabCode"' not in line)
swap('      <nav class="identity-tabs"', '''      <details class="profile-access"><summary>Have an access code?</summary>
        <p>Use a personal access code to unlock avatar uploads and manage an approved logo.</p>
'''+code+'''      </details>
      <nav class="identity-tabs"''')
between('        <div id="identityAvatarGrid"','      </section>', '''        <form id="profileAvatarForm" class="profile-upload" hidden>
          <label class="profile-upload-circle" for="profileAvatarFile" aria-label="Choose a profile picture"><img id="profileAvatarPreview" alt="" hidden><span aria-hidden="true">+</span></label>
          <div><strong>Custom avatar</strong><p>PNG, JPEG or WebP · up to 1 MB</p>
            <input id="profileAvatarFile" type="file" accept="image/png,image/jpeg,image/webp">
            <button id="profileAvatarApply" class="identity-small-button primary" type="submit" disabled>Apply avatar</button>
          </div>
          <p id="profileAvatarMessage" class="identity-message" role="status"></p>
        </form>
''')
between('        <h3>Your personal logo','      </section>', '''        <h3>Your personal logo</h3>
        <p>We create your logo mosaic from the product images in your feed. Once you reach <strong>1,800 League Points</strong>, you can submit your feed for review.</p>
        <div class="profile-feed-format"><h4>What to send</h4><ul>
          <li>A UTF-8 CSV file or a link to your product feed. Include a unique product ID, product title, product URL and a direct image URL for each item.</li>
          <li>Your brand logo as a separate PNG or SVG, or a direct link to it. Use publicly accessible HTTPS URLs for the feed and images.</li>
        </ul></div>
        <div id="profileFeedRequest" class="profile-feed-request" hidden>
          <label for="profileFeedCode">Feed submission code</label>
          <div class="identity-form-row"><input id="profileFeedCode" class="identity-input" readonly><button id="profileFeedCopy" class="identity-small-button" type="button">Copy code</button></div>
          <p>Email the code, your feed and your logo to <a id="profileFeedEmail" href="mailto:mikhail.kyrychenko@gmail.com">mikhail.kyrychenko@gmail.com</a>.</p>
        </div>
        <p id="profileFeedStatus" class="identity-message" role="status"></p>
''')
between('        <h3>Place your logo on the tree','      </section>', '''        <h3>Place your logo at the top</h3>
        <p>Your logo stays at the top of the tree until another traveler places theirs.</p>
        <button id="identityBoostButton" class="identity-small-button primary" type="button">Place logo at the top</button>
        <a id="profileReplaceLogo" href="mailto:mikhail.kyrychenko@gmail.com?subject=Replace%20my%20Logo%20Tree%20mosaic" hidden>Request a logo replacement</a>
        <p id="identityBoostMessage" class="identity-message" role="status"></p>
''')
between('        const canEditAvatar=','        document.getElementById("profileEntry").setAttribute("title"', '''        const canEditAvatar=identityState.hasCode||points>=300;
        document.getElementById("identityHint").textContent=`${canEditAvatar?"Custom avatar unlocked":Math.max(0,300-points)+" LP to unlock a custom avatar"} · ${points>=1800?"Feed submissions open":Math.max(0,1800-points).toLocaleString("en-US")+" LP to submit a logo feed"}.`;
        document.getElementById("avatarAccessNote").hidden=canEditAvatar;
        document.getElementById("profileAvatarForm").hidden=!canEditAvatar;
        if(!pendingAvatar) updateAvatarPreview(identityState.avatarData);
        const feedRequest=document.getElementById("profileFeedRequest");
        feedRequest.hidden=points<1800;
        if(points>=1800){
          if(!identityState.feedCode){
            identityState.feedCode="LT-"+crypto.randomUUID().replaceAll("-","").slice(0,16).toUpperCase();
            saveIdentityState();
          }
          document.getElementById("profileFeedCode").value=identityState.feedCode;
          document.getElementById("profileFeedEmail").href="mailto:mikhail.kyrychenko@gmail.com?subject="+encodeURIComponent("Logo Tree feed · "+identityState.feedCode);
        }
        document.getElementById("profileFeedStatus").textContent=points>=1800?"":`${(1800-points).toLocaleString("en-US")} LP remaining to unlock feed submissions.`;
        document.getElementById("identityNameInput").value=nickname;
        document.getElementById("profileEntry").setAttribute("aria-label",`Open traveler profile · ${rank.name} · ${points} LP`);
        document.getElementById("identityBoostButton").disabled=!identityState.hasCode||!identityState.logoData;
        document.getElementById("profileReplaceLogo").hidden=!identityState.hasCode||!identityState.logoData;
        document.getElementById("identityBoostMessage").textContent=!identityState.logoData?"Your logo will be available here after your feed is reviewed.":!identityState.hasCode?"Apply your access code to move your logo.":"";
''')
swap('node.replaceChildren(portrait({avatar: assignedTravelerAvatar}));','node.replaceChildren(portrait({avatar: assignedTravelerAvatar, avatarData: identityState.avatarData}));')
s="\n".join(line for line in s.split("\n") if "Randomly assigned office traveler avatar" not in line)
between('      function selectTravelerAvatar',next(line for line in s.splitlines() if 'function saveNickname(' in line),'''      let pendingAvatar, avatarRead=0;
      function updateAvatarPreview(src){
        const preview=document.getElementById("profileAvatarPreview");
        preview.hidden=!src;
        if(src)preview.src=src;else preview.removeAttribute("src");
      }
      async function previewAvatar(file){
        const request=++avatarRead;
        const apply=document.getElementById("profileAvatarApply");
        pendingAvatar=undefined;
        apply.disabled=true;
        updateAvatarPreview(identityState.avatarData);
        if(!file)return;
        try{
          if(!["image/png","image/jpeg","image/webp"].includes(file.type)||file.size>1_000_000)throw new Error("Choose a PNG, JPEG or WebP image up to 1 MB.");
          const image=await createImageBitmap(file);
          const side=Math.min(image.width,image.height);
          const canvas=document.createElement("canvas");
          canvas.width=canvas.height=Math.min(side,384);
          canvas.getContext("2d").drawImage(image,(image.width-side)/2,(image.height-side)/2,side,side,0,0,canvas.width,canvas.height);
          image.close();
          if(request!==avatarRead)return;
          pendingAvatar=canvas.toDataURL("image/webp",.86);
          updateAvatarPreview(pendingAvatar);
          apply.disabled=false;
          setIdentityMessage("profileAvatarMessage","Preview ready.");
        }catch(error){
          if(request===avatarRead)setIdentityMessage("profileAvatarMessage",error.message||"Could not open this image.",true);
        }
      }
      function applyAvatar(event){
        event.preventDefault();
        if(!pendingAvatar||(!identityState.hasCode&&getLeaguePoints()<300))return;
        identityState.avatarData=pendingAvatar;
        pendingAvatar=undefined;
        event.currentTarget.reset();
        document.getElementById("profileAvatarApply").disabled=true;
        saveIdentityState();
        updateIdentityCard();
        setIdentityMessage("profileAvatarMessage","Avatar updated.");
      }
''')
start=s.index('      function readIdentityLogo')
end=s.index('      function setAvatarTile',start)
code=s[s.index('      function applyIdentityCode',start):s.index('      function placeIdentityLogo',start)]
code=code.replace('Access unlocked on this browser: unlimited avatar/logo edits and two first-branch lifts.','Access code applied. You can upload an avatar and manage an approved logo.')
s=s[:start]+code+'''      async function placeIdentityLogo(){
        if(!identityState.hasCode||!identityState.logoData||!gameSessionId)return;
        const button=document.getElementById("identityBoostButton");
        button.disabled=true;
        try{
          window.clearTimeout(gameStateSaveTimer);
          await saveGameState();
          const response=await fetch(GAME_STATE_API+"/tree-top",{method:"PATCH",headers:{"Content-Type":"application/json"},body:JSON.stringify({sessionId:gameSessionId})});
          if(!response.ok)throw new Error("Placement failed");
          setIdentityMessage("identityBoostMessage","Your logo is now at the top of the tree.");
        }catch{
          setIdentityMessage("identityBoostMessage","Could not place your logo. Try again.",true);
        }finally{
          button.disabled=false;
        }
      }

'''+s[end:]
swap('avatar:assignedTravelerAvatar,logoData:identityState.logoData','avatar:assignedTravelerAvatar,avatarData:identityState.avatarData,logoData:identityState.logoData')
between('      document.getElementById("chooseIdentityLogo")','      document.getElementById("identityCodeForm")','''      document.getElementById("profileAvatarFile").addEventListener("change",event=>previewAvatar(event.target.files?.[0]));
      document.getElementById("profileAvatarForm").addEventListener("submit",applyAvatar);
      document.getElementById("profileFeedCopy").addEventListener("click",async()=>{
        const field=document.getElementById("profileFeedCode");
        try{await navigator.clipboard.writeText(field.value);setIdentityMessage("profileFeedStatus","Code copied.");}
        catch{field.focus();field.select();setIdentityMessage("profileFeedStatus","Copy the selected code.");}
      });
''')
s="\n".join(line for line in s.split("\n") if 'identityBoostRequest").addEventListener' not in line)
between('      document.getElementById("identityUnlockButton").addEventListener','      window.addEventListener("storage"', '')
p.write_text(s,encoding='utf-8')
