import type { P } from './fruitCuts.js';

// Board units relative to the centre of the saucer. A reserved landing also
// occupies space while another piece is still travelling through the air.
export interface PlateFootprint {
  x:number; y:number; halfX:number; halfY:number; top:number;
}

export function plateLanding(preferred:P, halfX:number, halfY:number, occupied:PlateFootprint[]):P {
  let best:P=[0,0], score=Infinity;
  const limit=Math.max(.5,1.52-Math.max(halfX,halfY)*.8);
  function consider(x:number,y:number) {
    const radius=Math.hypot(x,y);
    if(radius>limit+.001) return;
    let top=0, overhang=0;
    for(const p of occupied) {
      const dx=Math.abs(x-p.x),dy=Math.abs(y-p.y);
      if(dx>=p.halfX+halfX+.025 || dy>=p.halfY+halfY+.025) continue;
      if(p.top>=top) {
        top=p.top;
        overhang=Math.max(0,dx-p.halfX,dy-p.halfY);
      }
    }
    // Prefer open ceramic. If stacking is necessary, centre the piece on its
    // support to prevent tall stacks from toppling off the curved rim.
    const cost=top*8+overhang*6+Math.hypot(x-preferred[0],y-preferred[1])+.16*radius;
    if(cost<score) {score=cost;best=[x,y];}
  }
  consider(...preferred);
  for(const p of occupied) consider(p.x,p.y);
  for(let i=-10;i<=10;i++) for(let j=-10;j<=10;j++) consider(i*limit/10,j*limit/10);
  return best;
}
