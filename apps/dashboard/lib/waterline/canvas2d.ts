/**
 * The same instrument in Canvas 2D, for browsers without WebGL2 or after a lost
 * context. Same layout, same encodings, no reflection noise, no motion.
 */
import type { Temperature, WaterlineLayout } from './layout';

const COLORS = {
  lumen: 'rgb(214, 228, 255)',
  neutral: 'rgb(255, 238, 214)',
  ember: 'rgb(255, 170, 72)',
  'ember-hot': 'rgb(255, 146, 52)',
  signal: 'rgb(255, 84, 64)',
  none: 'rgba(0,0,0,0)',
} satisfies Record<Temperature, string>;
const GOLD = 'rgb(240, 196, 110)';
const HAIR = 'rgba(170, 184, 204, ';

export function drawWaterline2d(ctx: CanvasRenderingContext2D, model: WaterlineLayout, dpr: number): void {
  const { width, sceneHeight, lineY } = model;
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  const sky = ctx.createLinearGradient(0, 0, 0, lineY);
  sky.addColorStop(0, 'rgb(8, 10, 14)');
  sky.addColorStop(1, 'rgb(17, 20, 28)');
  ctx.fillStyle = sky;
  ctx.fillRect(0, 0, width, lineY);
  const sea = ctx.createLinearGradient(0, lineY, 0, sceneHeight);
  sea.addColorStop(0, 'rgb(14, 17, 24)');
  sea.addColorStop(1, 'rgb(6, 7, 10)');
  ctx.fillStyle = sea;
  ctx.fillRect(0, lineY, width, sceneHeight - lineY);

  for (const slot of model.slots) {
    if (slot.temperature === 'none') continue;
    const color = COLORS[slot.temperature];
    const tipY = lineY - slot.tip;
    // reflection
    if (slot.tip > 0) {
      const reflect = ctx.createLinearGradient(0, lineY, 0, lineY + Math.min(slot.tip, model.depth) * 0.6);
      reflect.addColorStop(0, 'rgba(200, 210, 230, 0.18)');
      reflect.addColorStop(1, 'rgba(200, 210, 230, 0)');
      ctx.fillStyle = reflect;
      ctx.fillRect(slot.x - slot.core / 2, lineY, slot.core, Math.min(slot.tip, model.depth) * 0.6);
    }
    // filament: dim root, lit tip
    const body = ctx.createLinearGradient(0, lineY, 0, tipY);
    body.addColorStop(0, HAIR + '0.12)');
    body.addColorStop(1, color);
    ctx.strokeStyle = body;
    ctx.lineWidth = slot.core;
    ctx.beginPath();
    ctx.moveTo(slot.x, lineY);
    ctx.lineTo(slot.x, tipY);
    ctx.stroke();
    // wake
    if (slot.prev !== null) {
      ctx.strokeStyle = HAIR + '0.3)';
      ctx.lineWidth = 0.75;
      ctx.beginPath();
      ctx.arc(slot.x, lineY - slot.prev, 1.8, 0, Math.PI * 2);
      ctx.stroke();
    }
    // cost mark, anchored
    if (slot.cost !== null) {
      if (slot.cost > slot.tip) {
        ctx.strokeStyle = HAIR + '0.12)';
        ctx.lineWidth = 0.75;
        ctx.setLineDash([1.5, 1.5]);
        ctx.beginPath();
        ctx.moveTo(slot.x, tipY);
        ctx.lineTo(slot.x, lineY - slot.cost);
        ctx.stroke();
        ctx.setLineDash([]);
      }
      const locked = slot.lockedProfit && slot.cost < 0;
      ctx.fillStyle = locked ? GOLD : HAIR + '0.6)';
      ctx.fillRect(slot.x - 3, lineY - slot.cost - 0.5, 6, 1);
      if (locked) {
        ctx.fillStyle = 'rgba(240, 196, 110, 0.4)';
        ctx.fillRect(slot.x - 0.4, lineY, 0.8, -slot.cost);
      }
    }
    // tip bead with a small halo
    const halo = ctx.createRadialGradient(slot.x, tipY, 0, slot.x, tipY, 9);
    halo.addColorStop(0, color);
    halo.addColorStop(0.25, color.replace('rgb', 'rgba').replace(')', ', 0.35)'));
    halo.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = halo;
    ctx.fillRect(slot.x - 9, tipY - 9, 18, 18);
    // gate diamond
    if (slot.gateDays !== null) {
      ctx.fillStyle = slot.earningsSeat ? GOLD : HAIR + '0.8)';
      ctx.beginPath();
      const cy = tipY - 12;
      ctx.moveTo(slot.x, cy - 3);
      ctx.lineTo(slot.x + 3, cy);
      ctx.lineTo(slot.x, cy + 3);
      ctx.lineTo(slot.x - 3, cy);
      ctx.closePath();
      ctx.fill();
    }
    // stage on the line
    if (slot.stage === 'trail' || slot.stage === 'half_sold') {
      ctx.fillStyle = GOLD;
      const half = model.pitch * 0.3;
      if (slot.stage === 'trail') ctx.fillRect(slot.x - half, lineY - 0.5, half * 2, 1);
      else {
        ctx.fillRect(slot.x - half, lineY - 0.5, half - 2, 1);
        ctx.fillRect(slot.x + 2, lineY - 0.5, half - 2, 1);
      }
    }
    if (slot.stage === 'cost') {
      ctx.fillStyle = HAIR + '0.45)';
      ctx.fillRect(slot.x - model.pitch * 0.3, lineY + 2, model.pitch * 0.6, 1);
    }
  }
  // the line
  ctx.fillStyle = HAIR + '0.7)';
  ctx.fillRect(0, lineY - 0.5, width, 1);
}
