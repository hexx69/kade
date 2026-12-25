// Original food and display details in the packed cart's own coordinates.
import { Shape, random, rgb } from "../../../src/kade/town/shape.ts";

const paint = (colour, tone = "none") => ({ colour: rgb(colour), tone });
const gold = paint("#b78546", "plaster"), crumb = paint("#e8c28a"), flax = paint("#a59a78", "plaster");
const silver = paint("#829d9d"), back = paint("#466068"), ink = paint("#222923");
const wood = paint("#967451", "wood"), cut = paint("#503921", "wood");

export function stallStock() {
  const shape = new Shape(), rng = random(601);
  // Limewash on the selling face and a pegged, slatted fish tray.
  for (let i = 0; i < 5; i++)
    shape.box([-.35, 1.167, -.33 + i * .05], .64, .019, .046, 0, wood);
  for (const z of [-.463, -.079])
    shape.box([-.35, 1.166, z], .66, .035, .017, 0, cut);
  for (let i = 0; i < 4; i++) {
    const z = -.402 + i * .084, x = -.22 + (rng() - .5) * .15, y = 1.208;
    const head = [x + .105, y, z], belly = [x - .004, y + .006, z - .031];
    const crown = [x, y + .035, z], spine = [x - .013, y + .012, z + .027];
    const tail = [x - .139, y + .008, z];
    shape.tri(head, crown, belly, silver, [0, 1, 0]);
    shape.tri(belly, crown, tail, silver, [0, 1, 0]);
    shape.tri(crown, head, spine, back, [0, 1, 0]);
    shape.tri(crown, spine, tail, back, [0, 1, 0]);
    shape.quad(tail, [x - .203, y + .01, z + .033], [x - .176, y + .011, z], [x - .211, y + .01, z - .034], back, [0, 1, 0]);
    shape.box([x + .077, y + .014, z - .006], .009, .006, .009, 0, ink);
    shape.tri([x + .042, y + .022, z], [x + .024, y + .027, z - .013], [x + .031, y + .023, z - .02], back, [0, 1, 0]);
  }
  // Bread on a wrinkled cloth; the cuts open as the dough rises.
  shape.quad([.087, 1.192, -.41], [.785, 1.194, -.38], [.73, 1.2, -.078], [.112, 1.181, -.045], flax, [0, 1, 0]);
  shape.quad([.112, 1.181, -.045], [.73, 1.2, -.078], [.714, 1.02, -.051], [.131, 1.08, -.011], flax, [0, 0, 1]);
  for (let i = 0; i < 3; i++) {
    const x = .214 + i * .226, y = 1.241, z = -.23 + (rng() - .5) * .05;
    shape.tube([[x, y, z - .116], [x, y, z - .08], [x - .013, y, z + .058], [x, y, z + .106]], .038, .05, 8, gold);
    for (let k = 0; k < 3; k++) {
      const step = -.062 + k * .045;
      shape.tri([x - .023, y + .037, z + step], [x + .022, y + .04, z + step + .026],
        [x + .016, y + .043, z + step + .01], crumb, [0, 1, 0]);
    }
  }
  return shape;
}
