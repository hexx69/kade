import * as THREE from "three/webgpu";

// A small, warm-coated street dog; all parts share three materials and one geometry.
export class Dog {
  root = new THREE.Group();
  head = new THREE.Group();
  tail = new THREE.Group();
  private remaining = 0;
  private phase = 0;

  constructor(scene: THREE.Scene, x: number, y: number, z: number) {
    const geometry = new THREE.SphereGeometry(1, 10, 8);
    const coat = new THREE.MeshStandardNodeMaterial({ color: 0xa36b3c, roughness: .95 });
    const dark = new THREE.MeshStandardNodeMaterial({ color: 0x302219, roughness: .95 });
    const cream = new THREE.MeshStandardNodeMaterial({ color: 0xd2b28b, roughness: 1 });
    const part = (parent: THREE.Group, material: typeof coat, x: number, y: number, z: number, sx: number, sy: number, sz: number) => {
      const mesh = new THREE.Mesh(geometry, material);
      mesh.position.set(x, y, z); mesh.scale.set(sx, sy, sz); mesh.castShadow = true; parent.add(mesh);
    };
    part(this.root, coat, 0, .47, 0, .29, .30, .53);
    part(this.root, cream, 0, .34, .26, .22, .17, .27);
    for (const x of [-.19, .19]) for (const z of [-.32, .32]) {
      part(this.root, coat, x, .21, z, .085, .20, .09);
      part(this.root, dark, x, .055, z + .035, .09, .055, .13);
    }
    this.head.position.set(0, .68, .47); this.root.add(this.head);
    part(this.head, coat, 0, 0, 0, .23, .22, .23);
    part(this.head, cream, 0, -.09, .20, .15, .11, .18);
    part(this.head, dark, 0, -.055, .35, .075, .05, .055);
    for (const x of [-.19, .19]) {
      part(this.head, dark, x, .02, -.025, .09, .19, .12);
      part(this.head, dark, x * .65, .045, .18, .028, .03, .025);
    }
    this.tail.position.set(0, .58, -.48); this.root.add(this.tail);
    part(this.tail, coat, 0, .13, -.18, .07, .07, .26);
    this.tail.rotation.x = .48;
    this.root.position.set(x, y, z); this.root.rotation.y = Math.PI / 3;
    scene.add(this.root);
  }

  near(player: { at: Readonly<THREE.Vector3> }) {
    return Math.hypot(player.at.x - this.root.position.x, player.at.z - this.root.position.z) < 1.8 &&
      Math.abs(player.at.y - this.root.position.y) < 1;
  }

  pet() { this.remaining = 2.5; this.phase = 0; }

  step(dt: number, allowed: boolean, motion: boolean) {
    if (!allowed) this.remaining = 0;
    if (this.remaining > 0) { this.remaining = Math.max(0, this.remaining - dt); this.phase += dt; }
    const active = this.remaining > 0;
    this.head.rotation.z = active ? (motion ? .20 + .08 * Math.sin(this.phase * 5) : .2) : 0;
    this.tail.rotation.y = active && motion ? .7 * Math.sin(this.phase * 12) : 0;
  }
}
