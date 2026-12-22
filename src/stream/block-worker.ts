import { BlockSource } from "./block/source.ts";
import { startStream } from "./worker.ts";
startStream(() => new BlockSource(), true);
