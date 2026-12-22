import { L, LIGHT_WORDS } from "../shared/contract.ts";
import { setPoint } from "../stream/block/orientation.ts";

export const STEAM_PUFFS = 18;
export const steamOrigin = setPoint([35.54,.073,35.96]);
const meterLamp = setPoint([38.38,2.83,35.94]);

/** The Meter Cut fixture is only present in the authored district. */
export function hasMeterLamp(data:ArrayBuffer):boolean {
  const lights=new Float32Array(data);
  for (let i=0;i+LIGHT_WORDS<=lights.length;i+=LIGHT_WORDS) {
    if(Math.abs(lights[i+L.POS]-meterLamp[0])<.07 &&
      Math.abs(lights[i+L.POS+1]-meterLamp[1])<.07 &&
      Math.abs(lights[i+L.POS+2]-meterLamp[2])<.07) return true;
  }
  return false;
}
