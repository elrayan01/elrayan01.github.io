/* Word Search Islands - island definitions, word pools, palettes */
(function () {
  'use strict';

  var DIRS_ALL = ['E', 'W', 'S', 'N', 'SE', 'SW', 'NE', 'NW'];

  window.WSI_DATA = {
    boardsPerIsland: 4,
    islands: [
      {
        id: 'coral-cove',
        name: 'Coral Cove',
        kind: 'reef',
        blurb: 'Warm shallows, bright fish, easy words.',
        size: 8,
        wordsPerBoard: 5,
        dirs: ['E', 'S', 'SE'],
        palette: { bg1: '#04202f', bg2: '#0b5f6e', accent: '#ffd166', tile: '#f6f1e3', tile2: '#efe8d6', letter: '#123340', ink: '#eaf6f8' },
        pool: ['CORAL', 'REEF', 'TURTLE', 'ANCHOR', 'LAGOON', 'SPONGE', 'CLOWN', 'WAVE',
               'SHELL', 'DIVER', 'PEARL', 'TIDE', 'MANTA', 'CRAB', 'KELP', 'SAND',
               'ISLE', 'BUOY', 'URCHIN', 'EEL', 'DRIFT', 'SALT', 'SHOAL', 'RAY']
      },
      {
        id: 'sunken-ruins',
        name: 'Sunken Ruins',
        kind: 'ruins',
        blurb: 'Broken columns under green water.',
        size: 9,
        wordsPerBoard: 6,
        dirs: ['E', 'S', 'SE', 'W', 'N'],
        palette: { bg1: '#12251a', bg2: '#2f4d33', accent: '#ffb703', tile: '#efe6cf', tile2: '#e6dabf', letter: '#22301d', ink: '#f1f6e9' },
        pool: ['TEMPLE', 'COLUMN', 'MOSAIC', 'RELIC', 'VAULT', 'CARVING', 'STATUE', 'TOMB',
               'GLYPH', 'ALTAR', 'RUINS', 'STONE', 'ARCH', 'FRESCO', 'SCRIPT', 'BURIAL',
               'IDOL', 'POTTERY', 'OBELISK', 'CRYPT', 'MURAL', 'DUST', 'SAND', 'STEP']
      },
      {
        id: 'spice-bazaar',
        name: 'Spice Bazaar',
        kind: 'bazaar',
        blurb: 'Lanterns, copper and a hundred smells.',
        size: 10,
        wordsPerBoard: 6,
        dirs: DIRS_ALL,
        palette: { bg1: '#3a1710', bg2: '#77351f', accent: '#ffcf5c', tile: '#f7e9cb', tile2: '#efdcb6', letter: '#3b2415', ink: '#fdf3e0' },
        pool: ['SAFFRON', 'CUMIN', 'CARPET', 'LANTERN', 'COPPER', 'MARKET', 'SPICE', 'SILK',
               'CINNAMON', 'BRASS', 'SUGAR', 'BASKET', 'DYE', 'STALL', 'HAGGLER', 'DATES',
               'MINT', 'CLOVE', 'GINGER', 'TURMERIC', 'SCALES', 'ROPE', 'OIL', 'TEA']
      },
      {
        id: 'frostpeak',
        name: 'Frostpeak',
        kind: 'ice',
        blurb: 'Blue light, long ridges, thin air.',
        size: 10,
        wordsPerBoard: 7,
        dirs: DIRS_ALL,
        palette: { bg1: '#0c1f36', bg2: '#2a5578', accent: '#9fe8ff', tile: '#eef6fb', tile2: '#e2eef7', letter: '#173247', ink: '#eaf4fb' },
        pool: ['GLACIER', 'FROST', 'IGLOO', 'AURORA', 'SUMMIT', 'COMPASS', 'PARKA', 'ICEBERG',
               'BLIZZARD', 'TUNDRA', 'CREVASSE', 'LODGE', 'FJORD', 'BEACON', 'PINNACLE', 'FLURRY',
               'SKATES', 'ANORAK', 'MITTENS', 'SLEIGH', 'RIDGE', 'CHILL', 'SNOW', 'AVALANCHE',
               'FLAKE', 'POLAR', 'WINDS', 'HOARFROST']
      },
      {
        id: 'ember-isle',
        name: 'Ember Isle',
        kind: 'volcano',
        blurb: 'Black rock and a red horizon.',
        size: 11,
        wordsPerBoard: 7,
        dirs: DIRS_ALL,
        palette: { bg1: '#2a0c0a', bg2: '#6e2113', accent: '#ff9f45', tile: '#f3e2cd', tile2: '#ead5ba', letter: '#3a1c11', ink: '#fbe9dc' },
        pool: ['LAVA', 'CRATER', 'MAGMA', 'ASHES', 'BASALT', 'FUMAROLE', 'OBSIDIAN', 'GEYSER',
               'CINDER', 'VENTS', 'SMOKE', 'EMBER', 'RIFT', 'CALDERA', 'SULFUR', 'PUMICE',
               'SPATTER', 'ASHEN', 'SHIELD', 'TEPHRA', 'SCORIA', 'FISSURE', 'BASIN', 'DYKE',
               'PEAK', 'STONE', 'SCORCH', 'MOLTEN']
      },
      {
        id: 'starfall-atoll',
        name: 'Starfall Atoll',
        kind: 'stars',
        blurb: 'The last ring of sand before the sky.',
        size: 11,
        wordsPerBoard: 8,
        dirs: DIRS_ALL,
        palette: { bg1: '#120f2a', bg2: '#332a63', accent: '#c9b6ff', tile: '#ece9f7', tile2: '#e0dcf2', letter: '#241f45', ink: '#efeaff' },
        pool: ['COMET', 'NEBULA', 'ORBIT', 'METEOR', 'GALAXY', 'ECLIPSE', 'ZENITH', 'ASTEROID',
               'COSMOS', 'LUNAR', 'SOLAR', 'ATLAS', 'PULSAR', 'QUASAR', 'NOVA', 'GLOW',
               'DUST', 'ROCKET', 'SATURN', 'VENUS', 'TAIL', 'HALO', 'ORBITER', 'GRAVITY',
               'ECLIPTIC', 'SKY', 'STAR', 'MOON', 'VOID', 'DARK', 'BEAM', 'FLARE']
      }
    ]
  };
})();
