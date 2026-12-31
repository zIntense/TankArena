import { useEffect, useRef } from 'react';
import { getTrail } from '../game/cosmetics';
import { drawTankSprite } from '../game/renderer';
import type { Loadout } from '../game/types';

interface TankPreviewProps {
  loadout: Loadout;
  width?: number;
  height?: number;
  scale?: number;
  animate?: boolean;
  lowResources?: boolean;
  className?: string;
}

export function TankPreview({
  loadout,
  width = 160,
  height = 110,
  scale = 1.45,
  animate = true,
  lowResources = false,
  className = '',
}: TankPreviewProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    canvas.width = width * dpr;
    canvas.height = height * dpr;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    let raf = 0;
    const particles: Array<{ x: number; y: number; vx: number; vy: number; r: number; life: number; color: string }> = [];
    let last = performance.now();
    let t = 0;
    let emitAcc = 0;

    const renderFrame = (now: number) => {
      const dt = Math.min(0.05, (now - last) / 1000);
      last = now;
      if (animate) t += dt;

      ctx.clearRect(0, 0, width, height);

      const cx = width * 0.54;
      const cy = height * 0.52;
      const trail = getTrail(loadout.trail);

      if (animate && !lowResources && trail.id !== 'none') {
        emitAcc += dt;
        if (emitAcc >= 0.055) {
          emitAcc = 0;
          particles.push({
            x: cx - 22 * scale,
            y: cy + (Math.random() - 0.5) * 16,
            vx: -46 - Math.random() * 26,
            vy: (Math.random() - 0.5) * 18,
            r: trail.id === 'smoke' || trail.id === 'dust' ? 6 + Math.random() * 4 : 3 + Math.random() * 3,
            life: 0.75,
            color: Math.random() > 0.45 ? trail.color : trail.secondary,
          });
        }
        for (let i = particles.length - 1; i >= 0; i--) {
          const p = particles[i];
          p.life -= dt;
          p.x += p.vx * dt;
          p.y += p.vy * dt;
          if (p.life <= 0) {
            particles.splice(i, 1);
            continue;
          }
          ctx.save();
          ctx.globalAlpha = Math.max(0, p.life / 0.75) * (trail.id === 'smoke' ? 0.5 : 0.9);
          ctx.fillStyle = p.color;
          ctx.beginPath();
          ctx.arc(p.x, p.y, p.r, 0, Math.PI * 2);
          ctx.fill();
          ctx.restore();
        }
      }

      const turretAngle = animate ? Math.sin(t * 0.9) * 0.42 : -0.2;
      drawTankSprite(ctx, cx, cy, 0, turretAngle, loadout, {
        scale,
        treadOffset: animate ? t * 38 : 0,
        lowResources,
      });

      if (animate) {
        raf = requestAnimationFrame(renderFrame);
      }
    };

    raf = requestAnimationFrame(renderFrame);
    return () => cancelAnimationFrame(raf);
  }, [loadout, width, height, scale, animate, lowResources]);

  return (
    <canvas
      ref={canvasRef}
      style={{ width, height }}
      className={className}
      aria-label="Tank preview"
    />
  );
}
