# City report

*20 cities, seeds 1–20, at the default settings. Made by `npx tsx scripts/city-report/index.ts`: don't edit it by hand.*

**On average 5.8% of the land is parks, 4.3% schools, churches and other services, 8.4% open space and 7.7% farmland; 0% is empty. 3.9% of the borders between densities are cliffs.
There are 551k residents and 509k jobs.**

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
| Parks | **5.8%** | 5.8% | 5.1% – 6.3% | some, everywhere |
| Services (civic and utilities) | **4.3%** | 4.4% | 4.1% – 4.6% | some, everywhere |
| Open space | **8.4%** | 8.2% | 6.0% – 11% |  |
| Farmland | **7.7%** | 7.5% | 3.4% – 11% |  |
| Spare ground | **4.2%** | 4.5% | 2.7% – 4.7% |  |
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
| Residents | **551k** | 543k | 374k – 674k |  |
| Jobs | **509k** | 504k | 426k – 638k |  |
| Jobs a resident | **0.94** | 0.95 | 0.71 – 1.40 | about 0.5 |
| Buildings | **28,089** | 27,802 | 25,014 – 35,008 |  |
| Over 30 m high | **558** | 559 | 342 – 777 |  |

### What went wrong

| | average | on main | lowest – highest | want |
|---|--:|--:|--:|---|
| Pieces that gave up at a stage’s boundary | **0.1** | 0.1 | 0 – 1 | 0 |
| Lots nothing fits on | **0.4%** | 0.4% | 0.2% – 0.7% | few |
| Blocks with no zone | **0** | 0 | 0 – 0 | few |
| Arterial dead ends | **0** | 0 | 0 – 0 | few |
| Loops round one or two districts | **0.4** | 0.4 | 0 – 1 | few |
| Districts with one way in | **0.6** | 0.6 | 0 – 3 |  |

### Cost

| | average | on main | lowest – highest | want |
|---|--:|--:|--:|---|
| Size saved, gzipped | **12.4 MB** | 12.3 MB | 11.3 MB – 14.9 MB |  |
| Size in memory, as JSON | **99 MB** | 98 MB | 90 MB – 120 MB |  |

<details>
<summary>City by city</summary>

| seed | parks | open | farms | cliffs | residents | jobs | buildings | over 30 m | lots refused |
|--:|--:|--:|--:|--:|--:|--:|--:|--:|--:|
| 1 | 5.6% | 7.8% | 9.7% | 1.1% | 453k | 518k | 25,664 | 477 | 0.4% |
| 2 | 5.1% | 9.8% | 11% | 5.5% | 486k | 470k | 28,385 | 421 | 0.4% |
| 3 | 5.6% | 8.5% | 9.8% | 14% | 374k | 525k | 29,910 | 342 | 0.2% |
| 4 | 5.8% | 8.0% | 7.5% | 1.1% | 428k | 459k | 26,535 | 424 | 0.3% |
| 5 | 6.0% | 7.2% | 8.4% | 0% | 601k | 449k | 25,014 | 600 | 0.4% |
| 6 | 6.0% | 6.4% | 3.4% | 2.4% | 661k | 589k | 30,564 | 632 | 0.5% |
| 7 | 5.4% | 9.5% | 9.3% | 0.4% | 466k | 532k | 25,420 | 577 | 0.7% |
| 8 | 5.7% | 10% | 6.1% | 1.8% | 501k | 426k | 29,960 | 420 | 0.6% |
| 9 | 5.7% | 11% | 10% | 7.6% | 478k | 462k | 26,164 | 498 | 0.6% |
| 10 | 6.3% | 6.0% | 4.1% | 1.2% | 630k | 581k | 30,286 | 649 | 0.3% |
| 11 | 5.7% | 6.9% | 5.1% | 4.2% | 559k | 588k | 35,008 | 598 | 0.4% |
| 12 | 5.7% | 9.7% | 9.2% | 9.7% | 560k | 489k | 27,369 | 548 | 0.4% |
| 13 | 5.7% | 9.6% | 6.6% | 4.2% | 640k | 466k | 27,955 | 673 | 0.5% |
| 14 | 6.0% | 8.3% | 7.0% | 6.2% | 674k | 478k | 27,920 | 646 | 0.3% |
| 15 | 5.7% | 9.1% | 6.5% | 0.1% | 532k | 526k | 27,293 | 538 | 0.3% |
| 16 | 6.0% | 9.9% | 7.2% | 3.6% | 651k | 638k | 27,692 | 777 | 0.4% |
| 17 | 5.6% | 8.2% | 7.4% | 8.8% | 623k | 514k | 30,968 | 666 | 0.4% |
| 18 | 5.8% | 7.5% | 7.2% | 2.8% | 545k | 520k | 27,332 | 572 | 0.4% |
| 19 | 5.8% | 7.4% | 7.5% | 2.3% | 602k | 476k | 26,524 | 545 | 0.4% |
| 20 | 5.8% | 6.2% | 10% | 0.1% | 551k | 470k | 25,813 | 562 | 0.4% |

</details>

## How it's measured

- **Residents and jobs are rough**: 50 m² of floor a resident, 25 m² an office job, 45 m² a shop job. They're for comparing one version with another.
- **A border** is where land at two different densities meets, or two types of district for downtown's. The two sides of a road meet; the two banks of a river don't.
- **Density steps** run from 0 (countryside) and 1 (rural) to 9 (the middle of downtown), as in `src/stages/subdistricts/rules.ts`.
