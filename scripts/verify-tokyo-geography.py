"""照合用。Python 3 標準ライブラリのみ。引数は N02-24 と N03-20250101_13 の配布 ZIP。"""

import csv
import json
import sys
import zipfile
from collections import Counter
from pathlib import Path

DATA = Path(__file__).resolve().parents[1] / "src/game/data/tokyo"
LINES = {
    "G": "3号線銀座線", "M": "4号線丸ノ内線", "Mb": "4号線丸ノ内線分岐線",
    "H": "2号線日比谷線", "T": "5号線東西線", "C": "9号線千代田線",
    "Y": "8号線有楽町線", "Z": "11号線半蔵門線", "N": "7号線南北線",
    "F": "13号線副都心線", "A": "1号線浅草線", "I": "6号線三田線",
    "S": "10号線新宿線", "E": "12号線大江戸線",
}


def features(archive, member):
    with zipfile.ZipFile(archive) as data, data.open(member) as stream:
        return json.load(stream)["features"]


def ward_polygons(archive):
    wards = []
    for feature in features(archive, "N03-20250101_13.geojson"):
        attrs = feature["properties"]
        if not ("13101" <= (attrs["N03_007"] or "") <= "13123"):
            continue
        rings = feature["geometry"]["coordinates"]
        assert feature["geometry"]["type"] == "Polygon"
        xs, ys = zip(*rings[0])
        wards.append((min(xs), min(ys), max(xs), max(ys), attrs["N03_004"], rings))
    return wards


def contains(ring, x, y):
    crossings = sum(
        1 for (a, b), (c, d) in zip(ring, ring[1:])
        if (b > y) != (d > y) and x < (c - a) * (y - b) / (d - b) + a
    )
    return crossings % 2 == 1


def station_ward(lon, lat, polygons):
    for left, bottom, right, top, name, rings in polygons:
        if left <= lon <= right and bottom <= lat <= top:
            if contains(rings[0], lon, lat) and not any(contains(h, lon, lat) for h in rings[1:]):
                return name
    return None


def name_key(name):
    return name.split("〈")[0].replace("ケ", "ヶ")


def verify(rail_zip, admin_zip):
    polygons = ward_polygons(admin_zip)
    inside, outside = {}, set()
    for feature in features(rail_zip, "UTF-8/N02-24_Station.geojson"):
        attrs = feature["properties"]
        line = attrs["N02_003"]
        if attrs["N02_004"] not in {"東京都", "東京地下鉄"} or line not in LINES.values():
            continue
        name = name_key(attrs["N02_005"])
        xs, ys = zip(*feature["geometry"]["coordinates"])
        lon, lat = sum(xs) / len(xs), sum(ys) / len(ys)
        ward = station_ward(lon, lat, polygons)
        key = (line, name)
        if ward is None:
            outside.add(key)
        else:
            assert key not in inside, key
            inside[key] = round(lat, 5), round(lon, 5), ward
    expected_exclusions = {(LINES["T"], n) for n in "浦安 南行徳 行徳 妙典 原木中山 西船橋".split()}
    assert outside == expected_exclusions | {(LINES["Y"], "和光市"), (LINES["S"], "本八幡")}, outside

    uses = Counter()
    station_numbers = set()
    with (DATA / "stops.tsv").open(encoding="utf-8") as table:
        for row in csv.DictReader(table, delimiter="\t"):
            number = row["駅番号"]
            assert number not in station_numbers, number
            station_numbers.add(number)
            line = "Y" if number in {"F02", "F03", "F04", "F05"} else number[:-2]
            key = (LINES[line], name_key(row["駅名"]))
            assert inside[key] == (float(row["緯度"]), float(row["経度"]), row["代表点の区"]), number
            uses[key] += 1
    # 中野坂上には同じ M06 を付す。元データの支線側の別形状も同名・同区を確認する。
    branch = (LINES["Mb"], "中野坂上")
    assert inside[branch][2] == inside[(LINES["M"], "中野坂上")][2]
    assert set(inside) - set(uses) == {branch}
    assert {k for k, count in uses.items() if count > 1} == {
        (LINES["Y"], n) for n in "地下鉄成増 地下鉄赤塚 平和台 氷川台".split()
    }
    print(f"N02 の対象 {len(inside)} 地物・除外 {len(outside)} 地物と、収録 {len(station_numbers)} 駅番号を照合")


if __name__ == "__main__":
    verify(*sys.argv[1:])
