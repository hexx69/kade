import { ERA, MATERIAL } from "../../shared/contract.ts";
import type { WorldChunk } from "../../shared/contract.ts";
import { ChunkBuilder, Frame, rgb } from "../gen/builder.ts";
import { AuthoredSource, actorBuffer } from "./placement.ts";
import { readLayout } from "./schema.ts";
import scene from "./layout.json" with { type: "json" };
import shots from "./shots.json" with { type: "json" };

export const approval = readLayout({ ...scene, shots });

export class BlockSource extends AuthoredSource {
  spawn(): [number, number, number, number] { return approval.spawn; }
  load(cx: number, cz: number): WorldChunk {
    const b = new ChunkBuilder(cx, cz);
    b.era = ERA.PRESENT;
    if (cx !== 0 || cz !== 0) return b.finish();
    const actors = [];
    for (const group of approval.places) {
      for (const piece of group.pieces ?? []) this.piece(b, piece);
      for (const decal of group.decals ?? []) this.piece(b, decal);
      for (const actor of group.actors ?? []) actors.push(actor);
      for (const light of group.lights ?? []) {
        const [x, y, z] = light.at, [r, g, blue] = light.color;
        if (light.direction) b.light(x, y, z, light.range, r, g, blue, light.watts, light.flicker ?? 0, ...light.direction, light.cone ?? .6);
        else b.light(x, y, z, light.range, r, g, blue, light.watts, light.flicker);
      }
      for (const collider of group.colliders ?? []) {
        const [x, y, z] = collider.at, [w, h, d] = collider.size;
        b.colBox(x, y + h / 2, z, w / 2, h / 2, d / 2);
      }
      for (const cable of group.cables ?? []) b.cable(...cable.at, ...cable.to, cable.sag, 8, .027, rgb(42, 39, 33));
      for (const sign of group.signs ?? []) {
        const [x, y, z] = sign.at, [width, height] = sign.size;
        const frame = new Frame(x, z, (sign.yaw ?? 0) + Math.PI);
        const [base, ink] = sign.colors;
        b.fbox(frame, MATERIAL.PAINTED_METAL, 0, y, 0, width, height, .045, rgb(...base));
        b.ftext(frame, sign.title, 0, y + (sign.line ? height * .13 : 0), .027,
          Math.min(height * .6, width / (sign.title.length * .72)), rgb(...ink), sign.lit ? 1.5 : 0, .024, sign.lit ? MATERIAL.NEON : MATERIAL.CONCRETE);
        if (sign.line) b.ftext(frame, sign.line, 0, y - height * .28, .028,
          Math.min(height * .20, width / (sign.line.length * .72)), rgb(...ink), 0, .012, MATERIAL.CONCRETE);
      }
    }
    const nodes = approval.walk.points.map((node) => b.node(...node));
    for (const [from, to] of approval.walk.edges) b.edge(nodes[from], nodes[to]);
    // The set has a walkable extent even where visible closure assets have yet to arrive.
    b.colBox(.3, 1.5, 32, .3, 1.5, 32);
    b.colBox(63.6, 1.5, 32, .4, 1.5, 32);
    b.colBox(32, 1.5, .3, 32, 1.5, .3);
    b.colBox(32, 1.5, 63.6, 32, 1.5, .4);
    return { ...b.finish(), actors: actorBuffer(actors) };
  }
}
