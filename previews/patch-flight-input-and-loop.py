from pathlib import Path
import sys
p=Path(sys.argv[1])
s=p.read_text(encoding="utf-8")
a=s.index("bindFlightTouch(){")
b=s.index("bindBranchActions(){",a)
s=s[:a]+"""bindFlightTouch(){
  this.flightTouch=new AbortController();
  const options={capture:true,passive:false,signal:this.flightTouch.signal};
  const block=event=>{
    if(this.stage!=='flying'&&this.stage!=='choosing'&&this.stage!=='mooring')return;
    if(event.type!=='wheel'&&event.target instanceof Element&&event.target.closest('button,a,input,select,textarea,[role="dialog"]'))return;
    if(event.cancelable)event.preventDefault();
    event.stopImmediatePropagation();
  };
  for(const type of ['pointerdown','pointermove','pointerup','pointercancel','touchstart','touchmove','touchend','touchcancel','mousedown','mousemove','mouseup','wheel','gesturestart','gesturechange']){
    this.host.addEventListener(type,block,options);
  }
  window.addEventListener('blur',()=>{
    this.leftHeld=this.rightHeld=this.upHeld=this.downHeld=this.thrustHeld=false;
  },{signal:this.flightTouch.signal});
}
"""+s[b:]
old="  this.refreshBranchPins();\n  if(this.stage==='choosing')"
assert s.count(old)==1
s=s.replace(old,"  this.steeringPad.hidden=this.stage!=='flying';\n"+old)
old="  this.layer.append(pad);"
assert s.count(old)==1
s=s.replace(old,old+"\n  this.steeringPad=pad;")
old="this.progress=Math.min(.995,this.progress+e*(this.thrustHeld?.027:.009));"
assert s.count(old)==1
s=s.replace(old,"""this.progress+=e*(this.thrustHeld?.027:.009);
    if(this.progress>=1){
      this.progress%=1;
      for(const gift of this.gifts)gift.node.remove();
      this.gifts.length=0;
      this.flyingCrow?.node.remove();
      this.flyingCrow=null;
      this.nextGiftAt=this.elapsed+1.8;
    }
    """)
p.write_text(s,encoding="utf-8")
