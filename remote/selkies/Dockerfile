FROM lscr.io/linuxserver/firefox:1162.0.1build1-1xtradeb1.2404.1-ls146

ADD browser/dist/meliodas-linux-x86_64-dev.tar.xz /opt/
COPY browser/distribution/policies.json /opt/meliodas/distribution/policies.json
COPY browser/prefs/autoconfig.js /opt/meliodas/defaults/pref/autoconfig.js
COPY browser/prefs/meliodas.cfg /tmp/meliodas.cfg
COPY remote/prefs/remote.cfg /tmp/remote.cfg
RUN cat /tmp/meliodas.cfg /tmp/remote.cfg > /opt/meliodas/meliodas.cfg \
    && rm /tmp/meliodas.cfg /tmp/remote.cfg \
    && ln -sf /opt/meliodas/meliodas /usr/bin/firefox
