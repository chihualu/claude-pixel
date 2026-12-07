const width = 1000;
const height = 440;

const hallSite = {
  color: '#937548', badge: [567, 123], anchor: [567, 169],
  slots: [[474, 312], [533, 318], [593, 316]],
};
const peakSites = [
  {
    color: '#4e7167', badge: [292, 203], anchor: [367, 244],
    slots: [[309, 322], [360, 324], [409, 325]],
  },
  {
    color: '#966250', badge: [799, 207], anchor: [735, 259],
    slots: [[650, 324], [706, 332], [765, 332]],
  },
  isletSite([156, 124], [177, 239], '#687d91'),
  isletSite([902, 119], [903, 226], '#8c7663'),
  isletSite([335, 79], [365, 152], '#6c8572'),
  isletSite([665, 59], [674, 139], '#987160'),
  isletSite([124, 297], [134, 385], '#82734f'),
];
const closeSlots = [[376, 347], [502, 345], [628, 347]];

function isletSite(badge, islet, color) {
  const [x, y] = islet;
  return {
    badge, islet, color, anchor: [x + 8, y - 43],
    slots: [[x - 45, y - 1], [x, y - 2], [x + 44, y - 1]],
  };
}

function mapSites(locations) {
  let peakIndex = 0;
  return locations.flatMap(({ id }) => {
    if (!id) return [];
    const site = id === 'hall' ? hallSite : peakSites[peakIndex++];
    return site ? [{ id, ...site }] : [];
  });
}

export function officeSites(locations = []) {
  return mapSites(locations).map(({ id, badge: [x, y] }) => ({ id, x: x / width, y: y / height }));
}

const halos = {
  active: '#499a79',
  recent: '#c99c50',
  idle: '#9b9583',
};

const robes = [
  { silk: '#558b75', shadow: '#2d5249', sleeves: '#6aa692', lining: '#eee0b5', belt: '#bc955c', skin: '#d6a88a', hair: '#243937' },
  { silk: '#c1d1bc', shadow: '#63786c', sleeves: '#e0e5c9', lining: '#f4eaca', belt: '#9a7254', skin: '#bc8a68', hair: '#343539' },
  { silk: '#a76462', shadow: '#633b48', sleeves: '#c88472', lining: '#efd8aa', belt: '#cfa36a', skin: '#e6b49b', hair: '#3d3039' },
  { silk: '#748ba0', shadow: '#425871', sleeves: '#9bb4bc', lining: '#d9ddc4', belt: '#c1a574', skin: '#c89378', hair: '#323841' },
  { silk: '#aa8c5a', shadow: '#68593e', sleeves: '#c2a76e', lining: '#e7d4a4', belt: '#75594b', skin: '#d5a583', hair: '#403931' },
  { silk: '#94758b', shadow: '#594758', sleeves: '#b297a5', lining: '#ecddbc', belt: '#bd9866', skin: '#ab795f', hair: '#332f3a' },
];

function gradient(context, coordinates, stops, radial = false) {
  const result = radial
    ? context.createRadialGradient(...coordinates)
    : context.createLinearGradient(...coordinates);
  for (const [offset, color] of stops) result.addColorStop(offset, color);
  return result;
}

function trace(context, points) {
  context.beginPath();
  context.moveTo(...points[0]);
  for (const point of points.slice(1)) context.lineTo(...point);
}

function fill(context, points, color) {
  trace(context, points);
  context.closePath();
  context.fillStyle = color;
  context.fill();
}

function stroke(context, points, color, weight = 1) {
  trace(context, points);
  context.strokeStyle = color;
  context.lineWidth = weight;
  context.stroke();
}

function circle(context, x, y, radius, color) {
  context.beginPath();
  context.arc(x, y, radius, 0, Math.PI * 2);
  context.fillStyle = color;
  context.fill();
}

function overlay(context, color) {
  context.fillStyle = color;
  context.fillRect(0, 0, width, height);
}

function randomSource(seed) {
  let value = seed;
  return () => {
    value = (value * 48271) % 2147483647;
    return value / 2147483647;
  };
}

function peak(context, ridge, palette, seed) {
  const points = [[ridge[0][0], height], ...ridge, [ridge.at(-1)[0], height]];
  const minY = Math.min(...ridge.map((point) => point[1]));
  fill(context, points, gradient(context, [0, minY, 0, height], palette));
  context.save();
  context.clip();
  const random = randomSource(seed);
  const ridgeWidth = ridge.at(-1)[0] - ridge[0][0];
  for (let i = 0; i < 120; i += 1) {
    const x = ridge[0][0] + random() * ridgeWidth;
    const y = minY + random() * (height - minY);
    const length = 6 + random() * 34;
    const slope = 0.1 + random() * 0.7;
    stroke(context, [[x, y], [x - length * slope, y + length]], 'rgba(22,55,47,0.067)', 0.5 + random());
  }
  context.restore();
  stroke(context, ridge, 'rgba(40,66,55,0.12)', 0.7);
}

