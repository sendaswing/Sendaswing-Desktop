# Birdies generator comparison (generations 3, 4 and 5)

4,140 holes, made by the unchanged Birdies engine through its normal accept-and-retry pipeline (CourseBuilder for 3 and 4, CourseDesign for 5). Same seeds for every generation. Generations 3 and 4 use the old biome list (Tropical = what became Islands); generation 5 is the design-menu generator with Parkland, Mountain, Plains, Islands and Desert.

## Shape of the holes

| Gen | Mode | Biome | Holes | Par 3 yd | Par 4 yd | Par 5 yd | Par 4 with a dogleg | Par 5 with 2 doglegs | Elev. change ft (avg ±) | Attempts | Fallback |
|---|---|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| 3 | Normal | Parkland | 180 | 164 | 370 | 549 | 63% | 30% | 12.5 | 1.1 | 0.0% |
| 3 | Normal | Mountain | 180 | 186 | 407 | 581 | 63% | 40% | 38.8 | 1.0 | 0.0% |
| 3 | Normal | Plains | 180 | 193 | 426 | 586 | 43% | 23% | 3.8 | 1.1 | 0.0% |
| 3 | Normal | Tropical | 180 | 173 | 392 | 563 | 58% | 28% | 3.0 | 1.0 | 0.0% |
| 4 | Normal | Parkland | 180 | 164 | 371 | 549 | 63% | 30% | 12.5 | 1.1 | 0.0% |
| 4 | Normal | Mountain | 180 | 186 | 407 | 581 | 63% | 40% | 38.8 | 1.0 | 0.0% |
| 4 | Normal | Plains | 180 | 193 | 426 | 586 | 43% | 23% | 3.8 | 1.1 | 0.0% |
| 4 | Normal | Tropical | 180 | 173 | 392 | 563 | 58% | 25% | 3.0 | 1.0 | 0.0% |
| 5 | Normal | Parkland | 180 | 167 | 368 | 549 | 64% | 20% | 12.0 | 1.2 | 0.0% |
| 5 | Normal | Mountain | 180 | 190 | 404 | 578 | 72% | 40% | 40.5 | 1.0 | 0.0% |
| 5 | Normal | Plains | 180 | 196 | 427 | 586 | 46% | 13% | 3.5 | 1.1 | 0.0% |
| 5 | Normal | Islands | 180 | 177 | 389 | 549 | 62% | 13% | 3.4 | 1.5 | 0.0% |
| 5 | Normal | Desert | 180 | 196 | 425 | 586 | 47% | 13% | 4.0 | 1.1 | 0.0% |
| 5 | ParThree | Parkland | 180 | 167 | – | – | –% | –% | 12.8 | 1.2 | 0.0% |
| 5 | ParThree | Mountain | 180 | 192 | – | – | –% | –% | 36.6 | 1.0 | 0.0% |
| 5 | ParThree | Plains | 180 | 197 | – | – | –% | –% | 4.1 | 1.1 | 0.0% |
| 5 | ParThree | Islands | 180 | 177 | – | – | –% | –% | 4.2 | 1.0 | 0.0% |
| 5 | ParThree | Desert | 180 | 197 | – | – | –% | –% | 4.4 | 1.1 | 0.0% |
| 5 | Championship | Parkland | 180 | 167 | 372 | 556 | 61% | 20% | 12.4 | 1.2 | 0.0% |
| 5 | Championship | Mountain | 180 | 190 | 409 | 582 | 69% | 40% | 39.5 | 1.0 | 0.0% |
| 5 | Championship | Plains | 180 | 196 | 427 | 587 | 43% | 15% | 3.7 | 1.2 | 0.0% |
| 5 | Championship | Islands | 180 | 177 | 391 | 551 | 56% | 10% | 4.0 | 1.9 | 1.1% |
| 5 | Championship | Desert | 180 | 196 | 424 | 587 | 44% | 13% | 3.9 | 1.1 | 0.0% |

## Hazards, trees and greens (averages per hole)

