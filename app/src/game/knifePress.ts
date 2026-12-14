import type { PrepStyle } from '../types.js';

// Relative peel resistance for the atlas preparation families, tuned for play.
export const peelResistance: Record<PrepStyle, number> = {
  berry: .52, citrus: 1.22, melon: 1.38, stone: .78, tropical: .94, slice: .82,
};

/** Damped vertical hand motion, with an elastic skin that yields under pressure and draw. */
export class KnifePress {
  readonly raised = 2.15;
  height = this.raised;
  velocity = 0;
  compression = 0;
  impact = 0;
  brokeSkin = false;
  cutThrough = false;
  private divided = false;
  private work = 0;
  private skinHeight: number | null = null;

  releaseSkin(): void {
    this.divided = false;
    this.skinHeight = null;
    this.work = 0;
  }

  step(dt:number, pressure:number, surface:number, toughness=.68, drawSpeed=0, quickChop=false):void {
    this.impact = 0;
    this.brokeSkin = false;
    this.cutThrough = false;
    if (!pressure || surface <= 0) this.releaseSkin();
    const stiffness=quickChop ? 275 : pressure>0 ? 144 : 183;
    const damping=quickChop ? 22 : pressure>0 ? 18 : 20;
    let remaining = Math.min(.08, Math.max(0,dt));
    while (remaining>1e-8) {
      const h = Math.min(1/120,remaining);
      remaining -= h;
      const requested = this.raised-(this.raised+.35)*pressure;
      if (this.skinHeight === null && pressure>0 && surface>0 && this.height<=surface+.025) {
        this.skinHeight = surface;
      }
      let target = requested;
      const contact = this.skinHeight !== null && requested < this.skinHeight;
      if (contact && this.work < 1) {
        // A released tap carries the downstroke through. A sustained press
        // yields to actual travel along the edge, including stylus strokes.
        const creep = Math.max(0,pressure-.66)*(quickChop?14:4.7);
        this.work += h*(creep+Math.min(10,Math.abs(drawSpeed))*pressure*2.7)/toughness;
        this.brokeSkin ||= this.work >= 1;
        if (this.work < 1) {
          target=Math.max(requested,this.skinHeight!-Math.min(this.skinHeight!*.20,.045+.14*pressure));
          this.velocity=Math.max(this.velocity,-2.6);
        } else {
          this.velocity=Math.min(this.velocity,-(quickChop?5:3.4)*pressure);
        }
      }
      const inside = contact && this.height <= surface+.025;
      const resistance = inside && this.velocity<0 ? Math.min(38,4+Math.abs(this.velocity)*3)/(1+.3*Math.abs(drawSpeed)) : 0;
      this.velocity += (stiffness*(target-this.height)-damping*this.velocity+resistance)*h;
      const wasAboveBoard=this.height>0;
      this.height += this.velocity*h;
      if (this.height<=0) {
        if (wasAboveBoard && this.velocity<-.65) this.impact = Math.max(this.impact,-this.velocity);
        this.height = 0;
        this.velocity = 0;
      }
      // Breaking the peel makes a sound. The fruit comes apart after the edge
      // has travelled into the flesh, so a shallow touch cannot release pieces.
      if(contact && this.work>=1 && !this.divided) {
        const depth=Math.min(.56,this.skinHeight!*.46);
        if(this.height<=this.skinHeight!-depth) {
          this.divided=true;
          this.cutThrough=true;
        }
      }
      const dent = contact ? Math.max(0,this.skinHeight!-this.height) : 0;
      const strain = Math.min(.115,dent*(this.work<1?.45:.1)+resistance*.0014);
      this.compression += (strain-this.compression)*(1-Math.exp(-24*h));
    }
  }
}
