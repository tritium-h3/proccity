# City report

*20 cities, seeds 1–20, at the default settings. Made by `npx tsx scripts/city-report/index.ts`: don't edit it by hand.*

**On average 7.3% of the land is empty and 0% is parks or services. 3.9% of the borders between densities are cliffs.
There are 555k residents and 824k jobs.**

![Every city, colored by density](maps.svg)

## Land

![What land is used for, in the whole city and in each type of district](land-use.svg)

"Spare" is ground inside blocks that no lot reaches (fields, in rural land) and lots left vacant. "Empty" is Countryside
districts, and anything left as open land in the others.

## Density

![Share of land at each density step](density.svg)

![How many steps density jumps across borders](jumps.svg)

![What stands beside downtown](downtown.svg)

## The numbers

### Land

| | average | on main | lowest – highest | want |
|---|--:|--:|--:|---|
| Empty land | **7.3%** | 20% | 0.9% – 17% | none |
| Empty, in Countryside districts | **7.3%** | 7.3% | 0.9% – 17% |  |
| Empty, inside other districts | **0%** | 13% | 0% – 0% |  |
| Parks and services | **0%** | 0% | 0% – 0% | some, everywhere |
| Spare ground in town | **8.6%** | 6.2% | 5.5% – 10% |  |
| Streets | **21%** | 19% | 19% – 23% |  |
| Downtown (Financial) | **2.7%** | 2.7% | 1.8% – 3.3% | under 3% |

### Density

| | average | on main | lowest – highest | want |
|---|--:|--:|--:|---|
| Borders that are cliffs | **3.9%** | 16% | 0% – 14% | few |
| Downtown’s border that’s empty | **0.7%** | 0.7% | 0% – 14% | none |

### People

| | average | on main | lowest – highest | want |
|---|--:|--:|--:|---|
| Residents | **555k** | 586k | 408k – 671k |  |
| Jobs | **824k** | 754k | 715k – 991k |  |
| Jobs a resident | **1.51** | 1.30 | 1.22 – 1.94 | about 0.5 |
| Buildings | **34,295** | 30,551 | 30,797 – 42,193 |  |
| Over 30 m high | **699** | 719 | 463 – 992 |  |

### What went wrong

| | average | on main | lowest – highest | want |
|---|--:|--:|--:|---|
| Pieces that gave up at a stage’s boundary | **0.1** | 0.1 | 0 – 1 | 0 |
| Lots nothing fits on | **0.4%** | 0.3% | 0.3% – 0.6% | few |
| Blocks with no zone | **4** | 4.1 | 0 – 8 | few |
| Arterial dead ends | **0** | 0 | 0 – 0 | few |
| Loops round one or two districts | **0.4** | 0.4 | 0 – 1 | few |
| Districts with one way in | **0.6** | 0.6 | 0 – 3 |  |

### Cost

| | average | on main | lowest – highest | want |
|---|--:|--:|--:|---|
| Size saved, gzipped | **13.2 MB** | 11.5 MB | 11.9 MB – 15.6 MB |  |
| Size in memory, as JSON | **110 MB** | 97 MB | 100 MB – 132 MB |  |

<details>
<summary>City by city</summary>

| seed | empty | cliffs | residents | jobs | buildings | over 30 m | lots refused |
|--:|--:|--:|--:|--:|--:|--:|--:|
| 1 | 8.0% | 1.1% | 437k | 806k | 31,344 | 578 | 0.4% |
| 2 | 11% | 5.5% | 490k | 761k | 34,670 | 530 | 0.4% |
| 3 | 10% | 14% | 408k | 793k | 36,577 | 463 | 0.3% |
| 4 | 6.6% | 1.1% | 413k | 742k | 32,833 | 519 | 0.4% |
| 5 | 7.0% | 0% | 596k | 784k | 31,040 | 762 | 0.3% |
| 6 | 2.4% | 2.4% | 634k | 939k | 37,304 | 752 | 0.4% |
| 7 | 9.4% | 0.4% | 480k | 777k | 30,797 | 694 | 0.6% |
| 8 | 6.0% | 1.8% | 518k | 736k | 36,214 | 545 | 0.4% |
| 9 | 17% | 7.6% | 510k | 744k | 31,672 | 657 | 0.5% |
| 10 | 0.9% | 1.2% | 629k | 941k | 37,478 | 812 | 0.3% |
| 11 | 1.5% | 4.2% | 574k | 963k | 42,193 | 776 | 0.3% |
| 12 | 12% | 9.7% | 581k | 812k | 34,191 | 689 | 0.4% |
| 13 | 6.8% | 4.2% | 643k | 781k | 33,726 | 820 | 0.5% |
| 14 | 7.1% | 6.3% | 671k | 857k | 34,422 | 805 | 0.3% |
| 15 | 4.5% | 0.1% | 517k | 838k | 33,100 | 653 | 0.4% |
| 16 | 8.4% | 3.7% | 668k | 991k | 33,837 | 992 | 0.3% |
| 17 | 7.4% | 8.8% | 619k | 886k | 37,984 | 850 | 0.3% |
| 18 | 7.1% | 2.8% | 522k | 829k | 32,957 | 698 | 0.4% |
| 19 | 6.2% | 2.3% | 609k | 787k | 32,201 | 687 | 0.4% |
| 20 | 6.0% | 0.1% | 577k | 715k | 31,362 | 702 | 0.5% |

</details>

## How it's measured

- **Residents and jobs are rough**: 50 m² of floor a resident, 25 m² an office job, 45 m² a shop job. They're for comparing one version with another.
- **A border** is where land at two different densities meets, or two types of district for downtown's. The two sides of a road meet; the two banks of a river don't.
- **Density steps** run from 1 (rural) to 9 (the middle of downtown), as in `src/stages/subdistricts/rules.ts`. Empty land is 0.