function paperSky(context) {
  overlay(context, gradient(context, [240, 0, 666, height], [
    [0, '#f3eedb'], [0.36, '#ebead7'], [0.68, '#ccdbca'], [1, '#a6c2b5'],
  ]));
  overlay(context, gradient(context, [771, 93, 12, 771, 93, 178], [
    [0, 'rgba(255,233,180,0.74)'], [0.44, 'rgba(250,228,185,0.25)'], [1, 'rgba(240,221,188,0)'],
  ], true));
  circle(context, 779, 101, 34, '#c88669');
  circle(context, 779, 101, 31.5, '#cd9176');
  const random = randomSource(35165);
  for (let i = 0; i < 440; i += 1) {
    const angle = random() * Math.PI * 2;
    const radius = Math.sqrt(random()) * 33;
    const x = 779 + radius * Math.cos(angle);
    const y = 101 + radius * Math.sin(angle);
    circle(context, x, y, 0.18 + random() * 0.65, 'rgba(239,211,172,0.27)');
  }
  inkCloud(context, 740, 108, 169, 12, 0.56);
  inkCloud(context, 760, 119, 131, 9, 0.6);
  inkCloud(context, 290, 70, 200, 12, 0.42);
  inkCloud(context, 441, 104, 125, 9, 0.5);
}

function inkCloud(context, x, y, w, h, opacity) {
  context.save();
  context.translate(x, y);
  context.scale(w, h);
  const haze = gradient(context, [0, 0, 0, 0, 0, 1], [
    [0, `rgba(245,240,219,${opacity})`], [0.42, `rgba(242,239,218,${opacity * 0.62})`],
    [1, 'rgba(237,234,214,0)'],
  ], true);
  circle(context, 0, 0, 1, haze);
  context.restore();
}

function mountains(context) {
  peak(context, [[0, 160], [33, 165], [55, 144], [76, 149], [117, 99], [135, 103], [155, 141],
    [174, 155], [214, 189], [246, 160], [268, 167], [290, 153], [318, 178], [355, 192], [389, 223],
    [427, 214], [465, 241], [514, 229], [556, 248], [598, 229], [635, 243], [677, 206],
    [704, 192], [740, 213], [793, 185], [833, 145], [856, 149], [881, 134], [901, 151],
    [931, 133], [960, 147], [1000, 110]],
  [[0, '#a8b7a7'], [0.36, '#bbc9b8'], [0.68, '#d9e1cd'], [1, '#dbe1ce']], 31);
  peak(context, [[0, 113], [15, 117], [53, 179], [72, 185], [96, 168], [121, 187], [157, 218],
    [180, 203], [215, 236], [254, 260], [295, 250], [321, 273], [388, 296], [446, 349], [520, 440]],
  [[0, '#738b80'], [0.4, '#8fa69a'], [0.72, '#bdcabb'], [1, '#d1dac8']], 2027);
  peak(context, [[552, 440], [615, 368], [674, 315], [727, 276], [769, 268], [803, 225], [841, 216], [872, 178], [885, 175],
    [908, 187], [931, 170], [958, 123], [975, 127], [1000, 153]],
  [[0, '#738d81'], [0.4, '#91aa9d'], [0.76, '#becdbd'], [1, '#c7d4c4']], 144);
  inkCloud(context, 200, 245, 273, 42, 0.98);
  inkCloud(context, 679, 246, 277, 42, 0.84);
  inkCloud(context, 572, 204, 188, 21, 0.79);
  peak(context, [[0, 186], [14, 153], [24, 150], [37, 171], [48, 206], [64, 229], [77, 239],
    [98, 211], [110, 203], [126, 216], [138, 246], [164, 257], [187, 281], [217, 282],
    [244, 306], [291, 340], [352, 375], [425, 440]],
  [[0, '#506b64'], [0.48, '#627f73'], [0.78, '#a2b6a7'], [1, '#c1d2be']], 701);
  peak(context, [[689, 440], [757, 390], [805, 321], [844, 316], [866, 285], [889, 279], [919, 238],
    [935, 243], [953, 202], [968, 183], [978, 197], [1000, 180]],
  [[0, '#547367'], [0.46, '#628879'], [0.78, '#a5bcac'], [1, '#bdcec0']], 88);
  inkCloud(context, 36, 329, 245, 46, 1);
  inkCloud(context, 930, 321, 176, 39, 0.82);
  inkCloud(context, 481, 328, 344, 72, 0.75);
}

