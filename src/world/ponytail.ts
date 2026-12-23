import { BufferGeometry, Float32BufferAttribute, Mesh, MeshStandardMaterial, Quaternion, Euler } from "three/webgpu";
import type { Object3D } from "three/webgpu";

// One draw for the whole bundle. Each lock follows the tie then tapers at a different length.
export class Ponytail {
  private mesh: Mesh;
  private rest: Quaternion;
  private swing = new Euler();
  constructor(root: Object3D, head: Object3D) {
    const positions: number[] = [], indices: number[] = [];
    for (let strand = 0; strand < 17; strand++) {
      const phase = strand * 2.4, length = .32 + .049*Math.sin(phase);
      for (let j = 0; j <= 12; j++) {
        const t = j/12, angle = phase + t*1.7;
        const spread = (.012 + .024*Math.sin(2.7*t))*Math.sqrt(strand/16);
        const radius = (.014 + .007*Math.sin(t*4))*(1-t**4);
        const x = spread*Math.cos(angle) + .012*Math.sin(t*7);
        const z = spread*Math.sin(angle) - .095*(1-Math.exp(-t*9)) + .015*t;
        const start = positions.length/3;
        for (let k=0;k<7;k++) {
          const a = k*Math.PI*2/7;
          positions.push(x+radius*Math.cos(a), .008*Math.sin(t*6)-length*t, z+radius*Math.sin(a));
          const i = start+k, next = start+(k+1)%7;
          if (j) indices.push(i-7,next-7,i,next-7,next,i);
        }
      }
    }
    const geometry = new BufferGeometry();
    geometry.setAttribute("position",new Float32BufferAttribute(positions,3));
    geometry.setIndex(indices);
    geometry.computeVertexNormals();
    this.mesh = new Mesh(geometry,new MeshStandardMaterial({color:0x191318,roughness:.48}));
    this.mesh.castShadow = true;
    this.mesh.position.set(0,1.655,-.117);
    root.add(this.mesh);
    head.attach(this.mesh);
    this.rest = this.mesh.quaternion.clone();
  }
  move(lateral: number, lift: number) {
    this.swing.set(lift,0,lateral);
    this.mesh.quaternion.setFromEuler(this.swing).premultiply(this.rest);
  }
}
