# Refract

A music player that listens to your own songs and plays them back as something to watch, or to drive.

![The game: weaving through traffic, a car passed at the last moment](docs/images/game.jpg)

- **The game.** Drive through a neon city and weave through traffic that is timed to the song: every gap is a beat, a
  note or a drum hit. Keyboard or gamepad, four levels.
- **The night drive.** The same city as a ride, with the band played by everything along the road.
- **The concert.** A light show composed for the song, with a band on the stage and a crowd in the hall.

| The night drive | The concert | The band |
|---|---|---|
| ![The night drive](docs/images/drive.jpg) | ![The concert](docs/images/concert.jpg) | ![The band on the stage](docs/images/band.jpg) |

It runs on your own computer, with your own music files. No song comes with it, and your music is never sent anywhere.

## What you need

- **Windows 10 or 11, 64-bit.** The part that listens to songs runs there alone for now.
- **An NVIDIA graphics card**: RTX 20 series or newer, with 8 GB or more. On another card the shows and the game run,
  but the listening is left to the processor, which takes very long for each song.
- **32 GB of memory.** With 16 GB there is a lighter way, which setup offers.
- **20 GB of free disk space**, and about 0.2 GB for each song.
- **Chrome or Edge.**
- **A free [Hugging Face](https://huggingface.co) account.** One of the models asks everyone to accept its licence.

> **New here, and lightly tested.** So far Refract has been set up on one PC (an RTX 4070 Ti with 12 GB, 32 GB of
> memory). If you get stuck, [say where](https://github.com/MagitekZed/refract-player/issues): what the window said
> helps most.

## Set it up

1. **Get this folder.** Press the green **Code** button on this page, then **Download ZIP**. Right-click the ZIP,
   *Extract All*, and choose a short place such as `C:\Refract` (not the Desktop or Documents: OneDrive would upload
   it all). Open the `refract-player-main` folder in it. Or, with Git:
   `git clone https://github.com/MagitekZed/refract-player C:\Refract`
2. **Double-click `setup.cmd`** (Windows may show it as just *setup*). If Windows says it protected your PC: *More
   info*, then *Run anyway*. It asks before it installs anything, then:
   - installs what is missing of Node.js, Git, uv, ffmpeg and Microsoft's Visual C++ runtime;
   - installs the player, and the song analysis (3 GB to download);
   - shows [the models](#the-models-it-downloads) it needs with their sizes;
   - takes you to the one page where you accept a licence, and asks for a token, which is a password for programs
     ([how to get one](docs/SETUP.md#the-hugging-face-account));
   - downloads the models (9.5 GB: it can be left alone for this);
   - checks that everything is there.

   It can be stopped and run again: it goes on where it left off.
3. **Double-click `start.cmd`.** The player opens in your browser. Keep the black window open while you use it. If
   another browser than Chrome or Edge opens, copy the address (`http://localhost:5191`) into one of those.

If something goes wrong: [docs/SETUP.md](docs/SETUP.md).

## Play

1. **Add music**: open a folder of yours, tick a song or two, and press **Add**. Or drop files on the page.
2. **Wait for it to be read.** Each song is listened to once, two to five minutes for most on an RTX 4070 Ti and longer
   on a smaller card. The *Importing* tab shows how far it is.
3. **Double-click the song**, and choose what to see at the top: **V** changes between the concert and the drive, **R**
   is the game.

| In the game | |
|---|---|
| Left and right, or A and D | change lane |
| Space | start, pause |
| R | from the start again |
| B | let it drive itself |
| a click on the card | choose the level |

A gamepad works too: the d-pad, the stick or the shoulder buttons steer.

Get by a car at the last moment for a **razor**. Dodge many in a row and the points are multiplied. Every crash puts
some of the city's lights out, and when the last of them goes the song winds down. Follow the **gold arrows** all the
way for star power.

Does it stutter? Make **Picture size** smaller in the game's settings: the button with the level's name (*Normal*, say)
at the bottom right.

## The models it downloads

A song is read by models other people made. None of them is in this repo: setup downloads each from its own authors'
page, to your computer, where they then run. Your music never leaves it.

| Model | What it does here | Size | Its licence |
|---|---|---|---|
| [MuScriptor medium](https://huggingface.co/MuScriptor/muscriptor-medium) | writes down every note and drum hit | 1.2 GB | CC BY-NC 4.0 and its own terms; needs an account |
| [Demucs v4](https://github.com/facebookresearch/demucs) (htdemucs_ft) | takes the song apart: voice, drums, bass, the rest | 0.3 GB | MIT (the code) |
| [Beat This!](https://github.com/CPJKU/beat_this) | finds the beats and bars | 0.1 GB | MIT |
| [SongFormer](https://huggingface.co/ASLP-lab/SongFormer) | tells verse from chorus | 2.8 GB | CC BY 4.0; holds MuQ, which is CC BY-NC 4.0 |
| [MuQ-MuLan large](https://huggingface.co/OpenMuQ/MuQ-MuLan-large) | hears what kind of music it is | 2.7 GB | CC BY-NC 4.0 |
| [MuQ large](https://huggingface.co/OpenMuQ/MuQ-large-msd-iter) | hears where the music changes | 1.3 GB | CC BY-NC 4.0 |
| [XLM-RoBERTa base](https://huggingface.co/FacebookAI/xlm-roberta-base) | reads the words MuQ-MuLan compares a song with | 1.1 GB | MIT |

Two smaller ones come inside the Python packages: ADTOF (drums) and Basic Pitch (notes).

**What that means for you:**

- **Personal, non-commercial use only.** Several of the models allow nothing else.
- **MuScriptor's terms ask that you have the rights to the music you give it.** Read them on its page before you accept.
- **Do not publish the song maps it makes** from other people's songs: they hold the songs' notes.

## Your computer

The player answers only this computer, and only its own page: no other website or computer can use it. It has no login,
so do not pass its address on through a tunnel or a proxy.

## Licence

Refract's own code is under the [PolyForm Noncommercial License 1.0.0](LICENSE.md): use it, change it and share it for
anything that is not commercial. The models, the packages and the music are not part of it; what they come under is in
[THIRD-PARTY.md](THIRD-PARTY.md).

## The rest of it

This is a hobby project, built with Claude. The tests and evaluation songs it was tuned on are other people's music, so
they are not here, and neither are the tests that need them.

[docs/](docs) holds the plans and the diary as they were written; they name songs and files that are not in this copy.
[analysis/](analysis) listens to a song and writes its
map, [planner/](planner) composes the show from the map, and [rig/](rig) is the player and everything you see.
