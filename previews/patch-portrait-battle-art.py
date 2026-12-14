from pathlib import Path
import sys
p=Path(sys.argv[1])
s=p.read_text(encoding="utf-8")
def swap(a,b):
    global s
    assert s.count(a)==1,a
    s=s.replace(a,b)
swap('href="./portrait-battle.css?v=2"', 'href="./portrait-battle.css?v=3"')
swap('      const portraitY=x=>.93-.86*x;','''      const portraitY=x=>.93-1.02*x;
      // The simulation keeps its original coordinates. Only portrait sprite positions
      // are fitted to the paved strip between the office facade and the fence.
      const courtyardPoint=(x,y)=>({
        x:.32+(y-.525)*2.45,
        y:.287-(x-.62)*.48
      });
      const portraitTargets={
        "tower-west":{x:.20,y:.17},"tower-east":{x:.22,y:.19},
        catapult:{x:.79,y:.26},gate:{x:.50,y:.36},office:{x:.67,y:.15}
      };''')
swap('''      function positionNode(node,x,y){
        const point=project(x,y);''','''      function projectBattlePoint(point){
        if(portraitMedia.matches){
          if(point.structure)return portraitTargets[point.structure];
          if(point.courtyard)return courtyardPoint(point.x,point.y);
        }
        return project(point.x,point.y);
      }
      function positionNode(node,x,y,detail){
        const point=projectBattlePoint(detail||{x,y,courtyard:node.classList.contains("yard-guard")});''')
swap('projectedNodes.set(node,{x,y});','projectedNodes.set(node,{x,y,detail});')
swap('else positionNode(node,point.x,point.y);','else positionNode(node,point.x,point.y,point.detail);')
swap('matrix(0 -.86 1 0 0 930)','matrix(0 -1.02 1 0 0 930)')
swap('(.93-py)/.86:px','(.93-py)/1.02:px')
swap('const pointForTarget=name=>({"tower-west"', 'const pointForTarget=name=>({...({"tower-west"')
swap('office:{x:.84,y:.15}})[name];','office:{x:.84,y:.15}})[name], structure:name});')
swap('const pointForGuard=index=>state.guards[index];','const pointForGuard=index=>({...state.guards[index],courtyard:true});')
swap('shots.push({time,x1:from.x,y1:from.y,x2:to.x,y2:to.y,kind})','shots.push({time,from:{...from},to:{...to},kind})')
swap('addShot(time,{x:guard.x,y:guard.y-.02},victim,"guard")','addShot(time,{x:guard.x,y:guard.y-.02,courtyard:true},victim,"guard")')
swap('const from=project(shot.x1,shot.y1),to=project(shot.x2,shot.y2);',
     'const from=projectBattlePoint(shot.from),to=projectBattlePoint(shot.to);')
swap('positionNode(impact,shot.x2,shot.y2);','positionNode(impact,shot.to.x,shot.to.y,shot.to);')
s=s.replace('dx=point.x-guard.x;', 'dx=portraitMedia.matches?point.y-guard.y:point.x-guard.x;')
p.write_text(s,encoding="utf-8")
