/* City pages for the itinerary. One entry per port, under the port name in small letters without accents
   ("Würzburg" is "wurzburg"). A port without an entry simply shows its name and times.

   lead   one or two sentences
   know   short facts
   see    places, each with one line, and the number Google Maps knows the place by (its place ID).
          The guest app turns it into an "Open in Google Maps" button with walking directions.
          Each number was looked up in Google Maps in December 2026 and checked against the town in its address.
          A place without a number still gets its button: Google then looks for the name, the port and the country.

   Every fact here was checked in December 2026 against the city's own tourist office, the palace administration,
   UNESCO or an encyclopedia. No opening hours, prices or walking times: those change, and the daily program is
   the place for anything with a time. */
window.TC_PORTS = {
  "frankfurt": {
    lead: "Germany's city of banks and skyscrapers has a second face: a medieval square where emperors celebrated, a few steps from the river.",
    know: [
      "The Christmas market on the Römerberg is one of the oldest in Germany. It was first recorded in 1393.",
      "From 1562 to 1792 the emperors of the Holy Roman Empire were crowned in Frankfurt's cathedral. The banquet followed in the Römer.",
      "Germany's first freely elected parliament met here in 1848, in St. Paul's Church.",
      "Johann Wolfgang von Goethe, Germany's most famous writer, was born in Frankfurt in 1749.",
      "The locals call their skyline Mainhattan, after the river Main."
    ],
    see: [
      ["Römerberg", "The old town square. The Römer with its three stepped gables has been the city hall since the 15th century.", "ChIJ-yusOKYOvUcRfKs5-7xhIME"],
      ["Frankfurt Cathedral", "The church of the imperial coronations, a short walk from the square.", "ChIJcVvHnKYOvUcRMTFiTc-qNI8"],
      ["St. Paul's Church", "The round hall where German democracy began.", "ChIJuYpTG6YOvUcR1NRE7AjKDqg"],
      ["Iron Footbridge", "The Eiserner Steg crosses the Main on foot. The view of the skyline from here is the classic one.", "ChIJox1qlqcOvUcRp60YI90hyz8"],
      ["Goethe House", "The family home of the writer, rebuilt after the war.", "ChIJhZzm1agOvUcR7Y5yl_dViYc"]
    ]
  },
  "aschaffenburg": {
    lead: "A palace town above a bend of the Main. King Ludwig I of Bavaria loved its mild climate and called it his Bavarian Nice.",
    know: [
      "Johannisburg Palace was built from 1605 to 1614. Until 1803 it was the second residence of the archbishops of Mainz.",
      "The palace holds the largest collection of cork models in the world: the buildings of ancient Rome in miniature.",
      "The Pompejanum is a full-size Roman villa. King Ludwig I had it built after the excavations at Pompeii.",
      "Schönbusch Park was laid out in the English landscape style in the late 1700s."
    ],
    see: [
      ["Johannisburg Palace", "Four wings of red sandstone with a tower at each corner, right on the river bank.", "ChIJnYImie9HvUcRdYgo6Eat9_s"],
      ["Palace Garden", "A short walk along the high bank of the Main, from the palace to the Pompejanum.", "ChIJlx_g2zxHvUcRCrnY46kpSog"],
      ["Pompejanum", "The king's Roman villa, with painted rooms and mosaic floors copied from ancient models.", "ChIJ-8efGe5HvUcRlkF61z3ilDw"],
      ["Schönbusch Park", "Lakes, old trees and small garden buildings, outside the center.", "ChIJZbFfMqRHvUcR5erhM_ynq6k"]
    ]
  },
  "wertheim": {
    lead: "A half-timbered town where the river Tauber meets the Main, below one of the largest castle ruins in southern Germany.",
    know: [
      "Wertheim is the northernmost town of the state of Baden-Württemberg.",
      "Two rivers bring high water. Look for the flood marks on the house walls: they record centuries of floods.",
      "The Pointed Tower from the 13th century leans visibly to one side.",
      "Glassmaking is a local tradition, and the town has its own Glass Museum."
    ],
    see: [
      ["Wertheim Castle", "The ruin above the roofs, with a wide view over both rivers.", "ChIJt0nVfZOlokcRwAEfea39hk0"],
      ["Market Square", "Framed by half-timbered houses, among them one of the narrowest in Franconia.", "ChIJIV7gHrylokcRT6Ffkw8huPI"],
      ["Pointed Tower", "The Spitzer Turm, the leaning watchtower near the mouth of the Tauber.", "ChIJMwmHyXylokcRfqyBogUS_Ho"],
      ["Angel's Fountain", "A sandstone well from 1574 with two angels on top.", "ChIJ9_0fcnulokcRWgJayCmbfxY"],
      ["Glass Museum", "The story of the town's glassmakers.", "ChIJ7czOo3ulokcRWze4_G0gspU"]
    ]
  },
  "wurzburg": {
    lead: "The baroque city of the prince-bishops and the capital of Franconian wine.",
    know: [
      "The Residence has been a UNESCO World Heritage Site since 1981. Above its staircase is the largest ceiling fresco in the world, painted by Tiepolo.",
      "Wilhelm Conrad Röntgen discovered X-rays here in 1895.",
      "On March 16, 1945, an air raid destroyed 90 percent of the old town in 17 minutes. Its people rebuilt it.",
      "Franconian wine comes in a flat, round bottle called the Bocksbeutel. Silvaner is the local grape."
    ],
    see: [
      ["The Residence", "The palace Balthasar Neumann built for the prince-bishops between 1720 and 1744, with its court garden.", "ChIJIXAT0C2QokcRP7mt9f4E7NA"],
      ["Old Main Bridge", "The stone bridge to the old town, lined with statues of saints.", "ChIJm8AYjzaQokcRtSwOtsofR5w"],
      ["Marienberg Fortress", "The fortress on the hill across the river.", "ChIJrwaZ10mQokcRWAc6PjcV8co"],
      ["Cathedral of St. Kilian", "The main church, in the heart of the old town.", "ChIJs12zIdSPokcRJ4YwI8k4eMM"]
    ]
  },
  "kitzingen": {
    lead: "An old wine town on the Main, with a crooked tower as its landmark.",
    know: [
      "Legend says it began in 745. Princess Hadeloga let her veil fly on the wind, a shepherd named Kitz found it, and a convent was built on the spot.",
      "The top of the Falterturm tower is crooked. The story goes that water was short when it was built, so the mortar was mixed with wine.",
      "A bridge has crossed the Main here since at least 1300. Today the Old Main Bridge is for walkers and cyclists.",
      "The Chapel of the Holy Cross is by Balthasar Neumann, the architect of the Würzburg Residence. Its floor plan was printed on the old 50 mark banknote."
    ],
    see: [
      ["Falterturm", "The crooked tower, once a watchtower of the town wall.", "ChIJiZuePk19okcRfYzdoI-zyfY"],
      ["Old Main Bridge", "The best place for a view of the old town.", "ChIJZ1krn7NiokcR4JZsE0Ac-tE"],
      ["Chapel of the Holy Cross", "Baroque, built from 1741 to 1745, on the far side of the bridge.", "ChIJqUHsG7RiokcRQ6BOfosAe9w"],
      ["Old Synagogue", "Burned in November 1938 and rebuilt in the early 1990s. Today a house of culture.", "ChIJG2gSU0t9okcR53ovY4b8bA8"]
    ]
  },
  "bamberg": {
    lead: "A complete medieval town on a river and seven hills. Its old town has been a UNESCO World Heritage Site since 1993.",
    know: [
      "Each of the seven hills is crowned by a church. People call Bamberg the Franconian Rome.",
      "The Old Town Hall stands on an island in the middle of the river. The story goes that the bishop would not give the citizens any land, so they made their own.",
      "The cathedral holds the only tomb of a pope north of the Alps: Clement II, once bishop of Bamberg.",
      "The local specialty is smoked beer."
    ],
    see: [
      ["Old Town Hall", "Painted walls, a bridge on each side, and the river flowing past underneath.", "ChIJSR4exxYjokcR8Hgp7XBufDo"],
      ["Bamberg Cathedral", "Four towers, the tomb of Emperor Heinrich II and Empress Kunigunde, and the stone Bamberg Horseman.", "ChIJvTmYNBYjokcRwWcNRzrydwg"],
      ["Little Venice", "The row of old fishermen's houses along the river.", "ChIJZakEgmwjokcRUKa4YghKQ4I"],
      ["Rose Garden", "Behind the New Residence, with a view over the roofs of the old town.", "ChIJI61APOIjokcRK98hIil6KJ0"]
    ]
  },
  "erlangen": {
    lead: "A university town with a French chapter in its story. Its center was planned in 1686 as a new home for Huguenot refugees from France.",
    know: [
      "The new town is one of the best preserved baroque planned towns in Germany. Its streets are straight and meet at right angles.",
      "The university moved here from Bayreuth in 1743.",
      "The physicist Georg Simon Ohm was born in Erlangen. The unit of electrical resistance carries his name.",
      "Around Pentecost the town holds the Bergkirchweih, a beer festival that goes back to 1755."
    ],
    see: [
      ["Market and Palace Square", "The heart of the planned town, in front of the Margrave's Palace.", "ChIJ4fciQ-f4oUcR-qODE9-ENwc"],
      ["Palace Garden", "With the Orangery and the Huguenot Fountain of 1706.", "ChIJu-hys-D4oUcRo5EnPkCx2ZY"],
      ["Huguenot Church", "Built for the refugees between 1686 and 1693.", "ChIJ9Uy6wN34oUcRLMlP6q7ko54"],
      ["Margrave Theatre", "Considered the oldest baroque theatre in southern Germany.", "ChIJDVds1eD4oUcR7RB06n21qhI"],
      ["Botanical Garden", "The university's garden, next to the Palace Garden.", "ChIJId5U6-D4oUcR7uhFkqt9TaU"]
    ]
  },
  "nurnberg": {
    lead: "A city of emperors, of the painter Albrecht Dürer, and of the most famous Christmas market in Germany.",
    know: [
      "The Christkindlesmarkt on the Main Market Square was first recorded in 1628.",
      "Albrecht Dürer was born here in 1471. He lived and worked in the house below the castle from 1509 until his death in 1528.",
      "Germany's first train ran from Nürnberg to the neighboring town of Fürth on December 7, 1835. The engine was called Adler, the Eagle.",
      "Two local treats: Elisen gingerbread, and three small grilled sausages in a bun, called Drei im Weggla."
    ],
    see: [
      ["Imperial Castle", "The Kaiserburg, high above the old town.", "ChIJB5JKSLBXn0cRm5zy7D3jUgo"],
      ["Main Market Square", "Home of the Christmas market and of the Beautiful Fountain. Turn its ring and make a wish.", "ChIJP4s-nb1Xn0cR_vKOjctIxWA"],
      ["Church of Our Lady", "On the market square. At noon the figures of its clock come out and parade.", "ChIJM8b6eKVXn0cRatouKhxsL8w"],
      ["Albrecht Dürer's House", "The half-timbered home and workshop of the painter.", "ChIJhSIs3LFXn0cR55XgdYda0BI"],
      ["St. Lorenz Church", "The great Gothic church in the south of the old town.", "ChIJ8-gPtmlXn0cRjIg0DQNmyd4"]
    ]
  }
};
