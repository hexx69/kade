import { Group, Mesh, CylinderGeometry, BoxGeometry, MeshStandardMaterial, MeshBasicMaterial } from "three/webgpu";

export function launcherKit() {
  const launcher = new Group(), rocket = new Group();
  const dark = new MeshStandardMaterial({color:0x272b31,metalness:.65,roughness:.45});
  const paint = new MeshStandardMaterial({color:0x565d43,roughness:.62});
  const hot = new MeshBasicMaterial({color:0xff9a32});
  function tube(parent:Group,r:number,end:number,length:number,z:number,mat=dark) {
    const m = new Mesh(new CylinderGeometry(r,end,length,12),mat);
    m.rotation.x = Math.PI/2;
    m.position.set(0,parent === launcher ? .12 : 0,z);
    parent.add(m);
  }
  tube(launcher,.065,.065,1.03,.095,paint);
  tube(launcher,.075,.106,.14,-.46);
  tube(launcher,.076,.076,.075,.61);
  for (const z of [-.29,.08,.4]) tube(launcher,.071,.071,.035,z);
  for (const z of [0,.32]) {
    const handle = new Mesh(new BoxGeometry(.04,.16,.065),dark);
    handle.position.set(0,.01,z);
    launcher.add(handle);
  }
  const sight = new Mesh(new BoxGeometry(.055,.08,.19),dark);
  sight.position.set(0,.21,.1);
  launcher.add(sight);
  tube(rocket,.04,.04,.32,0,paint);
  tube(rocket,.004,.041,.13,.225);
  const flame = new Mesh(new CylinderGeometry(.042,.004,.28,8),hot);
  flame.rotation.x=Math.PI/2;
  flame.position.z=-.3;
  rocket.add(flame);
  rocket.visible=false;
  return {launcher,rocket};
}
