// Generate the inline, zero-request first-paint map from the world plan.
import {readFileSync, writeFileSync} from 'node:fs';

const source = readFileSync(new URL('../../../src/world/city.ts', import.meta.url), 'utf8');
const definition = source.match(/export const plan = (\{[\s\S]*?\n\});/);
if (!definition) throw new Error('Could not locate the city plan');
const plan = Function(`return (${definition[1]})`)();
const {road, columns, rows, blocks} = plan;
const width = columns.reduce((a,b) => a+b, 0) + (columns.length+1)*road;
const depth = rows.reduce((a,b) => a+b, 0) + (rows.length+1)*road;
let parcels = '', lots = '', service = '', streets = '', details = '', shore = '';
let z = road;
for (const [j, d] of rows.entries()) {
  let x = road;
  for (const [i, w] of columns.entries()) {
    const kind = blocks[j][i];
    parcels += `<rect x="${x}" y="${z}" width="${w}" height="${d}" class="parcel ${kind}"/>`;
    if (kind === 'P') {
      const cx = x + w/2 + 4, cz = z + d/2 + 1;
      const lake = Array.from({length: 72}, (_, i) => {
        const t = i/72 * Math.PI*2;
        const r = 1 + .16*Math.sin(t*2+1) + .09*Math.sin(t*3+4) + .05*Math.sin(t*5);
        return `${(cx+Math.cos(t)*25*r).toFixed(2)},${(cz+Math.sin(t)*13.5*r).toFixed(2)}`;
      }).join(' ');
      details += `<polygon points="${lake}" class="lake"/><text x="${x+5}" y="${z+11}">PARK</text>`;
    } else {
      for (const side of [0, 1]) {
        let k = 5;
        while (k+9<w) {
          const offset = (k*3+i*11+j*7+side*4)%9;
          const frontage = Math.min(w-k-4, 6+offset);
          const lotDepth = 7+(k+i+j+side)%11;
          if (!(kind === 'G' && side && k<34)) {
            const y = z+(side ? d-5-lotDepth : 5);
            lots += `M${x+k} ${y}h${frontage}v${lotDepth}h-${frontage}z`;
          }
          k += frontage+2+(offset%3);
        }
      }
      service += `M${x+5} ${z+d/2}H${x+w-5}`;
      if (kind === 'G') details += `<path class="garage" d="M${x+8} ${z+d-19}h10v10h-10z"/><text x="${x+23}" y="${z+d-11}">GARAGE</text>`;
    }
    if (j===0) streets += `M${x-road/2} -14V${depth}`;
    x += w + road;
  }
  streets += `M-12 ${z-road/2}H${width+12}`;
  z += d + road;
}
streets += `M${width-road/2} -14V${depth}M-12 ${depth-road/2}H${width+12}`;
for (let i=0; i<6; i++) {
  const y = depth+21+i*7;
  shore += `M-20 ${y}h${36+i*6}m12 0h${52-i*4}m16 0h${47+i*4}m16 0h${93-i*7}m12 0H${width+20}`;
}
const svg = `<svg viewBox="-22 -24 ${width+44} ${depth+106}" aria-hidden="true">
<defs><pattern id="survey-grid" width="12" height="12" patternUnits="userSpaceOnUse"><path d="M12 0H0V12" fill="none" stroke="#a99577" stroke-opacity=".23" stroke-width=".45"/></pattern><clipPath id="survey-reveal"><rect id="survey-sweep" x="-24" y="-24" width="${width+48}" height="${depth+106}"/></clipPath></defs>
<rect x="-20" y="-20" width="${width+40}" height="${depth+98}" fill="url(#survey-grid)"/>
<path class="shore" d="${shore}"/>
<path class="quay" d="M-20 ${depth}H${width+20}v13H-20Z"/>
<path class="roads" d="${streets}"/>
${parcels}
<g clip-path="url(#survey-reveal)" class="survey-detail"><path class="lot" d="${lots}"/><path class="service" d="${service}"/>${details}</g>
<text x="${width-47}" y="${depth+53}">EAST RIVER</text>
<path d="M-13 -16h6m-3-3v6 M${width+7} -16h6m-3-3v6 M-13 ${depth+70}h6m-3-3v6 M${width+7} ${depth+70}h6m-3-3v6" class="registration"/>
</svg>`;
const html = new URL('../../../index.html', import.meta.url);
writeFileSync(html, readFileSync(html, 'utf8').replace(/<!-- survey start -->[\s\S]*?<!-- survey end -->/, `<!-- survey start -->\n${svg}\n<!-- survey end -->`));
