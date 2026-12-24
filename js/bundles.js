/* Valheim case, "113 mods, 6 bundels".

   One tile for every package on Hexium (A to Z, 22 December 2026), in the
   colour of the bundle it belongs to. Your scrolling gathers them: six of the
   tiles are the bundles themselves and grow into a plate, the others fly in
   and settle on it, and the plate turns into the icon of that bundle. Its name
   appears and its downloads count up. The packages that stand on their own do
   the same in the row below. Scroll back and they come apart again.

   The HTML is the result: the icons, names and downloads. Without JS or with
   reduced motion that is what you get. The stage pins in the middle of the
   screen while the tiles move, and stays there a while with the icons; on a
   screen too low for that, it plays once when in view. */

const reduce = matchMedia('(prefers-reduced-motion: reduce)');

// the six in the order of the HTML list, then the packages that stand on their own
const GROUPS = ['bouwen', 'craften', 'vechten', 'wereld', 'inventaris', 'epicloot', 'los'];
const LOOSE = 6;

// package, group, 1 = this package is the bundle (groups from ValheimMods/scripts/make_combined.py)
const MODS = [
  ['Achievement_Keeper', 'inventaris'], ['Arrow_Effects', 'vechten'], ['Auto_Close_Doors', 'inventaris'],
  ['Auto_Cooking_Station', 'craften'], ['Auto_Fermenter', 'craften'], ['Auto_Fuel', 'craften'],
  ['Auto_Map_Pins', 'los'], ['Auto_Oven', 'craften'], ['Auto_Processing', 'craften'], ['Auto_Repair', 'craften'],
  ['Backpack_At_Stations', 'inventaris'], ['Backpack_Quick_Open', 'inventaris'],
  ['Backpack_Store_Nearby', 'inventaris'], ['Beam_Fit', 'bouwen'], ['Boss_Stars_After_Defeat', 'vechten'],
  ['Breeding_Status', 'vechten'], ['Build_Camera', 'bouwen'], ['Build_Materials', 'bouwen'],
  ['Build_Menu_Memory', 'bouwen'], ['Build_Restrictions', 'bouwen'], ['Building_Tweaks', 'bouwen', 1],
  ['Camera_Clip_Fix', 'inventaris'], ['Cape_Feather_Fall', 'vechten'], ['Charm_Scaling', 'vechten'],
  ['Chest_Fill_Order', 'inventaris'], ['Chest_Snapping', 'bouwen'], ['Chest_Sorter', 'inventaris'],
  ['Chest_Window_Fit', 'inventaris'], ['Combat_and_Loot', 'vechten', 1], ['Comfort_Range', 'bouwen'],
  ['Compact_Status_Effects', 'inventaris'], ['Cookbook', 'craften'], ['Cooking_Mastery', 'craften'],
  ['Craft_Batch', 'craften'], ['Craft_From_Chests', 'craften'], ['Craft_From_Storage_Speedup', 'craften'],
  ['Craft_Speed', 'craften'], ['Craft_Storage_Count', 'craften'], ['Crafting_and_Automation', 'craften', 1],
  ['Digi_Modpack', 'los'], ['Dismantle_Vehicles', 'bouwen'], ['Effect_Details', 'inventaris'],
  ['Enchant_Glow_Toggle', 'epicloot'], ['Enchanting_Layout', 'epicloot'], ['Epic_Loot_Addons', 'epicloot', 1],
  ['Epic_Loot_Fixes', 'epicloot'], ['Epic_Loot_Storage_Materials', 'epicloot'], ['Farm_Performance', 'wereld'],
  ['Fermenter_Timer', 'craften'], ['Floating_Loot', 'vechten'], ['Fog_Reducer', 'wereld'],
  ['Grapple_Aim', 'vechten'], ['Hide_Wisp', 'wereld'], ['Hit_Effects', 'vechten'], ['HUD_Grid', 'inventaris'],
  ['Instant_Loot', 'vechten'], ['Inventory_and_QoL', 'inventaris', 1], ['Item_Pickup_Fix', 'inventaris'],
  ['Keep_Loaded', 'vechten'], ['Keep_Rested', 'inventaris'], ['Lag_Meter', 'wereld'], ['Legends_Toggle', 'vechten'],
  ['Level_Strength', 'bouwen'], ['Lighter_Inventory', 'inventaris'], ['No_Weather_Damage', 'bouwen'],
  ['Passive_Forsaken_Powers', 'vechten'], ['Pickable_Lights', 'wereld'], ['Plant_Anything', 'los'],
  ['Plant_Growth_Fix', 'wereld'], ['Planting_Tools', 'los'], ['Portal_List', 'los'], ['Power_Picker', 'vechten'],
  ['Quick_Rotate', 'bouwen'], ['Quiet_Cleanup', 'wereld'], ['Quiver_Toggle', 'vechten'],
  ['Recipe_Sort_and_Search', 'craften'], ['Recycle_Tab', 'craften'], ['Repair_Nearby', 'bouwen'],
  ['Restyle_Items', 'craften'], ['Rug_Lift', 'bouwen'], ['Safe_Item_Move', 'inventaris'], ['Safe_Portals', 'bouwen'],
  ['Safe_Tames', 'vechten'], ['Sailing_Tweaks', 'wereld'], ['Sap_Timer', 'craften'], ['Schematics', 'bouwen'],
  ['Sell_To_Haldor', 'inventaris'], ['Set_Pieces_On_Capes', 'epicloot'], ['Set_Scanner', 'epicloot'],
  ['Shard_Exclusivity', 'epicloot'], ['Shift_Fill_From_Storage', 'craften'], ['Skill_XP', 'inventaris'],
  ['Smart_Save', 'wereld'], ['Smoke_Reducer', 'wereld'], ['Snow_Toggle', 'bouwen'], ['Snow_Under_Roofs', 'bouwen'],
  ['Socket_Combine', 'epicloot'], ['Sound_Levels', 'wereld'], ['Spawn_Free_Range', 'bouwen'],
  ['Spawner_Restore', 'wereld'], ['Stability_Meter', 'bouwen'], ['Staff_Aim', 'vechten'],
  ['Station_Extension_Range', 'bouwen'], ['Station_Range', 'bouwen'], ['Store_In_Backpacks', 'inventaris'],
  ['Store_Nearby', 'inventaris'], ['Store_Nearby_Plus', 'inventaris'], ['Tame_Teleport', 'vechten'],
  ['Terrain_Tools', 'bouwen'], ['Ultimate_Builder', 'los'], ['Vein_Mining', 'wereld'], ['Wood_Swap', 'bouwen'],
  ['World_and_Performance', 'wereld', 1],
];

