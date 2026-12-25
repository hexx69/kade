export function chooseVariant(count: number, previous = -1, random = Math.random): number {
  if (count < 2) return count - 1;
  const exclude = previous >= 0 && previous < count;
  const chosen = Math.floor(random() * (count - Number(exclude)));
  return chosen + Number(exclude && chosen >= previous);
}

type Voice = AudioScheduledSourceNode;
type ActiveVoice = { volume: number; release: () => void };

export function voicePool(limit = 32) {
  const active = new Map<Voice, ActiveVoice>();
  function release(source: Voice, stop: boolean) {
    const voice = active.get(source);
    if (!voice) return;
    active.delete(source);
    source.onended = null;
    if (stop) source.stop();
    source.disconnect();
    voice.release();
  }
  return {
    play(source: Voice, volume: number, cleanup: () => void, at: number, duration?: number, offset = 0) {
      if (active.size >= limit) {
        let quietest: Voice | undefined, level = Infinity;
        for (const [candidate, voice] of active) {
          if (voice.volume < level) { level = voice.volume; quietest = candidate; }
        }
        if (volume < level) { source.disconnect(); cleanup(); return; }
        if (quietest) release(quietest, true);
      }
      active.set(source, { volume, release: cleanup });
      source.onended = () => release(source, false);
      if (offset && "buffer" in source) (source as AudioBufferSourceNode).start(at, offset);
      else source.start(at);
      if (duration !== undefined) source.stop(at + duration);
    },
    stop(source?: Voice) {
      if (source) release(source, true);
      else for (const voice of active.keys()) release(voice, true);
    },
  };
}
