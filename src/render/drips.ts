import { setPoint } from "../stream/block/orientation.ts";

export const DRIP_FIRST = 65536;
const outlets = [
  setPoint([17.9, 2.79, 29.59]),
  setPoint([22.8, 2.79, 29.59]),
  setPoint([28.4, 2.79, 29.59]),
  setPoint([34.3, 2.79, 29.59]),
  setPoint([36.23, 2.79, 32.25]),
  setPoint([36.23, 2.79, 35.40]),
  setPoint([8.37, 3.43, 29.64]),
  setPoint([11.41, 3.43, 29.64]),
] as const;

export const DRIP_COUNT = outlets.length;
export const dripShader = `const DRIP_FIRST=${DRIP_FIRST}u;
const dripOutlets = array<vec3f,${DRIP_COUNT}>(${outlets.map(p => `vec3f(${p.join(",")})`).join(",")});`;
