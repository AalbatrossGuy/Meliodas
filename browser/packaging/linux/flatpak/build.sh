#!/bin/sh
set -eu

app_id=com.vargoseus.Meliodas
flathub=https://dl.flathub.org/repo/flathub.flatpakrepo
base_app=org.mozilla.firefox.BaseApp/x86_64/25.08
bundle=/work/Meliodas.flatpak

flatpak remote-add --user --if-not-exists flathub "$flathub"
flatpak install --user --noninteractive --no-deps flathub "$base_app"
cp -r "$HOME/.local/share/flatpak/app/$base_app/active/files/." /work/app/files
rm -f /work/app/files/share/metainfo/fr.apdu.pcsclite.metainfo.xml

appstreamcli compose --prefix=/ --origin="$app_id" \
    --result-root=/work/app/files --data-dir=/work/app/files/share/app-info/xmls \
    --icons-dir="/work/app/files/share/app-info/icons/flatpak" \
    /work/app/files

flatpak build-finish /work/app \
    --command=meliodas \
    --share=ipc \
    --share=network \
    --socket=wayland \
    --socket=fallback-x11 \
    --socket=pulseaudio \
    --socket=pcsc \
    --socket=cups \
    --device=all \
    --env=DICPATH=/usr/share/hunspell \
    --filesystem=xdg-config/gtk-3.0:ro \
    --filesystem=xdg-download:rw \
    --filesystem=/run/.heim_org.h5l.kcm-socket \
    --filesystem=/run/udev:ro \
    --filesystem=xdg-run/speech-dispatcher:ro \
    --talk-name=org.a11y.Bus \
    --talk-name=org.freedesktop.FileManager1 \
    --talk-name='org.gtk.vfs.*' \
    --system-talk-name=org.freedesktop.NetworkManager \
    --own-name='org.mozilla.meliodas.*' \
    --own-name='org.mpris.MediaPlayer2.meliodas.*'

flatpak build-export --arch=x86_64 --disable-sandbox --no-update-summary \
    /tmp/repo /work/app stable
flatpak build-bundle --arch=x86_64 --runtime-repo="$flathub" \
    /tmp/repo "$bundle" "$app_id" stable
