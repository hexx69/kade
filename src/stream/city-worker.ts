import { GeneratorSource } from "./source.ts";
import { startStream } from "./worker.ts";
startStream((seed) => new GeneratorSource(seed));
