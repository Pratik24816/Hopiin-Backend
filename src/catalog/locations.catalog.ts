export type AppLocation = {
  id: string;
  city: string;
  area: string;
  label: string;
  latitude: number;
  longitude: number;
};

/** Curated areas Hopiin supports for profile + nearby sorting. */
export const APP_LOCATIONS: AppLocation[] = [
  {
    id: 'ahmedabad-navrangpura',
    city: 'Ahmedabad',
    area: 'Navrangpura',
    label: 'Navrangpura, Ahmedabad',
    latitude: 23.0358,
    longitude: 72.5597,
  },
  {
    id: 'ahmedabad-satellite',
    city: 'Ahmedabad',
    area: 'Satellite',
    label: 'Satellite, Ahmedabad',
    latitude: 23.0255,
    longitude: 72.5085,
  },
  {
    id: 'ahmedabad-sg-highway',
    city: 'Ahmedabad',
    area: 'SG Highway',
    label: 'SG Highway, Ahmedabad',
    latitude: 23.0505,
    longitude: 72.5198,
  },
  {
    id: 'ahmedabad-cg-road',
    city: 'Ahmedabad',
    area: 'CG Road',
    label: 'CG Road, Ahmedabad',
    latitude: 23.0276,
    longitude: 72.5577,
  },
  {
    id: 'ahmedabad-prahlad-nagar',
    city: 'Ahmedabad',
    area: 'Prahlad Nagar',
    label: 'Prahlad Nagar, Ahmedabad',
    latitude: 23.012,
    longitude: 72.51,
  },
  {
    id: 'ahmedabad-riverfront',
    city: 'Ahmedabad',
    area: 'Riverfront',
    label: 'Riverfront, Ahmedabad',
    latitude: 23.0375,
    longitude: 72.5853,
  },
  {
    id: 'ahmedabad-law-garden',
    city: 'Ahmedabad',
    area: 'Law Garden',
    label: 'Law Garden, Ahmedabad',
    latitude: 23.0225,
    longitude: 72.5595,
  },
  {
    id: 'ahmedabad-science-city',
    city: 'Ahmedabad',
    area: 'Science City',
    label: 'Science City, Ahmedabad',
    latitude: 23.0802,
    longitude: 72.4934,
  },
  {
    id: 'ahmedabad-old-city',
    city: 'Ahmedabad',
    area: 'Old City',
    label: 'Old City, Ahmedabad',
    latitude: 23.0228,
    longitude: 72.5813,
  },
  {
    id: 'surat-adajan',
    city: 'Surat',
    area: 'Adajan',
    label: 'Adajan, Surat',
    latitude: 21.186,
    longitude: 72.7933,
  },
  {
    id: 'surat-vesu',
    city: 'Surat',
    area: 'Vesu',
    label: 'Vesu, Surat',
    latitude: 21.1418,
    longitude: 72.7705,
  },
  {
    id: 'vadodara-alkapuri',
    city: 'Vadodara',
    area: 'Alkapuri',
    label: 'Alkapuri, Vadodara',
    latitude: 22.313,
    longitude: 73.174,
  },
];

export function findLocationById(id: string): AppLocation | undefined {
  return APP_LOCATIONS.find(loc => loc.id === id);
}

export function findLocationByCityArea(city?: string | null, area?: string | null): AppLocation | undefined {
  if (!city) {
    return undefined;
  }
  if (area) {
    const exact = APP_LOCATIONS.find(
      loc => loc.city.toLowerCase() === city.toLowerCase() && loc.area.toLowerCase() === area.toLowerCase(),
    );
    if (exact) {
      return exact;
    }
  }
  return APP_LOCATIONS.find(loc => loc.city.toLowerCase() === city.toLowerCase());
}
