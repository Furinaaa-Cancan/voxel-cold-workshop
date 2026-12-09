import type { Piece } from '../game/fruitCuts.js';
import type { BladeEdge } from '../game/knifeContact.js';

interface BodyPose { x:number; y:number; z:number; qx:number; qy:number; qz:number; qw:number }
export interface FruitDynamics {
  sync(pieces: Piece[], excluded: ReadonlySet<Piece>): void;
  transform(p: Piece): BodyPose | undefined;
  baked(p: Piece): Piece;
  separate(p: Piece, edge: BladeEdge, speed: number): void;
  nudge(p: Piece,nx:number,ny:number,displacement:number,height:number):void;
  step(dt: number): void;
}
export function createFruitDynamics(): Promise<FruitDynamics>;
