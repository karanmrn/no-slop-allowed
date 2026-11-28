# Cut36 screening room

Install Python 3.10 or newer, FFmpeg, and FFprobe. Set `FAL_KEY` in your terminal environment, then run this from the repository root.

```sh
python studio.py
```

Open `http://127.0.0.1:8765` on the same machine. Enter a brief, choose **Make the cut**, and play the finished film in the browser. **Download MP4** saves the film, and **Decision trace** opens the runner’s JSON record separately.

Open **Creative controls** to guide the cut. A reference format and track name guide discovery. Upload a recording to replace the score (12 MiB), a creator video to edit (32 MiB), or a reference evidence JSON file (256 KiB). Files are saved in the job directory on this computer. Hero animation starts enabled. Uncheck it to use still frames for generated shots.

The screening room runs one brief at a time and gives each cut up to ten minutes. The pipeline logs to the terminal. Job links work while the server is running, and the brief, MP4, and decision trace stay under `outputs/.studio/` after it stops. Run the HTTP and subprocess smoke tests with `python -m unittest discover -s tests -p test_studio.py`.
