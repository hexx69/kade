type Point = {x:number,y:number,z:number};
type Vehicle = {pos:Point, yaw:number, width:number, length:number, off?:boolean};

export function shutterBlocked(door:Point, player:Point, cars:readonly Vehicle[]) {
  const z = door.z - .16;
  if (Math.abs(player.x-door.x)<2.1 && Math.abs(player.z-z)<.55 && Math.abs(player.y-door.y)<3) return true;
  for (const car of cars) {
    const p = car.pos;
    if (car.off || Math.abs(p.y-door.y)>3 || Math.abs(p.z-z)>car.length+1) continue;
    const c=Math.abs(Math.cos(car.yaw)), s=Math.abs(Math.sin(car.yaw));
    if (Math.abs(p.x-door.x)<1.8+(car.width*c+car.length*s)/2 &&
        Math.abs(p.z-z)<.2+(car.length*c+car.width*s)/2) return true;
  }
  return false;
}