// the score, in scroll progress from 0 to 1
const HOLD = 0.05;     // the tiles stand still for a moment
const STEP = 0.07;     // one group after the other
const SPREAD = 0.08;   // tiles of one group leave a little apart
const TRAVEL = 0.32;   // how long one tile is under way
const GROW = 0.24;     // the bundle itself is there first, ready to receive
// the ones on their own go first, so they never cross a name or a number
const turn = (g) => (g + 1) % GROUPS.length;
const arrival = (g) => HOLD + turn(g) * STEP + SPREAD + TRAVEL;   // the last one lands at 0.87
// this much of the pinned scroll moves the tiles, during the rest you look at the icons
const MOVING = 0.7;

const clamp01 = (x) => (x < 0 ? 0 : x > 1 ? 1 : x);
const seg = (p, a, b) => clamp01((p - a) / (b - a));
const inOut = (t) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);
const out = (t) => 1 - Math.pow(1 - t, 3);
// a fixed scatter, so every visit looks the same
const hash = (i) => { const x = Math.sin(i * 12.9898 + 4.1414) * 43758.5453; return x - Math.floor(x); };

const nf = new Intl.NumberFormat('nl-NL');

/* 113 has no tidy rectangle, but it does fit a brick pattern: rows of a tiles
   and rows of a - 1 in turn, long row first and last. [long rows, a] */
const BRICKS = [[2, 38], [3, 23], [5, 13], [8, 8], [13, 5]];