function mountainCrags(context) {
  const rock = [
    [198, 324], [235, 311], [277, 302], [301, 283], [347, 273], [382, 278], [425, 268],
    [448, 256], [496, 253], [529, 233], [567, 226], [615, 243], [654, 253], [695, 272],
    [747, 284], [774, 301], [814, 310], [840, 324], [798, 344], [758, 350], [731, 371],
    [696, 370], [660, 386], [644, 382], [605, 417], [581, 420], [543, 405], [522, 418],
    [493, 395], [450, 399], [411, 377], [380, 382], [338, 364], [305, 369], [273, 347],
    [232, 340],
  ];
  fill(context, rock, gradient(context, [465, 237, 521, 439], [
    [0, '#6c7d65'], [0.34, '#536a5b'], [0.69, '#36594e'], [1, '#2f554c'],
  ]));
  fill(context, [[198, 324], [245, 318], [301, 283], [347, 273], [382, 278], [425, 268],
    [448, 256], [496, 253], [529, 233], [567, 226], [615, 243], [654, 253], [695, 272],
    [747, 284], [774, 301], [814, 310], [840, 324], [797, 331], [737, 326], [647, 332],
    [569, 349], [488, 330], [407, 338], [322, 331], [248, 330]],
  gradient(context, [355, 230, 549, 348], [[0, '#b0aa83'], [0.48, '#989a74'], [1, '#71836b']]));
  const facets = [
    [[245, 332], [298, 330], [332, 361], [290, 349]],
    [[302, 330], [356, 334], [388, 378], [349, 357]],
    [[376, 336], [429, 334], [461, 355], [451, 394], [426, 364]],
    [[425, 332], [487, 327], [525, 341], [494, 394], [489, 357]],
    [[490, 332], [538, 341], [569, 350], [559, 390], [542, 403]],
    [[565, 350], [613, 341], [657, 328], [637, 359], [603, 415], [591, 399]],
    [[638, 333], [691, 330], [733, 325], [713, 347], [661, 384], [661, 354]],
    [[737, 327], [793, 330], [816, 327], [795, 342], [755, 349], [729, 366]],
  ];
  for (const [index, facet] of facets.entries()) {
    fill(context, facet, index % 3 === 1 ? '#426256' : '#66806c');
    stroke(context, facet.slice(1, 4), 'rgba(204,195,152,0.27)', 0.8);
  }

  context.save();
  trace(context, rock);
  context.clip();
  const random = randomSource(867);
  for (let i = 0; i < 540; i += 1) {
    const x = 192 + random() * 653;
    const y = 243 + random() * 173;
    const shade = i % 3 === 0 ? 'rgba(209,211,167,0.19)' : 'rgba(32,63,50,0.13)';
    const edge = 1 + random() * 3;
    stroke(context, [[x, y], [x + edge, y + (y > 332 ? 2 * edge : 1)]], shade, 0.8);
  }
  context.restore();
}

function pool(context, x, y, w, d, tones) {
  context.beginPath();
  context.ellipse(x, y, w, d, 0, 0, Math.PI * 2);
  context.fillStyle = tones[0];
  context.fill();
  context.beginPath();
  context.ellipse(x, y - 1.4, w * 0.87, d * 0.71, 0, 0, Math.PI * 2);
  context.fillStyle = tones[1];
  context.fill();
}

function terrace(context, x, y, w, d) {
  const left = x - w / 2;
  const right = x + w / 2;
  const top = [[left + 12, y - d], [right - 13, y - d], [right, y], [left, y]];
  fill(context, [[left, y], [right, y], [right - 4, y + 5], [left + 2, y + 5]], '#817956');
  fill(context, top, '#c9bc91');
  stroke(context, top, '#dfcea2', 1);
  for (let i = 0; i < w / 12; i += 1) {
    const start = left + 7 + i * 12;
    stroke(context, [[start, y - 1], [start + 5, y - d + 1]], 'rgba(123,111,83,0.21)', 0.7);
  }
}

function path(context, points) {
  stroke(context, points, '#7f805f', 10);
  stroke(context, points, '#c1ad7d', 7);
  stroke(context, points, 'rgba(232,210,151,0.75)', 1.2);
}

function pine(context, x, y, scale, darkness = '#364f45') {
  context.save();
  context.translate(x, y);
  context.scale(scale, scale);
  stroke(context, [[0, 0], [-3, -9], [-1, -21], [-5, -30]], '#625343', 2.4);
  stroke(context, [[-2, -17], [-11, -22], [-19, -25]], '#625343', 1.5);
  stroke(context, [[-1, -13], [10, -17], [21, -17]], '#625343', 1.4);
  stroke(context, [[-4, -23], [7, -27], [12, -28]], '#625343', 1.2);
  const branches = [[-14, -25, 12, 4.8], [12, -18, 13, 4.6], [6, -30, 10, 4.5], [-7, -32, 9, 3.8]];
  for (const [bx, by, bw, bh] of branches) {
    pool(context, bx, by, bw, bh, [darkness, '#547665']);
  }
  context.restore();
}

function roof(context, x, y, w, h) {
  context.save();
  context.translate(x, y);
  context.beginPath();
  context.moveTo(-w / 2, 2);
  context.quadraticCurveTo(-w * 0.3, 1, -w * 0.23, -h * 0.6);
  context.quadraticCurveTo(-w * 0.11, -h * 1.02, 0, -h);
  context.quadraticCurveTo(w * 0.11, -h * 1.02, w * 0.23, -h * 0.6);
  context.quadraticCurveTo(w * 0.3, 1, w / 2, 2);
  context.quadraticCurveTo(w * 0.46, 8, 0, 8);
  context.quadraticCurveTo(-w * 0.46, 8, -w / 2, 2);
  context.closePath();
  context.fillStyle = gradient(context, [0, -h, 0, 8], [
    [0, '#6d846e'], [0.46, '#41685b'], [1, '#294d46'],
  ]);
  context.fill();
  context.save();
  context.clip();
  for (let index = -5; index <= 5; index += 1) {
    context.beginPath();
    context.moveTo(index * w * 0.036, -h);
    context.quadraticCurveTo(index * w * 0.043, 1, index * w * 0.089, 7);
    context.strokeStyle = index % 2 === 0 ? 'rgba(198,194,142,0.34)' : 'rgba(24,61,53,0.42)';
    context.lineWidth = 1;
    context.stroke();
  }
  context.restore();
  context.beginPath();
  context.moveTo(-w / 2 - 3, 1);
  context.quadraticCurveTo(-w * 0.33, 7, 0, 7.7);
  context.quadraticCurveTo(w * 0.33, 7, w / 2 + 3, 1);
  context.strokeStyle = '#d9bf84';
  context.lineWidth = 1.6;
  context.stroke();
  stroke(context, [[-w * 0.16, -h + 2], [0, -h - 2], [w * 0.16, -h + 2]], '#bc9c65', 1.5);
  circle(context, 0, -h - 3, 2, '#ad875c');
  context.restore();
}

