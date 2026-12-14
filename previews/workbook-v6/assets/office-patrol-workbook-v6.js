const walkers = [
  { atlas: "units/attacker-walk-atlas-a.png", row: 0, rows: 5, gait: "walk", role: "support", name: "Associate" },
  { atlas: "units/attacker-walk-atlas-a.png", row: 1, rows: 5, gait: "walk", role: "attack", name: "Field Counsel" },
  { atlas: "units/attacker-walk-atlas-a.png", row: 2, rows: 5, gait: "walk", role: "defense", name: "Senior Partner" },
  { atlas: "units/attacker-walk-atlas-a.png", row: 3, rows: 5, gait: "walk", role: "attack", name: "Trial Counsel" },
  { atlas: "units/attacker-walk-atlas-a.png", row: 4, rows: 5, gait: "walk", role: "support", name: "Brief Clerk" },
  { atlas: "units/attacker-walk-atlas-b.png", row: 0, rows: 5, gait: "walk", role: "support", name: "Case Investigator" },
  { atlas: "units/attacker-walk-atlas-b.png", row: 1, rows: 5, gait: "walk", role: "support", name: "Legal Analyst" },
  { atlas: "units/attacker-walk-atlas-b.png", row: 2, rows: 5, gait: "walk", role: "attack", name: "Barrister" },
  { atlas: "units/attacker-walk-atlas-b.png", row: 3, rows: 5, gait: "walk", role: "defense", name: "Records Clerk" },
  { atlas: "units/attacker-walk-atlas-b.png", row: 4, rows: 5, gait: "walk", role: "defense", name: "Partner" }
];
const guardUnit = { atlas: "units/guard-spritesheet-4x4.png", row: 0, rows: 4, attackRow: 1, gait: "walk", role: "defense", name: "Office Guard" };
const trialUnit = { atlas: "units/trial-attorney-spritesheet-4x4.png", row: 0, rows: 4, attackRow: 1, gait: "walk", role: "attack", name: "Trial Attorney" };
const associateUnit = { atlas: "units/associate-attorney-spritesheet-4x4.png", row: 0, rows: 4, attackRow: 2, gait: "walk", role: "support", name: "Office Associate" };
const crewCatalog = [guardUnit, trialUnit, associateUnit, ...walkers.slice(0, 9)];

const fieldStatuses = [
  "Clause spotted", "Still on record", "Due diligence", "A brief objection", "Exhibit A secured", "Noted for appeal",
  "Calmly proceeding", "Within policy", "The file is watching", "Waiting on counsel", "Motion carried", "Coffee pending",
  "No loose ends", "Confidence: documented", "Checking the footnotes", "Proceeding professionally"
];

const routes = {
  landscape: [
    [[.30,.45],[.36,.51],[.40,.58],[.45,.65],[.52,.70],[.61,.72]],
    [[.67,.34],[.64,.42],[.62,.50],[.68,.57],[.74,.64],[.82,.69]],
    [[.31,.22],[.40,.18],[.49,.16],[.58,.17],[.66,.20],[.73,.26]],
    [[.26,.70],[.36,.75],[.47,.78],[.58,.77],[.69,.74],[.78,.70]],
    [[.09,.58],[.17,.64],[.27,.68],[.37,.70],[.47,.72],[.55,.73]],
    [[.89,.43],[.85,.50],[.81,.58],[.80,.65],[.85,.70],[.91,.72]],
    [[.29,.34],[.36,.40],[.44,.45],[.52,.47],[.60,.45],[.66,.42]]
  ],
  portrait: [
    [[.34,.03],[.30,.11],[.32,.20],[.39,.28],[.47,.34]],
    [[.25,.18],[.31,.27],[.39,.34],[.49,.39],[.58,.43]],
    [[.63,.29],[.57,.37],[.50,.45],[.45,.52],[.50,.60]],
    [[.34,.48],[.43,.55],[.52,.61],[.57,.69],[.50,.76]],
    [[.53,.56],[.49,.64],[.43,.71],[.48,.78],[.60,.83]],
    [[.24,.60],[.34,.67],[.43,.74],[.55,.79],[.67,.83]],
    [[.63,.62],[.56,.70],[.49,.77],[.58,.85],[.69,.93]]
  ]
};

