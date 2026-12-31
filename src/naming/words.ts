// Word lists for names. The model is a North American city, and surnames reflect North America's
// diversity (the owner: not an Anglo list): drawn across common US and Canadian surnames of many
// origins, with the most common repeated in proportion. Hand-authored content, so it lives in source.

export const SURNAMES: string[] = [
  // Anglo, Scots, Welsh
  'Smith', 'Johnson', 'Williams', 'Brown', 'Jones', 'Miller', 'Davis', 'Wilson', 'Taylor', 'Moore',
  'Clark', 'Lewis', 'Walker', 'Hall', 'Allen', 'Young', 'King', 'Wright', 'Hill', 'Scott', 'Green',
  'Adams', 'Baker', 'Nelson', 'Carter', 'Mitchell', 'Roberts', 'Turner', 'Phillips', 'Campbell',
  'Parker', 'Evans', 'Edwards', 'Collins', 'Stewart', 'Morris', 'Cook', 'Morgan', 'Bell', 'Cooper',
  'Howard', 'Ward', 'Bennett', 'Gray', 'Hughes', 'Price', 'Sanders', 'Ross', 'Foster', 'Powell',
  'Fisher', 'Ellis', 'Graham', 'Hamilton', 'Wallace', 'Gordon', 'Murray', 'Ferguson', 'Fraser',
  // African American (common surnames)
  'Washington', 'Jefferson', 'Jackson', 'Harris', 'Robinson', 'Thomas', 'Banks', 'Booker', 'Freeman',
  'Mosley', 'Gaines', 'Dorsey', 'Battle', 'Hairston', 'Toussaint', 'Pettiford', 'Majors', 'Bynum',
  // Irish
  'Murphy', 'Sullivan', 'Kelly', "O'Brien", 'Ryan', 'Byrne', 'Doyle', 'Kennedy', 'Gallagher', 'Brennan',
  'Donovan', 'Fitzgerald', 'Quinn', 'Callahan', 'Keane', 'Dempsey', 'Mahoney', 'Flanagan',
  // Hispanic
  'Garcia', 'Rodriguez', 'Martinez', 'Hernandez', 'Lopez', 'Gonzalez', 'Perez', 'Sanchez', 'Ramirez',
  'Torres', 'Flores', 'Rivera', 'Gomez', 'Diaz', 'Reyes', 'Morales', 'Cruz', 'Ortiz', 'Gutierrez',
  'Chavez', 'Ramos', 'Ruiz', 'Alvarez', 'Mendoza', 'Castillo', 'Jimenez', 'Moreno', 'Romero',
  'Herrera', 'Medina', 'Aguilar', 'Vargas', 'Castro', 'Guerrero', 'Delgado', 'Salazar', 'Fuentes',
  'Espinoza', 'Valdez', 'Ochoa', 'Quintero', 'Villanueva', 'Cordero', 'Montoya', 'Serrano',
  // East Asian
  'Nguyen', 'Tran', 'Le', 'Pham', 'Huynh', 'Vo', 'Lee', 'Kim', 'Park', 'Choi', 'Chung', 'Kang',
  'Chen', 'Wang', 'Li', 'Zhang', 'Liu', 'Huang', 'Lin', 'Wu', 'Chan', 'Wong', 'Lam', 'Ng', 'Yee',
  'Tanaka', 'Yamamoto', 'Nakamura', 'Sato', 'Watanabe', 'Kobayashi', 'Inoue', 'Okada',
  // South and Southeast Asian
  'Patel', 'Shah', 'Singh', 'Kumar', 'Desai', 'Mehta', 'Rao', 'Reddy', 'Iyer', 'Gupta', 'Chopra',
  'Banerjee', 'Santos', 'Reyes', 'Bautista', 'Dela Cruz', 'Mendoza', 'Aquino', 'Villanueva',
  // German, Dutch, Scandinavian
  'Schmidt', 'Mueller', 'Schneider', 'Fischer', 'Weber', 'Wagner', 'Becker', 'Hoffman', 'Koch',
  'Richter', 'Klein', 'Wolf', 'Schroeder', 'Neumann', 'Braun', 'Vogel', 'Hartmann', 'Krueger',
  'Van Buren', 'De Vries', 'Vanderbilt', 'Roosevelt', 'Hansen', 'Larsen', 'Nielsen', 'Olson',
  'Peterson', 'Lindqvist', 'Berg', 'Halvorsen', 'Johansson', 'Nyberg', 'Sorensen', 'Dahl',
  // Italian, Greek, Portuguese
  'Russo', 'Romano', 'Ricci', 'Marino', 'Greco', 'Bruno', 'Gallo', 'Conti', 'De Luca', 'Esposito',
  'Lombardi', 'Moretti', 'Barbieri', 'Ferrara', 'Costa', 'Pappas', 'Nikolaidis', 'Georgiou',
  'Katsaros', 'Silva', 'Pereira', 'Medeiros', 'Furtado', 'Almeida',
  // Polish, Slavic, Ukrainian, Hungarian
  'Kowalski', 'Nowak', 'Wisniewski', 'Lewandowski', 'Zielinski', 'Novak', 'Horvath', 'Kovacs',
  'Petrov', 'Ivanov', 'Kozak', 'Shevchenko', 'Bondarenko', 'Dvorak', 'Svoboda', 'Jankowski',
  // Jewish
  'Cohen', 'Levy', 'Goldberg', 'Friedman', 'Katz', 'Shapiro', 'Rosen', 'Berkowitz', 'Weiss',
  'Kaplan', 'Abrams', 'Feldman', 'Rubin', 'Siegel', 'Bloom', 'Adler',
  // French, Québécois, Cajun
  'Tremblay', 'Gagnon', 'Roy', 'Côté', 'Bouchard', 'Gauthier', 'Morin', 'Lavoie', 'Fortin',
  'Boudreaux', 'Thibodeaux', 'Landry', 'Hebert', 'LeBlanc', 'Dubois', 'Arceneaux', 'Fontenot',
  // Arabic, Persian, Armenian, Turkish
  'Haddad', 'Khoury', 'Nassar', 'Saleh', 'Mansour', 'Hakim', 'Farah', 'Aziz', 'Rahimi', 'Tehrani',
  'Sarkisian', 'Petrosyan', 'Hovanesian', 'Demir', 'Yilmaz',
  // African, Caribbean
  'Okafor', 'Adeyemi', 'Mensah', 'Diallo', 'Abebe', 'Mwangi', 'Osei', 'Okonkwo', 'Baptiste',
  'Pierre', 'Charles', 'Joseph', 'Augustin',
  // Indigenous-origin family names in common North American use
  'Begay', 'Yazzie', 'Tsosie', 'Benally', 'Harjo', 'Lente',
];

