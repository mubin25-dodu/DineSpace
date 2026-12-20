import { seedUuid } from '../seed-ids';

export interface SeedRestaurantSpec {
  key: string;
  id: string;
  resturantName: string;
  address: string;
  phone: string;
  resturantemail: string;
  opening: string;
  closing: string;
  isopen: boolean;
  isBanned: boolean;
  payfirst: boolean;
  logoUrl: string;
  coverUrl: string;
  galleryUrls: string[];
}

export const SEED_RESTAURANTS: SeedRestaurantSpec[] = [
  {
    key: 'dhaka-spice-house',
    id: seedUuid('restaurant:dhaka-spice-house'),
    resturantName: 'Dhaka Spice House',
    address: 'House 42, Road 11, Gulshan 2, Dhaka 1212',
    phone: '+8801711200101',
    resturantemail: 'hello@dhakaspicehouse.seed.test',
    opening: '11:00',
    closing: '23:30',
    isopen: true,
    isBanned: false,
    payfirst: false,
    logoUrl: 'https://images.unsplash.com/photo-1585937421612-70a008356fbe?auto=format&fit=crop&w=400&q=80&fm=webp',
    coverUrl: 'https://images.unsplash.com/photo-1517248135467-4c7edcad34c4?auto=format&fit=crop&w=1400&q=80&fm=webp',
    galleryUrls: [
      'https://images.unsplash.com/photo-1555396273-367ea4eb4db5?auto=format&fit=crop&w=1000&q=80&fm=webp',
      'https://images.unsplash.com/photo-1544025162-d76694265947?auto=format&fit=crop&w=1000&q=80&fm=webp',
    ],
  },
  {
    key: 'bistro-ember',
    id: seedUuid('restaurant:bistro-ember'),
    resturantName: 'Bistro Ember',
    address: 'Plot 18, Block E, Road 12, Banani, Dhaka 1213',
    phone: '+8801711200102',
    resturantemail: 'hello@bistroember.seed.test',
    opening: '12:00',
    closing: '23:00',
    isopen: true,
    isBanned: false,
    payfirst: true,
    logoUrl: 'https://images.unsplash.com/photo-1544025162-d76694265947?auto=format&fit=crop&w=400&q=80&fm=webp',
    coverUrl: 'https://images.unsplash.com/photo-1414235077428-338989a2e8c0?auto=format&fit=crop&w=1400&q=80&fm=webp',
    galleryUrls: [
      'https://images.unsplash.com/photo-1550966871-3ed3cdb5ed0c?auto=format&fit=crop&w=1000&q=80&fm=webp',
      'https://images.unsplash.com/photo-1600891964092-4316c288032e?auto=format&fit=crop&w=1000&q=80&fm=webp',
    ],
  },
  {
    key: 'nori-and-broth',
    id: seedUuid('restaurant:nori-and-broth'),
    resturantName: 'Nori & Broth',
    address: 'House 74/A, Satmasjid Road, Dhanmondi, Dhaka 1209',
    phone: '+8801711200103',
    resturantemail: 'hello@noriandbroth.seed.test',
    opening: '11:30',
    closing: '22:30',
    isopen: true,
    isBanned: false,
    payfirst: false,
    logoUrl: 'https://images.unsplash.com/photo-1569718212165-3a8278d5f624?auto=format&fit=crop&w=400&q=80&fm=webp',
    coverUrl: 'https://images.unsplash.com/photo-1552566626-52f8b828add9?auto=format&fit=crop&w=1400&q=80&fm=webp',
    galleryUrls: [
      'https://images.unsplash.com/photo-1579871494447-9811cf80d66c?auto=format&fit=crop&w=1000&q=80&fm=webp',
      'https://images.unsplash.com/photo-1557872943-16a5ac26437e?auto=format&fit=crop&w=1000&q=80&fm=webp',
    ],
  },
  {
    key: 'kacchi-mahal',
    id: seedUuid('restaurant:kacchi-mahal'),
    resturantName: 'Kacchi Mahal',
    address: '19 Nazira Bazar Lane, Old Dhaka, Dhaka 1100',
    phone: '+8801711200104',
    resturantemail: 'hello@kacchimahal.seed.test',
    opening: '10:30',
    closing: '23:59',
    isopen: true,
    isBanned: false,
    payfirst: false,
    logoUrl: 'https://images.unsplash.com/photo-1563379091339-03b21ab4a4f8?auto=format&fit=crop&w=400&q=80&fm=webp',
    coverUrl: 'https://images.unsplash.com/photo-1559339352-11d035aa65de?auto=format&fit=crop&w=1400&q=80&fm=webp',
    galleryUrls: [
      'https://images.unsplash.com/photo-1589302168068-964664d93dc0?auto=format&fit=crop&w=1000&q=80&fm=webp',
    ],
  },
  {
    key: 'the-roast-collective',
    id: seedUuid('restaurant:the-roast-collective'),
    resturantName: 'The Roast Collective',
    address: 'House 27, Garib-E-Newaz Avenue, Sector 11, Uttara, Dhaka 1230',
    phone: '+8801711200105',
    resturantemail: 'hello@roastcollective.seed.test',
    opening: '08:00',
    closing: '22:00',
    isopen: true,
    isBanned: false,
    payfirst: true,
    logoUrl: 'https://images.unsplash.com/photo-1509042239860-f550ce710b93?auto=format&fit=crop&w=400&q=80&fm=webp',
    coverUrl: 'https://images.unsplash.com/photo-1554118811-1e0d58224f24?auto=format&fit=crop&w=1400&q=80&fm=webp',
    galleryUrls: [
      'https://images.unsplash.com/photo-1495474472287-4d71bcdd2085?auto=format&fit=crop&w=1000&q=80&fm=webp',
    ],
  },
  {
    key: 'bay-catch-grill',
    id: seedUuid('restaurant:bay-catch-grill'),
    resturantName: 'Bay Catch Grill',
    address: '108 CDA Avenue, GEC Circle, Chattogram 4000',
    phone: '+8801711200106',
    resturantemail: 'hello@baycatchgrill.seed.test',
    opening: '12:00',
    closing: '23:00',
    isopen: true,
    isBanned: false,
    payfirst: false,
    logoUrl: 'https://images.unsplash.com/photo-1519708227418-c8fd9a32b7a2?auto=format&fit=crop&w=400&q=80&fm=webp',
    coverUrl: 'https://images.unsplash.com/photo-1537047902294-62a40c20a6ae?auto=format&fit=crop&w=1400&q=80&fm=webp',
    galleryUrls: [
      'https://images.unsplash.com/photo-1559737558-2f5a35f4523b?auto=format&fit=crop&w=1000&q=80&fm=webp',
    ],
  },
  {
    key: 'midnight-dough',
    id: seedUuid('restaurant:midnight-dough'),
    resturantName: 'Midnight Dough',
    address: 'Plot 5, Avenue 4, Mirpur DOHS, Dhaka 1216',
    phone: '+8801711200107',
    resturantemail: 'hello@midnightdough.seed.test',
    opening: '16:00',
    closing: '23:59',
    isopen: false,
    isBanned: false,
    payfirst: true,
    logoUrl: 'https://images.unsplash.com/photo-1565299624946-b28f40a0ae38?auto=format&fit=crop&w=400&q=80&fm=webp',
    coverUrl: 'https://images.unsplash.com/photo-1513104890138-7c749659a591?auto=format&fit=crop&w=1400&q=80&fm=webp',
    galleryUrls: [
      'https://images.unsplash.com/photo-1574071318508-1cdbab80d002?auto=format&fit=crop&w=1000&q=80&fm=webp',
    ],
  },
  {
    key: 'urban-wok-express',
    id: seedUuid('restaurant:urban-wok-express'),
    resturantName: 'Urban Wok Express',
    address: '88 Motijheel Commercial Area, Dhaka 1000',
    phone: '+8801711200108',
    resturantemail: 'hello@urbanwok.seed.test',
    opening: '11:00',
    closing: '22:00',
    isopen: true,
    isBanned: true,
    payfirst: false,
    logoUrl: 'https://images.unsplash.com/photo-1512058564366-18510be2db19?auto=format&fit=crop&w=400&q=80&fm=webp',
    coverUrl: 'https://images.unsplash.com/photo-1555396273-367ea4eb4db5?auto=format&fit=crop&w=1400&q=80&fm=webp',
    galleryUrls: [],
  },
];
