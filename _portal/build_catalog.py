"""Build the public retail catalogue from an OSM France Tuscany extract (osmium and shapely)."""
import argparse
import json
from pathlib import Path

import osmium
from shapely import from_wkb, to_geojson, union_all
from shapely.geometry import Point

CATEGORIES = {
    "restaurant": ("amenity", "restaurant"), "bar": ("amenity", "bar"),
    "supermarket": ("shop", "supermarket"), "pharmacy": ("amenity", "pharmacy"),
    "fitness_centre": ("leisure", "fitness_centre"), "hotel": ("tourism", "hotel"),
    "clothes": ("shop", "clothes"),
}
EXTRA = ("dining", "cafes", "food_shops", "personal", "other_shops", "lodging")
INACTIVE = {"no", "vacant", "closed", "disused", "abandoned", "empty", "proposed", "construction"}
FOOD = {"bakery","butcher","seafood","greengrocer","cheese","deli","pastry","confectionery","beverages","wine","convenience","pasta","tea","coffee","health_food","frozen_food","chocolate","alcohol","ice_cream"}
PERSONAL = {"hairdresser","beauty","massage","cosmetics","perfumery","barber","tattoo"}

def extra_group(tags):
    amenity, shop, tourism = (tags.get(k, "") for k in ("amenity","shop","tourism"))
    if amenity in ("fast_food","food_court","ice_cream"): return "dining", amenity
    if amenity in ("cafe","pub","biergarten"): return "cafes", amenity
    if shop in FOOD: return "food_shops", shop
    if shop in PERSONAL: return "personal", shop
    if shop and shop not in INACTIVE and shop not in ("supermarket","clothes","mall","shopping_centre"):
        return "other_shops", shop
    if tourism in ("guest_house","hostel","motel","apartment","chalet","camp_site","caravan_site"):
        return "lodging", tourism
    return None

PROVINCES = {"Prato", "Pistoia", "Firenze"}
SOURCE = "https://download.openstreetmap.fr/extracts/europe/italy/toscana-latest.osm.pbf"


def write_json(path, value):
    path.write_text(json.dumps(value, ensure_ascii=False, separators=(",", ":")) + "\n", encoding="utf-8")


def build(source, destination):
    with osmium.io.Reader(str(source)) as reader:
        timestamp = reader.header().get("osmosis_replication_timestamp")
    if not timestamp:
        raise ValueError("Timestamp di origine mancante")
    factory = osmium.geom.WKBFactory()
    provinces = {}
    points = {key: [] for key in (*CATEGORIES,*EXTRA)}
    keys = ("amenity", "leisure", "shop", "tourism", "boundary")
    processor = osmium.FileProcessor(str(source)).with_locations().with_areas(
        osmium.filter.KeyFilter(*keys)
    ).with_filter(osmium.filter.KeyFilter(*keys))
    for obj in processor:
        if obj.is_area() and obj.from_way():
            continue  # Closed ways are already processed at their original ID.
        if obj.is_area() and obj.tags.get("admin_level") == "6":
            # Florence is also labelled "Città metropolitana di Firenze" in some extracts.
            name = obj.tags.get("name", "").removeprefix("Città metropolitana di ").removeprefix("Provincia di ")
            if name in PROVINCES and obj.tags.get("boundary") == "administrative":
                provinces[name] = from_wkb(bytes.fromhex(factory.create_multipolygon(obj)))
        match = [key for key, (tag, val) in CATEGORIES.items() if obj.tags.get(tag) == val]
        extra = extra_group(obj.tags)
        if extra:
            match.append(extra[0])
        if not match:
            continue
        if obj.is_node():
            lon, lat, kind, number = obj.location.lon, obj.location.lat, "node", obj.id
        elif obj.is_way():
            coords = [(n.lon, n.lat) for n in obj.nodes if n.location.valid()]
            if not coords or len(coords) != len(obj.nodes):
                continue
            xs, ys = zip(*coords)
            lon, lat, kind, number = (min(xs)+max(xs))/2, (min(ys)+max(ys))/2, "way", obj.id
        elif obj.is_area():
            x, y, xx, yy = from_wkb(bytes.fromhex(factory.create_multipolygon(obj))).bounds
            lon, lat, kind, number = (x+xx)/2, (y+yy)/2, "relation", obj.orig_id()
        else:
            continue
        entry = [kind, number, round(lat, 6), round(lon, 6), obj.tags.get("name", "")]
        for category in match:
            points[category].append(entry + [extra[1]] if extra and category == extra[0] else entry)
    if set(provinces) != PROVINCES:
        raise ValueError(f"Confini provinciali incompleti: {list(provinces)}")
    region = union_all(list(provinces.values()))
    # More than 5 km in every direction at Tuscan latitudes. Includes neighbouring Tuscan POIs.
    window = region.buffer(.09)
    destination.mkdir(parents=True, exist_ok=True)
    mask = json.loads(to_geojson(region.simplify(.00012, preserve_topology=True)))
    write_json(destination/"coverage.json", {"timestamp": timestamp, "source": SOURCE, "geometry": mask})
    for category, entries in points.items():
        rows = [e for e in entries if window.covers(Point(e[3], e[2]))]
        if not rows:
            raise ValueError(f"Categoria vuota: {category}")
        write_json(destination/f"{category}.json", {"timestamp": timestamp, "rows": rows})
        print(category, len(rows), flush=True)


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("source", type=Path)
    parser.add_argument("destination", type=Path)
    args = parser.parse_args()
    build(args.source, args.destination)
