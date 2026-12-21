// Generates a WGSL uniform struct and the matching float offsets from one field list, so the CPU writer and the shader can
// never disagree about where a field lives.

interface TypeInfo { align: number; size: number }
const TYPES: Record<string, TypeInfo> = {
  f32: { align: 4, size: 4 }, u32: { align: 4, size: 4 }, i32: { align: 4, size: 4 },
  vec2f: { align: 8, size: 8 }, vec3f: { align: 16, size: 12 }, vec4f: { align: 16, size: 16 },
  mat4x4f: { align: 16, size: 64 },
};

export interface FieldDef { name: string; type: keyof typeof TYPES; count?: number }

export interface StructLayout {
  wgsl: string;
  /** Offset of each field, in 32-bit words. */
  off: Record<string, number>;
  bytes: number;
}

export function makeStruct(name: string, fields: FieldDef[]): StructLayout {
  let at = 0;
  let maxAlign = 4;
  const off: Record<string, number> = {};
  let wgsl = `struct ${name} {\n`;
  for (const f of fields) {
    const t = TYPES[f.type];
    let align = t.align;
    let size = t.size;
    let decl: string = f.type;
    if (f.count) {
      const stride = Math.ceil(t.size / t.align) * t.align;
      size = stride * f.count;
      decl = `array<${f.type}, ${f.count}>`;
    }
    at = Math.ceil(at / align) * align;
    off[f.name] = at / 4;
    wgsl += `  ${f.name}: ${decl},\n`;
    at += size;
    maxAlign = Math.max(maxAlign, align);
  }
  wgsl += "}\n";
  const bytes = Math.ceil(at / 16) * 16;
  return { wgsl, off, bytes };
}
