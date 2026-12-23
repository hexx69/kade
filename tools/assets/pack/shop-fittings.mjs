/** Remove the old fittings from occupied shop bays while retaining the storefront
 *  glazing, floor, ceiling, and walls. Authored meshes split vertices at seams. */
export function removeShopFittings(document, room) {
  const [left, right, , depth, ceiling] = room.bounds;
  const inside = (x, y, z, roomSurface) => {
    const edge = roomSurface ? .055 : -.025;
    const rear = roomSurface ? .14 : -.015;
    const floor = roomSurface ? .08 : -.006;
    return x > left + edge && x < right - edge &&
      y > floor && y < ceiling + .17 && z < -.58 && z > -depth + rear;
  };
  let removed = 0;
  for (const node of document.getRoot().listNodes()) {
    if (node.getName() !== "near" && node.getName() !== "mid") continue;
    const mesh = node.getMesh();
    if (!mesh) continue;
    for (const primitive of mesh.listPrimitives()) {
      const material = primitive.getMaterial()?.getName() ?? "";
      if (!/^nyc_(glass|interior|iron|room|wood_painted|metal_painted)$/.test(material)) continue;
      const roomSurface = material === "nyc_room";
      const positions = primitive.getAttribute("POSITION").getArray();
      const indices = primitive.getIndices();
      const source = indices.getArray();
      const parent = Int32Array.from({ length: positions.length / 3 }, (_, index) => index);
      const byPosition = new Map();
      const find = (i) => {
        while (parent[i] !== i) {
          parent[i] = parent[parent[i]];
          i = parent[i];
        }
        return i;
      };
      for (let i = 0; i < parent.length; i++) {
        const key = positions.subarray(3 * i, 3 * i + 3).join(",");
        if (byPosition.has(key)) parent[i] = byPosition.get(key);
        else byPosition.set(key, i);
      }
      for (let i = 0; i < source.length; i += 3) {
        const root = find(source[i]);
        parent[find(source[i + 1])] = root;
        parent[find(source[i + 2])] = root;
      }
      const keep = new Set();
      for (let i = 0; i < parent.length; i++) {
        if (!inside(positions[3 * i], positions[3 * i + 1], positions[3 * i + 2], roomSurface)) keep.add(find(i));
      }
      const filtered = source.filter((index) => keep.has(find(index)));
      removed += (source.length - filtered.length) / 3;
      if (!filtered.length) primitive.dispose();
      else if (filtered.length < source.length) indices.setArray(filtered);
    }
  }
  return removed;
}
