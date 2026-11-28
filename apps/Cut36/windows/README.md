# Cut36 for Windows

The Windows x64 installer supports Windows 10 and 11. It installs for the current user and includes the film engine, an embedded Python runtime, FFmpeg, FFprobe and the studio preview. Opening Cut36 launches the studio in an Edge app window. On systems without Edge, Cut36 opens the local studio in the default browser.

Open **Cut36 settings** in the Start menu or the notification area to connect a fal account. Saved keys use Windows Data Protection for the current user. **Forget saved key** removes the stored copy. An existing `FAL_KEY` environment variable also works. Completed runs live under `%LOCALAPPDATA%\Cut36\Films`.

## Build

`python windows/build.py <path-to-harness-repo>` reads the full commit in [harness-revision.txt](harness-revision.txt) and bundles the tracked runtime from that revision. Building needs curl, Git, Python, NSIS and a C# compiler. On Windows the script uses the .NET Framework compiler. On a cross-build host it uses Mono. Downloaded runtime components are checked against pinned SHA-256 hashes.

The Windows workflow installs the EXE in a temporary directory, exercises the launcher's verification mode and submits an ordinary brief to the installed server with no provider key. The offline test checks playback assets, generation, download and the completed trace.
