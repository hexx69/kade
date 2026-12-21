import { GallerySource } from "./block/gallery-source.ts";
import { startStream } from "./worker.ts";
startStream(() => new GallerySource());