function hall(context, x, y, w, tiers, color = '#94745b') {
  terrace(context, x, y, w + 39, 12);
  const wallWidth = w * 0.64;
  const left = x - wallWidth / 2;
  const right = x + wallWidth / 2;
  const roofBase = y - 22;
  fill(context, [[left, y - 4], [right, y - 4], [right, roofBase], [left, roofBase]], color);
  for (let i = 0; i < 5; i += 1) {
    const column = left + i * wallWidth / 4;
    stroke(context, [[column, y - 4], [column, roofBase]], '#573f36', 2);
    if (i < 4) {
      const lamp = column + wallWidth / 8;
      fill(context, [[lamp - 3, y - 14], [lamp + 3, y - 14], [lamp + 3, y - 8], [lamp - 3, y - 8]], '#e3be7c');
    }
  }
  fill(context, [[x - 6, y - 5], [x + 6, y - 5], [x + 6, roofBase + 5], [x - 6, roofBase + 5]], '#56493d');
  for (let i = 0; i < tiers; i += 1) {
    const dy = i * (w > 106 ? 19 : 12);
    const span = w * 0.78 ** i;
    const rise = w * (tiers === 1 ? 0.19 : 0.14) * 0.88 ** i;
    if (i > 0) {
      const half = span * 0.29;
      fill(context, [[x - half, roofBase + 3 - dy], [x + half, roofBase + 3 - dy],
        [x + half, roofBase + 16 - dy], [x - half, roofBase + 16 - dy]], color);
    }
    roof(context, x, roofBase - dy, span, rise);
  }
}

function gate(context, x, y, w) {
  terrace(context, x, y, w + 28, 8);
  for (const offset of [-w * 0.3, w * 0.3]) {
    stroke(context, [[x + offset, y], [x + offset, y - 27]], '#67483d', 5);
    stroke(context, [[x + offset - 1, y], [x + offset - 1, y - 27]], '#bb9770', 1);
  }
  stroke(context, [[x - w * 0.41, y - 19], [x + w * 0.41, y - 19]], '#7b5040', 3);
  roof(context, x, y - 25, w, w * 0.19);
}

function waterfall(context, x, y, depth) {
  const flow = gradient(context, [x, y, x, y + depth], [
    [0, 'rgba(220,232,202,0.88)'], [0.67, 'rgba(194,225,208,0.53)'], [1, 'rgba(216,235,217,0)'],
  ]);
  fill(context, [[x - 5, y], [x + 9, y], [x + 6, y + depth * 0.4], [x + 3, y + depth],
    [x - 6, y + depth], [x - 2, y + depth * 0.4]], flow);
  for (let i = 0; i < 6; i += 1) {
    const offset = i * 2 - 4;
    stroke(context, [[x + offset, y + i], [x + offset - 2, y + depth * 0.63]],
      'rgba(229,240,213,0.48)', 0.65);
  }
  inkCloud(context, x - 7, y + depth - 8, 32, 10, 0.87);
}

function courtyard(context) {
  path(context, [[249, 319], [318, 305], [370, 304], [411, 310], [474, 291], [526, 280],
    [559, 282], [620, 282], [685, 301], [755, 317], [779, 323]]);
  path(context, [[528, 280], [547, 260], [565, 249]]);
  terrace(context, 552, 270, 170, 19);
  terrace(context, 552, 277, 184, 6);
  terrace(context, 552, 283, 187, 4);
  terrace(context, 359, 329, 143, 12);
  terrace(context, 532, 322, 174, 12);
  terrace(context, 708, 339, 168, 15);
  hall(context, 568, 247, 144, 3);
  hall(context, 389, 280, 83, 2, '#a57660');
  hall(context, 713, 302, 82, 1, '#a17c60');
  gate(context, 292, 311, 53);
  pine(context, 345, 282, 0.94);
  pine(context, 436, 268, 0.73);
  pine(context, 641, 260, 0.93);
  pine(context, 695, 274, 0.61);
  pine(context, 790, 314, 0.89);
  pine(context, 276, 335, 0.74);
  pine(context, 439, 346, 0.57);
  pine(context, 502, 339, 0.6);
  pine(context, 662, 341, 0.7);
  pool(context, 739, 333, 33, 6.5, ['#b7b78a', '#8eada0']);
  stroke(context, [[720, 332], [733, 332], [745, 333]], '#d7dab7', 0.8);
  pool(context, 599, 335, 32, 5.2, ['#bcb687', '#a0bdb1']);
  stroke(context, [[586, 335], [605, 335], [617, 334]], '#dfddbd', 0.8);
  waterfall(context, 601, 337, 86);
  waterfall(context, 743, 337, 42);
  inkCloud(context, 345, 375, 169, 23, 0.68);
  inkCloud(context, 678, 411, 209, 25, 0.7);
}

