export const journeys = [
  {
    id: "bir-billing-trek",
    isFeatured: true,
    title: "Bir Billing Ridge Trek & Flight",
    location: "Bir Billing, Kangra Valley, Himachal Pradesh",
    duration: "3 Days · 2 Nights",
    price: "₹8,999",
    elevation: "4,900 – 8,200 ft",
    groupSize: "Solo & Group (1–12 Travelers)",
    difficulty: "Easy to Moderate",
    highlights: [
      "Guided forest trek from Bir to the Billing take-off ridge (7,900 ft)",
      "Tibetan colony, Chokling Monastery & tea garden walk in Bir",
      "Sunset bonfire and mountain stargazing camp near Billing",
      "Optional tandem paragliding descent over the Kangra Valley",
      "Open for both solo travellers (twin sharing) and private groups"
    ],
    description: "A 3-day mountain trek through oak and rhododendron trails from the Tibetan settlement of Bir up to the Billing ridge — open for both solo travellers joining a group and private groups.",
    image: "/img/banner2-1600.webp",
    secondaryImage: "/img/banner3-1600.webp",
    tags: ["Solo & Group", "Ridge Trek", "Paragliding Optional", "Campfire"],
    upcomingDates: ["Every Friday", "Weekly Departures"],
    groupOptions: {
      solo: {
        label: "Single / Solo Traveller",
        price: "₹8,999",
        unit: "per person",
        note: "Join a weekly small-group departure with same-gender twin sharing included (private tent/room optional)."
      },
      group: {
        label: "Group Booking (4+ Travellers)",
        price: "₹7,999",
        unit: "per person",
        note: "Private or shared group departure with custom dates and a dedicated trek leader."
      }
    },
    itinerary: [
      {
        day: "Day 01",
        title: "Bir Arrival, Chokling Monastery & Tea Gardens",
        desc: "Arrive in Bir (4,900 ft) and settle into your homestay. Walk through the Tibetan Colony, visit Chokling Monastery, and stroll the Kangra tea gardens before a briefing with your trek leader."
      },
      {
        day: "Day 02",
        title: "Bir to Billing Ridge Trek & Sunset Camp",
        desc: "Trek 10 km uphill through oak, deodar, and rhododendron forest trails to Billing Ridge (7,900 ft) and Rajgundha viewpoints. Catch the Dhauladhar sunset from the ridge and gather around a warm camp dinner."
      },
      {
        day: "Day 03",
        title: "Sunrise Ridge Walk, Optional Paragliding & Departure",
        desc: "Wake up above the clouds at Billing. Descend on foot or take an optional tandem paragliding flight back to the Bir landing site before evening departures."
      }
    ],
    inclusions: [
      "2 Nights stay (1 Night Bir homestay + 1 Night Billing ridge camp)",
      "Daily breakfast and hot mountain dinners (2 Breakfasts, 2 Dinners)",
      "Certified local trek leader and forest trail permits",
      "Solo-friendly twin sharing (or private room/tent upgrade on request)",
      "Local transfers between Bir and trailheads plus first-aid kit"
    ]
  },
  {
    id: "spiti-circuit",
    isFeatured: false,
    title: "Spiti Valley High Road Expedition",
    location: "Spiti Valley, Himachal Pradesh",
    duration: "6 Days · 5 Nights",
    rating: 4.95,
    reviews: 248,
    price: "₹14,999",
    originalPrice: "₹21,999",
    discount: "32% OFF",
    elevation: "14,500 ft max",
    groupSize: "12–14 Travelers",
    difficulty: "Moderate",
    highlights: [
      "Key Monastery cliffside sunrise chanting",
      "World's highest post office at Hikkim",
      "Stargazing at Langza under pristine Milky Way",
      "High altitude drive via Kunzum Pass (14,931 ft)",
      "Camp beside the crescent blue Chandratal Lake"
    ],
    description: "An unforgettable overland expedition through rugged lunar landscapes, 1000-year-old Tibetan gompas, and untouched Himalayan villages.",
    image: "https://images.unsplash.com/photo-1596895111956-bf1cf0599ce5?auto=format&fit=crop&w=1600&q=85",
    secondaryImage: "https://images.unsplash.com/photo-1571401835393-8c5f35328320?auto=format&fit=crop&w=1200&q=80",
    tags: ["High Passes", "Monasteries", "Campfire", "Stargazing"],
    upcomingDates: ["05 Jun", "18 Jun", "02 Jul", "16 Jul"],
    itinerary: [
      { day: "Day 01", title: "Shimla to Kalpa — Kinnaur Gateway", desc: "Drive along the Sutlej River, apple orchards of Sangla Valley and witness the sacred Kinner Kailash peak at sunset." },
      { day: "Day 02", title: "Kalpa to Nako & Tabo Monastery", desc: "Cross the fierce Khab Sangam where Spiti meets Sutlej. Explore the 1024-year-old Tabo Monastery murals known as the Ajanta of the Himalayas." },
      { day: "Day 03", title: "Kaza, Key Gompa & Kibber Village", desc: "Ascend to Key Monastery for a private morning meditation with the Lamas. Visit Kibber, once the highest motorable village." },
      { day: "Day 04", title: "Hikkim, Komic & Langza Fossil Hunt", desc: "Send a postcard from the world's highest post office (14,567 ft) in Hikkim and search for prehistoric marine fossils in Langza." },
      { day: "Day 05", title: "Kunzum Pass to Chandratal Moon Lake", desc: "Cross the legendary Kunzum Pass (14,931 ft) and hike to the mystical turquoise waters of Chandratal. Night in luxury alpine dome tents." },
      { day: "Day 06", title: "Chandratal to Manali & Departure", desc: "Cross the dramatic Rohtang Pass / Atal Tunnel and descend into lush green pine forests of Manali with a bag full of memories." }
    ],
    inclusions: [
      "All high-clearance 4x4 / Tempo Traveler overland transport",
      "5 Nights accommodation (Authentic homestays + Chandratal dome camp)",
      "Daily breakfast and traditional hot mountain dinners",
      "Experienced wilderness expedition leader + local mountain driver",
      "Oxygen cylinders, high-altitude first aid & inner-line permits"
    ]
  },
  {
    id: "kashmir-meadows",
    isFeatured: false,
    title: "Kashmir Alpine Lakes & Hidden Valleys",
    location: "Srinagar & Gulmarg, Kashmir",
    duration: "5 Days · 4 Nights",
    rating: 4.92,
    reviews: 180,
    price: "₹15,999",
    originalPrice: "₹22,500",
    discount: "29% OFF",
    elevation: "8,800 ft",
    groupSize: "10–12 Travelers",
    difficulty: "Easy to Moderate",
    highlights: ["Dal Lake Shikara at sunrise", "Gondola ride to Apharwat Peak", "Pahalgam Betaab Valley pine walks"],
    description: "Experience the romance of cedar-fringed lakes, historic pine houseboats, and snow-draped peaks of Pir Panjal.",
    image: "https://images.unsplash.com/photo-1595815771614-ade9d652a65d?auto=format&fit=crop&w=1200&q=80",
    tags: ["Alpine Lakes", "Houseboat", "Gondola", "Pine Forests"],
    upcomingDates: ["12 Jun", "26 Jun", "10 Jul"],
    inclusions: ["Luxury Cedar Houseboat + Boutique Resorts", "Daily Breakfast & Dinner", "Shikara Ride & Transfers"]
  },
  {
    id: "ladakh-traverse",
    isFeatured: false,
    title: "Leh Ladakh High Pass & Pangong Traverse",
    location: "Leh, Nubra & Pangong, Ladakh",
    duration: "6 Days · 5 Nights",
    rating: 4.96,
    reviews: 310,
    price: "₹18,999",
    originalPrice: "₹26,000",
    discount: "27% OFF",
    elevation: "17,582 ft (Khardung La)",
    groupSize: "12 Travelers",
    difficulty: "Moderate",
    highlights: ["Pangong Tso lakefront glamping", "Bactrian camel ride at Hunder Dunes", "Thiksey Monastery morning aarti"],
    description: "A transformative journey through the rooftop of the world, turquoise waters, and ancient Tibetan monasteries.",
    image: "https://images.unsplash.com/photo-1506197603052-3cc9c3a201bd?auto=format&fit=crop&w=1200&q=80",
    tags: ["Pangong Lake", "Nubra Desert", "Khardung La", "Glamping"],
    upcomingDates: ["08 Jun", "22 Jun", "06 Jul"],
    inclusions: ["Boutique Leh Hotel + Pangong Lake Cottages", "4x4 Vehicle", "Inner Line Permits & Oxygen Kit"]
  },
  {
    id: "meghalaya-living-roots",
    isFeatured: false,
    title: "Scenic Meghalaya & Living Root Bridges",
    location: "Shillong & Cherrapunji, Meghalaya",
    duration: "5 Days · 4 Nights",
    rating: 4.94,
    reviews: 142,
    price: "₹13,999",
    originalPrice: "₹19,000",
    discount: "26% OFF",
    elevation: "4,800 ft",
    groupSize: "8–10 Travelers",
    difficulty: "Moderate",
    highlights: ["Double Decker Living Root Bridge hike", "Crystal clear Dawki river cliff jump", "Nohkalikai Falls mist view"],
    description: "Trek through the wettest realm on earth, misty jungle gorges, living bamboo root bridges, and secret cave pools.",
    image: "https://images.unsplash.com/photo-1544735716-392fe2489ffa?auto=format&fit=crop&w=1200&q=80",
    tags: ["Living Roots", "Crystal Waterfalls", "Rainforest", "Caving"],
    upcomingDates: ["15 Jun", "29 Jun", "13 Jul"],
    inclusions: ["Forest Cottages & Homestays", "Local Khasi Guide", "All Entry & Boating Passes"]
  },
  {
    id: "himachal-manali-parvati",
    isFeatured: false,
    title: "Himachal Valley Retreat & Riverside Haven",
    location: "Manali, Jibhi & Parvati Valley",
    duration: "4 Days · 3 Nights",
    rating: 4.89,
    reviews: 215,
    price: "₹11,999",
    originalPrice: "₹16,500",
    discount: "27% OFF",
    elevation: "6,500 ft",
    groupSize: "10–14 Travelers",
    difficulty: "Easy",
    highlights: ["Wooden chalet stay beside Tirthan River", "Hidden waterfalls of Jibhi", "Campfire acoustic evening"],
    description: "The classic Himalayan escape with misty apple orchards, cozy wooden chalets, river trails, and cafe culture.",
    image: "https://images.unsplash.com/photo-1588668214407-6ea9a6d8c272?auto=format&fit=crop&w=1200&q=80",
    tags: ["Riverside Stay", "Apple Orchards", "Campfire", "Cafe Trail"],
    upcomingDates: ["Every Friday", "09 Jun", "16 Jun"],
    inclusions: ["Boutique Pine Chalet", "Bonfire & BBQ Night", "Local Trek Guide & Transfers"]
  }
];
