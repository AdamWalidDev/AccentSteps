export const passages: Passage[] = [
  {
    id: 1,
    title: "A rainy day",
    difficulty: "Beginner",
    text: "It was a rainy day. The streets were wet and the sky was gray. People hurried to find shelter from the rain.",
    image: "rainy_day.jpg",
    audio: "/audio/rainy_day.mp3",
    exampleWords: [
      ["It", 140, 285], ["was", 285, 431], ["a", 440, 555],
      ["rainy", 555, 1135], ["day", 1135, 1550], ["The", 1960, 2085],
      ["streets", 2085, 2560], ["were", 2560, 2735], ["wet", 2735, 3130],
      ["and", 3150, 3265], ["the", 3265, 3352], ["sky", 3352, 3930],
      ["was", 3930, 4120], ["gray", 4120, 4660], ["People", 5140, 5552],
      ["hurried", 5552, 6015], ["to", 6015, 6118], ["find", 6118, 6473],
      ["shelter", 6473, 7030], ["from", 7030, 7225], ["the", 7225, 7350],
      ["rain", 7350, 7880],
    ],
  },
  {
    id: 2,
    title: "The mountain hike",
    difficulty: "Intermediate",
    text: "The trail was challenging, but the view from the top was worth every step. The sun broke through the clouds, casting a golden glow over the landscape.",
    image: "mountain_hike.jpg",
    audio: "/audio/mountain_hike.mp3",
    exampleWords: [
      ["The", 95, 310], ["trail", 310, 755], ["was", 755, 930],
      ["challenging", 930, 1780], ["but", 2050, 2210], ["the", 2210, 2320],
      ["view", 2320, 2590], ["from", 2590, 2780], ["the", 2780, 2895],
      ["top", 2895, 3375], ["was", 3380, 3570], ["worth", 3570, 3920],
      ["every", 3930, 4250], ["step", 4250, 4820], ["The", 5350, 5480],
      ["sun", 5480, 5985], ["broke", 5985, 6265], ["through", 6265, 6458],
      ["the", 6458, 6550], ["clouds", 6550, 7290], ["casting", 7460, 7975],
      ["a", 7975, 8105], ["golden", 8105, 8605], ["glow", 8605, 9035],
      ["over", 9035, 9280], ["the", 9280, 9370], ["landscape", 9370, 10150],
    ],
  },
  {
    id: 3,
    title: "The city at night",
    difficulty: "Advanced",
    text: "The city lights flickered in the darkness. The streets were alive with the sounds of traffic and the hum of life.",
    image: "city_at_night.jpg",
    audio: "/audio/city_at_night.mp3",
    exampleWords: [
      ["The", 30, 230], ["city", 230, 571], ["lights", 571, 949],
      ["flickered", 949, 1460], ["in", 1460, 1565], ["the", 1565, 1680],
      ["darkness", 1680, 2390], ["The", 2890, 3040], ["streets", 3040, 3500],
      ["were", 3500, 3625], ["alive", 3625, 4220], ["with", 4220, 4380],
      ["the", 4380, 4460], ["sounds", 4460, 4900], ["of", 4900, 4990],
      ["traffic", 4990, 5630], ["and", 5810, 5970], ["the", 5970, 6065],
      ["hum", 6065, 6270], ["of", 6270, 6370], ["life", 6370, 6900],
    ],
  },
]

export type Passage = {
  id: number;
  title: string;
  difficulty: "Beginner" | "Intermediate" | "Advanced";
  text: string;
  image: string;
  audio: string;
  // Boundaries in the example MP3, in reading order (including repeated words).
  exampleWords: [word: string, startMs: number, endMs: number][];
};
