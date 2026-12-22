// Every texture whose size depends on the output resolution or the quality level. Allocated at the largest size a
// quality can use; dynamic resolution only changes the region that is rendered, so nothing here is reallocated per frame.
import type { QualityPreset } from "./looks.ts";

export const HDR_FORMAT: GPUTextureFormat = "rgba16float";

export class Targets {
  depth!: GPUTexture; depthView!: GPUTextureView;
  nr!: GPUTexture; nrView!: GPUTextureView;
  vel!: GPUTexture; velView!: GPUTextureView;
  hdr!: GPUTexture; hdrView!: GPUTextureView;
  ao!: GPUTexture; aoView!: GPUTextureView;
  bounceView!: GPUTextureView;
  ssr!: GPUTexture; ssrView!: GPUTextureView;
  taa: GPUTexture[] = []; taaView: GPUTextureView[] = [];
  bloom: GPUTexture[] = []; bloomView: GPUTextureView[] = [];
  hiz!: GPUTexture; hizAll!: GPUTextureView; hizMipViews: GPUTextureView[] = []; hizMips = 1;
  shadow!: GPUTexture; shadowAll!: GPUTextureView; shadowLayer: GPUTextureView[] = [];
  shadowStatic!:GPUTexture; shadowStaticLayer:GPUTextureView[]=[];
  fogAcc!: GPUTexture; fogAccView!: GPUTextureView;
  halfW = 1; halfH = 1;
  bloomSizes: [number, number][] = [];
  fogDim: [number, number, number] = [1, 1, 1];
  private all: GPUTexture[] = [];

  private device: GPUDevice;
  public w: number;
  public h: number;
  public q: QualityPreset;
  constructor(device: GPUDevice, w: number, h: number, q: QualityPreset) { this.device = device; this.w = w; this.h = h; this.q = q;
    this.build();
  }

  private tex(label: string, w: number, h: number, format: GPUTextureFormat, usage: number, depth = 1, mips = 1, dim: GPUTextureDimension = "2d"): GPUTexture {
    const t = this.device.createTexture({ label, size: { width: w, height: h, depthOrArrayLayers: depth }, format, usage, mipLevelCount: mips, dimension: dim });
    this.all.push(t);
    return t;
  }

  private build(): void {
    const { w, h, q } = this;
    const U = GPUTextureUsage;
    const RT = U.RENDER_ATTACHMENT | U.TEXTURE_BINDING;
    this.depth = this.tex("depth", w, h, "depth32float", RT);
    this.depthView = this.depth.createView();
    this.nr = this.tex("normal-rough", w, h, "rgba16float", RT);
    this.nrView = this.nr.createView();
    this.vel = this.tex("velocity", w, h, "rg16float", RT);
    this.velView = this.vel.createView();
    this.hdr = this.tex("hdr", w, h, HDR_FORMAT, RT);
    this.hdrView = this.hdr.createView();
    this.halfW = Math.max(1, Math.ceil(w / 2));
    this.halfH = Math.max(1, Math.ceil(h / 2));
    this.ao = this.tex("ao", this.halfW, this.halfH, "rgba16float", U.STORAGE_BINDING | U.TEXTURE_BINDING);
    this.aoView = this.ao.createView();
    this.ssr = this.tex("ssr", this.halfW, this.halfH, "rgba16float", U.STORAGE_BINDING | U.TEXTURE_BINDING);
    this.ssrView = this.ssr.createView();
    this.bounceView = this.tex("screen bounce", this.halfW, this.halfH, HDR_FORMAT, U.STORAGE_BINDING | U.TEXTURE_BINDING).createView();
    for (let i = 0; i < 2; i++) {
      const t = this.tex("taa" + i, w, h, HDR_FORMAT, RT);
      this.taa.push(t); this.taaView.push(t.createView());
    }
    let bw = Math.ceil(w/2), bh = Math.ceil(h/2);
    for (let i = 0; i < q.bloomMips; i++) {
      bw = Math.max(1, Math.ceil(bw / 2)); bh = Math.max(1, Math.ceil(bh / 2));
      const t = this.tex("bloom" + i, bw, bh, HDR_FORMAT, RT);
      this.bloom.push(t); this.bloomView.push(t.createView());
      this.bloomSizes.push([bw, bh]);
    }
    this.hizMips = Math.floor(Math.log2(Math.max(w, h))) + 1;
    this.hiz = this.tex("hiz", w, h, "r32float", U.STORAGE_BINDING | U.TEXTURE_BINDING, 1, this.hizMips);
    this.hizAll = this.hiz.createView();
    for (let m = 0; m < this.hizMips; m++) this.hizMipViews.push(this.hiz.createView({ baseMipLevel: m, mipLevelCount: 1 }));
    this.shadow=this.tex("combined shadow",q.shadowRes,q.shadowRes,"depth32float",RT|U.COPY_DST,3);
    this.shadowStatic=this.tex("cached static shadow",q.shadowRes,q.shadowRes,"depth32float",U.RENDER_ATTACHMENT|U.COPY_SRC,3);
    this.shadowAll = this.shadow.createView({ dimension: "2d-array" });
    for(let i=0;i<3;i++) {
      const layer:GPUTextureViewDescriptor={dimension:"2d",baseArrayLayer:i,arrayLayerCount:1};
      this.shadowLayer.push(this.shadow.createView(layer));
      this.shadowStaticLayer.push(this.shadowStatic.createView(layer));
    }
    this.fogDim = q.fog;
    this.fogAcc = this.tex("fogAcc", q.fog[0], q.fog[1], HDR_FORMAT, U.STORAGE_BINDING | U.TEXTURE_BINDING, q.fog[2], 1, "3d");
    this.fogAccView = this.fogAcc.createView({ dimension: "3d" });
  }

  destroy(): void {
    for (const t of this.all) t.destroy();
    this.all.length = 0;
  }
}
