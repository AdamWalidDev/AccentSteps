export const passages: Passage[] = [
  {
    id: 1,
    title: "A rainy day",
    difficulty: "Beginner",
    text: "It was a rainy day. The streets were wet and the sky was gray. People hurried to find shelter from the rain.",
    image: "rainy_day.jpg",
    audio: "/audio/rainy_day.mp3",
  },
  {
    id: 2,
    title: "The mountain hike",
    difficulty: "Intermediate",
    text: "The trail was challenging, but the view from the top was worth every step. The sun broke through the clouds, casting a golden glow over the landscape.",
    image: "mountain_hike.jpg",
    audio: "/audio/mountain_hike.mp3",
  },
  {
    id: 3,
    title: "The city at night",
    difficulty: "Advanced",
    text: "The city lights flickered in the darkness. The streets were alive with the sounds of traffic and the hum of life.",
    image: "city_at_night.jpg",
    audio: "/audio/city_at_night.mp3",
  },
]

export type Passage = {
  id: number;
  title: string;
  difficulty: "Beginner" | "Intermediate" | "Advanced";
  text: string;
  image: string;
  audio: string;
};
