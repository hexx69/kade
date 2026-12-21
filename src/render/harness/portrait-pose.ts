import { BONE } from "../../shared/contract.ts";

const height=1.75;
const ankle=.045*height;
const knee=ankle+.245*height;
const hip=knee+.235*height;
const pelvis=hip+.03*height;
const chest=pelvis+.045*height;
const neck=chest+.27*height;
const shoulder=neck-.05*height;
const elbow=shoulder-.17*height;
const wrist=elbow-.15*height;
const ax=height*(.245*.5+.0285*.35);
const lx=height*.215*.27;

export const restParts: [number,number,number,number,number,number][]=[
  [0,pelvis,0,.215,.10,.115],
  [0,chest+.135*height,0,.245,.27,.13],
  [0,neck+.0825*height,0,.095,.125,.115],
  [-ax,shoulder-.085*height,0,.114,.1985,.114],
  [ax,shoulder-.085*height,0,.114,.1985,.114],
  [-ax,elbow-.075*height,0,.094,.1735,.094],
  [ax,elbow-.075*height,0,.094,.1735,.094],
  [-ax,wrist-.035*height,0,.034,.07,.075],
  [ax,wrist-.035*height,0,.034,.07,.075],
  [-lx,hip-.1175*height,0,.17,.2775,.17],
  [lx,hip-.1175*height,0,.17,.2775,.17],
  [-lx,ankle+.1225*height,0,.126,.2765,.126],
  [lx,ankle+.1225*height,0,.126,.2765,.126],
  [-lx,ankle*.5,-.15*height*.25,.055,.045,.15],
  [lx,ankle*.5,-.15*height*.25,.055,.045,.15],
];
if(restParts.length!==BONE.COUNT) throw Error("Portrait rig does not match the snapshot bone order.");
for(const part of restParts) {
  part[3]*=height;part[4]*=height;part[5]*=height;
}
