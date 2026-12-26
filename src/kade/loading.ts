export interface Loading {
  assets(got: number, total: number | null): void;
  stage(stage: "scene" | "shaders"): void;
}
