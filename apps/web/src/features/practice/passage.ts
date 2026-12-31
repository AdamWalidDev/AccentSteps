// The text sent for assessment and the listening phrases share one transcript.
function reading(...phrases: string[]) {
  return { text: phrases.join(" "), phrases }
}

export const passages: Passage[] = [
  {
    id: 1,
    title: "A rainy day",
    difficulty: "Beginner",
    ...reading(
      "It was", "a rainy day.", "The streets were wet", "and the sky", "was gray.",
      "People hurried", "to find shelter", "from the rain.",
    ),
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
    ...reading(
      "The trail was challenging,", "but the view", "from the top", "was worth every step.",
      "The sun broke", "through the clouds,", "casting a golden glow", "over the landscape.",
    ),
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
    ...reading(
      "The city lights", "flickered in the darkness.", "The streets were alive", "with the sounds",
      "of traffic", "and the hum", "of life.",
    ),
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
  {
    id: 4,
    title: "Ordering coffee",
    difficulty: "Beginner",
    ...reading(
      "Good morning!", "Could I get", "a large coffee", "with a little cream, please?",
      "And a blueberry muffin", "to go.",
    ),
    image: "ordering_coffee.jpg",
    audio: "/audio/ordering_coffee.mp3",
    exampleWords: [
      ["Good", 120, 360], ["morning", 360, 1000], ["Could", 1440, 1630],
      ["I", 1630, 1900], ["get", 1900, 2380], ["a", 2380, 2620],
      ["large", 2620, 3165], ["coffee", 3165, 3825], ["with", 3825, 4195],
      ["a", 4195, 4300], ["little", 4300, 4620], ["cream", 4620, 5040],
      ["please", 5040, 5700], ["And", 6030, 6470], ["a", 6470, 6620],
      ["blueberry", 6620, 7210], ["muffin", 7210, 7860], ["to", 7970, 8145],
      ["go", 8145, 8510],
    ],
  },
  {
    id: 5,
    title: "Making an appointment",
    difficulty: "Intermediate",
    ...reading(
      "Hi, I need to", "make an appointment", "for Thursday afternoon.", "Do you have anything",
      "around three thirty?", "I can come", "in earlier", "if that helps.",
    ),
    image: "making_an_appointment.jpg",
    audio: "/audio/making_an_appointment.mp3",
    exampleWords: [
      ["Hi", 100, 610], ["I", 810, 970], ["need", 970, 1240],
      ["to", 1240, 1360], ["make", 1360, 1630], ["an", 1630, 1710],
      ["appointment", 1710, 2380], ["for", 2380, 2585], ["Thursday", 2585, 3160],
      ["afternoon", 3160, 3880], ["Do", 4450, 4580], ["you", 4580, 4770],
      ["have", 4770, 5020], ["anything", 5020, 5460], ["around", 5460, 6000],
      ["three", 6000, 6355], ["thirty", 6355, 6900], ["I", 7490, 7660],
      ["can", 7660, 7825], ["come", 7825, 8060], ["in", 8060, 8250],
      ["earlier", 8250, 8845], ["if", 8845, 9050], ["that", 9050, 9270],
      ["helps", 9270, 9940],
    ],
  },
  {
    id: 6,
    title: "Giving a work update",
    difficulty: "Advanced",
    ...reading(
      "We finished", "the first round", "of tests", "this morning.", "The results look promising,",
      "but two issues", "still need attention.", "Our next step", "is to fix both",
      "before Friday's launch.",
    ),
    image: "work_update.jpg",
    audio: "/audio/work_update.mp3",
    exampleWords: [
      ["We", 120, 292], ["finished", 292, 620], ["the", 620, 710],
      ["first", 710, 1040], ["round", 1040, 1200], ["of", 1200, 1315],
      ["tests", 1315, 1770], ["this", 1770, 1930], ["morning", 1930, 2300],
      ["The", 2880, 2970], ["results", 2970, 3370], ["look", 3370, 3550],
      ["promising", 3550, 4170], ["but", 4410, 4550], ["two", 4550, 4800],
      ["issues", 4800, 5190], ["still", 5190, 5420], ["need", 5420, 5610],
      ["attention", 5610, 6190], ["Our", 6790, 6940], ["next", 6940, 7130],
      ["step", 7130, 7510], ["is", 7510, 7690], ["to", 7690, 7790],
      ["fix", 7790, 8090], ["both", 8090, 8440], ["before", 8440, 8770],
      ["Friday's", 8770, 9190], ["launch", 9190, 9600],
    ],
  },
]

export type Passage = {
  id: number;
  title: string;
  difficulty: "Beginner" | "Intermediate" | "Advanced";
  text: string;
  phrases: string[];
  image: string;
  audio: string;
  // Boundaries in the example MP3, in reading order (including repeated words).
  exampleWords: [word: string, startMs: number, endMs: number][];
};

// The menu can jump outside the selected level. Resume that level in catalog order.
export function nextPassageIndex(current: number, difficulty: Passage["difficulty"] | null) {
  for (let offset = 1; offset < passages.length; offset++) {
    const index = (current + offset) % passages.length
    if (!difficulty || passages[index].difficulty === difficulty) return index
  }
  return current
}
