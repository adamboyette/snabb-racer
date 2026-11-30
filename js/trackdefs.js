// Track layouts (metres, x/z plane). Medal times are best-lap targets in milliseconds.
(function (root) {
  root.TRACK_DEFS = [
    {
      id: 'market',
      name: 'MARKET HALL LOOP',
      sub: 'Self-serve warehouse · aisles 12–27',
      theme: 'market',
      width: 15,
      laps: 3,
      scale: 1.3,
      points: [
        [0, -40], [0, 40], [10, 75], [40, 92], [80, 86], [102, 60], [96, 30],
        [74, 10], [78, -22], [102, -46], [96, -82], [60, -98], [25, -88], [5, -66],
      ],
      boostPads: [[0.02, 0], [0.62, 0]],
      medals: { bronze: 21500, silver: 19000, gold: 17800, meatball: 16900 },
    },
    {
      id: 'showroom',
      name: 'SHOWROOM SHUFFLE',
      sub: 'Living rooms, BILLY canyons & hairpins',
      theme: 'showroom',
      width: 14,
      laps: 3,
      scale: 1.3,
      points: [
        [0, -30], [0, 30], [14, 58], [44, 60], [56, 34], [50, 4], [64, -22],
        [96, -18], [112, 12], [108, 46], [124, 74], [154, 74], [166, 40],
        [156, -30], [128, -62], [82, -74], [40, -68], [10, -56],
      ],
      boostPads: [[0.05, 0], [0.7, 0]],
      medals: { bronze: 28000, silver: 25200, gold: 24100, meatball: 21800 },
    },
    {
      id: 'bistro',
      name: 'BISTRO BLITZ',
      sub: 'Hot dog stand · parking lot · soft-serve sweepers',
      theme: 'bistro',
      width: 16,
      laps: 3,
      scale: 1.3,
      points: [
        [0, -60], [0, 60], [-15, 102], [-55, 118], [-95, 98], [-106, 56],
        [-82, 24], [-92, -12], [-132, -26], [-152, -62], [-132, -102],
        [-82, -118], [-38, -102],
      ],
      boostPads: [[0.03, 0], [0.47, 0], [0.8, 0]],
      medals: { bronze: 25200, silver: 22800, gold: 21500, meatball: 20400 },
    },
  ];
})(typeof window !== 'undefined' ? window : globalThis);
