// @ts-nocheck
import { Group, MeshPhysicalNodeMaterial, MeshStandardNodeMaterial } from "three/webgpu";
import { attribute, float, mix, normalView, positionViewDirection, texture, vec3 } from "three/tsl";

const near = 25;
const reach = 58;
const loadRange = 34;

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
    this.types = new Map(entries.map((entry) => [entry.house, { entry, places: [], state: "idle", retry: 0 }]));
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
        if (node.isMesh) node.material = this.skin(node.material, true);
      });
      for (const room of type.places) {
        const group = new Group();
        group.name = "shop-room:" + room.house;
        group.position.set(room.x, room.y, room.z);
        group.rotation.y = room.angle;
        group.matrixAutoUpdate = false;
        group.updateMatrix();
        room.close = close.clone();
        room.far = far.clone();
        room.close.visible = room.distance < near;
        room.far.visible = room.distance >= near && room.distance < reach;
        group.add(room.close, room.far);
        this.scene.add(group);
      }
      type.state = "ready";
    } catch (error) {
      type.state = "idle";
      type.retry = performance.now() + 10000;
      console.warn("Could not load shop room", type.entry.house, error);
    } finally {
      this.loading = false;
    }
  }

  look(at) {
    let closest = loadRange;
    let candidate;
    for (const room of this.places) {
      const dx = at.x - room.x, dz = at.z - room.z;
      const distance = Math.sqrt(dx * dx + dz * dz);
      room.distance = distance;
      if (room.close) {
        room.close.visible = distance < near;
        room.far.visible = distance >= near && distance < reach;
      } else if (!this.loading && distance < closest && room.type.state === "idle" && room.type.retry <= performance.now()) {
        closest = distance;
        candidate = room.type;
      }
    }
    if (candidate) void this.load(candidate);
  }
}
