# City report

*20 cities, seeds 1–20, at the default settings. Made by `npx tsx scripts/city-report/index.ts`: don't edit it by hand.*

**On average 8.1% of the land is parks, 3.2% schools, churches and other services, 8.3% open space and 7.7% farmland; 0% is empty. 3.9% of the borders between densities are cliffs.
There are 492k residents and 466k jobs.**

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
| Parks | **8.1%** | 8.4% | 7.3% – 8.8% | some, everywhere |
| Services (civic and utilities) | **3.2%** | 3.2% | 2.2% – 4.0% | some, everywhere |
| Open space | **8.3%** | 8.3% | 5.7% – 11% |  |
| Farmland | **7.7%** | 7.7% | 3.4% – 11% |  |
| Spare ground | **4.1%** | 4.1% | 2.5% – 4.7% |  |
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
| Residents | **492k** | 489k | 347k – 588k |  |
| Jobs | **466k** | 463k | 399k – 592k |  |
| Jobs a resident | **0.97** | 0.96 | 0.71 – 1.41 | about 0.5 |
| Buildings | **28,303** | 28,178 | 25,370 – 35,372 |  |
| Over 30 m high | **468** | 462 | 295 – 653 |  |

### Walks from home, in town

| | average | on main | lowest – highest | want |
|---|--:|--:|--:|---|
| To a park or shore | **115 m** | 115 m | 110 m – 120 m | as short as can be |
| To a park or shore, nine in ten homes within | **175 m** | 175 m | 170 m – 180 m |  |
| To a school | **270 m** | 270 m | 240 m – 335 m |  |
| To a school, nine in ten homes within | **575 m** | 575 m | 455 m – 650 m |  |
| To a fire station | **540 m** | 545 m | 470 m – 720 m |  |
| To a fire station, nine in ten homes within | **1070 m** | 1080 m | 860 m – 1430 m |  |
| To a hospital | **1315 m** | 1325 m | 995 m – 2450 m |  |

### What went wrong

| | average | on main | lowest – highest | want |
|---|--:|--:|--:|---|
| Pieces that gave up at a stage’s boundary | **0.1** | 0.1 | 0 – 1 | 0 |
| Lots nothing fits on | **0.4%** | 0.4% | 0.3% – 0.6% | few |
| Blocks with no zone | **0** | 0 | 0 – 0 | few |
| Arterial dead ends | **0** | 0 | 0 – 0 | few |
| Loops round one or two districts | **0.4** | 0.4 | 0 – 1 | few |
| Districts with one way in | **0.6** | 0.6 | 0 – 3 |  |

### Cost

| | average | on main | lowest – highest | want |
|---|--:|--:|--:|---|
| Size saved, gzipped | **12.5 MB** | 12.5 MB | 11.4 MB – 15.0 MB |  |
| Size in memory, as JSON | **100 MB** | 100 MB | 91 MB – 122 MB |  |

<details>
<summary>City by city</summary>

| seed | parks | open | farms | cliffs | residents | jobs | buildings | over 30 m | lots refused |
|--:|--:|--:|--:|--:|--:|--:|--:|--:|--:|
| 1 | 8.2% | 7.8% | 9.7% | 1.1% | 401k | 488k | 25,568 | 410 | 0.4% |
| 2 | 7.8% | 9.8% | 11% | 5.5% | 427k | 438k | 28,413 | 344 | 0.4% |
| 3 | 8.4% | 8.5% | 9.8% | 14% | 347k | 487k | 30,440 | 295 | 0.3% |
| 4 | 8.3% | 8.0% | 7.6% | 1.1% | 392k | 437k | 26,695 | 366 | 0.4% |
| 5 | 8.6% | 7.2% | 8.4% | 0% | 520k | 399k | 25,370 | 473 | 0.4% |
| 6 | 8.8% | 6.4% | 3.4% | 2.4% | 570k | 525k | 31,316 | 509 | 0.5% |
| 7 | 7.6% | 9.5% | 9.3% | 0.4% | 429k | 488k | 25,575 | 491 | 0.6% |
| 8 | 7.4% | 10% | 6.1% | 1.8% | 456k | 404k | 30,256 | 359 | 0.6% |
| 9 | 8.8% | 11% | 10% | 7.6% | 420k | 416k | 26,244 | 420 | 0.6% |
| 10 | 8.5% | 5.7% | 4.1% | 1.2% | 555k | 534k | 30,855 | 546 | 0.3% |
| 11 | 7.8% | 6.8% | 5.1% | 4.2% | 506k | 536k | 35,372 | 505 | 0.4% |
| 12 | 8.0% | 9.8% | 9.2% | 9.7% | 524k | 438k | 27,631 | 466 | 0.5% |
| 13 | 8.3% | 9.5% | 6.6% | 4.2% | 573k | 408k | 27,951 | 568 | 0.5% |
| 14 | 8.2% | 8.2% | 7.0% | 6.2% | 588k | 423k | 27,722 | 535 | 0.3% |
| 15 | 7.6% | 9.2% | 6.4% | 0.1% | 469k | 461k | 27,562 | 433 | 0.3% |
| 16 | 8.7% | 9.8% | 7.2% | 3.6% | 563k | 592k | 27,680 | 653 | 0.4% |
| 17 | 7.8% | 8.1% | 7.4% | 8.8% | 547k | 485k | 31,243 | 566 | 0.4% |
| 18 | 8.2% | 7.5% | 7.2% | 2.8% | 490k | 491k | 27,554 | 479 | 0.4% |
| 19 | 7.3% | 7.4% | 7.5% | 2.3% | 560k | 438k | 26,760 | 479 | 0.4% |
| 20 | 7.9% | 6.3% | 10% | 0.1% | 493k | 422k | 25,858 | 469 | 0.5% |

</details>

## How it's measured

- **Residents and jobs are rough**: 50 m² of floor a resident, 25 m² an office job, 45 m² a shop job. They're for comparing one version with another.
- **A walk** is straight from the middle of a home's lot to the middle of the park's, half of all residents living nearer.
- **A border** is where land at two different densities meets, or two types of district for downtown's. The two sides of a road meet; the two banks of a river don't.
- **Density steps** run from 0 (countryside) and 1 (rural) to 9 (the middle of downtown), as in `src/stages/subdistricts/rules.ts`.
