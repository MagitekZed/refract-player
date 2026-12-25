"""Stub of the `msaf` package.

SongFormer's remote code imports `msaf.eval.compute_results` at module import
time but only calls it during benchmark evaluation. Installing the real msaf
(2019, cvxopt, numpy<2 era pins) is not worth it for inference, so this shim
satisfies the import. `pilot/shims` is prepended to sys.path by the pipeline
before SongFormer is loaded.
"""