| Gen | Mode | Biome | Greenside bunkers | Fairway bunkers | Pot bunkers | Ponds + creeks | Water yd² | Rocks | Tree yd² | Tree top yd | Canopy base yd | Green yd² | Pin spots | Island holes |
|---|---|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| 3 | Normal | Parkland | 3.1 | 0.7 | 0.5 | 1.4 | 2,319 | 4.7 | 96,077 | 21.7 | 3.5 | 693 | 5.8 | 5 |
| 3 | Normal | Mountain | 2.0 | 0.9 | 0.1 | 1.2 | 1,982 | 10.2 | 115,354 | 26.7 | 2.5 | 977 | 6.0 | 5 |
| 3 | Normal | Plains | 1.7 | 0.9 | 1.8 | 1.2 | 1,887 | 4.8 | 33,641 | 11.2 | 2.3 | 1,341 | 6.0 | 5 |
| 3 | Normal | Tropical | 2.8 | 1.0 | 0.1 | 5.5 | 7,205 | 4.4 | 56,360 | 18.0 | 4.2 | 1,186 | 6.0 | 5 |
| 4 | Normal | Parkland | 3.1 | 0.7 | 0.5 | 1.4 | 2,453 | 6.0 | 96,179 | 21.7 | 3.5 | 692 | 5.8 | 5 |
| 4 | Normal | Mountain | 2.0 | 0.9 | 0.1 | 1.2 | 2,168 | 14.0 | 115,252 | 26.7 | 2.5 | 977 | 6.0 | 5 |
| 4 | Normal | Plains | 1.7 | 0.9 | 1.8 | 1.2 | 1,936 | 6.8 | 33,680 | 11.2 | 2.3 | 1,341 | 6.0 | 5 |
| 4 | Normal | Tropical | 2.8 | 1.0 | 0.1 | 5.5 | 7,627 | 5.5 | 56,138 | 18.0 | 4.2 | 1,189 | 6.0 | 5 |
| 5 | Normal | Parkland | 3.1 | 0.6 | 0.6 | 1.2 | 2,330 | 6.0 | 95,174 | 21.6 | 3.5 | 639 | 5.6 | 2 |
| 5 | Normal | Mountain | 2.1 | 0.8 | 0.1 | 0.9 | 1,675 | 13.9 | 117,870 | 26.5 | 2.5 | 889 | 6.0 | 2 |
| 5 | Normal | Plains | 1.7 | 0.8 | 1.8 | 0.8 | 1,669 | 6.5 | 34,300 | 11.1 | 2.3 | 1,208 | 6.0 | 2 |
| 5 | Normal | Islands | 0.1 | 0.6 | 0.1 | 1.0 | 144,459 | 3.2 | 1,736 | 17.9 | 4.2 | 1,080 | 6.0 | 0 |
| 5 | Normal | Desert | 2.5 | 0.8 | 1.3 | 1.0 | 1,655 | 8.6 | 29,695 | 4.6 | 0.0 | 1,206 | 6.0 | 2 |
| 5 | ParThree | Parkland | 3.2 | 0.0 | 0.4 | 1.2 | 1,369 | 5.8 | 54,640 | 21.6 | 3.5 | 649 | 5.7 | 2 |
| 5 | ParThree | Mountain | 2.0 | 0.0 | 0.0 | 1.0 | 1,120 | 13.6 | 62,918 | 26.5 | 2.5 | 941 | 6.0 | 2 |
| 5 | ParThree | Plains | 1.7 | 0.0 | 0.4 | 0.9 | 1,172 | 6.0 | 20,769 | 11.1 | 2.3 | 1,271 | 6.0 | 2 |
| 5 | ParThree | Islands | 0.0 | 0.0 | 0.0 | 1.0 | 88,031 | 3.1 | 657 | 17.9 | 4.2 | 1,093 | 6.0 | 0 |
| 5 | ParThree | Desert | 2.3 | 0.0 | 0.0 | 1.0 | 1,115 | 9.0 | 18,156 | 4.6 | 0.0 | 1,269 | 6.0 | 2 |
| 5 | Championship | Parkland | 3.0 | 0.6 | 0.5 | 1.3 | 2,432 | 6.3 | 95,146 | 21.6 | 3.5 | 651 | 5.8 | 2 |
| 5 | Championship | Mountain | 2.1 | 0.8 | 0.1 | 0.9 | 1,659 | 14.2 | 118,844 | 26.5 | 2.5 | 899 | 6.0 | 2 |
| 5 | Championship | Plains | 1.7 | 0.9 | 1.7 | 0.9 | 1,660 | 6.2 | 34,288 | 11.1 | 2.3 | 1,217 | 6.0 | 2 |
| 5 | Championship | Islands | 0.0 | 0.6 | 0.0 | 1.0 | 144,720 | 2.8 | 1,729 | 17.8 | 4.2 | 1,082 | 6.0 | 0 |
| 5 | Championship | Desert | 2.5 | 0.9 | 1.3 | 1.1 | 1,710 | 9.0 | 29,598 | 4.6 | 0.0 | 1,214 | 6.0 | 2 |

