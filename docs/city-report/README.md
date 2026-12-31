# City report

*20 cities, seeds 1–20, at the default settings. Made by `npx tsx scripts/city-report/index.ts`: don't edit it by hand.*

**On average 8.4% of the land is parks, 3.2% schools, churches and other services, 8.3% open space and 7.7% farmland; 0% is empty. 3.9% of the borders between densities are cliffs.
There are 489k residents and 463k jobs.**

![Every city, colored by density](maps.svg)

## Land

![What land is used for, in the whole city and in each type of district](land-use.svg)

"Spare" is ground inside blocks that no lot reaches (behind the houses, in rural land) and lots left vacant. "Empty" is land with
no zone, or nothing on it at all.

## Density

![Share of land at each density step](density.svg)

![How many steps density jumps across borders](jumps.svg)

![What stands beside downtown](downtown.svg)

## The numbers

### Land

| | average | on main | lowest – highest | want |
|---|--:|--:|--:|---|
| Empty land | **0%** | 0% | 0% – 0% | none |
| Parks | **8.4%** | 5.8% | 7.7% – 9.2% | some, everywhere |
| Services (civic and utilities) | **3.2%** | 4.3% | 2.1% – 3.9% | some, everywhere |
| Open space | **8.3%** | 8.4% | 5.8% – 11% |  |
| Farmland | **7.7%** | 7.7% | 3.4% – 11% |  |
| Spare ground | **4.1%** | 4.2% | 2.5% – 4.7% |  |
| Streets | **22%** | 22% | 20% – 23% |  |
| Downtown (Financial) | **2.7%** | 2.7% | 1.8% – 3.3% | under 3% |

### Density

| | average | on main | lowest – highest | want |
|---|--:|--:|--:|---|
| Borders that are cliffs | **3.9%** | 3.9% | 0% – 14% | few |
| Downtown’s border on Countryside | **0.7%** | 0.7% | 0% – 14% | none |

### People

| | average | on main | lowest – highest | want |
|---|--:|--:|--:|---|
| Residents | **489k** | 551k | 347k – 586k |  |
| Jobs | **463k** | 509k | 402k – 584k |  |
| Jobs a resident | **0.96** | 0.94 | 0.71 – 1.41 | about 0.5 |
| Buildings | **28,178** | 28,089 | 25,150 – 35,471 |  |
| Over 30 m high | **462** | 558 | 297 – 646 |  |

### Walks from home, in town

| | average | on main | lowest – highest | want |
|---|--:|--:|--:|---|
| To a park or shore | **115 m** | – | 110 m – 120 m | as short as can be |
| To a park or shore, nine in ten homes within | **175 m** | – | 170 m – 180 m |  |
| To a school | **270 m** | – | 235 m – 350 m |  |
| To a school, nine in ten homes within | **575 m** | – | 465 m – 675 m |  |
| To a fire station | **545 m** | – | 470 m – 720 m |  |
| To a fire station, nine in ten homes within | **1080 m** | – | 905 m – 1430 m |  |
| To a hospital | **1325 m** | – | 995 m – 2475 m |  |

### What went wrong

| | average | on main | lowest – highest | want |
|---|--:|--:|--:|---|
| Pieces that gave up at a stage’s boundary | **0.1** | 0.1 | 0 – 1 | 0 |
| Lots nothing fits on | **0.4%** | 0.4% | 0.2% – 0.6% | few |
| Blocks with no zone | **0** | 0 | 0 – 0 | few |
| Arterial dead ends | **0** | 0 | 0 – 0 | few |
| Loops round one or two districts | **0.4** | 0.4 | 0 – 1 | few |
| Districts with one way in | **0.6** | 0.6 | 0 – 3 |  |

### Cost

| | average | on main | lowest – highest | want |
|---|--:|--:|--:|---|
| Size saved, gzipped | **12.5 MB** | 12.4 MB | 11.3 MB – 15.1 MB |  |
| Size in memory, as JSON | **100 MB** | 99 MB | 90 MB – 122 MB |  |

<details>
<summary>City by city</summary>

| seed | parks | open | farms | cliffs | residents | jobs | buildings | over 30 m | lots refused |
|--:|--:|--:|--:|--:|--:|--:|--:|--:|--:|
| 1 | 8.5% | 7.8% | 9.7% | 1.1% | 402k | 480k | 25,499 | 407 | 0.4% |
| 2 | 8.0% | 9.9% | 11% | 5.5% | 425k | 433k | 28,296 | 339 | 0.4% |
| 3 | 8.7% | 8.5% | 9.8% | 14% | 347k | 490k | 30,231 | 297 | 0.2% |
| 4 | 8.7% | 7.9% | 7.6% | 1.1% | 396k | 434k | 26,484 | 364 | 0.3% |
| 5 | 8.7% | 7.2% | 8.4% | 0% | 526k | 402k | 25,150 | 486 | 0.4% |
| 6 | 9.0% | 6.4% | 3.4% | 2.4% | 567k | 534k | 31,194 | 506 | 0.5% |
| 7 | 8.0% | 9.4% | 9.3% | 0.4% | 426k | 481k | 25,439 | 482 | 0.6% |
| 8 | 7.7% | 10% | 6.1% | 1.8% | 455k | 403k | 30,059 | 359 | 0.6% |
| 9 | 9.2% | 11% | 10% | 7.6% | 412k | 428k | 26,064 | 416 | 0.6% |
| 10 | 9.0% | 5.8% | 4.1% | 1.2% | 556k | 528k | 30,566 | 533 | 0.3% |
| 11 | 8.0% | 6.8% | 5.1% | 4.2% | 501k | 534k | 35,471 | 497 | 0.4% |
| 12 | 8.2% | 9.7% | 9.2% | 9.7% | 513k | 436k | 27,540 | 453 | 0.5% |
| 13 | 8.7% | 9.5% | 6.6% | 4.2% | 570k | 404k | 27,994 | 553 | 0.5% |
| 14 | 8.5% | 8.2% | 7.0% | 6.2% | 586k | 420k | 27,748 | 528 | 0.3% |
| 15 | 8.0% | 9.2% | 6.4% | 0.1% | 475k | 461k | 27,359 | 434 | 0.3% |
| 16 | 9.0% | 9.8% | 7.2% | 3.6% | 563k | 584k | 27,555 | 646 | 0.3% |
| 17 | 8.2% | 8.1% | 7.4% | 8.8% | 546k | 481k | 31,165 | 558 | 0.4% |
| 18 | 8.7% | 7.6% | 7.2% | 2.8% | 483k | 476k | 27,356 | 465 | 0.4% |
| 19 | 7.7% | 7.5% | 7.5% | 2.3% | 552k | 430k | 26,650 | 467 | 0.4% |
| 20 | 8.2% | 6.3% | 10% | 0.1% | 486k | 420k | 25,746 | 458 | 0.5% |

</details>

## How it's measured

- **Residents and jobs are rough**: 50 m² of floor a resident, 25 m² an office job, 45 m² a shop job. They're for comparing one version with another.
- **A walk** is straight from the middle of a home's lot to the middle of the park's, half of all residents living nearer.
- **A border** is where land at two different densities meets, or two types of district for downtown's. The two sides of a road meet; the two banks of a river don't.
- **Density steps** run from 0 (countryside) and 1 (rural) to 9 (the middle of downtown), as in `src/stages/subdistricts/rules.ts`.
