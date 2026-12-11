module.exports = {
  content: ['./index.html', './stronghold-ui.js', './stronghold-review.js', './stronghold-crafting-ui.js'],
  darkMode: 'class',
  theme: { extend: {
    fontFamily: { medieval: ['Georgia','serif'], cinzel: ['system-ui','sans-serif'] },
    colors: {
      parchment: {DEFAULT:'#f5e6c8',light:'#fdf3e0',bg:'#f0dfc0',dark:'#d4b896'},
      wood: {DEFAULT:'#6b4c2a',light:'#8b6340',dark:'#4a3018',text:'#3d2b1a'},
      gold: {DEFAULT:'#c9a84c',light:'#e0c070',dark:'#a07a30'}
    },
    borderWidth: {'3':'3px'}
  } }
};
