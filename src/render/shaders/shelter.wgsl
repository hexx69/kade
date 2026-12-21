@group(1) @binding(0) var<storage, read> grid: array<u32>;
@group(1) @binding(1) var<storage, read_write> shelter: array<f32>;

@compute @workgroup_size(8,8)
fn mapShelter(@builtin(global_invocation_id) gid: vec3u) {
  if (gid.x>=GRID.x || gid.y>=GRID.z || gid.z>=2u) { return; }
  let level=gid.z;
  var top=-1e5;
  for(var y=i32(GRID.y)-1;y>=0;y--) {
    let p=vec3i(i32(gid.x),y,i32(gid.y));
    if(grid[gridIndex(p,level)]!=0u) {
      top=gridOrigin(level).y+(f32(y)+.5)*cellSize(level);
      break;
    }
  }
  shelter[level*GRID.x*GRID.z+gid.y*GRID.x+gid.x]=top;
}
