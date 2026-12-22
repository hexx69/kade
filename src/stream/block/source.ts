import { ERA, MATERIAL } from "../../shared/contract.ts";
import type { WorldChunk } from "../../shared/contract.ts";
import { Frame, rgb } from "../gen/builder.ts";
import { AuthoredSource, actorBuffer } from "./placement.ts";
import { dressMasonry, finishMasonry } from "./masonry.ts";
import { apartmentShell, apartmentWindow, dinerStorefront } from "./interiors.ts";
import { BlockBuilder } from "./builder.ts";
import { SET_YAW, setPoint } from "./orientation.ts";
import { closeStreetHorizon } from "./horizon.ts";
import { kerbLife, northShops, shopOpening, yardLife } from "./life.ts";
import { closeNorthAvenue, closeServiceCut, streetKerbs, westLoadingDock } from "./street.ts";
import { readLayout, type Piece } from "./schema.ts";
import scene from "./layout.json" with { type: "json" };
import shots from "./shots.json" with { type: "json" };

export const approval = readLayout({ ...scene, shots });

export class BlockSource extends AuthoredSource {
  spawn(): [number, number, number, number] {
    const [x, y, z, yaw] = approval.spawn;
    return [...setPoint([x, y, z]), yaw + SET_YAW];
  }
  load(cx: number, cz: number): WorldChunk {
    const b = new BlockBuilder(cx, cz);
    b.era = ERA.PRESENT;
    if (cx !== 0 || cz !== 0) return b.finish();
    const actors = [];
    const factoryCornice = "facade/modular-factory-facade/cornice02-standard-standard-01";
    const brickCornice = "facade/modular-urban-apartments-facade/cornice-standard-standard-01";
    const model = (piece: Piece) => this.piece(b, piece);
    for (const group of approval.places) {
      const apartments = group.tags.includes("apartments");
      for (const piece of group.pieces ?? []) {
        if (apartments && this.ready.has("facade/second-shift/window-bay")
            && this.ready.has("facade/second-shift/corner-entry") && shopOpening(piece)) continue;
        const skyline = group.tags.includes("skyline");
        const [x, y, z] = piece.at;
        const screenedBase = skyline && y < 8.8 && (x < -8 || x > 68 || z > 68 || z < -10);
        const rearApartment = apartments && (z < -11 || z > 63);
        // At the skyline base, the closer street rows mask the lower window frames.
        // Keep the packed masonry behind them so its silhouette survives a side view.
        if ((screenedBase || rearApartment) && /\/window-centered-/.test(piece.name)) continue;
        const shell = (screenedBase || rearApartment) && /\/wall-window-centered-/.test(piece.name)
          ? { ...piece, name: "facade/modular-urban-apartments-facade/wall-standard-standard-01", aliases: undefined }
          : piece;
        const dressed = apartments ? finishMasonry(shell) : shell;
        const isWindow = piece.name.includes("/window-centered-");
        const loaded = model(piece.name === factoryCornice ? { ...dressed, aliases: [brickCornice] } : dressed);
        if (isWindow) apartmentWindow(b, piece, loaded, model);
      }
      if (group.tags.includes("intersection") && group.pieces) {
        streetKerbs(b, group.pieces, model);
        kerbLife(b, model);
      }
      if (group.tags.includes("diner")) dinerStorefront(b, model);
      if (apartments) {
        dressMasonry(b, model);
        if (this.ready.has("facade/second-shift/window-bay") && this.ready.has("facade/second-shift/corner-entry")) northShops(b, model);
      }
      if (group.tags.includes("yard")) yardLife(b, model);
      if (group.tags.includes("closure")) {
        westLoadingDock(b, model);
        closeNorthAvenue(model);
        closeStreetHorizon(b, model);
      }
      if (group.tags.includes("alley")) closeServiceCut(b, model);
      for (const decal of group.decals ?? []) this.piece(b, decal);
      for (const actor of group.actors ?? []) {
        if (actor.requires && !this.ready.has(actor.requires)) continue;
        actors.push({ ...actor, at: setPoint(actor.at), yaw: actor.yaw + SET_YAW });
      }
      for (const light of group.lights ?? []) {
        const [x, y, z] = light.at, [r, g, blue] = light.color;
        if (light.direction) b.light(x, y, z, light.range, r, g, blue, light.watts, light.flicker ?? 0, ...light.direction, light.cone ?? .6);
        else b.light(x, y, z, light.range, r, g, blue, light.watts, light.flicker);
      }
      for (const collider of group.colliders ?? []) {
        const [x, y, z] = collider.at, [w, h, d] = collider.size;
        b.colBox(x, y + h / 2, z, w / 2, h / 2, d / 2);
        if (apartments) apartmentShell(b, collider.at, collider.size);
      }
      for (const cable of group.cables ?? []) b.cable(...cable.at, ...cable.to, cable.sag, 8, .027, rgb(42, 39, 33));
      for (const sign of group.signs ?? []) {
        const [x, y, z] = sign.at, [width, height] = sign.size;
        if (sign.model && this.ready.has(sign.model)) {
          model({
            name: sign.model, at: [x, y - height / 2, z], size: [width, height, .21],
            rotation: [0, sign.yaw ?? 0, 0],
          });
          continue;
        }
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
