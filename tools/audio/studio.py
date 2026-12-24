"""Create offline auditions with KADE's self-hosted audio models."""

import argparse
import json
from pathlib import Path


def voice(args):
    import soundfile as sf
    import torch
    from qwen_tts import Qwen3TTSModel

    torch.manual_seed(args.seed)
    model = Qwen3TTSModel.from_pretrained(
        args.model,
        device_map="cuda:0",
        dtype=torch.bfloat16,
        attn_implementation="sdpa",
    )
    with torch.inference_mode():
        waves, sample_rate = model.generate_voice_design(
            text=args.text, language=args.language, instruct=args.direction,
        )
    args.output.parent.mkdir(parents=True, exist_ok=True)
    sf.write(args.output, waves[0], sample_rate, subtype="PCM_16")
    return args.output


def music(args):
    from acestep.handler import AceStepHandler
    from acestep.inference import GenerationConfig, GenerationParams, generate_music
    from acestep.llm_inference import LLMHandler

    handler = AceStepHandler()
    message, loaded = handler.initialize_service(
        project_root=str(args.checkout.resolve()),
        config_path=args.model,
        device="cuda",
        offload_to_cpu=True,
        prefer_source="huggingface",
    )
    if not loaded:
        raise RuntimeError(message)
    params = GenerationParams(
        task_type="text2music", caption=args.prompt, lyrics="", instrumental=True,
        duration=args.duration, seed=args.seed, thinking=False,
        use_cot_metas=False, use_cot_caption=False, use_cot_language=False,
    )
    config = GenerationConfig(batch_size=1, use_random_seed=False, audio_format="flac")
    args.output.mkdir(parents=True, exist_ok=True)
    result = generate_music(handler, LLMHandler(), params, config, save_dir=str(args.output))
    if not result.success or not result.audios:
        raise RuntimeError(result.error or "ACE-Step returned no audio")
    return Path(result.audios[0]["path"])


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    providers = parser.add_subparsers(dest="mode", required=True)
    speech = providers.add_parser("voice")
    speech.add_argument("--model", default="Qwen/Qwen3-TTS-12Hz-1.7B-VoiceDesign")
    speech.add_argument("--text", required=True)
    speech.add_argument("--language", required=True)
    speech.add_argument("--direction", required=True)
    speech.add_argument("--output", type=Path, required=True)
    speech.set_defaults(generate=voice)
    score = providers.add_parser("music")
    score.add_argument("--checkout", type=Path, required=True)
    score.add_argument("--model", default="acestep-v15-turbo")
    score.add_argument("--duration", type=int, default=20, choices=range(10, 61), metavar="10–60")
    score.add_argument("--prompt", required=True)
    score.add_argument("--output", type=Path, required=True)
    score.set_defaults(generate=music)
    for provider in (speech, score):
        provider.add_argument("--seed", type=int, default=214)
    args = parser.parse_args()
    path = args.generate(args)
    print(json.dumps({"mode": args.mode, "model": args.model, "seed": args.seed, "path": str(path)}))


if __name__ == "__main__":
    main()
