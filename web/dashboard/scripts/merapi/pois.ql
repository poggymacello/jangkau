[out:json][timeout:90];
(
  nwr["amenity"~"^(school|kindergarten|clinic|hospital|doctors|townhall|community_centre|marketplace)$"](around:11000,-7.5407,110.4457);
  nwr["healthcare"](around:11000,-7.5407,110.4457);
  nwr["tourism"~"^(attraction|viewpoint|camp_site|museum)$"](around:11000,-7.5407,110.4457);
  nwr["landuse"="quarry"](around:11000,-7.5407,110.4457);
  nwr["office"="government"](around:11000,-7.5407,110.4457);
  node["place"~"^(village|hamlet)$"](around:11000,-7.5407,110.4457);
);
out center tags;
