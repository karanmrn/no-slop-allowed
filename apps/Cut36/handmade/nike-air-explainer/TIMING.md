# HOW DOES AIR WORK? — timing sheet

1080x1920, 60 fps, 15.000 s (900 frames), loops: frame 900 would equal frame 0.
Grid: 120 BPM. Beat = 0.5 s (30 frames). Bar = 2.0 s. Every event below sits on the 0.25 s grid unless marked.
All times are absolute seconds from the first frame. Frame = seconds x 60.

## Bars

| Bar | Time | Chip | Plaque | What the picture does |
|---|---|---|---|---|
| 1 | 0.0-2.0 | REAL SPEED, then SLOWING... at 1.25 | HOW DOES AIR WORK? then TOO FAST TO SEE at 1.25 | Sprint at real speed, punch in from 1.25 |
| 2 | 2.0-4.0 | 64x SLOWER | 1 WHAT IS INSIDE? | Heel window opens, heel glides down |
| 3 | 4.0-6.0 | 64x SLOWER | 2 WHAT TAKES THE HIT? | Heel lands at 4.0, unit squashes to its peak at 5.5 |
| 4 | 6.0-8.0 | x2 FASTER! then 32x SLOWER at 6.5 | 3 WHAT PUSHES BACK? | Closest framing, gas arrows push on each beat |
| 5 | 8.0-10.0 | 32x SLOWER | 4 DOES IT STAY FLAT? | Unit springs back, heel lifts |
| 6 | 10.0-12.0 | x2 FASTER! then 2x SLOWER at 10.5 | STEP AFTER STEP | Four landings, one per beat |
| 7 | 12.0-13.0 | 2x SLOWER | ALL TOGETHER | Windows close, pull back |
| 8 | 13.0-15.0 | REAL SPEED | none until the title returns at 14.5 | Real-speed sprint beside the lit sign |

## Foot strikes (thud; near = lead foot, far = back foot, a touch quieter)

| Time | Foot | Note |
|---|---|---|
| 0.00, 0.50, 1.00 | near | downbeats |
| 0.25, 0.75, 1.25 | far | 1.25 is also the start of the slow-down |
| 4.00 | near | THE landing, in slow motion: long low impact, tail through bar 3 |
| 10.50 | far | |
| 11.00 | near | |
| 11.50 | far | |
| 12.00 | near | |
| 12.50 | far | |
| 13.00 | near | back at real speed, sign lights up |
| 13.25, 13.75, 14.25, 14.75 | far | |
| 13.50, 14.00, 14.50 | near | |

Step counter: reads 15 at 0.00, climbs by one per strike to 20 at 1.25, resets to 0 at 2.00, shows 1 at 4.00,
2 to 6 at 10.5 to 12.5, 7 at 13.00 and 14 at 14.75; the loop carries it to 15. A tick per increment.

## Speed chip changes (tick or gear-shift; the chip blanks for two frames, then springs open over 8)

1.25 SLOWING... | 2.00 64x SLOWER | 6.00 x2 FASTER! | 6.50 32x SLOWER | 10.00 x2 FASTER! | 10.50 2x SLOWER | 13.00 REAL SPEED

Playback rate (for a pitch or tape-stop effect): 1.0 until 1.25, falls smoothly to 1/64 by 2.00, 1/64 until 6.00,
1/32 until 10.00, 1/8 for 10.00-10.25, 1/4 for 10.25-10.50, 1/2 until 13.00, 1.0 to the end.
The bar meter under the HUD shows 11 minus log2 of the slow factor (11 lit = real speed, 5 lit = 64x).

## Plaques and sub-chips (stamp; the plaque flashes red for two frames and drops 6 px in 10 frames)

| Time | Plaque | Sub-chip (arrives 0.5 s later) |
|---|---|---|
| 14.50 (and on screen 0.00-1.25) | HOW DOES AIR WORK? | NIKE AIR, IN SLOW MOTION at 14.75 |
| 1.25 | TOO FAST TO SEE | |
| 2.00 | 1 WHAT IS INSIDE? | A BAG OF PRESSURISED GAS at 2.50 |
| 4.00 | 2 WHAT TAKES THE HIT? | THE AIR UNIT COMPRESSES at 4.50 |
| 6.00 | 3 WHAT PUSHES BACK? | THE GAS INSIDE at 6.50 |
| 8.00 | 4 DOES IT STAY FLAT? | IT SPRINGS BACK TO SHAPE at 8.50 |
| 10.00 | STEP AFTER STEP | IT DOES NOT PACK DOWN at 10.50 |
| 12.00 | ALL TOGETHER | |

## Labels and panels (soft pop; leader draws for 6 frames, box flashes white for 3)

2.50 AIR UNIT | 3.00 GAS | 3.25 MIDSOLE (all three clear at 3.95) | 4.00 LOAD panel (bars follow the load; clears 9.55)
| 6.50 GAS PRESSURE (clears 7.95) | 8.25 ORIGINAL SHAPE (clears 9.60)

A small "x2" tag floats beside the shoe while the chip reads x2 FASTER! (6.00-6.50 and 10.00-10.50).

## Mechanism

| Time | Event | Suggested sound |
|---|---|---|
| 1.94-2.20 | Heel window opens, ring expands from the unit at 2.00 | reveal sparkle on 2.00 |
| 4.00 | Heel contact; LOAD arrows appear; dust hangs | impact |
| 4.00-5.50 | Unit compresses; LOAD bars 1 to 6 | rising squeeze, peaks at 5.50 |
| 5.50 | Peak compression | held low tone |
| 6.00, 6.50, 7.00, 7.50 | Gas arrows pulse outward, ring from the unit | four soft pressure pulses |
| 8.00-8.65 | Unit decompresses back to its dotted outline | release, pitch rising |
| 8.89 (off grid) | Small overshoot as it fills the outline | tiny spring |
| 9.00 | Ring: back to shape | chime |
| 9.0-10.0 | Heel peels off the ground | |
| 10.50, 11.00, 11.50, 12.00 | Landings in the landing zone: unit squashes for about 0.1 s, the next shoe arrives restored | thud plus a short squeeze on each |
| 12.60-12.95 | Windows close | reverse sparkle into 13.00 |
| 12.80, 12.90 | Sign stutters half-lit for 2 frames each (anticipation) | two dry clicks |
| 13.00 | Sign lights with a white flash (7 frames); "REAL SPEED" word in, holds to 13.95 | hit, crowd or stadium air opens |

## Camera (whoosh on the moves; all ease in and out)

| Time | Move |
|---|---|
| 0.00-1.25 | Wide, locked |
| 1.25-2.00 | Punch in on the near heel (riser) |
| 2.00-3.62 | Hold on the heel, slow push |
| 3.62-4.00 | Tighten for the landing, arrives on the strike |
| 4.00-5.62 | Hold |
| 5.62-6.00 | Tighten to the closest framing |
| 6.00-7.62 | Hold |
| 7.62-8.00 | Ease back out a step |
| 8.00-9.55 | Hold, follows the heel as it lifts |
| 9.55-10.10 | Pull back to the landing zone |
| 10.10-12.00 | Hold on the landing zone (shoes arrive from the right, land, leave to the left) |
| 12.00-13.00 | Pull back to the wide frame |
| 13.00-15.00 | Wide, locked; identical to 0.00 at 15.00 |
