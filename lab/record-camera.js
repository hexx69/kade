(async () => {
  const stream = lab.surface.captureStream(24);
  const recorder = new MediaRecorder(stream, { videoBitsPerSecond: 6000000, mimeType: "video/webm;codecs=vp8" });
  const chunks = [];
  recorder.ondataavailable = ({data}) => chunks.push(data);
  const stopped = new Promise(resolve => { recorder.onstop = resolve; });
  recorder.start();
  // Give captureStream time to deliver its first frame before moving the view.
  await new Promise(resolve => setTimeout(resolve, 2250));
  lab.cameraMove();
  await new Promise(resolve => setTimeout(resolve, 10600));
  recorder.stop();
  await stopped;
  stream.getTracks().forEach(track => track.stop());
  const clip = new Blob(chunks, {type: recorder.mimeType});
  const data = await new Promise(resolve => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result);
    reader.readAsDataURL(clip);
  });
  return {audio: data.split(",")[1], bytes: clip.size, webgpu: lab.renderer.backend.isWebGPUBackend};
})()
