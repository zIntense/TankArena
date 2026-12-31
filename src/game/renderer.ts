import { BIOMES, getColor, getEmote, POWERUP_META } from './cosmetics';
import type { GameEngine } from './engine';
import {
  TANK_RADIUS,
  TILE_SIZE,
  WORLD_HEIGHT,
  WORLD_WIDTH,
  type BiomeId,
  type BlockState,
  type Loadout,
  type PowerUpType,
  type TankState,
} from './types';

function drawStarPolygon(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  spikes: number,
  outerR: number,
  innerR: number
): void {
  let rot = (Math.PI / 2) * 3;
  const step = Math.PI / spikes;
  ctx.beginPath();
  ctx.moveTo(cx, cy - outerR);
  for (let i = 0; i < spikes; i++) {
    ctx.lineTo(cx + Math.cos(rot) * outerR, cy + Math.sin(rot) * outerR);
    rot += step;
    ctx.lineTo(cx + Math.cos(rot) * innerR, cy + Math.sin(rot) * innerR);
    rot += step;
  }
  ctx.closePath();
}

export function drawTankSprite(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  bodyAngle: number,
  turretAngle: number,
  loadout: Loadout,
  options: {
    recoil?: number;
    treadOffset?: number;
    hitFlash?: number;
    lowResources?: boolean;
    scale?: number;
    shielded?: boolean;
    heavy?: boolean;
    dashActive?: boolean;
  } = {}
): void {
  const col = getColor(loadout.color);
  const scale = options.scale ?? 1;
  const low = Boolean(options.lowResources);
  const recoil = options.recoil ?? 0;

  ctx.save();
  ctx.translate(x, y);
  ctx.scale(scale, scale);

  // Low Resources mode: fast crisp flat geometric tank
  if (low) {
    ctx.save();
    ctx.rotate(bodyAngle);
    ctx.fillStyle = col.secondary;
    ctx.fillRect(-17, -15, 34, 30);
    ctx.fillStyle = options.hitFlash && options.hitFlash > 0.25 ? '#ffffff' : col.primary;
    ctx.fillRect(-14, -12, 28, 24);
    ctx.restore();

    ctx.save();
    ctx.rotate(turretAngle);
    ctx.fillStyle = col.secondary;
    ctx.fillRect(0 - recoil * 0.4, -3.5, loadout.skin === 'twin' ? 22 : 25, 7);
    ctx.fillStyle = options.hitFlash && options.hitFlash > 0.25 ? '#ffffff' : col.accent;
    ctx.beginPath();
    ctx.arc(0, 0, 9.5, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();

    if (options.shielded) {
      ctx.strokeStyle = '#38bdf8';
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.arc(0, 0, TANK_RADIUS + 6, 0, Math.PI * 2);
      ctx.stroke();
    }
    ctx.restore();
    return;
  }

  // Contact shadow
  ctx.fillStyle = 'rgba(0, 0, 0, 0.34)';
  ctx.beginPath();
  ctx.ellipse(3, 5, 22, 18, bodyAngle, 0, Math.PI * 2);
  ctx.fill();

  // --- HULL ---
  ctx.save();
  ctx.rotate(bodyAngle);

  const hullW = loadout.skin === 'heavy' || loadout.skin === 'juggernaut' ? 38 : loadout.skin === 'viper' ? 36 : 34;
  const hullH = loadout.skin === 'heavy' || loadout.skin === 'juggernaut' ? 33 : loadout.skin === 'viper' ? 26 : 29;
  const treadH = loadout.skin === 'juggernaut' ? 8 : 6.5;

  // Treads
  ctx.fillStyle = '#1b1f22';
  ctx.fillRect(-hullW / 2 - 1, -hullH / 2 - 2, hullW + 2, treadH);
  ctx.fillRect(-hullW / 2 - 1, hullH / 2 - treadH + 2, hullW + 2, treadH);

  // Animated tread ribs
  const ribPhase = ((options.treadOffset ?? 0) % 8 + 8) % 8;
  ctx.fillStyle = '#31383d';
  for (let rx = -hullW / 2 + ribPhase; rx < hullW / 2; rx += 8) {
    ctx.fillRect(rx, -hullH / 2 - 1.5, 2.5, treadH - 1);
    ctx.fillRect(rx, hullH / 2 - treadH + 2.5, 2.5, treadH - 1);
  }

  // Hull body per skin
  const hullFill = options.hitFlash && options.hitFlash > 0.25 ? '#f8fafc' : col.primary;
  ctx.fillStyle = col.secondary;
  ctx.strokeStyle = '#14181b';
  ctx.lineWidth = 1.6;

  if (loadout.skin === 'stealth') {
    ctx.beginPath();
    ctx.moveTo(hullW / 2 + 3, 0);
    ctx.lineTo(hullW / 2 - 8, hullH / 2 - 1);
    ctx.lineTo(-hullW / 2 + 2, hullH / 2 - 2);
    ctx.lineTo(-hullW / 2 - 2, 0);
    ctx.lineTo(-hullW / 2 + 2, -hullH / 2 + 2);
    ctx.lineTo(hullW / 2 - 8, -hullH / 2 + 1);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = hullFill;
    ctx.beginPath();
    ctx.moveTo(hullW / 2 - 1, 0);
    ctx.lineTo(hullW / 2 - 10, hullH / 2 - 4);
    ctx.lineTo(-hullW / 2 + 5, hullH / 2 - 5);
    ctx.lineTo(-hullW / 2 + 2, 0);
    ctx.lineTo(-hullW / 2 + 5, -hullH / 2 + 5);
    ctx.lineTo(hullW / 2 - 10, -hullH / 2 + 4);
    ctx.closePath();
    ctx.fill();
  } else if (loadout.skin === 'viper') {
    ctx.beginPath();
    ctx.moveTo(hullW / 2 + 4, 0);
    ctx.lineTo(hullW / 2 - 5, hullH / 2 - 3);
    ctx.lineTo(-hullW / 2, hullH / 2 - 3);
    ctx.lineTo(-hullW / 2, -hullH / 2 + 3);
    ctx.lineTo(hullW / 2 - 5, -hullH / 2 + 3);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = hullFill;
    ctx.fillRect(-hullW / 2 + 3, -hullH / 2 + 5, hullW - 9, hullH - 10);
  } else {
    ctx.beginPath();
    ctx.roundRect(-hullW / 2, -hullH / 2 + 2, hullW, hullH - 4, 4);
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = hullFill;
    ctx.beginPath();
    ctx.roundRect(-hullW / 2 + 3, -hullH / 2 + 5, hullW - 6, hullH - 10, 3);
    ctx.fill();
  }

  // Armor trim / front chevron
  ctx.fillStyle = col.accent;
  ctx.fillRect(hullW / 2 - 8, -hullH / 2 + 7, 3, hullH - 14);
  if (loadout.skin === 'juggernaut') {
    ctx.fillStyle = '#1f2428';
    ctx.fillRect(-hullW / 2 + 2, -hullH / 2 + 1, 8, 5);
    ctx.fillRect(-hullW / 2 + 2, hullH / 2 - 6, 8, 5);
    ctx.fillStyle = col.accent;
    ctx.fillRect(-hullW / 2 + 5, -6, 3, 12);
  }
  ctx.restore();

  // --- TURRET ---
  ctx.save();
  ctx.rotate(turretAngle);

  const rx = -recoil;
  ctx.strokeStyle = '#111518';
  ctx.lineWidth = 1.5;

  if (loadout.skin === 'twin') {
    ctx.fillStyle = '#2d3439';
    ctx.fillRect(4 + rx, -7.2, 21, 5);
    ctx.strokeRect(4 + rx, -7.2, 21, 5);
    ctx.fillRect(4 + rx, 2.2, 21, 5);
    ctx.strokeRect(4 + rx, 2.2, 21, 5);
    ctx.fillStyle = options.heavy ? '#f97316' : col.accent;
    ctx.fillRect(21 + rx, -7.2, 4, 5);
    ctx.fillRect(21 + rx, 2.2, 4, 5);
  } else {
    const barrelLen = loadout.skin === 'juggernaut' ? 27 : loadout.skin === 'viper' ? 28 : 25;
    const barrelW = options.heavy ? 9.5 : loadout.skin === 'heavy' || loadout.skin === 'juggernaut' ? 8.5 : 6.8;
    ctx.fillStyle = '#2d3439';
    ctx.fillRect(3 + rx, -barrelW / 2, barrelLen, barrelW);
    ctx.strokeRect(3 + rx, -barrelW / 2, barrelLen, barrelW);

    // Muzzle brake
    ctx.fillStyle = options.heavy ? '#f97316' : col.secondary;
    ctx.fillRect(barrelLen - 1 + rx, -barrelW / 2 - 1.5, 5, barrelW + 3);
    ctx.strokeRect(barrelLen - 1 + rx, -barrelW / 2 - 1.5, 5, barrelW + 3);
  }

  // Turret cap
  const tFill = options.hitFlash && options.hitFlash > 0.25 ? '#ffffff' : col.secondary;
  ctx.fillStyle = tFill;
  if (loadout.skin === 'heavy' || loadout.skin === 'juggernaut') {
    ctx.beginPath();
    ctx.roundRect(-12, -11, 23, 22, 5);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = hullFill;
    ctx.beginPath();
    ctx.roundRect(-9, -8, 17, 16, 3);
    ctx.fill();
  } else if (loadout.skin === 'stealth') {
    ctx.beginPath();
    ctx.moveTo(12, 0);
    ctx.lineTo(2, 10);
    ctx.lineTo(-11, 8);
    ctx.lineTo(-13, 0);
    ctx.lineTo(-11, -8);
    ctx.lineTo(2, -10);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = hullFill;
    ctx.beginPath();
    ctx.moveTo(8, 0);
    ctx.lineTo(1, 6.5);
    ctx.lineTo(-8, 5);
    ctx.lineTo(-8, -5);
    ctx.lineTo(1, -6.5);
    ctx.closePath();
    ctx.fill();
  } else {
    ctx.beginPath();
    ctx.arc(0, 0, 11.2, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = hullFill;
    ctx.beginPath();
    ctx.arc(0, 0, 8.2, 0, Math.PI * 2);
    ctx.fill();
  }

  // Hatch detail
  ctx.fillStyle = col.accent;
  ctx.beginPath();
  ctx.arc(-2.5, 0, 3.2, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();

  // Shield barrier overlay
  if (options.shielded) {
    ctx.strokeStyle = 'rgba(56, 189, 248, 0.9)';
    ctx.fillStyle = 'rgba(56, 189, 248, 0.14)';
    ctx.lineWidth = 2.6;
    ctx.beginPath();
    ctx.arc(0, 0, TANK_RADIUS + 7, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
  }

  // Dash speed ring
  if (options.dashActive) {
    ctx.strokeStyle = 'rgba(250, 204, 21, 0.8)';
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.arc(0, 0, TANK_RADIUS + 5, 0, Math.PI * 2);
    ctx.stroke();
  }

  ctx.restore();
}

export class ArenaRenderer {
  private bgCache: HTMLCanvasElement | null = null;
  private cachedBgKey = '';

  private ensureBackground(biomeId: BiomeId, worldW: number, worldH: number): HTMLCanvasElement {
    const key = `${biomeId}_${worldW}x${worldH}`;
    if (this.bgCache && this.cachedBgKey === key) return this.bgCache;
    const biome = BIOMES[biomeId];
    const canvas = document.createElement('canvas');
    canvas.width = worldW;
    canvas.height = worldH;
    const ctx = canvas.getContext('2d')!;

    // Checkerboard subtle turf/concrete tiles
    for (let r = 0; r < worldH / TILE_SIZE; r++) {
      for (let c = 0; c < worldW / TILE_SIZE; c++) {
        ctx.fillStyle = (r + c) % 2 === 0 ? biome.ground : biome.groundAlt;
        ctx.fillRect(c * TILE_SIZE, r * TILE_SIZE, TILE_SIZE, TILE_SIZE);
      }
    }

    // Subtle organic grain speckles scaled to arena area
    const speckleCount = Math.round(650 * ((worldW * worldH) / (WORLD_WIDTH * WORLD_HEIGHT)));
    ctx.fillStyle = 'rgba(255,255,255,0.018)';
    for (let i = 0; i < speckleCount; i++) {
      const gx = (i * 7919) % worldW;
      const gy = (i * 6271) % worldH;
      const gs = (i % 3) + 1;
      ctx.fillRect(gx, gy, gs, gs);
    }
    const darkCount = Math.round(420 * ((worldW * worldH) / (WORLD_WIDTH * WORLD_HEIGHT)));
    ctx.fillStyle = 'rgba(0,0,0,0.04)';
    for (let i = 0; i < darkCount; i++) {
      const gx = (i * 4219 + 300) % worldW;
      const gy = (i * 9311 + 120) % worldH;
      ctx.fillRect(gx, gy, 2, 2);
    }

    // Tactical grid lines
    ctx.strokeStyle = biome.gridLine;
    ctx.lineWidth = 1;
    ctx.beginPath();
    for (let x = 0; x <= worldW; x += TILE_SIZE) {
      ctx.moveTo(x, 0);
      ctx.lineTo(x, worldH);
    }
    for (let y = 0; y <= worldH; y += TILE_SIZE) {
      ctx.moveTo(0, y);
      ctx.lineTo(worldW, y);
    }
    ctx.stroke();

    // Central Star capture plaza pad
    const cx = worldW / 2;
    const cy = worldH / 2;
    const padScale = worldW < 1200 ? 0.82 : 1;
    ctx.fillStyle = biome.centerPad;
    ctx.beginPath();
    ctx.arc(cx, cy, 108 * padScale, 0, Math.PI * 2);
    ctx.fill();

    ctx.strokeStyle = 'rgba(229, 169, 26, 0.28)';
    ctx.lineWidth = 3;
    ctx.setLineDash([12, 8]);
    ctx.beginPath();
    ctx.arc(cx, cy, 98 * padScale, 0, Math.PI * 2);
    ctx.stroke();
    ctx.setLineDash([]);

    ctx.strokeStyle = 'rgba(255,255,255,0.08)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(cx - 120 * padScale, cy);
    ctx.lineTo(cx - 52 * padScale, cy);
    ctx.moveTo(cx + 52 * padScale, cy);
    ctx.lineTo(cx + 120 * padScale, cy);
    ctx.moveTo(cx, cy - 120 * padScale);
    ctx.lineTo(cx, cy - 52 * padScale);
    ctx.moveTo(cx, cy + 52 * padScale);
    ctx.lineTo(cx, cy + 120 * padScale);
    ctx.stroke();

    // Outer subtle vignette
    const vig = ctx.createRadialGradient(cx, cy, worldH * 0.3, cx, cy, worldW * 0.65);
    vig.addColorStop(0, 'rgba(0,0,0,0)');
    vig.addColorStop(1, 'rgba(0,0,0,0.38)');
    ctx.fillStyle = vig;
    ctx.fillRect(0, 0, worldW, worldH);

    this.bgCache = canvas;
    this.cachedBgKey = key;
    return canvas;
  }

  public getViewportTransform(
    canvasW: number,
    canvasH: number,
    worldW = WORLD_WIDTH,
    worldH = WORLD_HEIGHT
  ): {
    scale: number;
    offsetX: number;
    offsetY: number;
  } {
    const pad = 12;
    const scale = Math.min((canvasW - pad * 2) / worldW, (canvasH - pad * 2) / worldH);
    const offsetX = (canvasW - worldW * scale) / 2;
    const offsetY = (canvasH - worldH * scale) / 2;
    return { scale, offsetX, offsetY };
  }

  public render(
    ctx: CanvasRenderingContext2D,
    engine: GameEngine,
    canvasW: number,
    canvasH: number,
    lowResources: boolean,
    isMenuBg = false
  ): void {
    const biome = BIOMES[engine.settings.biome];
    ctx.fillStyle = lowResources ? '#14181b' : '#0b0e11';
    ctx.fillRect(0, 0, canvasW, canvasH);

    let scale: number;
    let offsetX: number;
    let offsetY: number;

    const worldW = engine.worldWidth;
    const worldH = engine.worldHeight;

    if (isMenuBg) {
      // Cover screen seamlessly behind menu
      scale = Math.max(canvasW / worldW, canvasH / worldH);
      offsetX = (canvasW - worldW * scale) / 2;
      offsetY = (canvasH - worldH * scale) / 2;
    } else {
      const tf = this.getViewportTransform(canvasW, canvasH, worldW, worldH);
      scale = tf.scale;
      offsetX = tf.offsetX;
      offsetY = tf.offsetY;
    }

    const shake = !lowResources && engine.cameraShake > 0 ? engine.cameraShake : 0;
    const sx = shake ? (Math.random() - 0.5) * shake : 0;
    const sy = shake ? (Math.random() - 0.5) * shake : 0;

    ctx.save();
    ctx.translate(offsetX + sx, offsetY + sy);
    ctx.scale(scale, scale);

    // 1. Background
    if (lowResources) {
      ctx.fillStyle = '#20262a';
      ctx.fillRect(0, 0, worldW, worldH);
      ctx.strokeStyle = 'rgba(229,169,26,0.22)';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(worldW / 2, worldH / 2, 72, 0, Math.PI * 2);
      ctx.stroke();
    } else {
      const bg = this.ensureBackground(engine.settings.biome, worldW, worldH);
      ctx.drawImage(bg, 0, 0);
    }

    // 2. Ground decals (treads, scorch marks, rubble)
    if (!lowResources) {
      for (const d of engine.decals) {
        ctx.save();
        ctx.translate(d.x, d.y);
        ctx.rotate(d.angle);
        ctx.globalAlpha = d.alpha;
        if (d.kind === 'tread') {
          ctx.fillStyle = '#0e110d';
          ctx.fillRect(-3, -12, 6, 4);
          ctx.fillRect(-3, 8, 6, 4);
        } else if (d.kind === 'scorch') {
          const grad = ctx.createRadialGradient(0, 0, 2, 0, 0, d.size);
          grad.addColorStop(0, 'rgba(10,10,10,0.9)');
          grad.addColorStop(0.55, 'rgba(30,22,15,0.5)');
          grad.addColorStop(1, 'rgba(0,0,0,0)');
          ctx.fillStyle = grad;
          ctx.beginPath();
          ctx.arc(0, 0, d.size, 0, Math.PI * 2);
          ctx.fill();
        } else if (d.kind === 'rubble') {
          ctx.fillStyle = '#4e4234';
          ctx.fillRect(-10, -8, 7, 5);
          ctx.fillRect(4, -5, 6, 6);
          ctx.fillRect(-6, 5, 8, 4);
          ctx.fillRect(5, 7, 5, 4);
        }
        ctx.restore();
      }
    }

    // 3. Central Star beacon
    this.drawCenterStar(ctx, engine, lowResources);

    // 4. Power-ups
    for (const p of engine.powerUps) {
      this.drawPowerUp(ctx, p.x, p.y, p.type, p.bobPhase, lowResources);
    }

    // 5. Blocks (solid, destructible w/ cracks, explosive w/ hazard stripes)
    for (const blk of engine.blocks) {
      if (blk.destroyed) continue;
      this.drawBlock(ctx, blk, biome, lowResources, engine.elapsed);
    }

    // 6. Tanks
    for (const tank of engine.tanks) {
      if (!tank.alive) continue;
      const isWinner = engine.winnerPhase && tank.id === engine.winnerId;
      const isNemesis = !isMenuBg && tank.id === engine.nemesisId;
      this.drawTankEntity(ctx, tank, tank.id === engine.selfId, lowResources, isWinner, engine.elapsed, isNemesis);
    }

    // 7. Bullets
    for (const b of engine.bullets) {
      ctx.save();
      if (lowResources) {
        ctx.fillStyle = b.heavy ? '#ef4444' : '#facc15';
        ctx.beginPath();
        ctx.arc(b.x, b.y, b.radius, 0, Math.PI * 2);
        ctx.fill();
      } else {
        const ang = Math.atan2(b.vy, b.vx);
        ctx.translate(b.x, b.y);
        ctx.rotate(ang);
        // Velocity streak
        ctx.fillStyle = b.heavy ? 'rgba(249,115,22,0.45)' : 'rgba(250,204,21,0.35)';
        ctx.beginPath();
        ctx.ellipse(-b.radius * 1.4, 0, b.radius * 2.2, b.radius * 0.65, 0, 0, Math.PI * 2);
        ctx.fill();
        // Shell body
        ctx.fillStyle = '#18181b';
        ctx.beginPath();
        ctx.ellipse(0, 0, b.radius * 1.35, b.radius * 0.9, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = b.color;
        ctx.beginPath();
        ctx.ellipse(0.6, 0, b.radius * 0.95, b.radius * 0.62, 0, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
    }

    // 8. Particles & shockwaves
    if (!lowResources) {
      for (const p of engine.particles) {
        const ratio = Math.max(0, p.life / p.maxLife);
        ctx.save();
        ctx.globalAlpha = p.alpha * ratio;
        if (p.kind === 'ring') {
          const r = p.size * (1 - ratio * 0.72);
          ctx.strokeStyle = p.color;
          ctx.lineWidth = 6 * ratio + 1;
          ctx.beginPath();
          ctx.arc(p.x, p.y, r, 0, Math.PI * 2);
          ctx.stroke();
        } else if (p.kind === 'debris') {
          ctx.translate(p.x, p.y);
          ctx.rotate(p.rotation);
          ctx.fillStyle = p.color;
          ctx.fillRect(-p.size / 2, -p.size / 2, p.size, p.size * 0.8);
        } else {
          ctx.fillStyle = p.color;
          ctx.beginPath();
          ctx.arc(p.x, p.y, p.size, 0, Math.PI * 2);
          ctx.fill();
        }
        ctx.restore();
      }
    }

    // 8b. Closing Sudden-Death Zone Overlay
    if (!isMenuBg && engine.zoneActive) {
      const zcx = worldW / 2;
      const zcy = worldH / 2;
      const r = Math.max(0, engine.zoneRadius);
      ctx.save();
      ctx.beginPath();
      ctx.rect(-400, -400, worldW + 800, worldH + 800);
      if (r > 0) {
        ctx.arc(zcx, zcy, r, 0, Math.PI * 2, true);
      }
      ctx.fillStyle = lowResources ? 'rgba(220, 38, 38, 0.28)' : 'rgba(185, 28, 28, 0.26)';
      ctx.fill('evenodd');

      if (r > 0) {
        ctx.strokeStyle = '#fb7185';
        ctx.lineWidth = lowResources ? 3.5 : 4;
        ctx.setLineDash(lowResources ? [] : [14, 10]);
        ctx.beginPath();
        ctx.arc(zcx, zcy, r, 0, Math.PI * 2);
        ctx.stroke();
        ctx.setLineDash([]);
      }
      ctx.restore();
    }

    // 9. Floating combat text
    if (!isMenuBg) {
      for (const ft of engine.floatingTexts) {
        const alpha = Math.min(1, (ft.life / ft.maxLife) * 1.4);
        ctx.save();
        ctx.globalAlpha = alpha;
        ctx.font = `800 ${ft.size}px "Barlow Condensed", sans-serif`;
        ctx.textAlign = 'center';
        ctx.lineWidth = 3.5;
        ctx.strokeStyle = '#0e1215';
        ctx.strokeText(ft.text, ft.x, ft.y);
        ctx.fillStyle = ft.color;
        ctx.fillText(ft.text, ft.x, ft.y);
        ctx.restore();
      }

      // 10. Floating emote bubbles above tanks
      for (const [playerId, em] of engine.activeEmotes.entries()) {
        const t = engine.tanks.find((x) => x.id === playerId);
        if (!t || !t.alive) continue;
        const def = getEmote(em.emote);
        const progress = 1 - em.timeLeft / em.maxTime;
        const popScale = progress < 0.12 ? 0.55 + (progress / 0.12) * 0.55 : progress < 0.2 ? 1.1 - ((progress - 0.12) / 0.08) * 0.1 : 1;
        const alpha = em.timeLeft < 0.45 ? Math.max(0, em.timeLeft / 0.45) : 1;
        const effR = TANK_RADIUS * (t.powerUps.giant > 0 ? 1.48 : 1);
        const crownOffset = engine.winnerPhase && t.id === engine.winnerId ? 30 : 0;
        const bx = t.x;
        const by = t.y - effR - 46 - crownOffset - progress * 8;

        ctx.save();
        ctx.globalAlpha = alpha;
        ctx.translate(bx, by);
        ctx.scale(popScale, popScale);
        ctx.fillStyle = '#0e1215';
        ctx.strokeStyle = def.color;
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.roundRect(-20, -16, 40, 30, 8);
        ctx.fill();
        ctx.stroke();

        // Pointer triangle
        ctx.fillStyle = def.color;
        ctx.beginPath();
        ctx.moveTo(-5, 14);
        ctx.lineTo(5, 14);
        ctx.lineTo(0, 20);
        ctx.closePath();
        ctx.fill();

        ctx.font = def.id === 'gg' ? '800 13px "Barlow Condensed", sans-serif' : '16px system-ui, sans-serif';
        ctx.fillStyle = def.color;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(def.glyph, 0, -0.5);
        ctx.restore();
      }
    }

    ctx.restore();

    // Soft pulsing red screen vignette when local player is at low HP
    if (!isMenuBg && !engine.winnerPhase) {
      const me = engine.tanks.find((t) => t.id === engine.selfId);
      if (me && engine.isTankLowHp(me)) {
        const pulse = 0.55 + Math.sin(performance.now() * 0.005) * 0.25;
        ctx.save();
        if (lowResources) {
          ctx.strokeStyle = `rgba(220, 38, 38, ${0.42 * pulse})`;
          ctx.lineWidth = 10;
          ctx.strokeRect(0, 0, canvasW, canvasH);
        } else {
          const vg = ctx.createRadialGradient(
            canvasW / 2,
            canvasH / 2,
            Math.min(canvasW, canvasH) * 0.28,
            canvasW / 2,
            canvasH / 2,
            Math.max(canvasW, canvasH) * 0.65
          );
          vg.addColorStop(0, 'rgba(220, 38, 38, 0)');
          vg.addColorStop(1, `rgba(185, 28, 28, ${(0.36 * pulse).toFixed(3)})`);
          ctx.fillStyle = vg;
          ctx.fillRect(0, 0, canvasW, canvasH);
        }
        ctx.restore();
      }
    }

    // Screen-space hitmarker flash above own tank / center when landing shots
    if (!isMenuBg && engine.hitMarkerTimer > 0) {
      const me = engine.tanks.find((t) => t.id === engine.selfId);
      if (me) {
        const hx = offsetX + me.x * scale;
        const hy = offsetY + me.y * scale;
        const a = Math.min(1, engine.hitMarkerTimer / 0.14);
        const size = engine.hitMarkerLethal ? 11 : 7;
        const gap = engine.hitMarkerLethal ? 10 : 12;
        ctx.save();
        ctx.translate(hx, hy);
        ctx.globalAlpha = a * 0.9;
        ctx.strokeStyle = engine.hitMarkerLethal ? '#facc15' : '#ffffff';
        ctx.lineWidth = engine.hitMarkerLethal ? 2.8 : 2;
        for (let i = 0; i < 4; i++) {
          ctx.rotate(Math.PI / 2);
          ctx.beginPath();
          ctx.moveTo(gap, gap);
          ctx.lineTo(gap + size, gap + size);
          ctx.stroke();
        }
        ctx.restore();
      }
    }
  }

  private drawCenterStar(
    ctx: CanvasRenderingContext2D,
    engine: GameEngine,
    lowResources: boolean
  ): void {
    const { active, x, y, pulse, respawnTimer } = engine.star;
    if (!active) {
      if (engine.settings.starRespawn && respawnTimer > 0) {
        ctx.save();
        ctx.strokeStyle = 'rgba(250,204,21,0.3)';
        ctx.lineWidth = 3;
        const pct = 1 - Math.min(1, respawnTimer / 18);
        ctx.beginPath();
        ctx.arc(x, y, 22, -Math.PI / 2, -Math.PI / 2 + pct * Math.PI * 2);
        ctx.stroke();
        ctx.fillStyle = 'rgba(250,204,21,0.65)';
        ctx.font = '700 12px "JetBrains Mono", monospace';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(`${Math.ceil(respawnTimer)}s`, x, y);
        ctx.restore();
      }
      return;
    }

    ctx.save();
    ctx.translate(x, y);
    if (lowResources) {
      drawStarPolygon(ctx, 0, 0, 5, 19, 9);
      ctx.fillStyle = '#facc15';
      ctx.fill();
      ctx.restore();
      return;
    }

    const glowR = 32 + Math.sin(pulse) * 6;
    const g = ctx.createRadialGradient(0, 0, 4, 0, 0, glowR);
    g.addColorStop(0, 'rgba(250, 204, 21, 0.55)');
    g.addColorStop(1, 'rgba(250, 204, 21, 0)');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(0, 0, glowR, 0, Math.PI * 2);
    ctx.fill();

    ctx.rotate(Math.sin(pulse * 0.6) * 0.25);
    const scale = 1 + Math.sin(pulse * 1.4) * 0.08;
    ctx.scale(scale, scale);

    drawStarPolygon(ctx, 0, 0, 5, 22, 10);
    ctx.fillStyle = '#facc15';
    ctx.strokeStyle = '#713f12';
    ctx.lineWidth = 2.5;
    ctx.fill();
    ctx.stroke();

    drawStarPolygon(ctx, 0, 0, 5, 12, 5.5);
    ctx.fillStyle = '#fef9c3';
    ctx.fill();
    ctx.restore();
  }

  private drawPowerUp(
    ctx: CanvasRenderingContext2D,
    x: number,
    y: number,
    type: PowerUpType,
    phase: number,
    lowResources: boolean
  ): void {
    const meta = POWERUP_META[type];
    const isDebuff = Boolean(meta.isDebuff);
    const bobY = lowResources ? 0 : Math.sin(phase) * (isDebuff ? 2.2 : 3.2);
    ctx.save();
    ctx.translate(x, y + bobY);

    if (lowResources) {
      ctx.fillStyle = meta.color;
      if (isDebuff) {
        ctx.beginPath();
        ctx.moveTo(0, -15);
        ctx.lineTo(15, 0);
        ctx.lineTo(0, 15);
        ctx.lineTo(-15, 0);
        ctx.closePath();
        ctx.fill();
      } else {
        ctx.fillRect(-13, -13, 26, 26);
      }
      ctx.fillStyle = '#0e1215';
      ctx.font = '800 10px "JetBrains Mono", monospace';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(meta.short, 0, 0.5);
      ctx.restore();
      return;
    }

    // Subtle ground ring & glow halo
    ctx.fillStyle = 'rgba(0,0,0,0.34)';
    ctx.beginPath();
    ctx.ellipse(0, 15 - bobY, 14, 5, 0, 0, Math.PI * 2);
    ctx.fill();

    const pulseR = 22 + Math.sin(phase * 1.4) * 3;
    ctx.strokeStyle = meta.color;
    ctx.globalAlpha = isDebuff ? 0.48 : 0.28;
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.arc(0, 0, pulseR, 0, Math.PI * 2);
    ctx.stroke();
    ctx.globalAlpha = 1;

    if (isDebuff) {
      // Warning diamond silhouette for power-down so players recognize it immediately
      ctx.save();
      ctx.rotate(Math.PI / 4);
      ctx.fillStyle = meta.bg;
      ctx.strokeStyle = meta.color;
      ctx.lineWidth = 2.4;
      ctx.beginPath();
      ctx.roundRect(-13, -13, 26, 26, 4);
      ctx.fill();
      ctx.stroke();
      ctx.restore();
    } else {
      ctx.fillStyle = meta.bg;
      ctx.strokeStyle = meta.color;
      ctx.lineWidth = 2.2;
      ctx.beginPath();
      ctx.roundRect(-15, -15, 30, 30, 6);
      ctx.fill();
      ctx.stroke();
    }

    ctx.fillStyle = meta.color;
    ctx.font = '800 12px "Barlow Condensed", sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(meta.short, 0, 1);

    // Crisp micro trade-off label below crate
    ctx.font = '700 9.5px "Plus Jakarta Sans", sans-serif';
    ctx.lineWidth = 2.4;
    ctx.strokeStyle = 'rgba(10,14,17,0.9)';
    ctx.strokeText(isDebuff ? 'DEBUFF' : meta.tradeOff, 0, 26 - bobY * 0.4);
    ctx.fillStyle = isDebuff ? '#fda4af' : 'rgba(240,243,241,0.85)';
    ctx.fillText(isDebuff ? 'DEBUFF' : meta.tradeOff, 0, 26 - bobY * 0.4);
    ctx.restore();
  }

  private drawBlock(
    ctx: CanvasRenderingContext2D,
    blk: BlockState,
    biome: (typeof BIOMES)[BiomeId],
    lowResources: boolean,
    elapsed: number
  ): void {
    const { x, y, w, h, kind, hp, maxHp } = blk;

    if (lowResources) {
      if (kind === 'solid') {
        ctx.fillStyle = '#475569';
        ctx.fillRect(x, y, w, h);
      } else if (kind === 'destructible') {
        ctx.fillStyle = hp === 3 ? '#9a7b4f' : hp === 2 ? '#7c623d' : '#5e4628';
        ctx.fillRect(x + 1, y + 1, w - 2, h - 2);
        if (hp < maxHp) {
          ctx.strokeStyle = '#1f1810';
          ctx.lineWidth = 2;
          ctx.beginPath();
          ctx.moveTo(x + 8, y + 8);
          ctx.lineTo(x + w * 0.52, y + h * 0.48);
          ctx.lineTo(x + w - 10, y + h - 8);
          ctx.stroke();
        }
      } else {
        ctx.fillStyle = blk.fuseTimer > 0 ? '#facc15' : '#dc2626';
        ctx.fillRect(x + 3, y + 3, w - 6, h - 6);
        ctx.strokeStyle = '#facc15';
        ctx.lineWidth = 2;
        ctx.strokeRect(x + 3, y + 3, w - 6, h - 6);
      }
      return;
    }

    // Drop shadow for interior blocks
    ctx.fillStyle = 'rgba(0,0,0,0.32)';
    ctx.fillRect(x + 4, y + 6, w, h);

    if (kind === 'solid') {
      ctx.fillStyle = biome.wallBorder;
      ctx.fillRect(x, y, w, h);
      ctx.fillStyle = biome.wallFill;
      ctx.fillRect(x + 2, y + 2, w - 4, h - 4);
      ctx.fillStyle = biome.wallTop;
      ctx.fillRect(x + 4, y + 4, w - 8, h - 10);
      // Corner rivets
      ctx.fillStyle = 'rgba(0,0,0,0.3)';
      ctx.fillRect(x + 7, y + 7, 3, 3);
      ctx.fillRect(x + w - 10, y + 7, 3, 3);
      ctx.fillRect(x + 7, y + h - 12, 3, 3);
      ctx.fillRect(x + w - 10, y + h - 12, 3, 3);
      return;
    }

    if (kind === 'destructible') {
      const flash = blk.hitFlash > 0.25;
      ctx.fillStyle = biome.crateTrim;
      ctx.fillRect(x + 1, y + 1, w - 2, h - 2);
      ctx.fillStyle = flash ? '#d8c5a8' : biome.crateFill;
      ctx.fillRect(x + 3, y + 3, w - 6, h - 6);
      ctx.fillStyle = flash ? '#f0e5d2' : biome.crateTop;
      ctx.fillRect(x + 6, y + 6, w - 12, h - 13);

      // Subtle crate brace lines
      ctx.strokeStyle = biome.crateTrim;
      ctx.lineWidth = 2;
      ctx.strokeRect(x + 6, y + 6, w - 12, h - 13);
      ctx.beginPath();
      ctx.moveTo(x + 6, y + 6);
      ctx.lineTo(x + w - 6, y + h - 7);
      ctx.stroke();

      // Progressive visible cracks & fractures before breaking!
      if (hp <= 2) {
        ctx.strokeStyle = '#1f1810';
        ctx.lineWidth = 2.2;
        ctx.beginPath();
        ctx.moveTo(x + 10, y + 6);
        ctx.lineTo(x + 24, y + 22);
        ctx.lineTo(x + 18, y + 34);
        ctx.moveTo(x + 24, y + 22);
        ctx.lineTo(x + 38, y + 26);
        ctx.stroke();
      }
      if (hp <= 1) {
        // Heavy fracture network + dark interior fissure
        ctx.strokeStyle = '#120d08';
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.moveTo(x + w - 8, y + 8);
        ctx.lineTo(x + 26, y + 24);
        ctx.lineTo(x + 12, y + h - 8);
        ctx.moveTo(x + 26, y + 24);
        ctx.lineTo(x + 34, y + h - 6);
        ctx.moveTo(x + 6, y + 26);
        ctx.lineTo(x + 22, y + 24);
        ctx.stroke();

        // Highlight chips around cracks
        ctx.strokeStyle = 'rgba(255,245,220,0.35)';
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.moveTo(x + 12, y + 7);
        ctx.lineTo(x + 25, y + 21);
        ctx.stroke();
      }
      return;
    }

    // Explosive hazard block (red barrel crate w/ diagonal warning bands)
    const fusing = blk.fuseTimer > 0;
    const pulse = fusing ? Math.sin(elapsed * 45) > 0 : Math.sin(elapsed * 4.5 + blk.id) > 0.65;
    ctx.fillStyle = '#3b0a0a';
    ctx.fillRect(x + 3, y + 3, w - 6, h - 6);
    ctx.fillStyle = fusing && pulse ? '#fde047' : '#b91c1c';
    ctx.fillRect(x + 5, y + 5, w - 10, h - 10);

    // Hazard stripe band across middle
    ctx.save();
    ctx.beginPath();
    ctx.rect(x + 5, y + h / 2 - 7, w - 10, 14);
    ctx.clip();
    ctx.fillStyle = '#18181b';
    ctx.fillRect(x + 5, y + h / 2 - 7, w - 10, 14);
    ctx.fillStyle = '#eab308';
    for (let sx = -12; sx < w + 12; sx += 12) {
      ctx.beginPath();
      ctx.moveTo(x + sx, y + h / 2 - 7);
      ctx.lineTo(x + sx + 6, y + h / 2 - 7);
      ctx.lineTo(x + sx, y + h / 2 + 7);
      ctx.lineTo(x + sx - 6, y + h / 2 + 7);
      ctx.closePath();
      ctx.fill();
    }
    ctx.restore();

    // Steel rim & center warning light
    ctx.strokeStyle = '#27272a';
    ctx.lineWidth = 2;
    ctx.strokeRect(x + 5, y + 5, w - 10, h - 10);
    ctx.fillStyle = pulse ? '#fef08a' : '#fca5a5';
    ctx.beginPath();
    ctx.arc(x + w / 2, y + 11, 2.8, 0, Math.PI * 2);
    ctx.fill();
  }

  private drawTankEntity(
    ctx: CanvasRenderingContext2D,
    tank: TankState,
    isSelf: boolean,
    lowResources: boolean,
    isWinner = false,
    elapsed = 0,
    isNemesis = false
  ): void {
    const isGiant = tank.powerUps.giant > 0;
    const tankScale = isGiant ? 1.48 : 1;
    const effRadius = TANK_RADIUS * tankScale;

    // Winner spotlight glow underneath the tank
    if (isWinner) {
      ctx.save();
      if (!lowResources) {
        const pulse = 1 + Math.sin(elapsed * 6) * 0.08;
        const haloR = (effRadius + 34) * pulse;
        const grad = ctx.createRadialGradient(tank.x, tank.y, effRadius * 0.4, tank.x, tank.y, haloR);
        grad.addColorStop(0, 'rgba(250, 204, 21, 0.45)');
        grad.addColorStop(0.55, 'rgba(245, 158, 11, 0.18)');
        grad.addColorStop(1, 'rgba(245, 158, 11, 0)');
        ctx.fillStyle = grad;
        ctx.beginPath();
        ctx.arc(tank.x, tank.y, haloR, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.strokeStyle = '#facc15';
      ctx.lineWidth = lowResources ? 3 : 2.6;
      ctx.setLineDash([8, 5]);
      ctx.beginPath();
      ctx.arc(tank.x, tank.y, effRadius + 16, elapsed * 1.4, elapsed * 1.4 + Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    }

    drawTankSprite(ctx, tank.x, tank.y, tank.bodyAngle, tank.turretAngle, tank.loadout, {
      scale: tankScale,
      recoil: tank.recoil,
      treadOffset: tank.treadOffset,
      hitFlash: tank.hitFlash,
      lowResources,
      shielded: tank.powerUps.shieldHp > 0 && tank.powerUps.shieldTime > 0,
      heavy: tank.powerUps.heavy > 0,
      dashActive: tank.dashTime > 0,
    });

    // Subtle self ring or giant warning ring
    if (isGiant) {
      ctx.save();
      ctx.strokeStyle = 'rgba(251, 113, 133, 0.72)';
      ctx.lineWidth = 2;
      ctx.setLineDash([6, 5]);
      ctx.beginPath();
      ctx.arc(tank.x, tank.y, effRadius + 8, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    } else if (isSelf && !isWinner) {
      ctx.save();
      ctx.strokeStyle = 'rgba(229, 169, 26, 0.55)';
      ctx.lineWidth = 1.6;
      ctx.setLineDash([4, 4]);
      ctx.beginPath();
      ctx.arc(tank.x, tank.y, effRadius + 10, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    }

    // Compact HP bar + Name above tank
    const barW = 38;
    const barH = 5;
    const bx = tank.x - barW / 2;
    const by = tank.y - effRadius - 14;
    const hpRatio = Math.max(0, Math.min(1, tank.hp / Math.max(1, tank.maxHp)));

    ctx.fillStyle = 'rgba(10, 14, 17, 0.85)';
    ctx.fillRect(bx - 1, by - 1, barW + 2, barH + 2);
    ctx.fillStyle = hpRatio > 0.55 ? '#3fb67a' : hpRatio > 0.25 ? '#eab308' : '#ef4444';
    ctx.fillRect(bx, by, barW * hpRatio, barH);

    // Subtle tick dividers when maxHp <= 10
    if (tank.maxHp > 1 && tank.maxHp <= 10 && !lowResources) {
      ctx.fillStyle = 'rgba(10, 14, 17, 0.65)';
      for (let i = 1; i < tank.maxHp; i++) {
        ctx.fillRect(bx + (barW * i) / tank.maxHp, by, 1, barH);
      }
    }

    ctx.save();
    ctx.font = isWinner
      ? '800 13px "Plus Jakarta Sans", sans-serif'
      : '700 11px "Plus Jakarta Sans", sans-serif';
    ctx.textAlign = 'center';
    ctx.fillStyle = isWinner || isSelf ? '#fde047' : 'rgba(240, 243, 241, 0.9)';
    if (!lowResources) {
      ctx.lineWidth = 2.8;
      ctx.strokeStyle = 'rgba(10,14,17,0.9)';
      ctx.strokeText(tank.name, tank.x, by - 4);
    }
    ctx.fillText(tank.name, tank.x, by - 4);
    ctx.restore();

    // Golden Crown floating above the winner!
    if (isWinner) {
      const bob = lowResources ? 0 : Math.sin(elapsed * 5.2) * 3.5;
      this.drawCrown(ctx, tank.x, by - 30 + bob, lowResources, elapsed);
    } else if (isNemesis) {
      // Nemesis warning badge above rival who killed you 3x in a row
      const bob = lowResources ? 0 : Math.sin(elapsed * 6.5) * 2;
      ctx.save();
      ctx.strokeStyle = 'rgba(248, 113, 113, 0.85)';
      ctx.lineWidth = 2;
      ctx.setLineDash([5, 4]);
      ctx.beginPath();
      ctx.arc(tank.x, tank.y, effRadius + 9, 0, Math.PI * 2);
      ctx.stroke();
      ctx.setLineDash([]);

      ctx.font = '800 10px "Barlow Condensed", sans-serif';
      ctx.textAlign = 'center';
      ctx.fillStyle = '#fca5a5';
      ctx.lineWidth = 2.6;
      ctx.strokeStyle = 'rgba(127, 29, 29, 0.95)';
      ctx.strokeText('NÉMESIS', tank.x, by - 20 + bob);
      ctx.fillText('NÉMESIS', tank.x, by - 20 + bob);
      ctx.restore();
    }
  }

  private drawCrown(
    ctx: CanvasRenderingContext2D,
    x: number,
    y: number,
    lowResources: boolean,
    elapsed: number
  ): void {
    ctx.save();
    ctx.translate(x, y);
    if (!lowResources) {
      const tilt = Math.sin(elapsed * 3.2) * 0.08;
      ctx.rotate(tilt);
      // Soft golden aura behind crown
      const g = ctx.createRadialGradient(0, 0, 2, 0, 0, 24);
      g.addColorStop(0, 'rgba(250, 204, 21, 0.55)');
      g.addColorStop(1, 'rgba(250, 204, 21, 0)');
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.arc(0, 0, 24, 0, Math.PI * 2);
      ctx.fill();
    }

    // Crown silhouette
    ctx.beginPath();
    ctx.moveTo(-14, 9);
    ctx.lineTo(-16, -5);
    ctx.lineTo(-7, 1);
    ctx.lineTo(0, -11);
    ctx.lineTo(7, 1);
    ctx.lineTo(16, -5);
    ctx.lineTo(14, 9);
    ctx.closePath();

    ctx.fillStyle = '#facc15';
    ctx.fill();
    ctx.strokeStyle = '#713f12';
    ctx.lineWidth = 2.2;
    ctx.lineJoin = 'round';
    ctx.stroke();

    // Crown band & jewels
    ctx.fillStyle = '#eab308';
    ctx.fillRect(-13, 4.5, 26, 4);
    if (!lowResources) {
      ctx.fillStyle = '#fef9c3';
      ctx.beginPath();
      ctx.arc(0, -11, 2.2, 0, Math.PI * 2);
      ctx.arc(-16, -5, 1.8, 0, Math.PI * 2);
      ctx.arc(16, -5, 1.8, 0, Math.PI * 2);
      ctx.fill();

      ctx.fillStyle = '#ef4444';
      ctx.beginPath();
      ctx.arc(0, 6.2, 1.8, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#38bdf8';
      ctx.beginPath();
      ctx.arc(-7.5, 6.2, 1.4, 0, Math.PI * 2);
      ctx.arc(7.5, 6.2, 1.4, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }
}
