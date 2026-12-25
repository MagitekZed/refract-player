# Setting Refract up

The short way is in the [README](../README.md): `setup.cmd`, then `start.cmd`. This page is for when something is in
the way, or when you want to know what those two do.

## What setup does

`setup.cmd` runs [scripts/setup.ps1](../scripts/setup.ps1). It asks before it installs or downloads, and it can be run
again at any time: what is there is left alone.

| Step | What | Where it goes |
|---|---|---|
| 1 | looks at the graphics card, the memory and the disk | |
| 2 | installs what is missing of Node.js, Git, uv, ffmpeg and the Visual C++ runtime, with Windows' own installer (winget) | as usual |
| 3 | asks where your songs are kept | `analysis/tracks.local.json` |
| 4 | the player's packages, about 100 MB | `rig/node_modules` |
| 5 | Python and the analysis's packages: 3 GB to download, 5 GB on the disk | `analysis/.venv` |
| 6 | the models, 9.5 GB, after showing each with its size and licence | `%USERPROFILE%\.cache\huggingface`, `%USERPROFILE%\.cache\torch`, and `models` in the songs folder |
| 7 | checks that a song could be read now | |

`setup.cmd -DryRun` says what it would do and changes nothing. `setup.cmd -Yes` does not ask (but for the licence, which
only you can accept). `setup.cmd -Songs D:\RefractSongs` names the songs folder.

The two commands behind steps 6 and 7 can be run by hand, in the `analysis` folder:

```
uv run refract models            the models, their sizes and licences, and which are here
uv run refract models --fetch    download those that are not
uv run refract check             what is in the way of reading a song
```

## The Hugging Face account

The notes model, MuScriptor, is given only to people who have accepted its licence. That takes a free account:

1. Sign up at [huggingface.co](https://huggingface.co), or sign in.
2. Open [huggingface.co/MuScriptor/muscriptor-medium](https://huggingface.co/MuScriptor/muscriptor-medium), read the
   terms, and accept them. Access is given at once.
3. At [huggingface.co/settings/tokens](https://huggingface.co/settings/tokens), press **Create new token**, choose the
   type **Read**, give it any name, and copy it. (A token is a password for programs: do not show it to anyone.)
4. Close Refract if it is open, run `setup.cmd`, and paste the token when asked: a right click pastes, and nothing shows
   as you do. If it asks about a "git credential", answer `n`. (Or in the `analysis` folder: `uv run hf auth login`.)
   The token is kept on your computer, in `%USERPROFILE%\.cache\huggingface`.

With the lighter analysis (below) the page is another one:
[huggingface.co/MuScriptor/muscriptor-small](https://huggingface.co/MuScriptor/muscriptor-small).

## With 16 GB of memory

One model, which tells verse from chorus, takes 10 to 17 GB of memory by itself. The lighter analysis goes without it,
without the ones that hear the kind of music, and takes the small notes model. The shows are plainer. Setup offers it. By
hand, open `analysis/tracks.local.json` in Notepad and add this line under the first `{`, comma and all:

```json
  "profile": "dev",
```

Leave the other lines as they are (folders in that file are written with forward slashes), and start Refract again.

## When something is wrong

| What you see | What to do |
|---|---|
| "Windows protected your PC" | *More info*, then *Run anyway*: Windows says so of any script from the web. |
| Windows blocks it, and there is no *Run anyway* | *Smart App Control* is on, as on many new PCs. Delete the unpacked folder, right-click the ZIP, *Properties*, tick *Unblock*, and unpack it again; or get the folder with `git clone`. If parts of it are still blocked, Refract does not run with Smart App Control on. |
| setup says the folder is inside OneDrive, or has an accented letter in its path | Move the folder to `C:\Refract`. |
| "running scripts is disabled on this system" | Use `setup.cmd`, not `setup.ps1`. |
| a program is "not found yet" after it was installed | Close the window, and run `setup.cmd` again. |
| the analysis does not install, a path is too long | Move the folder to `C:\Refract`, and run `setup.cmd` again. |
| "the notes model needs a free Hugging Face account ..." | The section above; then start Refract, and **Try again** on the song. |
| "ffmpeg is not installed" or "uv is not installed" | Close the black window, run `setup.cmd`, then start Refract again. |
| "PyTorch does not start" | `winget install Microsoft.VCRedist.2015+.x64` in a terminal, then `setup.cmd` again. |
| a song stops at "separate4", or says it is out of memory | Close other games, press **X** in the player to put the show away, and try the song again. A card with 6 GB may not do. |
| a song takes very long | Is the card an NVIDIA one, RTX 20 or newer, with a current driver? `uv run refract check` says what is used. |
| the picture is black, or "this browser is not using the graphics card" | Use Chrome or Edge, up to date. Close and open it again. In its settings, under *System*, *Use graphics acceleration* must be on. On a laptop with two graphics chips: Windows Settings, Display, Graphics, and set the browser to *High performance*. |
| the game stutters | **Picture size** in the game's settings (the button with the level's name, at the bottom right), or a smaller window. |
| "The player lost its server" | The black window was closed: `start.cmd` again. |
| the port is taken | `start.cmd` takes the next one that is free. `start.cmd --port 5300` names one. |

What the analysis said of a song is in the songs folder, under the song's name, in `logs`.

## Where things are, and how to remove them

- **Your music files** stay where they are, untouched.
- **The songs folder** holds what was made of them: for each song the decoded sound and what was read, about 50 MB. (While
  a song is read, its separated parts, voice, drums, bass and the rest, are there too: about 200 MB. They go when it is
  done. To keep them, for listening or for work on the analysis, add `"keep_stems": true,` to
  `analysis/tracks.local.json`.) The library itself, with your playlists and scores, is in its `library` folder. A song
  removed in the player keeps its folder here: delete it by hand if you want the room.
- **To remove Refract**, delete its folder, the songs folder, and the models in `%USERPROFILE%\.cache\huggingface` and
  `%USERPROFILE%\.cache\torch`. (Other programs may keep models there too.) uv keeps a copy of the packages, up to 5 GB:
  `uv cache clean` and `uv python uninstall 3.11` in a terminal remove it. The programs setup installed are in Windows'
  Settings, under Apps.

## Links to videos

If [yt-dlp](https://github.com/yt-dlp/yt-dlp) is installed, *Add music* also takes a link and fetches its sound. Setup
does not install it. It is for music you have the right to use, and the site's own terms apply: YouTube's do not allow
downloading without permission.

## For those who want to change it

- The player: `cd rig`, `npm run dev`. The tests: `npm test`, there and in `planner`; in `analysis`,
  `uv run python -m unittest discover -s tests`.
- The tests that measure real songs are not here, since the songs are not. `maps/`, where they would be, stays empty, and
  Git leaves out what you put there: a song's map holds its notes, so do not publish one of somebody else's song.
- The page menu (the grid at the top of the player) leads to the workshop pages: the light rig with every dial, the
  building kit, the city from above. Open them while one of your songs is loaded, since most show that song. You need none
  of them to play.
