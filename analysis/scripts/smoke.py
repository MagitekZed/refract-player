"""Import every candidate package and report CUDA. Run: uv run python scripts/smoke.py"""
import importlib, sys
import torch
print("python", sys.version.split()[0])
print("torch", torch.__version__, "cuda available:", torch.cuda.is_available())
if torch.cuda.is_available():
    free, total = torch.cuda.mem_get_info()
    print(f"gpu {torch.cuda.get_device_name(0)}: {free/2**30:.1f} GB free of {total/2**30:.1f} GB")
for mod in ["audio_separator", "beat_this", "muscriptor", "basic_pitch", "muq", "adtof_pytorch", "pyloudnorm",
            "librosa", "soundfile", "transformers", "x_transformers", "ema_pytorch", "omegaconf", "loguru", "onnxruntime"]:
    try:
        m = importlib.import_module(mod)
        print(f"ok   {mod:16s} {getattr(m, '__version__', '')}")
    except Exception as e:
        print(f"FAIL {mod:16s} {type(e).__name__}: {e}")
import onnxruntime as ort
print("onnxruntime providers:", ort.get_available_providers())
