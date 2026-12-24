#!/bin/sh
set -eu

mksquashfs /work/AppDir /tmp/files.squashfs -root-owned -noappend -quiet \
    -no-progress -comp zstd -Xcompression-level 22 -b 1M
cat /work/runtime /tmp/files.squashfs > /work/Meliodas.AppImage
chmod 755 /work/Meliodas.AppImage
