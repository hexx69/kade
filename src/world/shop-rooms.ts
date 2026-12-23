// @ts-nocheck
import { distanceToApproach } from "./streaming.ts";
import { Group, MeshPhysicalNodeMaterial, MeshStandardNodeMaterial } from "three/webgpu";
import { attribute, float, mix, normalView, positionViewDirection, texture, vec3 } from "three/tsl";
import { groceryIsland } from "./shop-layout.ts";

const near = 25;
const reach = 58;
const loadRange = 44;
const retireRange = 86;

function clearGroceryIsland(mesh) {
  const { geometry } = mesh, { position } = geometry.attributes, index = geometry.index;
  const {left,right,back,front,height} = groceryIsland, keep = [];
  const inside = i => {
    const x = position.getX(i), z = position.getZ(i);
    return x>=left && x<=right && z>=back && z<=front && position.getY(i)<=height;
  };
  for (let i=0; i<(index?.count ?? position.count); i+=3) {
    const a=index ? index.getX(i) : i, b=index ? index.getX(i+1) : i+1, c=index ? index.getX(i+2) : i+2;
    if (!(inside(a) && inside(b) && inside(c))) keep.push(a,b,c);
  }
  geometry.setIndex(keep);
}

export function yardMaterials(S) {
  const shared = new Map();
  return (material, shop = false) => {
    const name = material.name;
    const key = shop + name;
    if (shared.has(key)) return shared.get(key);
    let skin;
    if (name === "shop_glass") {
      skin = new MeshPhysicalNodeMaterial({ color: 0xc3d7dc, roughness: .12, transparent: true, depthWrite: false });
      skin.opacityNode = mix(float(.065), float(.56), float(1).sub(normalView.dot(positionViewDirection).abs()).pow(4));
    } else {
      const metal = name === "shop_metal" || name === "shop_steel";
      skin = new MeshStandardNodeMaterial({ metalness: metal ? .55 : 0, roughness: material.roughness });
      const color = attribute("color", "vec4");
      let base = color.rgb;
      if (/^shop_(wood|tile|label|atlas)$/.test(name)) base = base.mul(texture(S.tex("yard/atlas.png", true, false, { flipY: false })).rgb);
      if (name === "shop_steel") base = base.mul(texture(S.tex("furniture/tex/weathered_steel_diff_1k.jpg", true, true, { flipY: false })).rgb);
      skin.colorNode = base;
      if (name === "shop_glow") skin.emissiveNode = base.mul(S.night.mul(3.8).add(.7));
      else if (shop) skin.emissiveNode = base.mul(vec3(1, .82, .63)).mul(S.night.mul(.76).add(.16));
    }
    skin.name = name;
    shared.set(key, skin);
    return skin;
  };
}

/** Keep the shell available at startup and stream its fittings as the player approaches. */
export class ShopRooms {
  constructor(scene, gl, base, entries, places, skin) {
    this.scene = scene;
    this.gl = gl;
    this.base = base;
    this.skin = skin;
    this.types = new Map(entries.map((entry) => [entry.house, { entry, places: [], state: "idle", retry: 0, users:0, geometry:new Set() }]));
    this.places = [];
    this.loading = false;
    for (const place of places) {
      const type = this.types.get(place.house);
      if (!type) continue;
      const room = { ...place, type, distance: Infinity };
      type.places.push(room);
      this.places.push(room);
    }
  }

  async load(type) {
    this.loading = true;
    type.state = "loading";
    try {
      const { scene: model } = await this.gl.loadAsync(this.base + type.entry.file);
      const close = model.getObjectByName("near"), far = model.getObjectByName("mid");
      if (!close || !far) throw new Error("Missing shop room levels");
      model.traverse((node) => {
        if (node.isMesh) {
          if (type.entry.house === "orchard-deli") clearGroceryIsland(node);
          type.geometry.add(node.geometry);
          node.material = this.skin(node.material, true);
        }
      });
      type.close = close;
      type.far = far;
      type.state = "ready";
    } catch (error) {
      type.state = "idle";
      type.retry = performance.now() + 10000;
      console.warn("Could not load shop room", type.entry.house, error);
    } finally {
      this.loading = false;
    }
  }

  enter(room) {
    const group = new Group(), type = room.type;
    group.name = "shop-room:" + room.house;
    group.position.set(room.x,room.y,room.z);
    group.rotation.y=room.angle;
    group.matrixAutoUpdate=false;
    group.updateMatrix();
    room.group=group;
    room.close=type.close.clone();
    room.far=type.far.clone();
    group.add(room.close,room.far);
    this.scene.add(group);
    type.users++;
  }

  look(at, origin = at, travelX = 0, travelZ = 0) {
    let closest = Infinity;
    const now = performance.now();
    for (const type of this.types.values()) type.approaching = false;
    let candidate;
    for (const room of this.places) {
      const dx = at.x - room.x, dz = at.z - room.z;
      const distance = Math.sqrt(dx * dx + dz * dz);
      room.distance = distance;
      const approach = Math.min(distance, distanceToApproach(room.x - origin.x, room.z - origin.z, travelX, travelZ));
      if (approach < reach) room.type.approaching = true;
      if (room.group && distance>retireRange) {
        this.scene.remove(room.group);
        room.group=room.close=room.far=null;
        room.type.users--;
      }
      if (!room.group && room.type.state==="ready" && distance<reach) this.enter(room);
      if (room.close) {
        room.close.visible = distance < near;
        room.far.visible = distance >= near && distance < reach;
      } else if (!this.loading && approach < loadRange && room.type.state === "idle" && room.type.retry <= now) {
        // A store within normal load range takes priority over speculation.
        const priority = distance < loadRange ? distance : loadRange + approach;
        if (priority < closest) {
          closest = priority;
          candidate = room.type;
        }
      }
    }
    // Defer disposal until every room has processed this move. Two stores
    // on opposite sides of a block may share all their geometry.
    for (const type of this.types.values()) if (type.state==="ready" && !type.users && !type.approaching) {
      for (const geometry of type.geometry) geometry.dispose();
      type.geometry.clear();
      type.close=type.far=null;
      type.state="idle";
    }
    if (candidate) void this.load(candidate);
  }
}
