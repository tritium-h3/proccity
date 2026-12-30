import { named, updating } from './update.testing.js';

updating('furniture', named('region.elevation', 'region.grade', 'block.zone', 'layout.drive-side', 'curbside.power-lines'));
updating('layout', named('layout.setback'));
updating('lots', named('block.lot-size'));
updating('blocks', named('subdistrict.block-depth-5'));
