import type { Piece } from '../game/fruitCuts.js';

interface BodyPose { x:number; y:number; z:number; qx:number; qy:number; qz:number; qw:number }
interface SteelPose { x:number; y:number; z:number; yaw:number; pitch:number; roll:number }
export interface FruitDynamics {
  sync(pieces: Piece[], excluded: ReadonlySet<Piece>): void;
  transform(p: Piece): BodyPose | undefined;
  baked(p: Piece): Piece;
  scatter(parts: Piece[], bladeAngle: number, speed: number): void;
  nudge(p: Piece,nx:number,ny:number,displacement:number,height:number):void;
  step(dt: number): void;
  moveSteel(blade:SteelPose|null, cutting?:readonly Piece[]):void;
  restSteel(blade:SteelPose|null):void;
  steelPosition():{x:number;y:number;z:number}|null;
  setPlated(plated:ReadonlySet<Piece>):void;
  contacts():{swept:Set<Piece>;onDish:Set<Piece>};
  wake(piece:Piece):void;
  carry(piece:Piece,x:number,y:number,z:number):void;
  release(piece:Piece,vx:number,vy:number):void;
}
export function createFruitDynamics(tray:{x:number;y:number;triangles:Float32Array},bladeHull:Float32Array): Promise<FruitDynamics>;
