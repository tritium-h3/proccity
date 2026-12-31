# City report

*20 cities, seeds 1–20, at the default settings. Made by `npx tsx scripts/city-report/index.ts`: don't edit it by hand.*

**On average 5.8% of the land is parks, 4.4% schools, churches and other services, 8.2% open space and 7.5% farmland; 0% is empty. 3.9% of the borders between densities are cliffs.
There are 543k residents and 504k jobs.**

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
| Empty land | **0%** | 7.3% | 0% – 0% | none |
| Parks | **5.8%** | – | 5.4% – 6.2% | some, everywhere |
| Services (civic and utilities) | **4.4%** | – | 4.0% – 4.7% | some, everywhere |
| Open space | **8.2%** | – | 5.3% – 11% |  |
| Farmland | **7.5%** | – | 4.0% – 11% |  |
| Spare ground | **4.5%** | – | 3.0% – 5.7% |  |
| Streets | **22%** | 21% | 20% – 23% |  |
| Downtown (Financial) | **2.7%** | 2.7% | 1.8% – 3.3% | under 3% |

### Density

| | average | on main | lowest – highest | want |
|---|--:|--:|--:|---|
| Borders that are cliffs | **3.9%** | 3.9% | 0% – 14% | few |
| Downtown’s border on Countryside | **0.7%** | – | 0% – 14% | none |

### People

| | average | on main | lowest – highest | want |
|---|--:|--:|--:|---|
| Residents | **543k** | 555k | 370k – 664k |  |
| Jobs | **504k** | 824k | 425k – 632k |  |
| Jobs a resident | **0.95** | 1.51 | 0.71 – 1.37 | about 0.5 |
| Buildings | **27,802** | 34,295 | 24,798 – 34,638 |  |
| Over 30 m high | **559** | 699 | 339 – 774 |  |

### What went wrong

| | average | on main | lowest – highest | want |
|---|--:|--:|--:|---|
| Pieces that gave up at a stage’s boundary | **0.1** | 0.1 | 0 – 1 | 0 |
| Lots nothing fits on | **0.4%** | 0.4% | 0.3% – 0.7% | few |
| Blocks with no zone | **0** | 4 | 0 – 0 | few |
| Arterial dead ends | **0** | 0 | 0 – 0 | few |
| Loops round one or two districts | **0.4** | 0.4 | 0 – 1 | few |
| Districts with one way in | **0.6** | 0.6 | 0 – 3 |  |

### Cost

| | average | on main | lowest – highest | want |
|---|--:|--:|--:|---|
| Size saved, gzipped | **12.3 MB** | 13.2 MB | 11.2 MB – 14.7 MB |  |
| Size in memory, as JSON | **98 MB** | 110 MB | 89 MB – 119 MB |  |

<details>
<summary>City by city</summary>

| seed | parks | open | farms | cliffs | residents | jobs | buildings | over 30 m | lots refused |
|--:|--:|--:|--:|--:|--:|--:|--:|--:|--:|
| 1 | 5.9% | 7.9% | 9.3% | 1.1% | 444k | 524k | 25,363 | 473 | 0.4% |
| 2 | 5.4% | 10% | 11% | 5.5% | 484k | 454k | 28,128 | 422 | 0.5% |
| 3 | 5.7% | 8.8% | 8.2% | 14% | 370k | 506k | 29,537 | 339 | 0.3% |
| 4 | 5.7% | 7.9% | 7.7% | 1.1% | 426k | 463k | 26,347 | 431 | 0.3% |
| 5 | 6.0% | 7.1% | 8.9% | 0% | 593k | 438k | 24,798 | 598 | 0.4% |
| 6 | 6.1% | 6.4% | 4.2% | 2.4% | 651k | 588k | 30,500 | 645 | 0.5% |
| 7 | 5.6% | 9.0% | 9.1% | 0.4% | 464k | 539k | 25,175 | 580 | 0.7% |
| 8 | 6.2% | 9.8% | 4.4% | 1.8% | 499k | 425k | 29,571 | 428 | 0.5% |
| 9 | 5.6% | 11% | 11% | 7.6% | 483k | 448k | 25,909 | 513 | 0.6% |
| 10 | 6.2% | 5.3% | 4.0% | 1.2% | 619k | 577k | 29,895 | 651 | 0.3% |
| 11 | 5.5% | 5.7% | 6.5% | 4.2% | 545k | 589k | 34,638 | 605 | 0.4% |
| 12 | 5.9% | 9.7% | 8.9% | 9.7% | 547k | 488k | 26,985 | 547 | 0.5% |
| 13 | 5.8% | 8.7% | 6.5% | 4.2% | 618k | 462k | 27,790 | 656 | 0.5% |
| 14 | 6.0% | 8.1% | 8.0% | 6.2% | 664k | 473k | 27,604 | 637 | 0.4% |
| 15 | 5.6% | 8.9% | 6.2% | 0.1% | 533k | 514k | 26,896 | 534 | 0.4% |
| 16 | 6.1% | 9.9% | 7.2% | 3.6% | 636k | 632k | 27,367 | 774 | 0.4% |
| 17 | 5.7% | 8.5% | 7.1% | 8.8% | 621k | 515k | 30,539 | 676 | 0.4% |
| 18 | 5.9% | 7.4% | 6.4% | 2.8% | 531k | 518k | 27,121 | 558 | 0.5% |
| 19 | 6.0% | 7.5% | 7.7% | 2.3% | 590k | 462k | 26,239 | 537 | 0.4% |
| 20 | 5.7% | 6.8% | 7.8% | 0.1% | 545k | 467k | 25,633 | 566 | 0.5% |

</details>

## How it's measured

- **Residents and jobs are rough**: 50 m² of floor a resident, 25 m² an office job, 45 m² a shop job. They're for comparing one version with another.
- **A border** is where land at two different densities meets, or two types of district for downtown's. The two sides of a road meet; the two banks of a river don't.
- **Density steps** run from 0 (countryside) and 1 (rural) to 9 (the middle of downtown), as in `src/stages/subdistricts/rules.ts`.
