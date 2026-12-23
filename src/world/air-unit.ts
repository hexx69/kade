import {Group,Mesh,BoxGeometry,SphereGeometry,CylinderGeometry,MeshStandardNodeMaterial,MeshBasicNodeMaterial,type Scene} from "three/webgpu";

// Search around the last report. Only a clear sighting updates dispatch.
export class AirUnit {
  root=new Group();
  rotor=new Group();
  tail=new Group();
  active=false;
  angle=0;
  constructor(scene:Scene){
    const blue=new MeshStandardNodeMaterial({color:0x172b45,roughness:.45}),
      white=new MeshStandardNodeMaterial({color:0xdce1e3}),
      glass=new MeshStandardNodeMaterial({color:0x101c28,metalness:.6,roughness:.16}),
      beacon=new MeshBasicNodeMaterial({color:0xff3040});
    const cube=new BoxGeometry(), sphere=new SphereGeometry(1,18,12);
    const part=(parent:Group,geo:BoxGeometry|SphereGeometry|CylinderGeometry,mat:typeof blue|typeof beacon,x:number,y:number,z:number,w:number,h:number,d:number)=>{
      const mesh=new Mesh(geo,mat);mesh.position.set(x,y,z);mesh.scale.set(w,h,d);parent.add(mesh);return mesh;
    };
    part(this.root,sphere,blue,0,0,0,1.2,1.16,2.55);
    part(this.root,sphere,white,0,-.32,.11,1.22,.85,2.55);
    part(this.root,sphere,glass,0,.24,1.17,1.14,.85,1.48);
    part(this.root,cube,blue,0,.36,2.44,.1,1.1,.12).rotation.x=-.35;
    part(this.root,sphere,white,0,1,-.48,.81,.55,1.46);
    part(this.root,new CylinderGeometry(.15,.55,6,12),blue,0,.45,-4.1,1,1,1).rotation.x=-1.44;
    part(this.root,cube,white,0,1.22,-6.85,.18,2.15,.78).rotation.x=-.25;
    part(this.root,cube,blue,0,.76,-5.7,3,.1,.6);
    part(this.root,sphere,beacon,0,2.32,-7.1,.12,.12,.12);
    for(const side of [-1,1]){
      part(this.root,cube,glass,side*1.12,.15,-.2,.12,.8,1.22);
      part(this.root,cube,blue,side,-1.57,0,.11,.12,4);
      for(const z of [-1,1])part(this.root,cube,blue,side*.86,-1.18,z,.1,.86,.12).rotation.z=side*.34;
    }
    part(this.root,cube,glass,0,1.6,0,.18,.7,.18);
    this.rotor.position.y=1.95;this.tail.position.set(.27,1.25,-6.84);
    for(const a of [0,Math.PI/2]){
      part(this.rotor,cube,glass,0,0,0,12,.05,.22).rotation.y=a;
      part(this.tail,cube,glass,0,0,0,.06,.11,1.83).rotation.x=a;
    }
    this.root.add(this.rotor,this.tail);this.root.visible=false;scene.add(this.root);
  }
  step(dt:number,level:number,x:number,z:number){
    const p=this.root.position;
    if(level<4){this.active=this.root.visible=false;return;}
    if(!this.active){p.set(x+58,46,z+26);this.active=this.root.visible=true;this.angle=0;}
    this.angle+=dt*.42;
    const dx=x+24*Math.cos(this.angle)-p.x,dz=z+24*Math.sin(this.angle)-p.z;
    const k=Math.min(1,dt*28/(Math.hypot(dx,dz)||1));
    p.x+=dx*k;p.z+=dz*k;
    this.root.rotation.y=Math.atan2(x-p.x,z-p.z);
    this.rotor.rotation.y+=dt*28;this.tail.rotation.x+=dt*49;
  }
}