export const TREES = [
  'Maple', 'Oak', 'Elm', 'Birch', 'Cedar', 'Pine', 'Spruce', 'Willow', 'Aspen', 'Ash', 'Hickory',
  'Walnut', 'Chestnut', 'Sycamore', 'Magnolia', 'Dogwood', 'Laurel', 'Holly', 'Juniper', 'Cypress',
  'Poplar', 'Linden', 'Hemlock', 'Alder', 'Beech', 'Larch', 'Tamarack', 'Redwood', 'Sequoia',
  'Cherry', 'Apple', 'Peach', 'Pecan', 'Mulberry', 'Hawthorn', 'Locust', 'Catalpa', 'Buckeye',
  'Sassafras', 'Persimmon', 'Basswood', 'Ironwood', 'Cottonwood', 'Mesquite', 'Palmetto', 'Olive',
  'Fir', 'Boxwood', 'Yew', 'Rowan', 'Sumac', 'Tupelo', 'Redbud', 'Buttonwood',
];

export const BIRDS = [
  'Heron', 'Robin', 'Sparrow', 'Finch', 'Cardinal', 'Bluebird', 'Oriole', 'Wren', 'Lark', 'Swallow',
  'Hawk', 'Falcon', 'Eagle', 'Osprey', 'Kestrel', 'Owl', 'Raven', 'Crow', 'Jay', 'Magpie', 'Dove',
  'Pheasant', 'Quail', 'Grouse', 'Turkey', 'Crane', 'Egret', 'Kingfisher', 'Woodpecker', 'Thrush',
  'Warbler', 'Tanager', 'Grosbeak', 'Bunting', 'Meadowlark', 'Plover', 'Sandpiper', 'Loon', 'Teal',
  'Mallard', 'Pelican', 'Gull', 'Tern', 'Swift', 'Martin', 'Phoebe', 'Junco', 'Killdeer', 'Bobolink',
];

export const FLOWERS = [
  'Rose', 'Lily', 'Iris', 'Violet', 'Daisy', 'Aster', 'Lilac', 'Tulip', 'Poppy', 'Clover', 'Fern',
  'Ivy', 'Jasmine', 'Primrose', 'Bluebell', 'Goldenrod', 'Sunflower', 'Marigold', 'Hyacinth',
  'Columbine', 'Larkspur', 'Lupine', 'Heather', 'Thistle', 'Sage', 'Lavender', 'Mint', 'Yarrow',
  'Foxglove', 'Trillium', 'Camellia', 'Azalea', 'Peony', 'Dahlia', 'Zinnia', 'Orchid', 'Bramble',
];

export const MINERALS = [
  'Granite', 'Slate', 'Flint', 'Quartz', 'Marble', 'Copper', 'Silver', 'Gold', 'Iron', 'Garnet',
  'Agate', 'Jasper', 'Coral', 'Amber', 'Onyx', 'Basalt', 'Shale', 'Mica', 'Cobalt', 'Opal', 'Pearl',
  'Crystal', 'Ruby', 'Emerald', 'Sandstone', 'Limestone', 'Chalk', 'Clay', 'Salt',
];