## Hole types (share of holes)

| Gen | Mode | Biome | DoglegShortcut | Elevated | ForcedCarry | Island | OpenRunning | ShortStrategic | Standard | ThreeShot |
|---|---|---|---:|---:|---:|---:|---:|---:|---:|---:|
| 3 | Normal | Parkland | 12% | 9% | 9% | 3% | 14% | 5% | 39% | 8% |
| 3 | Normal | Mountain | 12% | 9% | 9% | 3% | 14% | 5% | 39% | 8% |
| 3 | Normal | Plains | 12% | 9% | 9% | 3% | 14% | 5% | 39% | 8% |
| 3 | Normal | Tropical | 12% | 9% | 9% | 3% | 14% | 5% | 39% | 8% |
| 4 | Normal | Parkland | 12% | 9% | 9% | 3% | 14% | 5% | 39% | 8% |
| 4 | Normal | Mountain | 12% | 9% | 9% | 3% | 14% | 5% | 39% | 8% |
| 4 | Normal | Plains | 12% | 9% | 9% | 3% | 14% | 5% | 39% | 8% |
| 4 | Normal | Tropical | 12% | 9% | 9% | 3% | 14% | 5% | 39% | 8% |
| 5 | Normal | Parkland | 12% | 9% | 11% | 1% | 14% | 5% | 39% | 8% |
| 5 | Normal | Mountain | 12% | 9% | 11% | 1% | 14% | 5% | 39% | 8% |
| 5 | Normal | Plains | 12% | 9% | 11% | 1% | 14% | 5% | 39% | 8% |
| 5 | Normal | Islands | 12% | 9% | 11% | 0% | 15% | 5% | 39% | 8% |
| 5 | Normal | Desert | 12% | 9% | 11% | 1% | 14% | 5% | 39% | 8% |
| 5 | ParThree | Parkland | 0% | 16% | 21% | 1% | 16% | 0% | 47% | 0% |
| 5 | ParThree | Mountain | 0% | 16% | 21% | 1% | 16% | 0% | 47% | 0% |
| 5 | ParThree | Plains | 0% | 16% | 21% | 1% | 16% | 0% | 47% | 0% |
| 5 | ParThree | Islands | 0% | 16% | 21% | 0% | 16% | 0% | 48% | 0% |
| 5 | ParThree | Desert | 0% | 16% | 21% | 1% | 16% | 0% | 47% | 0% |
| 5 | Championship | Parkland | 12% | 18% | 17% | 1% | 14% | 3% | 26% | 11% |
| 5 | Championship | Mountain | 12% | 18% | 17% | 1% | 14% | 3% | 26% | 11% |
| 5 | Championship | Plains | 12% | 18% | 17% | 1% | 14% | 3% | 26% | 11% |
| 5 | Championship | Islands | 12% | 18% | 17% | 0% | 14% | 3% | 27% | 9% |
| 5 | Championship | Desert | 12% | 18% | 17% | 1% | 14% | 3% | 26% | 11% |
