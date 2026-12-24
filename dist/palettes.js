// A palette for the page in hand. Each open page gets sixteen colours chosen for its subject, offered
// as "This page" beside the six general palettes, so a diya gets marigold and vermilion and a rocket
// gets night blues. These are suggestions for where to start; nothing stops any colour on any page.
const NEUTRALS = ['#ffffff', '#20252b'];
const THEMES = [
  ['Holi colours', /\bholi\b|gulal|pichkari/, ['#ff3d7f', '#ff7a00', '#ffd400', '#7ed321', '#00b894', '#00a8e8', '#3b5bdb', '#9b51e0', '#e84393', '#ff9fb2', '#ffe9a8', '#b8f2c9', '#a5d8ff', '#6f4e37']],
  ['New Year night', /midnight|countdown/, ['#0b1d3a', '#1b3a6b', '#3b5bdb', '#4dabf7', '#f4c430', '#ffd43b', '#fff3bf', '#e64980', '#ff6b6b', '#ff922b', '#9b51e0', '#b39ddb', '#22b8cf', '#adb5bd']],
  ['Christmas', /christmas|poinsettia|wreath/, ['#c0392b', '#e74c3c', '#1e7d4f', '#2ecc71', '#0b5d3b', '#f4c430', '#d4a017', '#8b5a2b', '#f7e7ce', '#ffffff', '#a5d8ff', '#34495e', '#f8b4b4', '#7a1f2b']],
  ['Eid night', /\beid\b|ramadan|ramzan|crescent|mosque/, ['#0b6e4f', '#1fa77a', '#7bd3b0', '#d4a017', '#f4c430', '#ffe9a8', '#1b2a49', '#3b5bdb', '#6c5ce7', '#b39ddb', '#8b5a2b', '#c68642', '#f7e7ce', '#e05263']],
  ['Festival lights', /diwali|deepavali|diya|lamp|rangoli|kolam|navratri|dussehra|pongal|sankranti|lohri|puja|festival|toran|garland|onam|ganesh|rakhi|janmashtami|rath|bihu|gurpurab/, ['#f5a300', '#f26b1d', '#d7261e', '#c2185b', '#ffd54f', '#d4a017', '#7a1f2b', '#0f7c8a', '#2e8b57', '#6a2c91', '#f48fb1', '#fff1d0', '#7b4a2a', '#1b2a49']],
  ['Night sky', /space|astronaut|rocket|planet|star|moon|saturn|ufo|saucer/, ['#0b1d3a', '#1b3a6b', '#3b5bdb', '#4dabf7', '#a5d8ff', '#6c5ce7', '#b39ddb', '#ff6b6b', '#ff922b', '#ffd43b', '#fff3bf', '#adb5bd', '#e9ecef', '#2f9e44']],
  ['Garden', /flower|dahlia|lotus|rose|daisy|petal|leaf|leaves|garden|plant/, ['#e05263', '#f48fb1', '#ffd1dc', '#ff922b', '#ffd43b', '#fff3bf', '#9b51e0', '#d0bfff', '#2f9e44', '#8ce99a', '#5c940d', '#1e7d4f', '#8b5a2b', '#74c0fc']],
  ['Wings', /butterfl|bee\b|moth|dragonfl/, ['#ff922b', '#f76707', '#ffd43b', '#1b2a49', '#3b5bdb', '#4dabf7', '#9b51e0', '#e64980', '#f783ac', '#2f9e44', '#8ce99a', '#fff3bf', '#8b5a2b', '#22b8cf']],
  ['Woodland', /owl|bird|feather|branch|forest|tree/, ['#6f4e37', '#8b5a2b', '#c68642', '#e6c9a8', '#f7e7ce', '#d4a017', '#f59f00', '#5c940d', '#2f9e44', '#1e7d4f', '#1b3a6b', '#74c0fc', '#c2255c', '#868e96']],
  ['Embers', /dragon|steampunk|gears|cogs|fire|flame/, ['#c92a2a', '#f03e3e', '#f76707', '#ff922b', '#ffd43b', '#b08d57', '#d4a017', '#8b5a2b', '#5c3d2e', '#2f9e44', '#0b7285', '#3b5bdb', '#6a2c91', '#868e96']],
  ['Enamel and chrome', /\bcar\b|cars|roadster|coupe|saloon|limousine|tourer|autorickshaw|vehicle|cart|boat/, ['#c92a2a', '#e03131', '#1b3a6b', '#1971c2', '#0b5d3b', '#2f9e44', '#f4c430', '#f7e7ce', '#5c3d2e', '#8b5a2b', '#adb5bd', '#dee2e6', '#495057', '#74c0fc']],
  ['Soft fur', /\bcat\b|cats|kitten|tiger|elephant|animal|cow|horse|peacock/, ['#f59f00', '#e8a87c', '#c68642', '#8b5a2b', '#5c3d2e', '#f7e7ce', '#adb5bd', '#868e96', '#f783ac', '#ffd1dc', '#74c0fc', '#8ce99a', '#2f9e44', '#9b51e0']],
  ['Jewels', /pattern|mandala|geometric|hexagon|spiral|triangle|star|circle|tile/, ['#c2185b', '#e64980', '#9b51e0', '#6a2c91', '#3b5bdb', '#1971c2', '#0f7c8a', '#22b8cf', '#2f9e44', '#8ce99a', '#f4c430', '#f76707', '#d7261e', '#f7e7ce']],
  ['Earth and textile', /india|temple|monument|village|sari|pot|clay|thali|folk|warli|gond|madhubani|taj|fort|gate/, ['#b5651d', '#d98e04', '#f4c430', '#e2725b', '#c0392b', '#7a1f2b', '#c2185b', '#0f7c8a', '#1e7d4f', '#5c940d', '#1b3a6b', '#f7e7ce', '#e6c9a8', '#6f4e37']]
];
const DEFAULT = ['Everyday', ['#ed3b42', '#f66b27', '#ffb51b', '#ffe44b', '#78c83e', '#16a765', '#11b8ad', '#16a4e0', '#2766d7', '#6549c8', '#ad4fc2', '#e84c99', '#f4a7b9', '#8b5c42']];

// A collection with one subject takes its theme directly: a cat among flowers is still a cat page.
// India, Festivals of India and the holiday pages hold many subjects, so those are read by their words.
const BY_BOOK = { flowers: 'Garden', owls: 'Woodland', geometric: 'Jewels', butterflies: 'Wings', space: 'Night sky', cars: 'Enamel and chrome', dragons: 'Embers', cats: 'Soft fur' };
const FALLBACK = { india: 'Earth and textile', festivals: 'Festival lights', holidays: 'Christmas' };

export function pagePalette(page) {
  const words = (page?.search || `${page?.title || ''}`).toLowerCase();
  const fixed = BY_BOOK[page?.book];
  const theme = (fixed && THEMES.find(t => t[0] === fixed)) || THEMES.find(([, test]) => test.test(words)) || THEMES.find(t => t[0] === FALLBACK[page?.book]);
  const [name, colours] = theme ? [theme[0], theme[2]] : DEFAULT;
  return { name, colours: [...new Set([...colours, ...NEUTRALS])] };
}
export const themeNames = THEMES.map(t => t[0]);
