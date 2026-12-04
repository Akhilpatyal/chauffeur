export const destinations = [
  {
    id: "spiti",
    name: "Spiti Valley",
    state: "Himachal Pradesh",
    tagline: "The Middle Land Between Earth and Sky",
    description: "A cold desert mountain valley carved by ancient glaciers, Tibetan Buddhist monasteries clinging to cliff faces, and high-altitude mountain passes.",
    coordinates: "32.2461° N, 78.0349° E",
    elevation: "12,500 ft",
    bestSeason: "May – Oct",
    temperature: "8°C / -4°C",
    rating: 4.95,
    reviewsCount: 384,
    image: "https://images.unsplash.com/photo-1596895111956-bf1cf0599ce5?auto=format&fit=crop&w=1600&q=85",
    aspectRatio: "tall", // for mosaic
    badge: "Most Iconic",
    tags: ["High Altitude", "Monasteries", "Stargazing", "Off-Grid"],
  },
  {
    id: "kashmir",
    name: "Kashmir Valley",
    state: "Jammu & Kashmir",
    tagline: "Paradise of Silent Waters and Pine Slopes",
    description: "Waking up to mist on Dal Lake, golden saffron fields of Pampore, and towering alpine meadows encircled by the Pir Panjal range.",
    coordinates: "34.0837° N, 74.7973° E",
    elevation: "7,200 ft",
    bestSeason: "Apr – Nov",
    temperature: "14°C / 2°C",
    rating: 4.92,
    reviewsCount: 520,
    image: "https://images.unsplash.com/photo-1595815771614-ade9d652a65d?auto=format&fit=crop&w=1600&q=85",
    aspectRatio: "standard",
    badge: "Editorial Pick",
    tags: ["Alpine Lakes", "Houseboats", "Valleys", "Snow Ridges"],
  },
  {
    id: "ladakh",
    name: "Ladakh",
    state: "UT Ladakh",
    tagline: "Where Turquoise Lakes Meet Barren Peaks",
    description: "Cross Khardung La into the Nubra Valley dunes, camp under the Milky Way at Pangong Tso, and witness century-old monastery chanting.",
    coordinates: "34.1526° N, 77.5771° E",
    elevation: "11,500 ft",
    bestSeason: "Jun – Sep",
    temperature: "12°C / -2°C",
    rating: 4.96,
    reviewsCount: 460,
    image: "https://images.unsplash.com/photo-1506197603052-3cc9c3a201bd?auto=format&fit=crop&w=1600&q=85",
    aspectRatio: "wide",
    badge: "High Adventure",
    tags: ["Pangong Tso", "Nubra Dunes", "Passes", "Gompas"],
  },
  {
    id: "rajasthan",
    name: "Rajasthan",
    state: "Western India",
    tagline: "Stories Etched in Ochre Sandstone & Starlight",
    description: "Golden desert dunes in Jaisalmer, sapphire alleyways in Jodhpur, and majestic lakeside palaces steeped in royal history.",
    coordinates: "26.9124° N, 75.7873° E",
    elevation: "1,400 ft",
    bestSeason: "Oct – Mar",
    temperature: "24°C / 10°C",
    rating: 4.88,
    reviewsCount: 310,
    image: "https://images.unsplash.com/photo-1599661046289-e31897846e41?auto=format&fit=crop&w=1600&q=85",
    aspectRatio: "standard",
    badge: "Cultural Heritage",
    tags: ["Forts & Palaces", "Thar Desert", "Royal Stays", "Folk Lore"],
  },
  {
    id: "kerala",
    name: "Kerala Backwaters",
    state: "Kerala",
    tagline: "Slow River Drifts & Verdant Spice Mist",
    description: "Glide on private wooden kettuvallams through emerald palm canals, breathe in the cool cardamom mist of Munnar, and rejuvenate with Ayurveda.",
    coordinates: "9.4981° N, 76.3388° E",
    elevation: "Sea Level",
    bestSeason: "Sep – Mar",
    temperature: "27°C / 21°C",
    rating: 4.90,
    reviewsCount: 280,
    image: "https://images.unsplash.com/photo-1602216056096-3b40cc0c9944?auto=format&fit=crop&w=1600&q=85",
    aspectRatio: "wide",
    badge: "Slow Travel",
    tags: ["Backwaters", "Houseboat", "Tea Gardens", "Ayurveda"],
  },
  {
    id: "meghalaya",
    name: "Meghalaya",
    state: "Northeast India",
    tagline: "The Abode of Clouds & Living Root Bridges",
    description: "Trek through lush rainforests to ancient double-decker living root bridges, cliff-jump into crystal clear Umngot river, and explore limestone caves.",
    coordinates: "25.5788° N, 91.8933° E",
    elevation: "4,900 ft",
    bestSeason: "Oct – Apr",
    temperature: "18°C / 9°C",
    rating: 4.94,
    reviewsCount: 195,
    image: "https://images.unsplash.com/photo-1544735716-392fe2489ffa?auto=format&fit=crop&w=1600&q=85",
    aspectRatio: "tall",
    badge: "Hidden Wonder",
    tags: ["Root Bridges", "Waterfalls", "Cave Treks", "Living Forests"],
  },
  {
    id: "uttarakhand",
    name: "Uttarakhand",
    state: "Northern Himalayas",
    tagline: "Sacred Peaks, Alpine Glades & Starlit Ridges",
    description: "From the snow-dusted amphitheater of Kedarkantha to the mystical river gorges of Rishikesh and the hidden hamlet of Chopta.",
    coordinates: "30.0668° N, 79.0193° E",
    elevation: "8,500 ft",
    bestSeason: "All Year",
    temperature: "15°C / 1°C",
    rating: 4.91,
    reviewsCount: 340,
    image: "https://images.unsplash.com/photo-1626621341517-bbf3d9990a23?auto=format&fit=crop&w=1600&q=85",
    aspectRatio: "standard",
    badge: "Summit & Soul",
    tags: ["Snow Treks", "Ganga Gorges", "Alpine Meadows", "Campfire Nights"],
  },
  {
    id: "himachal",
    name: "Himachal Pradesh",
    state: "Himachal Pradesh",
    tagline: "Pine Whispers, Cedar Forests & Glacier Valleys",
    description: "Quiet apple orchard stays in Jibhi, the bohemian spirit of Old Manali, and serene monastery trails tucked away in Parvati Valley.",
    coordinates: "31.1048° N, 77.1734° E",
    elevation: "6,800 ft",
    bestSeason: "All Year",
    temperature: "16°C / 4°C",
    rating: 4.93,
    reviewsCount: 610,
    /* Was photo-1588668214407, which is Mount Bromo — a volcano in East Java
       filed under Himachal Pradesh. This replacement was downloaded and
       checked: Manali town below the snow line, with the Dhauladhar behind
       it. Still stock, and still wants a photograph of your own. */
    image: "https://images.unsplash.com/photo-1597167231350-d057a45dc868?auto=format&fit=crop&w=1600&q=85",
    aspectRatio: "wide",
    badge: "Classic Haven",
    tags: ["Cedar Trails", "Cottages", "Riverside", "Valley Walks"],
  },

  /*
   * The two Kangra valley regions we actually run.
   *
   * NO RATING, AND THAT IS DELIBERATE
   *
   * Every other record here carries a rating and a review count. These two
   * do not, because we have not run enough of them to have earned one, and
   * DestinationPage renders the rating only when it exists. An invented
   * 4.9 from 300 travellers on a region we opened last month is the single
   * most tempting lie on a travel site and the easiest one to catch.
   *
   * The photographs are placeholders from the existing library. Both want a
   * real picture of the place before this goes anywhere near a customer.
   */
  {
    id: "dharamshala",
    name: "Dharamshala",
    state: "Himachal Pradesh",
    tagline: "A Tibetan Town Under a Wall of Rock",
    description:
      "The Dhauladhar rises almost five thousand feet straight out of the Kangra valley, and McLeod Ganj sits on the shelf beneath it — the seat of the Tibetan government in exile since 1960, with the prayer-wheel kora, the cedar forest and the Triund ridge all within a morning's walk.",
    coordinates: "32.2190° N, 76.3234° E",
    elevation: "4,780 – 6,830 ft",
    bestSeason: "Mar – Jun · Sep – Dec",
    temperature: "21°C / 7°C",
    image: "https://images.unsplash.com/photo-1626621341517-bbf3d9990a23?auto=format&fit=crop&w=1600&q=85",
    aspectRatio: "standard",
    badge: "Open Now",
    tags: ["Tibetan Quarter", "Dhauladhar", "Kora Walk", "First Treks"],
  },
  {
    id: "bir-billing",
    name: "Bir Billing",
    state: "Himachal Pradesh",
    tagline: "Take Off at Fourteen Hundred Feet Above the Tea",
    description:
      "A Tibetan settlement in the tea gardens below the Dhauladhar, and the launch at Billing on the ridge above it — one of the highest paragliding take-offs in the world, with a landing field beside the Chokling monastery and a flight that crosses the whole Kangra valley on the way down.",
    coordinates: "32.0420° N, 76.7230° E",
    elevation: "4,900 ft · launch at 7,900 ft",
    bestSeason: "Mar – Jun · Sep – Nov",
    temperature: "24°C / 9°C",
    /* The site's own ridge photograph rather than a stock one. The first
       attempt reused the Himachal record's image, which is a volcano — a
       picture of Indonesia under a heading about the Kangra valley. Still a
       placeholder: Bir wants a photograph of Bir. */
    image: "/img/banner2-1600.webp",
    aspectRatio: "wide",
    badge: "Open Now",
    tags: ["Paragliding", "Tea Gardens", "Monasteries", "Slow Days"],
  }
];