const frameX = [0, 33.333333, 66.666667, 100];
const frameY = rows => Array.from({ length: rows }, (_, i) => rows === 1 ? 0 : i * 100 / (rows - 1));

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

  function routeMetrics(route) {
    const width = world.clientWidth;
    const height = world.clientHeight;
    const points = route.map(([x, y]) => ({ x: x * width, y: y * height }));
    const lengths = [];
    let total = 0;
    for (let i = 0; i < points.length - 1; i++) {
      const length = Math.hypot(points[i + 1].x - points[i].x, points[i + 1].y - points[i].y);
      lengths.push(length);
      total += length;
    }
    return { points, lengths, total };
  }

  function pointAtDistance(metrics, distance) {
    let rest = distance;
    for (let i = 0; i < metrics.lengths.length; i++) {
      const length = metrics.lengths[i];
      if (rest <= length || i === metrics.lengths.length - 1) {
        const a = metrics.points[i];
        const b = metrics.points[i + 1];
        const t = length ? Math.min(1, rest / length) : 0;
        return { x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t };
      }
      rest -= length;
    }
    return metrics.points[0];
  }

  function closestRoutePosition(routesForMode, target) {
    let best = { routeIndex: 0, distance: 0, d2: Infinity };
    routesForMode.forEach((route, routeIndex) => {
      const metrics = routeMetrics(route);
      let travelled = 0;
      metrics.points.forEach((point, pointIndex) => {
        const d2 = (point.x - target.x * world.clientWidth) ** 2 + (point.y - target.y * world.clientHeight) ** 2;
        if (d2 < best.d2) best = { routeIndex, distance: travelled, d2 };
        travelled += metrics.lengths[pointIndex] || 0;
      });
    });
    return best;
  }

  function makeActor(spec, withArrivalEffect = false) {
    const person = spec.person;
    const routeSet = routes[activeMode()];
    let routeIndex;
    let start;
    if (withArrivalEffect) {
      const target = {
        x: Math.min(.94, ownOfficeAnchor.x + (Math.random() - .5) * .04),
        y: Math.max(.04, ownOfficeAnchor.y + (Math.random() - .5) * .035)
      };
      const closest = closestRoutePosition(routeSet, target);
      routeIndex = closest.routeIndex;
      start = closest.distance;
    } else {
      routeIndex = actors.length % routeSet.length;
    }
    const metrics = routeMetrics(routeSet[routeIndex]);
    const routeSlot = routeOccupancy[routeIndex] || 0;
    routeOccupancy[routeIndex] = routeSlot + 1;
    if (!withArrivalEffect) start = metrics.total * 2 * ((routeSlot + .5) / 3);
    const actor = document.createElement("div");
    actor.className = `actor${withArrivalEffect ? " spawned" : ""}`;
    const quip = fieldStatuses[Math.floor(Math.random() * fieldStatuses.length)];
    actor.title = `${spec.recruitedName || person.name} · ${quip}`;
    actor.setAttribute("aria-label", actor.title);
    const shadow = document.createElement("span");
    shadow.className = "actor-shadow";
    const sprite = document.createElement("span");
    sprite.className = "sprite";
    sprite.style.backgroundImage = `url("${new URL(person.atlas, assets)}")`;
    sprite.style.backgroundSize = `400% ${person.rows === 5 ? 500 : 400}%`;
    const impact = document.createElement("span");
    impact.className = "impact-mark";
    impact.textContent = "✦";
    impact.setAttribute("aria-hidden", "true");
    const identity = document.createElement("span");
    identity.className = "identity";
    identity.textContent = ["🙂", "😊", "😮", "😎", "🤔", "✨", "💡", "😄"][actors.length % 8];
      identity.setAttribute("aria-hidden", "true");
      identity.style.animationDelay = `-${actors.length * .63}s`;
    actor.append(shadow, sprite, impact, identity);
    if (withArrivalEffect) {
      const arrival = document.createElement("span");
      arrival.className = "arrival-label";
      arrival.textContent = "NEW TEAMMATE";
      actor.append(arrival);
    }
    world.append(actor);

    const point = pointAtDistance(metrics, start <= metrics.total ? start : metrics.total * 2 - start);
    actor.style.left = `${point.x}px`;
    actor.style.top = `${point.y}px`;
    const speedRatio = .014 + Math.random() * .002;
    const instance = {
      spec,
      routeIndex,
      el: actor,
      sprite,
      row: person.row,
      rows: person.rows,
      rowY: frameY(person.rows)[person.row],
      walkRowY: frameY(person.rows)[person.row],
      attackRowY: person.attackRow == null ? null : frameY(person.rows)[person.attackRow],
      gait: person.gait,
      metrics,
      distance: start,
      speed: world.clientWidth * speedRatio,
      interval: .32 + Math.random() * .08,
      strikeTimer: .8 + Math.random() * 3.5,
      strikeRemaining: 0,
      strikeInterval: 3.5 + Math.random() * 2.2,
      frameTimer: Math.random() * .2,
      frameIndex: Math.floor(Math.random() * 4),
      direction: 1,
      previousX: point.x,
      role: spec.role || person.role || "support"
    };
    actors.push(instance);
    if (withArrivalEffect) window.setTimeout(() => actor.classList.remove("spawned"), 1850);
    return instance;
  }

  function storeEstatePatrolRoster() {
    try {
      localStorage.setItem("logotree.estatePatrolRoster.v1", JSON.stringify(unitSpecs.map(spec => ({
        personName: spec.person.name, role: spec.role, recruitedName: spec.recruitedName
      }))));
    } catch { /* The office remains usable with storage disabled. */ }
  }

  function renderActors(deltaSeconds) {
    for (const actor of actors) {
      actor.distance = (actor.distance + actor.speed * deltaSeconds) % (actor.metrics.total * 2);
      const forward = actor.distance <= actor.metrics.total;
      const distance = forward ? actor.distance : actor.metrics.total * 2 - actor.distance;
      const point = pointAtDistance(actor.metrics, distance);
      const dx = point.x - actor.previousX;
      if (dx < -.1) actor.direction = -1;
      else if (dx > .1) actor.direction = 1;
      actor.previousX = point.x;
      actor.el.style.left = `${point.x}px`;
      actor.el.style.top = `${point.y}px`;
      actor.el.style.zIndex = `${20 + Math.round(point.y / Math.max(1, world.clientHeight) * 20)}`;

      if (actor.strikeRemaining > 0) {
        actor.strikeRemaining -= deltaSeconds;
        if (actor.strikeRemaining <= 0) {
          actor.el.classList.remove("striking", "strike-left");
          actor.rowY = actor.walkRowY;
          actor.frameIndex = 0;
          actor.frameTimer = 0;
          actor.strikeTimer = actor.strikeInterval;
        }
      } else {
        actor.strikeTimer -= deltaSeconds;
        if (actor.strikeTimer <= 0) {
          actor.strikeRemaining = .68;
          actor.el.classList.add("striking");
          actor.el.classList.toggle("strike-left", actor.direction < 0);
          actor.rowY = actor.attackRowY ?? actor.walkRowY;
          actor.frameIndex = 0;
          actor.frameTimer = 0;
        }
      }

      const duringAttack = actor.strikeRemaining > 0;
      const frameInterval = duringAttack && actor.attackRowY != null ? .14 : actor.interval;
      if (duringAttack && actor.attackRowY == null) actor.frameIndex = 0;
      else actor.frameTimer += deltaSeconds;
      if (!(duringAttack && actor.attackRowY == null) && actor.frameTimer >= frameInterval) {
        const steps = Math.floor(actor.frameTimer / frameInterval);
        actor.frameIndex = (actor.frameIndex + steps) % 4;
        actor.frameTimer %= frameInterval;
      }
      actor.sprite.style.backgroundPosition = `${frameX[actor.frameIndex]}% ${actor.rowY}%`;
      actor.sprite.style.setProperty("--facing", String(actor.direction));
    }
  }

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