/** Landscape words usable as a stem (Brook Street, Meadow Park). */
export const LANDSCAPE = [
  'Brook', 'Meadow', 'Ridge', 'Glen', 'Dale', 'Vale', 'Hollow', 'Grove', 'Spring', 'Falls', 'Bluff',
  'Cliff', 'Stone', 'Rock', 'Bridge', 'Ford', 'Mill', 'Harbor', 'Bay', 'Cove', 'Shore', 'Beach',
  'Prairie', 'Summit', 'Crest', 'Knoll', 'Field', 'Orchard', 'Park', 'Lake', 'Pond', 'Marsh', 'Fen',
  'Moor', 'Heath', 'Wood', 'Forest', 'Canyon', 'Gulch', 'Mesa', 'Butte', 'Point', 'Island', 'Reach',
  'Bend', 'Landing', 'Ferry', 'Wharf', 'Quarry', 'Furnace', 'Forge', 'Kiln', 'Depot', 'Station',
  'Market', 'Church', 'Chapel', 'School', 'College', 'Union', 'Liberty', 'Commerce', 'Franklin',
  'Pioneer', 'Frontier', 'Mission', 'Garrison', 'Fort', 'Haven', 'Charter', 'Federal', 'Central',
];

/** Describing words, by what they suit. */
export const DESCRIBING = {
  high: ['High', 'Upper', 'Summit', 'Windy', 'Lookout', 'Sky', 'Eagle', 'Crown', 'Bald'],
  low: ['Low', 'Lower', 'Hollow', 'Bottom', 'Still', 'Deep', 'Misty'],
  sunny: ['Sunny', 'Bright', 'Golden', 'Warm', 'Sunset', 'Sunrise', 'Dawn', 'Morning'],
  shady: ['Shady', 'Cool', 'Dark', 'Shadow', 'Evening', 'Twilight', 'North'],
  water: ['Marsh', 'Bay', 'Reed', 'Rush', 'Cattail', 'Fog', 'Tide', 'Salt', 'Willow', 'Mill', 'Ferry'],
  flat: ['Long', 'Broad', 'Wide', 'Level', 'Green', 'Grassy', 'Open', 'Fair', 'Plain'],
  old: ['Old', 'Olde', 'Founders', 'Pioneer', 'Heritage', 'Colonial', 'Charter'],
  color: ['Red', 'White', 'Black', 'Blue', 'Green', 'Gray', 'Silver', 'Golden', 'Rusty', 'Amber'],
};

/** What churches and hospitals are called after. */
export const FAITH = {
  saints: ['St. Agnes', 'St. Brigid', 'St. Anthony', 'St. Francis', 'St. Joseph', 'St. Mary', 'St. Patrick', 'St. Cecilia', 'St. Nicholas', 'St. Stanislaus', 'St. Casimir', 'St. Lucy', 'St. Mark',
    'St. Luke', 'St. John', 'St. Peter', 'St. Paul', 'St. Clare', 'St. Rose', 'St. Martin', 'St. Demetrios', 'St. Gregory', 'St. Elizabeth', 'St. Vincent', 'St. Andrew', 'St. Kateri', 'St. Rita', 'St. Jude',
    'St. Barbara', 'St. Michael', 'St. Sava', 'St. Volodymyr', 'St. Mina', 'Our Lady of Guadalupe', 'Our Lady of Lourdes', 'Our Lady of Fatima', 'Our Lady of La Vang', 'Holy Cross', 'Holy Family', 'Sacred Heart'],
  virtues: ['Grace', 'Zion', 'Bethel', 'Mount Olive', 'Calvary', 'Emmanuel', 'Trinity', 'Hope', 'New Hope', 'Ebenezer', 'Shiloh', 'Antioch', 'Good Shepherd', 'Redeemer', 'Friendship', 'Macedonia', 'Covenant', 'Faith',
    'New Life', 'Mount Zion', 'Salem', 'Bethany', 'Peace', 'Resurrection', 'Pilgrim', 'Concord', 'Galilee', 'Jordan', 'Greater Mount Carmel', 'Living Waters'],
};

export const ORDINALS = ['1st', '2nd', '3rd', '4th', '5th', '6th', '7th', '8th', '9th', '10th', '11th', '12th',
  '13th', '14th', '15th', '16th', '17th', '18th', '19th', '20th', '21st', '22nd', '23rd', '24th', '25th',
  '26th', '27th', '28th', '29th', '30th'];
export const LETTERS = 'ABCDEFGHIJKLMNOPRSTVW'.split('');

export const WORDS = {
  surname: SURNAMES, tree: TREES, bird: BIRDS, flower: FLOWERS, mineral: MINERALS, landscape: LANDSCAPE,
};
export type Pool = keyof typeof WORDS;
