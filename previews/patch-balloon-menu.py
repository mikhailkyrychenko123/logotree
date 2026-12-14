from pathlib import Path
import sys
p=Path(sys.argv[1])
s=p.read_text(encoding="utf-8")
def swap(a,b):
    global s
    assert s.count(a)==1,a
    s=s.replace(a,b)
swap("  this.steeringPad.hidden=this.stage!=='flying';","  this.steeringPad.hidden=this.stage!=='flying';\n  const balloonTab=this.stage==='parked'?0:-1;\n  if(this.balloon.tabIndex!==balloonTab)this.balloon.tabIndex=balloonTab;")
swap("  let closeTimer=0,panGraceUntil=0;","  let closeTimer=0,panGraceUntil=0,balloonPinned=false;")
swap("const hide=()=>{this.layer", "const hide=()=>{balloonPinned=false;this.balloon.setAttribute('aria-expanded','false');this.layer")
swap("  this.openBranchFan=show;",'''  this.openBranchFan=show;
  fan.id='flight-branch-menu';
  this.balloon.setAttribute('role','button');
  this.balloon.setAttribute('aria-label','Toggle branch menu');
  this.balloon.setAttribute('aria-controls',fan.id);
  this.balloon.setAttribute('aria-expanded','false');
  const toggleBalloonMenu=event=>{
    if(this.stage!=='parked')return;
    event.preventDefault();
    event.stopPropagation();
    if(!fan.hidden){hide();return;}
    balloonPinned=true;
    show();
  };
  this.balloon.addEventListener('click',toggleBalloonMenu);
  this.balloon.addEventListener('keydown',event=>{
    if(!event.repeat&&(event.key==='Enter'||event.key===' '))toggleBalloonMenu(event);
  });''')
swap("this.plus.setAttribute('aria-expanded','true');this.layer.classList.add('flight-branch-open');","this.plus.setAttribute('aria-expanded','true');this.balloon.setAttribute('aria-expanded','true');this.layer.classList.add('flight-branch-open');")
swap("const deferHide=event=>{if(event.pointerType==='mouse')","const deferHide=event=>{if(!balloonPinned&&event.pointerType==='mouse')")
p.write_text(s,encoding="utf-8")
