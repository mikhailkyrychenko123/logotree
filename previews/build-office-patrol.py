"""Copy the Office Map patrol to a lightweight estate preview."""
from pathlib import Path
import re
from textwrap import dedent

root = Path(__file__).resolve().parent
office = (root.parent / "public/office-map-test/index.html").read_text(encoding="utf-8")


def section(start, end):
    first = office.index(start)
    last = office.index(end, first)
    return dedent(office[office.rfind("\n", 0, first) + 1:last]).rstrip()


data = "\n\n".join([
    section("const walkers =", "const recruitCards ="),
    section("const fieldStatuses =", "const supplyCycle ="),
    section("const routes =", "const officeSlots ="),
    section("const frameX =", "function shuffle"),
])
motion = "\n\n".join([
    section("function routeMetrics(", "function renderScene()"),
    section("function renderActors(", "function animate(now)"),
]).replace('sprite.style.backgroundImage = `url("${person.atlas}")`;',
           'sprite.style.backgroundImage = `url("${new URL(person.atlas, assets)}")`;')
motion = motion.replace('identity.textContent = quip;',
    'identity.textContent = ["🙂", "😊", "😮", "😎", "🤔", "✨", "💡", "😄"][actors.length % 8];\n'
    '    identity.setAttribute("aria-hidden", "true");\n'
    '    identity.style.animationDelay = `-${actors.length * .63}s`;')

wrapper = """
export function mountOfficePatrol(map, assets, roster) {
  const world = document.createElement('div');
  world.className = 'estate-patrol-layer';
  map.append(world);
  const activeMode = () => 'landscape';
  const wantedCrew = (roster || []).map(unit => {
    const person = unit.person || crewCatalog.find(candidate => candidate.name === unit.personName);
    return person ? { ...unit, person } : null;
  }).filter(Boolean);
  const crew = roster ? wantedCrew : crewCatalog.map(person => ({ person }));
  let actors = [], routeOccupancy = [], frame = 0, last = 0;
  const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;

  function rebuildPatrol() {
    if (!world.clientWidth || !world.clientHeight) return;
    world.replaceChildren();
    actors = [];
    routeOccupancy = Array(routes.landscape.length).fill(0);
    crew.forEach(spec => makeActor(spec));
    renderActors(0);
  }

  function step(now) {
    if (!world.isConnected) { dispose(); return; }
    const delta = last ? Math.min(.045, (now - last) / 1000) : 0;
    last = now;
    if (map.closest('dialog')?.dataset.patrolPaused !== 'true' && !document.getElementById('battleDialog')?.open) {
      renderActors(delta);
    }
    frame = requestAnimationFrame(step);
  }

  const observer = new ResizeObserver(rebuildPatrol);
  observer.observe(world);
  function dispose() {
    cancelAnimationFrame(frame);
    observer.disconnect();
    world.remove();
  }
  rebuildPatrol();
  if (!reduced) frame = requestAnimationFrame(step);
  return dispose;
}
"""
wrapper = wrapper.replace("  function rebuildPatrol()", "\n".join(
    "  " + line if line else "" for line in motion.splitlines()
) + "\n\n  function rebuildPatrol()")
(root / "office-patrol.js").write_text(data + "\n" + wrapper, encoding="utf-8")

actor_css = section(".actor {", ".actor.spawned::before")
actor_css = re.sub(r"(?m)^(\.(?:actor|sprite)[^{}\n]*)(\{)", r".estate-patrol-layer \1\2", actor_css)
css = """
.estate-patrol-map { position:relative; align-self:start; min-width:0; overflow:hidden; border-radius:12px; }
.estate-patrol-layer { position:absolute; inset:0; pointer-events:none; container-type:inline-size; }
"""
(root / "office-patrol.css").write_text(css + actor_css + """
.estate-patrol-layer .actor { width:clamp(20px,4.2cqw,48px); }
.estate-patrol-layer .actor .identity { top:-19%; bottom:auto; padding:1px 3px; border-color:#dedac4; border-radius:7px; background:#fffdf2f0; font-size:clamp(7px,1.3cqw,12px); animation:patrol-mood 5s ease-in-out infinite; }
.estate-patrol-layer .actor .identity::after { content:''; position:absolute; width:4px; height:4px; bottom:-2px; left:calc(50% - 2px); border-radius:50%; background:#fffdf2; }
@keyframes patrol-mood { 0%,42%,100% { opacity:0; } 12%,30% { opacity:1; } }
@media(prefers-reduced-motion:reduce){ .estate-patrol-layer .actor .identity { animation:none; } }
""", encoding="utf-8")