function drawIslet(context, x, y, color) {
  context.save();
  context.translate(x, y);
  fill(context, [[-76, 0], [-41, -13], [7, -14], [47, -10], [76, 2], [57, 10],
    [24, 29], [10, 40], [-19, 36], [-35, 23], [-53, 21]],
  gradient(context, [0, -15, 0, 38], [[0, '#738378'], [1, '#3d5b4f']]));
  fill(context, [[-76, 0], [-41, -13], [7, -14], [47, -10], [76, 2], [38, 8], [-34, 7]], '#929873');
  stroke(context, [[-34, 7], [-25, 20], [-19, 36]], '#92a28a', 1);
  stroke(context, [[38, 8], [26, 16], [24, 29]], '#7c8f7e', 1);
  terrace(context, 0, 2, 122, 10);
  hall(context, 8, -11, 58, 1, color);
  pine(context, -52, -6, 0.53);
  pine(context, 54, 1, 0.42);
  inkCloud(context, 17, 41, 95, 13, 0.79);
  context.restore();
}

function locationMarker(context, { badge: [x, y], anchor: [mx, my], color }) {
  stroke(context, [[x, y + 7], [mx, my]], color, 1);
  circle(context, mx, my, 3.2, '#f2e4c0');
  circle(context, mx, my, 1.85, color);
}

function closeTerrace(context, color, isHall) {
  peak(context, [[0, 418], [94, 388], [166, 344], [227, 348], [295, 319], [337, 322],
    [400, 286], [479, 269], [524, 276], [593, 307], [670, 312], [732, 334], [800, 343],
    [878, 389], [942, 402], [1000, 425]], [[0, '#939b75'], [0.46, '#76866e'], [1, '#436255']], 1944);
  terrace(context, 501, 352, 419, 22);
  terrace(context, 501, 329, 368, 12);
  terrace(context, 501, 312, 310, 16);
  path(context, [[502, 318], [510, 301], [505, 279]]);
  hall(context, 505, 285, isHall ? 221 : 174, isHall ? 3 : 2, color);
  hall(context, 276, 350, 75, 1, '#ad8464');
  gate(context, 734, 352, 64);
  pine(context, 342, 304, 1.31);
  pine(context, 654, 320, 1.21);
  pine(context, 828, 369, 0.96);
  pine(context, 203, 361, 1.34);
  pool(context, 716, 378, 54, 10, ['#bcc19c', '#92aa96']);
  waterfall(context, 727, 385, 60);
  inkCloud(context, 182, 407, 226, 34, 0.78);
  inkCloud(context, 810, 432, 228, 30, 0.8);
}

function contestSigil(context, elapsed) {
  context.save();
  context.translate(458, 80);
  const pulse = 1 + Math.sin(elapsed * 0.002) * 0.12;
  context.scale(pulse, pulse);
  circle(context, 0, 0, 36, gradient(context, [0, 0, 7, 0, 0, 36], [
    [0, 'rgba(253,242,197,0.74)'], [1, 'rgba(244,224,163,0)'],
  ], true));
  outlineEllipse(context, 0, 0, 21, 21, 'rgba(130,105,67,0.58)', 1);
  for (const [angle, color] of [[Math.PI / 4, '#527367'], [-Math.PI / 4, '#a2634d']]) {
    context.save();
    context.rotate(angle);
    fill(context, [[-2.8, 7], [-2.4, -10], [0, -16], [2.4, -10], [2.8, 7]], '#f9f1d4');
    stroke(context, [[0, -15], [0, 13]], color, 1.3);
    stroke(context, [[-5, 7], [5, 7]], color, 1.6);
    circle(context, 0, 13, 1.7, color);
    context.restore();
  }
  context.restore();
}

function curveFill(context, color, paint) {
  context.beginPath();
  paint();
  context.closePath();
  context.fillStyle = color;
  context.fill();
}

function outlineEllipse(context, x, y, rx, ry, color, weight) {
  context.beginPath();
  context.ellipse(x, y, rx, ry, 0, 0, Math.PI * 2);
  context.strokeStyle = color;
  context.lineWidth = weight;
  context.stroke();
}

const poses = {
  meditate(phase) {
    const breath = Math.sin(phase) * 0.7;
    return { lowered: 10 + breath, seated: true, left: [-14, -12], right: [14, -12], breath };
  },
  sword(phase) {
    const strike = Math.sin(phase);
    return {
      lowered: 0.5 + Math.cos(phase * 2) * 0.8,
      left: [-16 + strike * 2, -19 - strike * 2],
      right: [16 + strike * 5, -25 + strike * 5],
      bladeAngle: -0.82 + strike * 0.74,
    };
  },
  scroll(phase) {
    const lift = Math.sin(phase) * 1.9;
    return { lowered: 1, left: [-14, -21 + lift], right: [14, -21 + lift], lift };
  },
  seal(phase) {
    const reach = (1 - Math.cos(phase)) * 2.6;
    return { lowered: Math.sin(phase) * 0.7, left: [-6 - reach, -30], right: [6 + reach, -30], reach };
  },
  rest(phase) {
    return { lowered: 1.1 + Math.sin(phase) * 0.8, left: [-10, -16], right: [10, -16] };
  },
};

