#!/bin/sh
# side-by-side review sheets: reference frames above, INK RUN below, at matched moments.
# usage: sh handmade/nike-ink/tests/sbs.sh   (run from the project root, through the heavy lock)
set -e
REF=references/x/Jimosax-2126166494736429420.mp4
OUT=handmade/out
TMP=${TMPDIR:-/tmp}/nike-ink-sbs; mkdir -p "$TMP"
pair() { # name, "ref times", "our times"
  i=0; for t in $2; do ffmpeg -v error -y -ss "$t" -i "$REF" -frames:v 1 -vf scale=640:-1 "$TMP/r$i.jpg"; i=$((i+1)); done
  ins=""; n=0; for f in "$TMP"/r[0-9]*.jpg; do [ $n -lt $i ] && ins="$ins -i $f"; n=$((n+1)); done
  ffmpeg -v error -y $ins -filter_complex "hstack=inputs=$i" "$TMP/ref.jpg"
  node handmade/engine/render.mjs handmade/nike-ink/film.mjs --sheet "$TMP/our.jpg" --times "$3" --cols $i --cell 640 --nolabel >/dev/null
  ffmpeg -v error -y -i "$TMP/ref.jpg" -i "$TMP/our.jpg" -filter_complex "[1:v]crop=$((i*640)):360:4:4[o];[0:v][o]vstack" -q:v 2 "$OUT/nike-ink-sbs-$1.jpg"
  rm -f "$TMP"/r[0-9]*.jpg
  echo "$OUT/nike-ink-sbs-$1.jpg"
}
pair 1 "0.417 1.833 2.000 2.750" "0.5,2.5,3.07,4.5"
pair 2 "6.250 7.833 8.833 9.083" "6.2,8.0,8.85,9.2"
pair 3 "10.000 11.250 11.583 14.000" "10.3,11.3,11.66,14.0"
