import struct
from collections.abc import Iterator
from dataclasses import dataclass

ICON_TYPE = 3
ICON_GROUP_TYPE = 14
VERSION_TYPE = 16
SUBFOLDER_FLAG = 0x80000000
SECTION_HEADER_SIZE = 40
FILE_ALIGNMENT = 512
MEMORY_ALIGNMENT = 4096
FIXED_VERSION_OFFSET = 40
FIXED_VERSION_SIZE = 52
LANGUAGE = "040904b0"


@dataclass(frozen=True)
class Resource:
    kind: int
    number: int
    entry_offset: int


@dataclass(frozen=True)
class ResourceSection:
    header_offset: int
    memory_start: int
    file_start: int

    def file_offset(self, address: int) -> int:
        return address - self.memory_start + self.file_start


def round_up(size: int, step: int) -> int:
    return (size + step - 1) // step * step


def pad_to_four(content: bytes) -> bytes:
    return content.ljust(round_up(len(content), 4), b"\0")


def last_section(stub: bytes) -> ResourceSection:
    program_header = struct.unpack_from("<I", stub, 60)[0]
    section_count = struct.unpack_from("<H", stub, program_header + 6)[0]
    optional_size = struct.unpack_from("<H", stub, program_header + 20)[0]
    header_offset = (
        program_header + 24 + optional_size
        + SECTION_HEADER_SIZE * (section_count - 1)
    )
    if stub[header_offset:header_offset + 5] != b".rsrc":
        raise ValueError("The installer stub doesn't end with its resources.")
    memory_start = struct.unpack_from("<I", stub, header_offset + 12)[0]
    file_start = struct.unpack_from("<I", stub, header_offset + 20)[0]
    return ResourceSection(header_offset, memory_start, file_start)


def folder_entries(stub: bytes, folder: int) -> list[tuple[int, int]]:
    named, numbered = struct.unpack_from("<HH", stub, folder + 12)
    return [
        struct.unpack_from("<II", stub, folder + 16 + 8 * index)
        for index in range(named + numbered)
    ]


def first_language(stub: bytes, start: int, target: int) -> int:
    folder = start + (target & ~SUBFOLDER_FLAG)
    return start + folder_entries(stub, folder)[0][1]


def list_resources(stub: bytes, start: int) -> Iterator[Resource]:
    for kind, target in folder_entries(stub, start):
        folder = start + (target & ~SUBFOLDER_FLAG)
        for number, child in folder_entries(stub, folder):
            yield Resource(kind, number, first_language(stub, start, child))


def version_node(
    name: str, value: bytes, value_length: int, children: list[bytes]
) -> bytes:
    title = (name + "\0").encode("utf-16-le")
    content = pad_to_four(bytes(6) + title) + value
    for child in children:
        content = pad_to_four(content) + child
    is_text = int(name != "VS_VERSION_INFO" and name != "Translation")
    return struct.pack(
        "<HHH", len(content), value_length, is_text
    ) + content[6:]


def version_text(name: str, text: str) -> bytes:
    value = (text + "\0").encode("utf-16-le")
    return version_node(name, value, len(value) // 2, [])


def version_details(original: bytes, version: str) -> bytes:
    fixed = bytearray(
        original[FIXED_VERSION_OFFSET:][:FIXED_VERSION_SIZE]
    )
    major, minor, patch = (int(part) for part in version.split("."))
    struct.pack_into("<HHHH", fixed, 8, minor, major, 0, patch)
    struct.pack_into("<HHHH", fixed, 16, minor, major, 0, patch)
    texts = {
        "CompanyName": "Meliodas",
        "FileDescription": "Meliodas Installer",
        "FileVersion": version,
        "LegalCopyright": "Meliodas",
        "OriginalFilename": "setup.exe",
        "ProductName": "Meliodas",
        "ProductVersion": version,
    }
    table = version_node(
        LANGUAGE, b"", 0,
        [version_text(name, text) for name, text in texts.items()],
    )
    translation = struct.pack("<HH", 0x409, 1200)
    return version_node(
        "VS_VERSION_INFO", bytes(fixed), len(fixed),
        [
            version_node("StringFileInfo", b"", 0, [table]),
            version_node("VarFileInfo", b"", 0, [
                version_node("Translation", translation, 4, []),
            ]),
        ],
    )


def split_icon(group: bytes, icon: bytes) -> tuple[bytes, dict[int, bytes]]:
    count = struct.unpack_from("<H", group, 4)[0]
    if struct.unpack_from("<H", icon, 4)[0] != count:
        raise ValueError("The icon needs as many sizes as the stub's icon.")
    new_group = bytearray(group[:6])
    images = {}
    for index in range(count):
        entry = icon[6 + 16 * index:][:16]
        size, offset = struct.unpack_from("<II", entry, 8)
        number = struct.unpack_from("<H", group, 6 + 14 * index + 12)[0]
        new_group += entry[:12] + struct.pack("<H", number)
        images[number] = icon[offset:offset + size]
    return bytes(new_group), images


def replace_resource(
    branded: bytearray, section: ResourceSection, entry: int, content: bytes
) -> None:
    address, size = struct.unpack_from("<II", branded, entry)
    old_start = section.file_offset(address)
    branded[old_start:old_start + size] = bytes(size)
    branded.extend(bytes(-len(branded) % 8))
    new_address = len(branded) - section.file_start + section.memory_start
    struct.pack_into("<II", branded, entry, new_address, len(content))
    branded.extend(content)


def update_sizes(branded: bytearray, section: ResourceSection) -> None:
    used = len(branded) - section.file_start
    branded.extend(bytes(-len(branded) % FILE_ALIGNMENT))
    program_header = struct.unpack_from("<I", branded, 60)[0]
    optional_header = program_header + 24
    stored = len(branded) - section.file_start
    memory_end = round_up(section.memory_start + used, MEMORY_ALIGNMENT)
    struct.pack_into("<I", branded, section.header_offset + 8, used)
    struct.pack_into("<I", branded, section.header_offset + 16, stored)
    struct.pack_into("<I", branded, optional_header + 8, stored)
    struct.pack_into("<I", branded, optional_header + 56, memory_end)
    struct.pack_into("<I", branded, optional_header + 96 + 20, used)


def brand_stub(stub: bytes, icon: bytes, version: str) -> bytes:
    section = last_section(stub)
    resources = list(list_resources(stub, section.file_start))

    def content_of(kind: int) -> bytes:
        entry = next(
            item.entry_offset for item in resources if item.kind == kind
        )
        address, size = struct.unpack_from("<II", stub, entry)
        return stub[section.file_offset(address):][:size]

    group, images = split_icon(content_of(ICON_GROUP_TYPE), icon)
    details = version_details(content_of(VERSION_TYPE), version)
    branded = bytearray(stub)
    for item in resources:
        content = {
            ICON_TYPE: images.get(item.number),
            ICON_GROUP_TYPE: group,
            VERSION_TYPE: details,
        }.get(item.kind)
        if content is not None:
            replace_resource(branded, section, item.entry_offset, content)
    update_sizes(branded, section)
    return bytes(branded)
