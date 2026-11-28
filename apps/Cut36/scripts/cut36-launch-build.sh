#!/usr/bin/env bash
set -euo pipefail
cd /home/d/yastavulu/cut36
W=.tools/tmp/c36; F=30
FONT=$(fc-match -f '%{file}' 'Inter:style=Medium')
EP=runs/projects/p_e56049ff/work/launch-cut/master-clean.mp4
LV=runs/projects/p_8fb407bb/work/launch-cut/master-clean.mp4
NK=runs/projects/p_8ec4cfd3/work/launch-cut/master-clean.mp4
ENC=(-c:v libx264 -preset medium -crf 14 -pix_fmt yuv420p -an)
ffmpeg -y -loglevel error -i $W/canvas.mp4 -t 12.54 -vf "fps=$F,format=yuv420p,setsar=1" "${ENC[@]}" $W/seg00.mp4
ffmpeg -y -loglevel error -ss 12.54 -i $W/canvas.mp4 -vf "fps=$F,format=yuv420p,setsar=1" "${ENC[@]}" $W/seg10.mp4
cut1() { # source, start, seconds, label, index
  printf '%s' "$4" > "$W/label$5.txt"
  ffmpeg -y -loglevel error -ss "$2" -i "$1" -t "$3" -vf "scale=1080:1920:force_original_aspect_ratio=increase:flags=lanczos,crop=1080:1920,fps=$F,setsar=1,drawtext=fontfile=$FONT:text='MADE BY CUT36 TODAY':fontsize=30:fontcolor=white@0.92:x=(w-text_w)/2:y=236:shadowcolor=black@0.6:shadowx=0:shadowy=2,drawtext=fontfile=$FONT:textfile=$W/label$5.txt:fontsize=38:fontcolor=white:x=72:y=h-388:box=1:boxcolor=black@0.55:boxborderw=18,format=yuv420p" "${ENC[@]}" "$W/seg$5.mp4"
}
cut1 $EP 5.6 1.254 "EP-133 · launch film" 01
cut1 $LV 12.2 1.254 "Louis Vuitton · launch film" 02
cut1 $NK 13.0 1.254 "Nike · launch film" 03
cut1 outputs/03-minor-figures/final.mp4 8.6 1.254 "Minor Figures · UGC" 04
cut1 outputs/04-granola/final.mp4 4.3 0.627 "Granola · motion graphics" 05
cut1 outputs/hidden-03-drake/music-cut-1080p.mp4 3.3 0.627 "Drake · motion graphics" 06
cut1 $EP 13.4 1.254 "EP-133 · launch film" 07
cut1 $NK 17.0 1.254 "Nike · launch film" 08
cut1 $LV 20.2 1.254 "Louis Vuitton · launch film" 09
: > $W/list.txt; for i in 00 01 02 03 04 05 06 07 08 09 10; do echo "file 'seg$i.mp4'" >> $W/list.txt; done
ffmpeg -y -loglevel error -f concat -safe 0 -i $W/list.txt -c copy $W/body.mp4
D=$(ffprobe -v error -show_entries format=duration -of csv=p=0 $W/body.mp4); echo "body $D s"
# the ending: last frame held and dimmed under the wordmark
FR=$(fc-match -f '%{file}' 'Inter:style=Regular')
magick \( -background none -fill white -font "$FONT" -pointsize 96 -kerning 34 label:"CUT36" \) \( -size 10x40 xc:none \) \( -background none -fill 'rgba(255,255,255,0.82)' -font "$FR" -pointsize 34 -kerning 4 label:"A director you talk to." \) -gravity center -background none -append $W/wordmark.png
HOLD=3.4; TOTAL=$(python3 -I -c "print(round($D+$HOLD,3))")
MUSIC=runs/projects/p_ddb6861a/audio/music-db841e54666ab813.mp3
ffmpeg -y -loglevel error -i $W/body.mp4 -loop 1 -t $HOLD -i $W/wordmark.png -ss 0.28 -stream_loop -1 -i $MUSIC -filter_complex "
[0:v]fps=$F,format=yuv420p,setsar=1,tpad=stop_mode=clone:stop_duration=$HOLD[pic];
color=black:s=1080x1920:r=$F:d=$TOTAL,format=rgba,colorchannelmixer=aa=0.86,fade=t=in:st=$(python3 -I -c "print(round($D-0.15,3))"):d=0.9:alpha=1[dim];
[pic][dim]overlay=shortest=1[dimmed];
[1:v]format=rgba,fade=t=in:st=0:d=0.8:alpha=1,setpts=PTS+$(python3 -I -c "print(round($D+0.5,3))")/TB[wm];
[dimmed][wm]overlay=x=(W-w)/2:y=(H-h)/2-40:eof_action=pass,fade=t=out:st=$(python3 -I -c "print(round($TOTAL-0.6,3))"):d=0.6,format=yuv420p[v];
[2:a]atrim=duration=$TOTAL,volume=0.9,afade=t=in:d=0.15,afade=t=out:st=$(python3 -I -c "print(round($TOTAL-1.6,3))"):d=1.6,alimiter=limit=0.94[a]" -map "[v]" -map "[a]" -t $TOTAL -c:v libx264 -preset medium -crf 19 -maxrate 12M -bufsize 24M -pix_fmt yuv420p -c:a aac -b:a 192k -movflags +faststart $W/cut36-launch.mp4
ffprobe -v error -show_entries stream=codec_type,width,height,duration -of csv=p=0 $W/cut36-launch.mp4; ls -la $W/cut36-launch.mp4 | awk '{printf "%.1f MB\n", $5/1048576}'
ffmpeg -y -loglevel error -i $W/cut36-launch.mp4 -vf "fps=0.56,scale=140:-2,tile=17x1" -frames:v 1 $W/final-sheet.jpg
