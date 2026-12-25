# What Refract is made with

Refract's own code is under the licence in [LICENSE.md](LICENSE.md). Everything here belongs to others and keeps its own.

## In this repo

| What | From | Licence |
|---|---|---|
| Some of the player's icons (shuffle, repeat, volume, mute, menu, link: `rig/src/player/dom.ts`) follow Feather's | [Feather](https://github.com/feathericons/feather), Copyright (c) 2013-2023 Cole Bemis | MIT |
| Its play icon follows Google's | [Material Design Icons](https://github.com/google/material-design-icons) | Apache-2.0 |
| The ray against a capsule (`capsule` in `rig/src/band-solids.ts`) | [capIntersect](https://iquilezles.org/articles/intersectors/), Copyright (c) Inigo Quilez | MIT |

The MIT licence, for these:

> Permission is hereby granted, free of charge, to any person obtaining a copy of this software and associated
> documentation files (the "Software"), to deal in the Software without restriction, including without limitation the
> rights to use, copy, modify, merge, publish, distribute, sublicense, and/or sell copies of the Software, and to permit
> persons to whom the Software is furnished to do so, subject to the following conditions:
>
> The above copyright notice and this permission notice shall be included in all copies or substantial portions of the
> Software.
>
> THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR IMPLIED, INCLUDING BUT NOT LIMITED TO THE
> WARRANTIES OF MERCHANTABILITY, FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE AUTHORS OR
> COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR
> OTHERWISE, ARISING FROM, OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE SOFTWARE.

The Apache License 2.0 is at <https://www.apache.org/licenses/LICENSE-2.0>. The car models (`rig/public/drive/cars`)
were made for Refract by its own script for Blender (`rig/scripts/drive-cars.py`).

## Downloaded to your computer by setup

The models, with their sizes and licences, are in the [README](README.md#the-models-it-downloads). Several are for
non-commercial use only. Besides those:

| What | For | Licence |
|---|---|---|
| [three.js](https://threejs.org), [Vite](https://vite.dev) | drawing, and serving the pages | MIT |
| [PyTorch](https://pytorch.org) | running the models | BSD-3-Clause |
| [audio-separator](https://github.com/nomadkaraoke/python-audio-separator) | running Demucs | MIT; it brings `diffq-fixed`, CC BY-NC 4.0 |
| [ADTOF-pytorch](https://github.com/xavriley/ADTOF-pytorch) | the drums, as a second opinion; its weights come with it | none stated; the [original](https://github.com/MZehren/ADTOF) is CC BY-NC-SA 4.0 |
| [Basic Pitch](https://github.com/spotify/basic-pitch) | some of the notes; its model comes with it | Apache-2.0 |
| [librosa](https://librosa.org), [Transformers](https://github.com/huggingface/transformers) and what they need | reading sound, loading models | ISC, Apache-2.0 and others: each package says |

And the programs setup installs where they are missing: Node.js (MIT), Git (GPL-2.0), uv (MIT or Apache-2.0), ffmpeg
(GPL-3.0 in the build winget has). Refract starts them and contains no part of them.

`analysis/refract_analysis/voice_model.json` is Refract's own: averages over 45 songs that tell a woman's voice from a
man's. No part of any song is in it.
