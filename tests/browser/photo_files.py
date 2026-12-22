import os
import struct
from dataclasses import dataclass
from pathlib import Path

GPS_TAG = 0x8825
ORIENTATION_TAG = 0x0112
LATITUDE = struct.pack("<6I", 41, 1, 9, 1, 4242, 100)
MODIFIED_SECONDS = 1_600_000_000


def _entry(tag: int, kind: int, count: int, value: int) -> bytes:
    return struct.pack("<HHII", tag, kind, count, value)


def _exif_with_place() -> bytes:
    gps_at = 8 + 2 + 2 * 12 + 4
    latitude_at = gps_at + 2 + 12 + 4
    first = struct.pack("<H", 2) + _entry(ORIENTATION_TAG, 3, 1, 6)
    first += _entry(GPS_TAG, 4, 1, gps_at) + bytes(4)
    gps = struct.pack("<H", 1) + _entry(2, 5, 3, latitude_at) + bytes(4)
    return b"II*\0" + struct.pack("<I", 8) + first + gps + LATITUDE


def jpeg(has_place: bool, picture_size: int = 64) -> bytes:
    exif = b"Exif\0\0" + _exif_with_place()
    header = b"\xff\xe1" + struct.pack(">H", len(exif) + 2) + exif
    picture = os.urandom(picture_size).replace(b"\xff", b"\x00")
    scan = b"\xff\xda\x00\x02" + picture + b"\xff\xd9"
    return b"\xff\xd8" + (header if has_place else b"") + scan


@dataclass
class ChosenFiles:
    folder: Path

    def write(self, name: str, contents: bytes) -> str:
        path = self.folder / name
        path.write_bytes(contents)
        os.utime(path, (MODIFIED_SECONDS, MODIFIED_SECONDS))
        return str(path)
