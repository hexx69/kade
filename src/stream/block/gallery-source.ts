import { CHUNK_SIZE, ERA, MATERIAL } from "../../shared/contract.ts";
import type { CatalogMesh, WorldChunk } from "../../shared/contract.ts";
import type { PackManifest } from "../../shared/assets.ts";
import { ChunkBuilder, Frame, rgb } from "../gen/builder.ts";
import { AuthoredSource, actorBuffer, extent, place } from "./placement.ts";
import { exhibitList, exhibitX, EXHIBITS_PER_CHUNK } from "./gallery-layout.ts";
import type { Exhibit } from "./gallery-layout.ts";
import type { Point } from "./schema.ts";

export class GallerySource extends AuthoredSource {
  private exhibits: Exhibit[] = [];
  private catalogue: CatalogMesh[] = [];
  async prepare(): Promise<void> {
    await Promise.all([super.prepare(), this.fetchCatalogue()]);
    this.exhibits = exhibitList(Array.from(this.planned.values()), this.catalogue);
  }
  private async fetchCatalogue(): Promise<void> {
    try {
      const url = new URL("packs/index.json", new URL(import.meta.env.BASE_URL, location.href));
      const response = await fetch(url);
      if (!response.ok || !response.headers.get("content-type")?.includes("json")) return;
      const manifest = await response.json() as PackManifest;
      this.catalogue = Array.isArray(manifest.catalog) ? manifest.catalog : [];
    } catch { /* Planned entries remain available while no pack manifest is reachable. */ }
  }
  setCatalog(catalog: CatalogMesh[]): boolean {
    const changed = super.setCatalog(catalog);
    if (changed) this.exhibits = exhibitList(Array.from(this.planned.values()), this.catalogue);
    return changed;
  }
  spawn(): [number, number, number, number] { return [exhibitX(0), .05, 15.2, Math.PI]; }
  private person(b: ChunkBuilder, model: CatalogMesh, x: number, z: number, yaw: number): void {
    for (const part of [model, this.ready.get(model.name + "/head"), this.ready.get(model.name + "/hair")]) {
      if (part) b.put(part.id, MATERIAL.CLOTH, x, .01, z, 1, 1, 1, rgb(255, 255, 255), 0, yaw);
    }
  }

  load(cx: number, cz: number): WorldChunk {
    const b = new ChunkBuilder(cx, cz);
    if (cz !== 0) return b.finish();
    b.era = ERA.BOTH;
    const x0 = cx * CHUNK_SIZE;
    b.ext(MATERIAL.PAVEMENT, x0, -.28, 3.1, x0 + CHUNK_SIZE, 0, 43, rgb(125, 121, 114));
    b.colExt(x0, -.28, 3.1, x0 + CHUNK_SIZE, 0, 43);
    const id = cx * EXHIBITS_PER_CHUNK;
    const actors = [];
    for (let i = id; i < id + EXHIBITS_PER_CHUNK; i++) {
      const exhibit = this.exhibits[i];
      if (!exhibit) continue;
      const x = exhibitX(i), dims = extent(exhibit), z = 26;
      const loaded = this.ready.get(exhibit.name);
      if (loaded && loaded.category === "character" && loaded.name.split("/").length === 2) this.person(b, loaded, x, z, 0);
      else place(b, { name: exhibit.name, at: [x, .006, z], size: dims }, loaded, exhibit, true);
      const sign = new Frame(x, z - Math.min(2.2, dims[2] * .5 + .40), Math.PI);
      const label = exhibit.name.replace(/^.*\//, "").replace(/[^a-z0-9]+/gi, " ").toUpperCase();
      const labelW = Math.min(3.5, Math.max(.85, label.length * .094));
      b.fbox(sign, MATERIAL.PAINTED_METAL, 0, .107, 0, labelW, .19, .035, rgb(74, 70, 62));
      b.ftext(sign, label, 0, .108, .019, Math.min(.119, labelW / (label.length * .74)), rgb(221, 216, 193), 0, .010, MATERIAL.CONCRETE);
      b.spot(x, 6, z - 2, 16, 1, .79, .61, 73, .50);
      const scaleX = x - Math.min(12.9, dims[0] * .5 + .72);
      const scaleModel = this.ready.get(exhibit.name === "character/kade" ? "character/mira" : "character/kade")
        ?? this.ready.get("character/kade");
      if (scaleModel) {
        this.person(b, scaleModel, scaleX, z, .16);
      } else {
        actors.push({ at: [scaleX, .01, z] as Point, yaw: .16, clip: "IDLE" as const, look: 0, seed: 1000 + i });
      }
    }
    return { ...b.finish(), actors: actorBuffer(actors) };
  }
}