function robeFold(context, outfit, index, pose, accent) {
  const width = pose.seated ? 24 : 14 + index % 3;
  const shoulder = 9 + index % 2;
  const waist = -21 + pose.lowered / 2;
  const chest = -33 + pose.lowered;
  const belt = waist - 3;
  curveFill(context, outfit.shadow, () => {
    context.moveTo(-shoulder, chest);
    context.quadraticCurveTo(-15, waist, -9, waist);
    context.quadraticCurveTo(-12, -8, -width, -2);
    context.quadraticCurveTo(-width * 0.4, 1.6, 0, 0.5);
    context.quadraticCurveTo(width * 0.7, 1.5, width, -2.2);
    context.quadraticCurveTo(10, -9, 8, waist);
    context.quadraticCurveTo(13, waist, shoulder, chest);
    context.quadraticCurveTo(0, chest - 5, -shoulder, chest);
  });
  curveFill(context, outfit.silk, () => {
    context.moveTo(-shoulder + 1, chest + 1);
    context.quadraticCurveTo(-9, waist - 6, -7, waist);
    context.quadraticCurveTo(-10, -9, -width + 3, -2.2);
    context.quadraticCurveTo(-width * 0.43, 0.3, -2, -1);
    context.quadraticCurveTo(0, -10, 6, waist);
    context.quadraticCurveTo(13, chest + 3, shoulder - 1, chest + 1);
    context.quadraticCurveTo(0, chest - 4, -shoulder + 1, chest + 1);
  });
  stroke(context, [[-6, waist + 2], [-8, -9], [-width * 0.75, -2.5]], outfit.sleeves, 0.85);
  stroke(context, [[4, waist + 1], [6, -9], [width * 0.61, -1.7]], outfit.silk, 0.95);
  stroke(context, [[-6, chest - 1], [1, waist - 4], [7, chest - 0.5]], outfit.lining, 2);
  stroke(context, [[3, chest], [0, waist - 4], [-2, belt]], '#bda478', 0.72);
  stroke(context, [[-8, belt], [-1, belt + 2], [8, belt]], outfit.belt, 2.6);
  circle(context, 0.4, belt + 1.2, 1.45, outfit.lining);
  stroke(context, [[1.4, belt + 1.3], [4, belt + 5], [3.2, belt + 10]], accent, 2.3);
}

function sleeve(context, outfit, shoulderX, shoulderY, wrist, side) {
  const [x, y] = wrist;
  curveFill(context, outfit.sleeves, () => {
    context.moveTo(shoulderX, shoulderY);
    context.quadraticCurveTo(shoulderX + side * 9, shoulderY + 4, x + side * 1.3, y - 0.7);
    context.lineTo(x + side * 1.1, y + 4.1);
    context.quadraticCurveTo(x - side * 6.4, y + 9.5, shoulderX - side * 3, shoulderY + 3.8);
  });
  stroke(context, [[x + side * 0.8, y - 0.9], [x + side * 0.9, y + 3.6]], outfit.lining, 1.05);
  circle(context, x + side * 1.1, y + 0.7, 2, outfit.skin);
}

function head(context, outfit, index, lowered) {
  const y = -39.6 + lowered;
  const size = 5.2 + (index % 3) * 0.45;
  const knot = index % 2 === 0 ? -1.25 : 2.3;

  curveFill(context, outfit.hair, () => {
    context.moveTo(-size, y + 1);
    context.bezierCurveTo(-size - 4, y + 3, -size - 0.4, y + 10, -size - 3, y + 15 + index % 3);
    context.quadraticCurveTo(-size + 1, y + 12, -0.8, y + 3);
    context.quadraticCurveTo(size + 4, y + 9, size + 2.6, y + 14);
    context.quadraticCurveTo(size + 5, y + 3, size + 1, y - 1);
  });

  circle(context, knot, y - 7.5, 3.1 + (index % 2) * 0.8, outfit.hair);
  stroke(context, [[knot - 2.8, y - 7.6], [knot + 3.7, y - 8.6]], outfit.belt, 1.2);
  circle(context, 0, y, size + 0.9, outfit.hair);
  curveFill(context, outfit.skin, () => {
    context.moveTo(-size + 0.8, y - 1.4);
    context.quadraticCurveTo(0, y - 0.4, size - 0.7, y - 2);
    context.quadraticCurveTo(size + 0.3, y + 5.8, 0, y + 6.1);
    context.quadraticCurveTo(-size - 0.3, y + 4.5, -size + 0.8, y - 1.4);
  });
  stroke(context, [[-size + 0.2, y + 0.8], [-2, y - 2.1], [0, y - 4]], outfit.hair, 1.2);
  stroke(context, [[size - 0.15, y + 0.5], [2, y - 2.65], [1.6, y - 4.3]], outfit.hair, 1.28);
  stroke(context, [[-3.1, y + 1.4], [-1.7, y + 1.7]], '#604d4a', 0.8);
  stroke(context, [[1.7, y + 1.6], [3.1, y + 1.25]], '#604d4a', 0.8);
  stroke(context, [[-0.72, y + 4], [0.65, y + 4.1]], '#9d5d51', 0.65);
}