function setup(fig) {
  const track = fig.querySelector('.vh-gather__track');
  const stage = fig.querySelector('.vh-stage');
  const area = fig.querySelector('.vh-stage__area');
  const items = [...fig.querySelectorAll('.vh-bundle')];
  const solo = fig.querySelector('.vh-solo');
  if (!track || !stage || !area || !solo || items.length !== LOOSE) return;
  const icons = items.map((li) => li.querySelector('.vh-icon'));
  const texts = items.map((li) => li.querySelector('.vh-bundle__text'));
  const soloIcons = [...solo.querySelectorAll('.vh-icon')];
  const soloTexts = [solo.querySelector('.vh-solo__head'), ...solo.querySelectorAll('.vh-solo__name')];
  const allIcons = [...icons, ...soloIcons];
  // the packages on their own, in the order of the row below; Plant Anything is part of Planting Tools
  const SOLO = { Auto_Map_Pins: 0, Portal_List: 1, Planting_Tools: 2, Plant_Anything: 2, Ultimate_Builder: 3, Digi_Modpack: 4 };
  const from = fig.querySelector('.vh-stage__from');
  const to = fig.querySelector('.vh-stage__to');

  /* ---- the downloads: a visually hidden final value, a moving copy over a ghost of the final width ---- */
  const nums = items.map((li) => {
    const el = li.querySelector('.vh-num');
    const final = el.textContent.trim();
    const target = Number(el.dataset.to);
    const sr = document.createElement('span');
    sr.className = 'visually-hidden';
    sr.textContent = final;
    const box = document.createElement('span');
    box.className = 'vh-num__box';
    box.setAttribute('aria-hidden', 'true');
    const ghost = document.createElement('span');
    ghost.className = 'vh-num__ghost';
    ghost.textContent = final;
    const live = document.createElement('span');
    live.className = 'vh-num__live';
    live.textContent = '0';
    box.append(ghost, live);
    el.replaceChildren(sr, box);
    return { final, target, live, state: 'waiting', raf: 0 };
  });
  const countUp = (n) => {
    if (n.state !== 'waiting') return;
    n.state = 'running';
    let t0 = 0;
    const tick = (now) => {
      if (!t0) t0 = now;
      const t = Math.min(1, (now - t0) / 1400);
      n.live.textContent = t >= 1 ? n.final : nf.format(Math.round(n.target * out(t)));
      if (t < 1) n.raf = requestAnimationFrame(tick);
      else n.state = 'done';
    };
    n.raf = requestAnimationFrame(tick);
  };
  const finishNums = () => nums.forEach((n) => {
    cancelAnimationFrame(n.raf);
    n.live.textContent = n.final;
    n.state = 'done';
  });

  /* ---- the tiles ---- */
  const layer = document.createElement('div');
  layer.className = 'vh-tiles';
  layer.setAttribute('aria-hidden', 'true');
  const seen = GROUPS.map(() => 0);
  const tiles = MODS.map(([name, key, isBundle], i) => {
    const g = GROUPS.indexOf(key);
    const el = document.createElement('span');
    el.className = isBundle ? 'vh-tile vh-tile--bundle' : 'vh-tile';
    if (g < LOOSE) el.style.setProperty('--c', items[g].style.getPropertyValue('--c'));
    let shade = null;
    if (isBundle) { shade = document.createElement('span'); shade.className = 'vh-tile__shade'; el.appendChild(shade); }
    const start = HOLD + turn(g) * STEP;
    const t0 = isBundle ? start : start + 0.02 + hash(i) * (SPREAD - 0.02);
    return {
      el, shade, name, g, k: isBundle ? 0 : seen[g]++, solo: SOLO[name],
      t0, t1: t0 + (isBundle ? GROW : TRAVEL), lift: isBundle ? 0.4 : 0.5 + hash(i + 99),
      sx: 0, sy: 0, ex: 0, ey: 0, k0: 1, k1: 1, u: -1,
    };
  });
  // the bundles lie underneath, the others land on top
  for (const t of tiles) if (t.shade) layer.appendChild(t.el);
  for (const t of tiles) if (!t.shade) layer.appendChild(t.el);
  stage.appendChild(layer);
  fig.classList.add('is-live');

  let arc = 20;
  const layout = () => {
    // the icons may be mid-pop: measure them at rest
    for (const el of allIcons) el.style.transform = 'none';
    const o = stage.getBoundingClientRect();
    const box = (el) => { const r = el.getBoundingClientRect(); return { x: r.left - o.left, y: r.top - o.top, w: r.width, h: r.height }; };
    const a = box(area);
    arc = o.height * 0.07;
    let best = null;
    for (const [n, per] of BRICKS) {
      const pitch = Math.min(a.w / (per - 0.2), a.h / (2 * n - 1.2), 72);
      if (!best || pitch > best.pitch) best = { n, per, pitch };
    }
    const { n, per, pitch } = best;
    const s = pitch * 0.8;
    const x0 = a.x + (a.w - (per - 0.2) * pitch) / 2;
    const y0 = a.y + (a.h - (2 * n - 1.2) * pitch) / 2;
    const iconBox = icons.map(box);
    const soloBox = soloIcons.map(box);
    tiles.forEach((t, i) => {
      const pairs = Math.floor(i / (2 * per - 1));
      const rest = i - pairs * (2 * per - 1);
      const short = rest >= per;
      t.sx = x0 + (short ? rest - per + 0.5 : rest) * pitch;
      t.sy = y0 + (pairs * 2 + (short ? 1 : 0)) * pitch;
      let end;
      if (t.shade) {
        const p = iconBox[t.g];
        t.ex = p.x; t.ey = p.y; end = p.w;
      } else if (t.g === LOOSE) {
        const b = soloBox[t.solo];
        end = b.w * 0.5;
        t.ex = b.x + b.w * 0.25; t.ey = b.y + b.w * 0.25;
      } else {
        // on the plate: rows of five from the top left, like the apps in a folder
        const b = iconBox[t.g];
        const cell = b.w * 0.156;
        end = cell * 0.82;
        t.ex = b.x + b.w * 0.11 + (t.k % 5) * cell + (cell - end) / 2;
        t.ey = b.y + b.w * 0.11 + Math.floor(t.k / 5) * cell + (cell - end) / 2;
      }
      // drawn at its biggest and scaled down, so it stays sharp
      const size = Math.max(s, end);
      t.k0 = s / size; t.k1 = end / size; t.u = -1;
      t.el.style.width = `${size}px`;
      t.el.style.height = `${size}px`;
    });
  };

  const fade = (els, l) => {
    const o = l.toFixed(3);
    const tr = l < 1 ? `translateY(${((1 - l) * 12).toFixed(2)}px)` : 'none';
    for (const el of els) { el.style.opacity = o; el.style.transform = tr; }
  };
  const textAt = GROUPS.map(() => -1);
  const iconAt = GROUPS.map(() => -1);
  let headAt = -1;
  const render = (p) => {
    for (const t of tiles) {
      const u = inOut(seg(p, t.t0, t.t1));
      if (u === t.u) continue;   // standing still or landed: nothing to write
      t.u = u;
      const x = t.sx + (t.ex - t.sx) * u;
      const y = t.sy + (t.ey - t.sy) * u - Math.sin(Math.PI * u) * arc * t.lift;
      const k = t.k0 + (t.k1 - t.k0) * u;
      t.el.style.transform = `translate3d(${x.toFixed(2)}px, ${y.toFixed(2)}px, 0) scale(${k.toFixed(4)})`;
      if (t.shade) t.shade.style.opacity = u.toFixed(3);
    }
    for (let g = 0; g < GROUPS.length; g++) {
      const a = arrival(g);
      // the icon comes up over the plate and its tiles, and then covers them
      const m = seg(p, a - 0.015, a + 0.045);
      if (m !== iconAt[g]) {
        if (m === 1 || iconAt[g] === 1 || iconAt[g] < 0) {
          for (const t of tiles) if (t.g === g) t.el.style.visibility = m === 1 ? 'hidden' : '';
        }
        iconAt[g] = m;
        for (const el of g === LOOSE ? soloIcons : [icons[g]]) {
          el.style.opacity = m.toFixed(3);
          el.style.transform = m < 1 ? `scale(${(0.94 + 0.06 * out(m)).toFixed(4)})` : 'none';
        }
      }
      const l = out(seg(p, a, a + 0.09));
      if (l === textAt[g]) continue;
      textAt[g] = l;
      if (g === LOOSE) fade(soloTexts, l);
      else { fade([texts[g]], l); if (l > 0.35) countUp(nums[g]); }
    }
    // the heading says what you are looking at: the 113 until the last bundle has landed, then the 6
    const h = seg(p, 0.86, 0.96);
    if (h !== headAt) {
      headAt = h;
      from.style.opacity = String(1 - seg(h, 0, 0.5));
      to.style.opacity = String(out(seg(h, 0.5, 1)));
    }
  };

  /* ---- driving it ---- */
  let mode = '';           // 'scrub' (pinned, follows the scroll) or 'play' (once, in time)
  let cur = 0;
  let target = 0;
  let raf = 0;
  let last = 0;
  let near = false;
  let played = false;
  let playIO = null;

  const pinTop = () => Math.max(16, (innerHeight - stage.offsetHeight) / 2);
  const scrollTarget = () => {
    const r = track.getBoundingClientRect();
    const range = r.height - stage.offsetHeight;
    return range > 0 ? clamp01((pinTop() - r.top) / (range * MOVING)) : 1;
  };
  // the shown progress follows the scroll with a short, soft lag
  const follow = (now) => {
    const dt = last ? Math.min(64, now - last) : 16;
    last = now;
    cur += (target - cur) * (1 - Math.exp(-dt / 90));
    if (Math.abs(target - cur) < 0.0004) cur = target;
    render(cur);
    if (cur !== target) raf = requestAnimationFrame(follow);
    else { raf = 0; last = 0; }
  };
  const onScroll = () => {
    if (mode !== 'scrub' || !near) return;
    target = scrollTarget();
    if (!raf && target !== cur) raf = requestAnimationFrame(follow);
  };

  const play = () => {
    if (played) return;
    played = true;
    let t0 = 0;
    const tick = (now) => {
      if (!t0) t0 = now;
      cur = Math.min(1, (now - t0) / 3200);
      render(cur);
      if (cur < 1) raf = requestAnimationFrame(tick);
      else raf = 0;
    };
    raf = requestAnimationFrame(tick);
  };

  const setMode = () => {
    const want = innerHeight >= stage.offsetHeight + 48 ? 'scrub' : 'play';
    fig.classList.toggle('is-scrub', want === 'scrub');
    stage.style.top = want === 'scrub' ? `${pinTop()}px` : '';
    if (want === mode) return;
    mode = want;
    cancelAnimationFrame(raf);
    raf = 0;
    if (mode === 'scrub') {
      playIO?.disconnect();
      cur = target = scrollTarget();
      render(cur);
    } else {
      render(played ? 1 : 0);
      if (!played) {
        playIO = new IntersectionObserver((entries) => {
          for (const e of entries) {
            if (e.intersectionRatio >= 0.6) { playIO.disconnect(); play(); }
            else if (!e.isIntersecting && e.boundingClientRect.bottom <= 0) { playIO.disconnect(); played = true; render(1); }
          }
        }, { threshold: [0, 0.6] });
        playIO.observe(stage);
      }
    }
  };

  const relayout = () => {
    layout();
    setMode();
    if (mode === 'scrub') { cur = target = scrollTarget(); render(cur); }
    else render(cur);
  };

  layout();
  setMode();

  // fetch and decode the icons well before they appear, so no frame waits for one
  const early = new IntersectionObserver((entries) => {
    if (!entries.some((e) => e.isIntersecting)) return;
    early.disconnect();
    for (const img of allIcons) { img.loading = 'eager'; img.decode?.().catch(() => {}); }
  }, { rootMargin: '1500px 0px' });
  early.observe(track);

  const nearIO = new IntersectionObserver((entries) => {
    near = entries.some((e) => e.isIntersecting);
    if (near) onScroll();
  }, { rootMargin: '200px 0px' });
  nearIO.observe(track);
  addEventListener('scroll', onScroll, { passive: true });

  let resizeTimer = 0;
  const onResize = () => { clearTimeout(resizeTimer); resizeTimer = setTimeout(relayout, 80); };
  addEventListener('resize', onResize);
  if ('ResizeObserver' in window) new ResizeObserver(onResize).observe(area);
  document.fonts?.ready.then(relayout);

  // asked for less motion while the page is open: the result, at once
  reduce.addEventListener?.('change', () => {
    if (!reduce.matches) return;
    cancelAnimationFrame(raf);
    playIO?.disconnect();
    nearIO.disconnect();
    removeEventListener('scroll', onScroll);
    removeEventListener('resize', onResize);
    mode = 'off';
    layer.remove();
    fig.classList.remove('is-live', 'is-scrub');
    stage.style.top = '';
    [...allIcons, ...texts, ...soloTexts, from, to].forEach((el) => { el.style.opacity = ''; el.style.transform = ''; });
    finishNums();
  });
}

if (!reduce.matches && 'IntersectionObserver' in window) {
  document.querySelectorAll('[data-gather]').forEach(setup);
}
