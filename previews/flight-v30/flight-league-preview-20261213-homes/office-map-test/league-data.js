(() => {
  "use strict";

  const rankTiers = [
    { name: "WAYFARER", points: 0 },
    { name: "BRANCH SCOUT", points: 300 },
    { name: "CANOPY RANGER", points: 800 },
    { name: "CROWN VOYAGER", points: 1800 },
    { name: "STAR CARTOGRAPHER", points: 3500 }
  ];
  const estateNames = [
    "Northwind Loft", "Juniper Court", "Copper Canopy", "Lantern Vale", "Fernbridge Office", "Bluebird Terrace",
    "Clover Observatory", "Mosslight House", "Saffron Walk", "Cloudberry Hall", "Maple Switchback", "Starlit Yard",
    "Willowglass Estate", "Amber Perch", "Pinecone Pavilion", "Quiet Branch", "Rosehip Outlook", "Driftwood Office",
    "Skybell Garden", "Thistle Station", "Moonlit Porch", "Brassleaf House", "Windward Court", "Pebble Nest",
    "Cedar Compass", "Dawn Canopy", "Orchard Loft", "Treetop Archive", "Rainbell House", "Sunspoke Estate",
    "Blue Fern Court", "Hollow Branch Office", "Kite String Lodge", "Silver Acorn Hall", "Cloudpath Yard", "Winding Bough"
  ];
  const agents = [
    { nickname: "Starling Atlas", points: 6400, avatar: 4, houses: 3 },
    { nickname: "Juniper Crown", points: 5300, avatar: 7, houses: 1 },
    { nickname: "Copper Comet", points: 4800, avatar: 18, houses: 2 },
    { nickname: "Moss Meridian", points: 4200, avatar: 12, houses: 4 },
    { nickname: "Hazel North", points: 3600, avatar: 23, houses: 1 },
    { nickname: "Cloudberry Kite", points: 3100, avatar: 26, houses: 2 },
    { nickname: "Ember Parcel", points: 2700, avatar: 11, houses: 1 },
    { nickname: "Indigo Finch", points: 2250, avatar: 3, houses: 3 },
    { nickname: "Poppy Orbit", points: 1900, avatar: 27, houses: 1 },
    { nickname: "Fern Lantern", points: 1650, avatar: 16, houses: 2 },
    { nickname: "Maple Compass", points: 1420, avatar: 14, houses: 4 },
    { nickname: "Silver Thistle", points: 1180, avatar: 21, houses: 1 },
    { nickname: "Quiet Quill", points: 920, avatar: 9, houses: 2 },
    { nickname: "Bluebell Pilot", points: 740, avatar: 10, houses: 3 },
    { nickname: "Winding Clover", points: 560, avatar: 21, houses: 1 },
    { nickname: "Dawn Cartographer", points: 420, avatar: 28, houses: 4 },
    { nickname: "Marigold Compass", points: 260, avatar: 5, houses: 1 },
    { nickname: "Windward Tern", points: 150, avatar: 17, houses: 2 },
    { nickname: "Cider Cloud", points: 65, avatar: 19, houses: 3 },
    { nickname: "Mossy Post", points: 25, avatar: 26, houses: 1 }
  ];
  for (let i = 0; i < agents.length; i++) {
    const agent = agents[i];
    agent.homes = Array.from({ length: agent.houses }, (_, j) => ({
      id: `sample-${i}-${j}`,
      name: estateNames[(i * 3 + j * 7) % estateNames.length],
      style: (i * 2 + j * 3) % 7,
      strength: 430 + ((i * 137 + j * 181) % 570),
      mines: (i + j) % 3,
      nets: (i * 2 + j) % 2,
      raiders: 2 + ((i * 3 + j * 2) % 7)
    }));
  }

  window.LOGOTREE_LEAGUE_DATA = Object.freeze({ rankTiers, agents, estateNames });
})();
