"""Add a normalized portrait projection and compact layout to the preview maps."""
from pathlib import Path
import re
import sys

office, battle = map(Path, sys.argv[1:3])


def write(path, content):
    temp = path.with_suffix(".portrait-next")
    temp.write_text(content, encoding="utf-8")
    temp.replace(path)


def swap(text, before, after, count=1):
    assert text.count(before) == count, before
    return text.replace(before, after)


def battle_portrait(text):
    text = swap(text, "</head>", '<link rel="stylesheet" href="./portrait-battle.css">\n</head>')
    text = swap(text, '      const activeMap = stockMaps.find(item=>item.state==="active").id;',
        '      const activeMap = stockMaps.find(item=>item.id===params.get("map"))?.id || stockMaps[0].id;')
    text = swap(text, '      field.dataset.map = activeMap;', """
      const portraitMedia=matchMedia("(max-width: 820px) and (orientation: portrait)");
      const projectedNodes=new Map();
      const portraitY=x=>.93-.86*x;
      const project=(x,y)=>portraitMedia.matches ? {x:y,y:portraitY(x)} : {x,y};
      function positionNode(node,x,y){
        const point=project(x,y);
        node.style.left=point.x*100+"%";
        node.style.top=point.y*100+"%";
        if(!node.classList.contains("shot-line"))projectedNodes.set(node,{x,y});
      }
      const svgLayers=[...field.querySelectorAll(".lane-route-layer,.fort-animation")].map(svg=>{
        const group=document.createElementNS("http://www.w3.org/2000/svg","g");
        group.append(...svg.childNodes);
        svg.append(group);
        return {svg,group};
      });
      function layoutBattleOrientation(){
        field.dataset.portrait=String(portraitMedia.matches);
        for(const {svg,group} of svgLayers){
          svg.setAttribute("viewBox",portraitMedia.matches?"0 0 470 1000":"0 0 1000 470");
          if(portraitMedia.matches)group.setAttribute("transform","matrix(0 -.86 1 0 0 930)");
          else group.removeAttribute("transform");
        }
        for(const [node,point] of projectedNodes){
          if(!node.isConnected)projectedNodes.delete(node);
          else positionNode(node,point.x,point.y);
        }
      }
      portraitMedia.addEventListener("change",layoutBattleOrientation);
      layoutBattleOrientation();
      field.dataset.map = activeMap;
      field.dataset.theme = String(Math.max(0,Math.min(6,Number.parseInt(params.get("targetStyle"),10)||0)));""")
    pair = re.compile(r'([\w.]+(?:\[index\])?)\.style\.left\s*=\s*`\$\{(\w+(?:\.\w+)?)\s*\*\s*100\}%`;\s*\1\.style\.top\s*=\s*`\$\{(\w+(?:\.\w+)?)\s*\*\s*100\}%`;')
    text, count = pair.subn(r"positionNode(\1,\2,\3);", text)
    assert count >= 8, count
    # RIP signs retain their last logical position across a rotation.
    text = swap(text, 'sign.style.left=node.style.left;sign.style.top=node.style.top;',
        'const spot=projectedNodes.get(node);if(spot)positionNode(sign,spot.x,spot.y);')
    text = swap(text, '        node.style.top=`${LANE_CENTERS[lane-1]*100}%`;',
        '        positionNode(node,.42,LANE_CENTERS[lane-1]);')
    text = swap(text, '        if (battle||trapShuffleActive) return;\n        const rect = field.getBoundingClientRect();',
        '        if (battle||trapShuffleActive||event.target.closest?.("button")) return;\n        const rect = field.getBoundingClientRect();')
    text = swap(text, 'const x = (event.clientX - rect.left) / rect.width;\n        const y = (event.clientY - rect.top) / rect.height;',
        'const px=(event.clientX-rect.left)/rect.width,py=(event.clientY-rect.top)/rect.height;\n        const x=portraitMedia.matches?(.93-py)/.86:px,y=portraitMedia.matches?px:py;')
    text = swap(text, 'const x1=shot.x1*rect.width,y1=shot.y1*rect.height,x2=shot.x2*rect.width,y2=shot.y2*rect.height;',
        'const from=project(shot.x1,shot.y1),to=project(shot.x2,shot.y2);\n        const x1=from.x*rect.width,y1=from.y*rect.height,x2=to.x*rect.width,y2=to.y*rect.height;')
    text = swap(text, 'const cameraZoom=1.4,worldWidth=fieldWorld.clientWidth,worldHeight=fieldWorld.clientHeight;',
        'const target=project(focusX,focusY);\n        const cameraZoom=1.4,worldWidth=fieldWorld.clientWidth,worldHeight=fieldWorld.clientHeight;')
    text = swap(text, 'focusX*worldWidth*cameraZoom', 'target.x*worldWidth*cameraZoom')
    text = swap(text, 'focusY*worldHeight*cameraZoom', 'target.y*worldHeight*cameraZoom')
    text = swap(text, 'homeNote.textContent=`Your office garrison: ${homeGuards} guard${homeGuards===1?"":"s"} remain at home.`;',
        'homeNote.classList.add("compact-garrison");')
    text = swap(text, '      document.querySelector(".battle-header").after(homeNote);',
        '      if(trapCountNote)field.append(homeNote);\n      field.append(drawerToggle);')
    start = text.index("      function shuffledTrapDestinations(")
    end = text.index("      function setText(", start)
    text = text[:start] + """      function playTrapShuffle(){
        const entries=[...rivalTraps];
        if(!entries.length||trapShuffleActive)return;
        const lanes=[1,2,3];
        for(let i=lanes.length-1;i>0;i--){
          const j=Math.floor(Math.random()*(i+1));
          [lanes[i],lanes[j]]=[lanes[j],lanes[i]];
        }
        const cards=entries.map(([lane,kind],index)=>({node:trapNodes.get(lane),kind,lane:lanes[index]}));
        trapShuffleActive=true;
        drawerToggle.disabled=true;
        startButton.disabled=true;
        // The preview circles in a shared area. Its movement is independent of the hidden destination.
        const placeCards=progress=>cards.forEach(({node},index)=>{
          const angle=index*Math.PI*2/cards.length+progress*Math.PI*4;
          const orbit=1-progress*.88;
          positionNode(node,.43+Math.cos(angle)*.055*orbit,.51+Math.sin(angle)*.13*orbit);
          node.style.opacity=String(1-Math.max(0,progress-.65)/.35);
        });
        placeCards(0);
        field.classList.add("trap-shuffling");
        laneTrapLayer.setAttribute("aria-hidden","true");
        if(trapCountNote)trapCountNote.textContent="SHUFFLING TRAPS · LANES UNKNOWN";
        const finish=()=>{
          field.classList.remove("trap-shuffling");
          rivalTraps.clear();
          trapNodes.clear();
          for(const {node,kind,lane} of cards){
            node.dataset.lane=String(lane);
            node.style.removeProperty("opacity");
            positionNode(node,.42,LANE_CENTERS[lane-1]);
            rivalTraps.set(lane,kind);
            trapNodes.set(lane,node);
          }
          trapShuffleActive=false;
          drawerToggle.disabled=false;
          if(trapCountNote)trapCountNote.textContent=`${cards.length} HIDDEN TRAP${cards.length===1?"":"S"} · LANES UNKNOWN`;
        };
        if(reducedMotion){finish();return}
        const start=performance.now();
        const duration=TRAP_SHUFFLE_FRAME_MS*(TRAP_SHUFFLE_FRAMES-1);
        const tick=now=>{
          const progress=Math.min(1,(now-start)/duration);
          placeCards(progress);
          if(progress<1)requestAnimationFrame(tick);
          else finish();
        };
        requestAnimationFrame(tick);
      }

""" + text[end:]
    return text


battle_text = battle.read_text(encoding="utf-8")
if "function layoutBattleOrientation()" not in battle_text:
    write(battle, battle_portrait(battle_text))

office_text = office.read_text(encoding="utf-8")
if "office-portrait-theme.css" not in office_text:
    office_text = swap(office_text, "</head>", '<link rel="stylesheet" href="./office-portrait-theme.css">\n</head>')
    office_text = swap(office_text, '        if (activeEstate !== "player-office") {',
        '        const themedHome=getPlayerHomes().find(item=>item.id===activeEstate);\n'
        '        mapFrame.dataset.estateTheme=String(themedHome?.style??playerEstateStyle);\n'
        '        if (activeEstate !== "player-office") {')
    write(office, office_text)
