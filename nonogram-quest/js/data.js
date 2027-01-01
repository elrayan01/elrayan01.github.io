/* Nonogram Quest - album and puzzle data.
   Each puzzle is drawn as rows of characters. '.' is empty; any palette letter is a filled cell.
   Clue numbers are derived from the filled cells, so the art is the single source of truth. */
var NQ_DATA = {
  palette: {
    a: '#3f7d4e', b: '#8bc34a', c: '#d1543f', d: '#f0c96b', e: '#2f3e8f',
    f: '#2b6cb0', g: '#7fc4e8', h: '#e2b86b', i: '#ef6f6f', k: '#f2c14e',
    l: '#8e6fc9', m: '#c96f4a', n: '#7fbfa8', p: '#ded1b5', q: '#9aa7c7',
    r: '#b5651d', s: '#5b8c5a', t: '#3b2f26'
  },
  albums: [
    {
      id: 'garden',
      name: 'The Garden',
      tagline: 'Five small pictures to start the album',
      accent: '#4c7f4a',
      accentSoft: '#e6efdd',
      puzzles: [
        { name: 'Seedling', art: [
          '..a..',
          '.aba.',
          'abbba',
          '..a..',
          '..a..'
        ]},
        { name: 'Seed Heart', art: [
          '.c.c.',
          'ccccc',
          'ccccc',
          '.ccc.',
          '..c..'
        ]},
        { name: 'Mushroom', art: [
          '.......',
          '..ccc..',
          '.ccccc.',
          'ccccccc',
          '..hhh..',
          '..hhh..',
          '..hhh..'
        ]},
        { name: 'Flower', art: [
          '...s...',
          '..ddd..',
          '.ddddd.',
          'addddda',
          '.ddddd.',
          '..sss..',
          '..sss..'
        ]},
        { name: 'Butterfly', art: [
          '........',
          '.ll..ll.',
          'llllllll',
          'lllddlll',
          'lllddlll',
          'llllllll',
          '.ll..ll.',
          '........'
        ]}
      ]
    },
    {
      id: 'seaside',
      name: 'The Seaside',
      tagline: 'Salt air and slow afternoons',
      accent: '#2b6cb0',
      accentSoft: '#dce9f6',
      puzzles: [
        { name: 'Beach Umbrella', art: [
          '....ii....',
          '...iiii...',
          '..iiiiii..',
          '.iiiiiiii.',
          'iiiiiiiiii',
          '....rr....',
          '....rr....',
          '....rr....',
          '....rr....',
          '..........'
        ]},
        { name: 'Sailboat', art: [
          '....r.....',
          '....rg....',
          '....rgg...',
          '....rggg..',
          '....rgggg.',
          '....rggggg',
          '..........',
          'rrrrrrrrrr',
          '.rrrrrrrr.',
          '..rrrrrr..'
        ]},
        { name: 'Starfish', art: [
          '....ii....',
          '...iiii...',
          '...iiii...',
          'iiiiiiiiii',
          '.iiiiiiii.',
          '..iiiiii..',
          '..iiiiii..',
          '.iii..iii.',
          '.ii....ii.',
          '.i......i.'
        ]},
        { name: 'Seashell', art: [
          '....hh....',
          '...hhhh...',
          '..hhhhhh..',
          '.hhhhhhhh.',
          'hhhhhhhhhh',
          'h.h.hh.h.h',
          '.hhhhhhhh.',
          '..hhhhhh..',
          '...hhhh...',
          '....hh....'
        ]},
        { name: 'Lighthouse', art: [
          '....cccc....',
          '...c....c...',
          '...c.dd.c...',
          '...cccccc...',
          '....pppp....',
          '....pppp....',
          '....cccc....',
          '....cccc....',
          '...pppppp...',
          '..pppppppp..',
          '.pppppppppp.',
          'pppppppppppp'
        ]}
      ]
    },
    {
      id: 'nightsky',
      name: 'The Night Sky',
      tagline: 'Pictures for late evenings',
      accent: '#3b3f8f',
      accentSoft: '#e0e0f2',
      puzzles: [
        { name: 'Crescent Moon', art: [
          '...kkkk...',
          '..kkkk....',
          '.kkkk.....',
          'kkkk......',
          'kkkk......',
          'kkkk......',
          'kkkk......',
          '.kkkk.....',
          '..kkkk....',
          '...kkkk...'
        ]},
        { name: 'Moon and Stars', art: [
          '............',
          '...kkkk...d.',
          '..kkkk......',
          '.kkkk.....d.',
          'kkkk........',
          'kkkk........',
          'kkkk........',
          '.kkkk.....d.',
          '..kkkk......',
          '...kkkk...d.',
          '............',
          '............'
        ]},
        { name: 'Flying Saucer', art: [
          '............',
          '.....ggg....',
          '....ggggg...',
          '...qqqqqqq..',
          '.qqqqqqqqqq.',
          'qqqqqqqqqqq.',
          '.qqqqqqqqqq.',
          '...qq..qq...',
          '....q..q....',
          '............',
          '............',
          '............'
        ]},
        { name: 'Rocket', art: [
          '.....cc.....',
          '....cccc....',
          '....cccc....',
          '...cccccc...',
          '...cppppc...',
          '...cpggpc...',
          '...cppppc...',
          '..rcppppcr..',
          '.rrcppppcrr.',
          '.rrcppppcrr.',
          '.r..pppp..r.',
          '....pppp....'
        ]},
        { name: 'Night Castle', art: [
          '.q...q...q...q.',
          '.q...q...q...q.',
          '.qqqqqqqqqqqqq.',
          '.qqqqqqqqqqqqq.',
          '.qq.qqqqqqq.qq.',
          '.qq.qqqqqqq.qq.',
          '.qqqqqqqqqqqqq.',
          '.qqq.......qqq.',
          '.qqq.......qqq.',
          '.qqq...q...qqq.',
          '.qqq...q...qqq.',
          '.qqq...q...qqq.',
          '.qqqqqqqqqqqqq.',
          '.qqqqqqqqqqqqq.',
          'qqqqqqqqqqqqqqq'
        ]}
      ]
    },
    {
      id: 'kitchen',
      name: 'The Kitchen',
      tagline: 'The big pictures at the back of the album',
      accent: '#c0603c',
      accentSoft: '#f6e2d7',
      puzzles: [
        { name: 'Teapot', art: [
          '............',
          '.....cccc...',
          '....cccccc..',
          '..nnnnnnnn..',
          '.nnnnnnnnnn.',
          'nnnnnnnnnnnn',
          'nnnnnnnnnnnn',
          'nnnnnnnnnnnn',
          '.nnnnnnnnnn.',
          '..nnnnnnnn..',
          '............',
          '............'
        ]},
        { name: 'Cupcake', art: [
          '............',
          '....p..p....',
          '...mmmmmm...',
          '..mmmmmmmm..',
          '.mmmmmmmmmm.',
          '.mmmmmmmmmm.',
          '..mmmmmmmm..',
          '..dddddddd..',
          '..dddddddd..',
          '..dddddddd..',
          '...dddddd...',
          '............'
        ]},
        { name: 'Layer Cake', art: [
          '...............',
          '...p.......p...',
          '..kkk.....kkk..',
          '...p.......p...',
          '...p.......p...',
          '.mmmmmmmmmmmmm.',
          '.mmmmmmmmmmmmm.',
          '.mpmpmpmpmpmpm.',
          '.mmmmmmmmmmmmm.',
          '.mmmmmmmmmmmmm.',
          '..mmmmmmmmmmm..',
          '..mmmmmmmmmmm..',
          '.mmmmmmmmmmmmm.',
          'mmmmmmmmmmmmmmm',
          '...............'
        ]},
        { name: 'Ice Cream', art: [
          '...............',
          '......ccc......',
          '.....ccccc.....',
          '....ccccccc....',
          '...ccccccccc...',
          '..ccccccccccc..',
          '..ccccccccccc..',
          '...ccccccccc...',
          '....ccccccc....',
          '....hhh.hhh....',
          '....hh...hh....',
          '.....h...h.....',
          '......h.h......',
          '.......h.......',
          '...............'
        ]},
        { name: 'Fruit Bowl', art: [
          '...............',
          '.....cc...dd...',
          '....cccc.dddd..',
          '...ccccc.dddd..',
          '...ccccccccdd..',
          '....cccccccc...',
          '...............',
          'qqqqqqqqqqqqqqq',
          'qq...........qq',
          'qq...........qq',
          '.qq.........qq.',
          '..qqq.....qqq..',
          '...qqqqqqqqq...',
          '...............',
          '...............'
        ]}
      ]
    }
  ]
};
