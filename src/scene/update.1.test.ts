import { named, twice, updating } from './update.testing.js';

updating('furniture', named('subdistrict.block-size', 'layout.parking', 'street.median', 'junction.corner-radius'));
updating('buildings', named('stack.shop-height', 'roof.parapet'));
twice('stack.shop-height', 'lot', 4.2, 4.8);
