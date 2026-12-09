/** A damped vertical hand drive in board units. Fruit drag opposes penetration. */
export class KnifePress {
  readonly raised = 2.15;
  height = this.raised;
  velocity = 0;
  compression = 0;
  impact = 0;

  step(dt:number, pressure:number, surface:number):void {
    this.impact = 0;
    let remaining = Math.min(.08, Math.max(0,dt));
    while (remaining>1e-8) {
      const h=Math.min(1/120,remaining);
      remaining-=h;
      const target=this.raised-(this.raised+.35)*pressure;
      const inside=surface>0 && this.height<=surface && pressure>0;
      const resistance=inside && this.velocity<0 ? Math.min(40,5+Math.abs(this.velocity)*4) : 0;
      const acceleration=105*(target-this.height)-15*this.velocity+resistance;
      this.velocity+=acceleration*h;
      this.height+=this.velocity*h;
      if (this.height<=0) {
        if (this.velocity < -.65) this.impact=Math.max(this.impact,-this.velocity);
        this.height=0;
        this.velocity=0;
      }
      const strain=inside ? Math.min(.115,(surface-this.height)*.10+resistance*.0016) : 0;
      this.compression+=(Math.max(0,strain)-this.compression)*(1-Math.exp(-24*h));
    }
  }
}
