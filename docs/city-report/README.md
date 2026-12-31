# City report

*20 cities, seeds 1–20, at the default settings. Made by `npx tsx scripts/city-report/index.ts`: don't edit it by hand.*

**On average 20% of the land is empty and 0% is parks or services. 16% of the borders between densities are cliffs.
There are 586k residents and 754k jobs.**

![Every city, colored by density](maps.svg)

## Land

![What land is used for, in the whole city and in each type of district](land-use.svg)

"Spare" is ground inside blocks that no lot reaches (fields, in rural land) and lots left vacant. "Empty" is Countryside districts, and the
undeveloped parts of the others.

## Density

![Share of land at each density step](density.svg)

![How many steps density jumps across borders](jumps.svg)

![What stands beside downtown](downtown.svg)

## The numbers

### Land

| | average | on main | lowest – highest | want |
|---|--:|--:|--:|---|
| Empty land | **20%** | 47% | 12% – 36% | none |
| Empty, in Countryside districts | **7.3%** | – | 0.9% – 17% |  |
| Empty, inside other districts | **13%** | 13% | 6.0% – 19% |  |
| Parks and services | **0%** | 0% | 0% – 0% | some, everywhere |
| Spare ground in town | **6.2%** | 6.1% | 3.9% – 8.9% |  |
| Streets | **19%** | 12% | 15% – 21% |  |
| Downtown (Financial) | **2.7%** | 7.1% | 1.8% – 3.3% | under 3% |

### Density

| | average | on main | lowest – highest | want |
|---|--:|--:|--:|---|
| Borders that are cliffs | **16%** | 38% | 7.8% – 31% | few |
| Downtown’s border that’s empty | **0.7%** | 75% | 0% – 14% | none |

### People

| | average | on main | lowest – highest | want |
|---|--:|--:|--:|---|
| Residents | **586k** | 330k | 448k – 786k |  |
| Jobs | **754k** | 973k | 553k – 961k |  |
| Jobs a resident | **1.30** | 3.20 | 1.02 – 1.58 | about 0.5 |
| Buildings | **30,551** | 20,292 | 24,230 – 37,752 |  |
| Over 30 m high | **719** | 752 | 468 – 1,037 |  |

### What went wrong

| | average | on main | lowest – highest | want |
|---|--:|--:|--:|---|
| Pieces that gave up at a stage’s boundary | **0.1** | 0.3 | 0 – 1 | 0 |
| Lots nothing fits on | **0.3%** | 0.3% | 0.2% – 0.5% | few |
| Blocks with no zone | **4.1** | 1.4 | 0 – 9 | few |
| Arterial dead ends | **0** | 0 | 0 – 0 | few |
| Loops round one or two districts | **0.4** | 0.1 | 0 – 1 | few |
| Districts with one way in | **0.6** | 0.5 | 0 – 3 |  |

### Cost

| | average | on main | lowest – highest | want |
|---|--:|--:|--:|---|
| Size saved, gzipped | **11.5 MB** | 7.4 MB | 9.7 MB – 13.5 MB |  |
| Size in memory, as JSON | **97 MB** | 64 MB | 79 MB – 116 MB |  |

<details>
<summary>City by city</summary>

| seed | empty | cliffs | residents | jobs | buildings | over 30 m | lots refused |
|--:|--:|--:|--:|--:|--:|--:|--:|
| 1 | 19% | 16% | 457k | 721k | 29,271 | 538 | 0.4% |
| 2 | 22% | 18% | 512k | 714k | 33,870 | 571 | 0.3% |
| 3 | 24% | 21% | 448k | 631k | 32,681 | 468 | 0.3% |
| 4 | 18% | 12% | 487k | 732k | 30,746 | 614 | 0.3% |
| 5 | 18% | 13% | 671k | 733k | 28,861 | 857 | 0.4% |
| 6 | 14% | 17% | 628k | 825k | 33,505 | 797 | 0.2% |
| 7 | 24% | 12% | 549k | 705k | 24,230 | 769 | 0.5% |
| 8 | 19% | 14% | 523k | 685k | 32,620 | 555 | 0.3% |
| 9 | 36% | 31% | 495k | 553k | 26,089 | 571 | 0.3% |
| 10 | 12% | 11% | 700k | 884k | 33,790 | 900 | 0.3% |
| 11 | 20% | 18% | 543k | 836k | 37,752 | 718 | 0.4% |
| 12 | 18% | 16% | 634k | 775k | 32,087 | 720 | 0.4% |
| 13 | 25% | 12% | 672k | 738k | 27,436 | 870 | 0.3% |
| 14 | 15% | 18% | 786k | 800k | 34,235 | 859 | 0.3% |
| 15 | 17% | 15% | 470k | 698k | 26,433 | 573 | 0.4% |
| 16 | 21% | 25% | 752k | 961k | 27,274 | 1,037 | 0.3% |
| 17 | 17% | 18% | 688k | 902k | 36,390 | 903 | 0.3% |
| 18 | 17% | 13% | 484k | 722k | 31,728 | 558 | 0.4% |
| 19 | 24% | 17% | 635k | 782k | 25,007 | 761 | 0.3% |
| 20 | 21% | 7.8% | 594k | 682k | 27,006 | 742 | 0.3% |

</details>

## How it's measured

- **Residents and jobs are rough**: 50 m² of floor a resident, 25 m² an office job, 45 m² a shop job. They're for comparing one version with another.
- **A border** is where land at two different densities meets, or two types of district for downtown's. The two sides of a road meet; the two banks of a river don't.
- **Density steps** run from 1 (rural) to 9 (the middle of downtown), as in `src/stages/subdistricts/rules.ts`. Empty land is 0.