const effects = {
  meditate: {
    behind(context, phase, pose) {
      const breathe = pose.breath;
      outlineEllipse(context, 0, -0.4, 25 + breathe * 2, 5.5 + breathe * 0.7, 'rgba(226,241,207,0.86)', 1.35);
      outlineEllipse(context, 0, -0.7, 33 + breathe * 2, 7.6 + breathe * 0.55, 'rgba(108,190,151,0.73)', 1.75);
      for (let i = 0; i < 5; i += 1) {
        const orbital = phase + i * Math.PI * 2 / 5;
        const x = Math.cos(orbital) * 25;
        const y = -16 + Math.sin(orbital) * 14;
        circle(context, x, y, 2.2, 'rgba(151,222,174,0.77)');
        circle(context, x, y, 1, '#edf3ce');
      }
    },
  },
  sword: {
    behind(context, phase) {
      const opacity = 0.28 + (Math.cos(phase) + 1) * 0.17;
      context.beginPath();
      context.ellipse(14, -26, 35, 21, 0.22, -1.3 + Math.sin(phase) * 0.4, 0.62 + Math.sin(phase) * 0.4);
      context.strokeStyle = `rgba(224,243,234,${opacity})`;
      context.lineWidth = 3.8;
      context.stroke();
    },
    front(context, phase, pose) {
      context.save();
      context.translate(pose.right[0] + 0.4, pose.right[1] + 0.2);
      context.rotate(pose.bladeAngle);
      stroke(context, [[-6, 0], [3.5, 0]], '#6e5144', 3.2);
      stroke(context, [[1, -3.7], [1, 4.1]], '#d1a668', 2.1);
      fill(context, [[3, -1.85], [28, -1.2], [33, 0], [25, 1.8], [3, 2]], '#edf5ea');
      stroke(context, [[4, 0], [27.8, 0.2]], '#82adad', 0.7);
      circle(context, 30, 0, 1.65 + Math.cos(phase) * 0.4, '#eef3d8');
      context.restore();
    },
  },
  scroll: {
    front(context, phase, pose) {
      const y = -22 + pose.lift;
      curveFill(context, '#ead6a3', () => {
        context.moveTo(-14, y - 6);
        context.quadraticCurveTo(0, y - 8, 14, y - 5);
        context.lineTo(13, y + 7);
        context.quadraticCurveTo(0, y + 4, -13, y + 7);
      });
      stroke(context, [[-14, y - 6], [-13, y + 7]], '#785e4d', 2.25);
      stroke(context, [[14, y - 5], [13, y + 7]], '#785e4d', 2.25);
      stroke(context, [[-10, y - 2], [-2, y - 3], [8, y - 1.5]], 'rgba(135,103,63,0.7)', 0.8);
      stroke(context, [[-9, y + 1], [-2, y], [7, y + 1.4]], 'rgba(135,103,63,0.63)', 0.8);
      circle(context, 15.5, y - 8.5 + Math.sin(phase) * 1.9, 1.5, '#fbebba');
    },
  },
  seal: {
    front(context, phase, pose) {
      const y = -26.8;
      const size = 6 + pose.reach * 0.7;
      const corners = [[0, y - size], [size, y], [0, y + size], [-size, y], [0, y - size]];
      circle(context, 0, y, size + 2.4, 'rgba(245,229,159,0.35)');
      stroke(context, corners, '#f4e1a8', 1.5);
      stroke(context, [[-size * 0.56, y], [size * 0.56, y]], '#e9c77d', 0.7);
      stroke(context, [[0, y - size * 0.52], [0, y + size * 0.52]], '#e9c77d', 0.7);
      circle(context, 0, y, 1.75 + Math.sin(phase) * 0.45, '#fff2c3');
    },
  },
};

function cultivator(context, x, y, member, index, elapsed, size) {
  const fallbackAction = member.status === 'active' ? 'scroll' : member.status === 'recent' ? 'meditate' : 'rest';
  const action = Object.hasOwn(poses, member.action) ? member.action : fallbackAction;
  const phase = elapsed * (action === 'sword' ? 0.0033 : 0.0019) + index * 1.06;
  const pose = poses[action](phase);
  const outfit = robes[index % robes.length];
  const accent = member.color || outfit.belt;
  const effect = effects[action];

  context.save();
  context.translate(x, y);
  context.scale(size, size);
  context.lineCap = 'round';
  context.lineJoin = 'round';
  pool(context, 1, 0.7, pose.seated ? 23 : 17, 3.85, ['rgba(49,66,50,0.31)', 'rgba(39,54,44,0.21)']);
  effect?.behind?.(context, phase, pose);
  robeFold(context, outfit, index, pose, accent);
  sleeve(context, outfit, -7, -31 + pose.lowered, pose.left, -1);
  sleeve(context, outfit, 7, -31 + pose.lowered, pose.right, 1);
  head(context, outfit, index, pose.lowered);
  effect?.front?.(context, phase, pose);

  const statusY = -58 + pose.lowered;
  circle(context, 0, statusY, 4.9, '#f5eace');
  circle(context, 0, statusY, 3.6, halos[member.status] ?? halos.idle);
  circle(context, -0.7, statusY - 0.7, 1.03, '#f9f0d8');
  context.restore();
}

function flyingBirds(context) {
  for (const [x, y, size] of [[116, 76, 6], [131, 81, 4], [143, 75, 4], [826, 114, 5], [838, 108, 4], [850, 115, 3]]) {
    context.beginPath();
    context.moveTo(x - size, y - 2);
    context.quadraticCurveTo(x - 2, y - 3, x, y + 1);
    context.quadraticCurveTo(x + 2, y - 3, x + size, y - 2);
    context.strokeStyle = 'rgba(65,83,66,0.48)';
    context.lineWidth = 0.9;
    context.stroke();
  }
}

