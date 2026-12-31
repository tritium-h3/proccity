# City report

*20 cities, seeds 1–20, at the default settings. Made by `npx tsx scripts/city-report/index.ts`: don't edit it by hand.*

**On average 47% of the land is empty and 0% is parks or services. 38% of the borders between densities are cliffs.
There are 330k residents and 973k jobs.**

![Every city, colored by density](maps.svg)

## Land

![What land is used for, in the whole city and in each type of district](land-use.svg)

"Spare" is ground inside blocks that no lot reaches (fields, in rural land) and lots left vacant. "Empty" is Undeveloped districts, and the
undeveloped parts of the others.

## Density

![Share of land at each density step](density.svg)

![How many steps density jumps across borders](jumps.svg)

![What stands beside downtown](downtown.svg)

## The numbers

### Land

| | average | lowest – highest | want |
|---|--:|--:|---|
| Empty land | **47%** | 30% – 64% | none |
| Empty, in Undeveloped districts | **35%** | 19% – 62% |  |
| Empty, inside other districts | **13%** | 1.9% – 21% |  |
| Parks and services | **0%** | 0% – 0% | some, everywhere |
| Spare ground in town | **6.1%** | 0.2% – 13% |  |
| Streets | **12%** | 7.9% – 15% |  |
| Downtown (Financial) | **7.1%** | 3.5% – 9.4% | under 3% |

### Density

| | average | lowest – highest | want |
|---|--:|--:|---|
| Borders that are cliffs | **38%** | 22% – 54% | few |
| Downtown’s border that’s empty | **75%** | 31% – 100% | none |

### People

| | average | lowest – highest | want |
|---|--:|--:|---|
| Residents | **330k** | 206k – 583k |  |
| Jobs | **973k** | 518k – 1.20M |  |
| Jobs a resident | **3.20** | 1.72 – 5.01 | about 0.5 |
| Buildings | **20,292** | 11,690 – 27,786 |  |
| Over 30 m high | **752** | 331 – 1,011 |  |

### What went wrong

| | average | lowest – highest | want |
|---|--:|--:|---|
| Pieces that gave up at a stage’s boundary | **0.3** | 0 – 1 | 0 |
| Lots nothing fits on | **0.3%** | 0.1% – 0.5% | few |
| Blocks with no zone | **1.4** | 0 – 5 | few |
| Arterial dead ends | **0** | 0 – 0 | few |
| Loops round one or two districts | **0.1** | 0 – 1 | few |
| Districts with one way in | **0.5** | 0 – 1 |  |

### Cost

| | average | lowest – highest | want |
|---|--:|--:|---|
| Size saved, gzipped | **7.4 MB** | 4.5 MB – 9.5 MB |  |
| Size in memory, as JSON | **64 MB** | 37 MB – 84 MB |  |

<details>
<summary>City by city</summary>

| seed | empty | cliffs | residents | jobs | buildings | over 30 m | lots refused |
|--:|--:|--:|--:|--:|--:|--:|--:|
| 1 | 39% | 34% | 514k | 954k | 22,894 | 891 | 0.2% |
| 2 | 42% | 22% | 265k | 518k | 23,284 | 331 | 0.3% |
| 3 | 53% | 49% | 275k | 730k | 22,961 | 488 | 0.2% |
| 4 | 30% | 30% | 450k | 1.13M | 21,000 | 976 | 0.3% |
| 5 | 41% | 46% | 510k | 1.12M | 27,786 | 935 | 0.3% |
| 6 | 48% | 46% | 288k | 1.00M | 23,630 | 738 | 0.2% |
| 7 | 43% | 43% | 264k | 1.04M | 21,344 | 693 | 0.5% |
| 8 | 62% | 40% | 252k | 1.03M | 11,690 | 859 | 0.2% |
| 9 | 45% | 50% | 240k | 1.20M | 20,567 | 789 | 0.2% |
| 10 | 56% | 47% | 338k | 1.04M | 17,765 | 835 | 0.2% |
| 11 | 41% | 43% | 307k | 1.17M | 27,441 | 782 | 0.3% |
| 12 | 56% | 29% | 229k | 572k | 17,128 | 356 | 0.2% |
| 13 | 44% | 29% | 222k | 745k | 23,167 | 521 | 0.2% |
| 14 | 64% | 54% | 257k | 1.15M | 16,650 | 817 | 0.2% |
| 15 | 63% | 43% | 206k | 906k | 15,601 | 659 | 0.3% |
| 16 | 51% | 35% | 256k | 953k | 15,554 | 802 | 0.1% |
| 17 | 37% | 24% | 245k | 1.09M | 18,885 | 736 | 0.4% |
| 18 | 44% | 31% | 583k | 1.00M | 23,158 | 963 | 0.3% |
| 19 | 45% | 35% | 427k | 1.00M | 16,180 | 865 | 0.2% |
| 20 | 43% | 30% | 467k | 1.11M | 19,159 | 1,011 | 0.3% |

</details>

## How it's measured

- **Residents and jobs are rough**: 50 m² of floor a resident, 25 m² an office job, 45 m² a shop job. They're for comparing one version with another.
- **A border** is where land at two different densities meets, or two types of district for downtown's. The two sides of a road meet; the two banks of a river don't.
- **Density steps** run from 1 (rural) to 9 (the middle of downtown), as in `src/stages/subdistricts/rules.ts`. Empty land is 0.