function paperGrain(context) {
  const random = randomSource(1773);
  for (let i = 0; i < 5900; i += 1) {
    const x = random() * width;
    const y = random() * height;
    const color = i % 2 === 0 ? 'rgba(64,74,57,0.11)' : 'rgba(253,249,222,0.17)';
    circle(context, x, y, 0.15 + random() * 0.63, color);
  }
}

function renderLandscape(context, sites, focusSite) {
  context.lineCap = 'round';
  context.lineJoin = 'round';
  paperSky(context);
  mountains(context);
  flyingBirds(context);
  if (focusSite) {
    closeTerrace(context, focusSite.color, focusSite.id === 'hall');
  } else {
    mountainCrags(context);
    courtyard(context);
    for (const site of sites) {
      if (site.islet) drawIslet(context, ...site.islet, site.color);
    }
  }
  paperGrain(context);
  if (!focusSite) {
    for (const site of sites) locationMarker(context, site);
  }
}

const scenes = new WeakMap();

function sceneFor(canvas) {
  const existing = scenes.get(canvas);
  if (existing) return existing;

  const backdrop = canvas.ownerDocument.createElement('canvas');
  backdrop.width = width;
  backdrop.height = height;
  const background = backdrop.getContext('2d');
  const context = canvas.getContext('2d');
  if (!background || !context) return;

  const view = canvas.ownerDocument.defaultView;
  const state = {
    canvas,
    view,
    context,
    backdrop,
    background,
    backdropKey: null,
    members: [],
    contest: false,
    characterSize: 1,
    motion: !view?.matchMedia?.('(prefers-reduced-motion: reduce)').matches,
    frame: null,
    elapsed: 0,
    timestamp: null,
    lastPaint: 0,
  };
  scenes.set(canvas, state);
  return state;
}

function paintScene(scene) {
  const { canvas, context, backdrop, members, contest, elapsed, characterSize } = scene;
  context.save();
  context.setTransform(canvas.width / width, 0, 0, canvas.height / height, 0, 0);
  context.clearRect(0, 0, width, height);
  context.imageSmoothingEnabled = true;
  context.drawImage(backdrop, 0, 0);
  if (contest) contestSigil(context, elapsed);
  members.forEach(({ member, position: [x, y] }, index) => {
    cultivator(context, x, y, member, index, elapsed, characterSize);
  });
  context.restore();
}

function scheduleMotion(scene) {
  if (!scene.motion || !(scene.members.length || scene.contest)
      || scene.frame !== null || !scene.view?.requestAnimationFrame) return;
  scene.frame = scene.view.requestAnimationFrame(time => {
    scene.frame = null;
    if (!scene.canvas.isConnected) {
      scene.timestamp = null;
      return;
    }
    if (scene.canvas.ownerDocument.hidden) {
      scene.timestamp = null;
      scheduleMotion(scene);
      return;
    }
    if (scene.timestamp !== null) scene.elapsed += Math.min(time - scene.timestamp, 64);
    scene.timestamp = time;
    if (time - scene.lastPaint >= 32) {
      scene.lastPaint = time;
      paintScene(scene);
    }
    scheduleMotion(scene);
  });
}

function stopMotion(scene) {
  if (scene.frame !== null) scene.view.cancelAnimationFrame(scene.frame);
  scene.frame = null;
  scene.timestamp = null;
  scene.lastPaint = 0;
}

export function renderOffice(canvas, members = [], { contest = false, locations = [], focus } = {}) {
  const scene = sceneFor(canvas);
  if (!scene) return;
  const sites = mapSites(locations);
  const focusIndex = focus ? locations.findIndex(({ id }) => id === focus) : -1;
  const focusSite = focusIndex >= 0
    ? sites.find(({ id }) => id === focus) ?? { id: focus, color: peakSites[focusIndex % peakSites.length].color }
    : null;
  const backdropKey = focusSite
    ? `focus:${focus}:${focusSite.color}`
    : sites.map(({ badge }) => badge.join(',')).join('|');
  if (scene.backdropKey !== backdropKey) {
    renderLandscape(scene.background, sites, focusSite);
    scene.backdropKey = backdropKey;
  }
  const visibleSites = focusSite ? [{ id: focus, slots: closeSlots }] : sites;
  const placements = new Map(visibleSites.map(({ id, slots }) => [id, { slots, count: 0 }]));
  scene.members = [];
  for (const member of members) {
    const site = placements.get(member.zone);
    const position = site?.slots[site.count];
    if (!position) continue;
    site.count++;
    scene.members.push({ member, position });
  }
  scene.contest = Boolean(contest);
  scene.characterSize = focusSite ? 1.55 : 1;
  paintScene(scene);
  if (scene.members.length || scene.contest) scheduleMotion(scene);
  else stopMotion(scene);
}

export function setOfficeMotion(canvas, enabled) {
  const scene = sceneFor(canvas);
  if (!scene) return;
  scene.motion = Boolean(enabled);
  if (scene.motion) scheduleMotion(scene);
  else stopMotion(scene);
}
